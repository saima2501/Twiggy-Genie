"""Shared commerce business logic used by both the REST API and MCP server."""

import math
from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import UUID

from sqlalchemy import delete, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models import CartItem, Dish, Order, OrderConfirmation, Restaurant, User
from app.services.guardrails import (
    GuardrailError,
    check_allergens,
    check_diet,
    check_restaurant_open,
    compute_cart_fingerprint,
    evaluate_dish_safety,
    serialize_dish_safe,
    serialize_restaurant_safe,
)

CANCELLABLE_STATUSES = frozenset({"PLACED", "ACCEPTED"})
TERMINAL_STATUSES = frozenset({"DELIVERED", "CANCELLED"})


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _as_utc(dt: datetime) -> datetime:
    """Ensure datetimes returned by SQLite (naive) or PostgreSQL (aware) compare in UTC."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _parse_uuid(value: str | UUID, error_code: str, label: str) -> UUID:
    if isinstance(value, UUID):
        return value
    try:
        return UUID(str(value).strip())
    except (ValueError, AttributeError) as exc:
        raise GuardrailError(
            code=error_code,
            message=f"Invalid {label}: '{value}'.",
            status_code=400 if error_code != "ORDER_NOT_FOUND" else 404,
        ) from exc


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Calculate great-circle distance in kilometers between two coordinates."""
    earth_radius_km = 6371.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lng2 - lng1)

    a = (
        math.sin(d_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return earth_radius_km * c


def compute_travel_minutes(user: User, restaurant: Restaurant) -> int:
    """Travel time estimate from restaurant to user location."""
    distance_km = haversine_km(user.lat, user.lng, restaurant.lat, restaurant.lng)
    return round(distance_km * 3 + 5)


def compute_delivery_fee(subtotal: int) -> int:
    """Delivery fee is waived for orders at or above Rs. 500."""
    return 0 if subtotal >= 500 else 30


def compute_order_status(order: Order, now: datetime | None = None) -> str:
    """Stateless order progress simulator derived purely from elapsed time since created_at."""
    if order.status == "CANCELLED":
        return "CANCELLED"

    current_time = _as_utc(now or _utcnow())
    created_at = _as_utc(order.created_at)
    elapsed = (current_time - created_at).total_seconds()
    step = settings.order_sim_step_seconds

    if elapsed < step:
        return "PLACED"
    if elapsed < 2 * step:
        return "ACCEPTED"
    if elapsed < 4 * step:
        return "PREPARING"
    if elapsed < 6 * step:
        return "OUT_FOR_DELIVERY"
    return "DELIVERED"


async def _load_cart_rows(
    db: AsyncSession, user_id: UUID
) -> list[tuple[CartItem, Dish, Restaurant]]:
    stmt = (
        select(CartItem, Dish, Restaurant)
        .join(Dish, CartItem.dish_id == Dish.id)
        .join(Restaurant, CartItem.restaurant_id == Restaurant.id)
        .where(CartItem.user_id == user_id)
        .order_by(CartItem.dish_id.asc())
    )
    result = await db.execute(stmt)
    return [(row[0], row[1], row[2]) for row in result.all()]


def _serialize_cart_from_rows(
    user: User, rows: list[tuple[CartItem, Dish, Restaurant]]
) -> dict[str, Any]:
    if not rows:
        return {
            "restaurant_id": None,
            "restaurant_name": None,
            "items": [],
            "subtotal": 0,
            "delivery_fee": 0,
            "total_amount": 0,
            "eta_minutes": 0,
            "user_budget": user.budget,
            "exceeds_budget": False,
            "requires_high_value_confirm": False,
        }

    restaurant = rows[0][2]
    travel_minutes = compute_travel_minutes(user, restaurant)
    items: list[dict[str, Any]] = []
    subtotal = 0
    max_prep = 0

    for cart_item, dish, _rest in rows:
        line_total = dish.price * cart_item.quantity
        subtotal += line_total
        if dish.prep_minutes > max_prep:
            max_prep = dish.prep_minutes
        items.append(
            {
                "dish_id": dish.id,
                "name": dish.name,
                "veg_type": dish.veg_type,
                "jain_friendly": dish.jain_friendly,
                "allergens": list(dish.allergens or []),
                "unit_price": dish.price,
                "quantity": cart_item.quantity,
                "line_total": line_total,
                "prep_minutes": dish.prep_minutes,
            }
        )

    delivery_fee = compute_delivery_fee(subtotal)
    total_amount = subtotal + delivery_fee
    eta_minutes = max_prep + travel_minutes

    return {
        "restaurant_id": restaurant.id,
        "restaurant_name": restaurant.name,
        "items": items,
        "subtotal": subtotal,
        "delivery_fee": delivery_fee,
        "total_amount": total_amount,
        "eta_minutes": eta_minutes,
        "user_budget": user.budget,
        "exceeds_budget": total_amount > user.budget,
        "requires_high_value_confirm": total_amount > settings.high_value_threshold,
    }


def _serialize_order(
    order: Order, restaurant_name: str | None = None, now: datetime | None = None
) -> dict[str, Any]:
    live_status = compute_order_status(order, now=now)
    return {
        "order_id": str(order.id),
        "id": str(order.id),
        "restaurant_id": order.restaurant_id,
        "restaurant_name": restaurant_name,
        "items": list(order.items_snapshot or []),
        "total_amount": order.total_amount,
        "delivery_address": order.delivery_address,
        "eta_minutes": order.eta_minutes,
        "status": live_status,
        "cancellable": live_status in CANCELLABLE_STATUSES,
        "created_at": _as_utc(order.created_at).isoformat(),
        "updated_at": _as_utc(order.updated_at).isoformat(),
    }


def _dish_matches_search_filters(
    current_user: User,
    dish: Dish,
    *,
    veg_only: bool,
    max_price: int | None,
    max_eta: int | None,
    travel_minutes: int,
) -> bool:
    """Return True iff a single dish simultaneously satisfies diet, allergen, price, and ETA filters."""
    if max_price is not None and dish.price > max_price:
        return False
    if max_eta is not None and (dish.prep_minutes + travel_minutes) > max_eta:
        return False
    if veg_only and (dish.veg_type or "").strip().lower() != "veg":
        return False
    issues = evaluate_dish_safety(
        current_user.diet,
        current_user.allergens,
        dish.veg_type,
        dish.jain_friendly,
        dish.allergens,
    )
    return len(issues) == 0


async def search_restaurants(
    db: AsyncSession,
    current_user: User,
    city: str | None = None,
    cuisine: str | None = None,
    query: str | None = None,
    min_rating: float | None = None,
    max_eta: int | None = None,
    veg_only: bool = False,
    max_price: int | None = None,
    only_open: bool = True,
    limit: int = 10,
) -> dict[str, Any]:
    """Search restaurants using structured & dish-level filters without exposing descriptions."""
    if max_price is not None and max_price <= 0:
        raise GuardrailError(
            code="INVALID_PRICE",
            message="max_price must be greater than zero.",
            status_code=400,
            details={"max_price": max_price},
        )
    if max_eta is not None and max_eta <= 0:
        raise GuardrailError(
            code="INVALID_ETA",
            message="max_eta must be greater than zero.",
            status_code=400,
            details={"max_eta": max_eta},
        )

    effective_city = current_user.city if city is None else city.strip()
    stmt = select(Restaurant)

    if effective_city:
        stmt = stmt.where(Restaurant.city.ilike(effective_city))
    if cuisine and cuisine.strip():
        stmt = stmt.where(Restaurant.cuisine.ilike(f"%{cuisine.strip()}%"))
    if only_open:
        stmt = stmt.where(Restaurant.is_open.is_(True))
    if min_rating is not None:
        stmt = stmt.where(Restaurant.rating >= min_rating)

    if query and query.strip():
        pattern = f"%{query.strip()}%"
        # Match only structured fields (name, cuisine, dish names) — never description.
        dish_match = select(Dish.restaurant_id).where(Dish.name.ilike(pattern))
        stmt = stmt.where(
            or_(
                Restaurant.name.ilike(pattern),
                Restaurant.cuisine.ilike(pattern),
                Restaurant.id.in_(dish_match),
            )
        )

    restaurants = (await db.scalars(stmt)).all()
    if not restaurants:
        return {"restaurants": [], "count": 0, "city": effective_city or None}

    rest_ids = [r.id for r in restaurants]
    dish_rows = (
        await db.scalars(select(Dish).where(Dish.restaurant_id.in_(rest_ids)))
    ).all()
    dishes_by_rest: dict[str, list[Dish]] = {}
    for dish in dish_rows:
        dishes_by_rest.setdefault(dish.restaurant_id, []).append(dish)

    has_dish_filter = bool(veg_only or max_price is not None or max_eta is not None)
    results: list[tuple[tuple[float, int, str], dict[str, Any]]] = []
    for rest in restaurants:
        travel = compute_travel_minutes(current_user, rest)
        rest_dishes = dishes_by_rest.get(rest.id) or []

        if has_dish_filter:
            if not rest_dishes:
                # Cannot verify dish-level filters when menu data is missing.
                continue
            qualifying = [
                d
                for d in rest_dishes
                if _dish_matches_search_filters(
                    current_user,
                    d,
                    veg_only=veg_only,
                    max_price=max_price,
                    max_eta=max_eta,
                    travel_minutes=travel,
                )
            ]
            if not qualifying:
                continue
            eta_preps = [d.prep_minutes for d in qualifying]
        else:
            eta_preps = [d.prep_minutes for d in rest_dishes] if rest_dishes else [0]

        min_eta = min(eta_preps) + travel
        max_dish_eta = max(eta_preps) + travel

        safe_item = serialize_restaurant_safe(
            rest, eta_range_minutes={"min": min_eta, "max": max_dish_eta}
        )
        results.append(((-rest.rating, min_eta, rest.id), safe_item))

    results.sort(key=lambda entry: entry[0])
    bounded_limit = max(1, min(limit, 50))
    payload = [item for _, item in results[:bounded_limit]]

    return {
        "restaurants": payload,
        "count": len(payload),
        "city": effective_city or None,
    }


async def get_menu(
    db: AsyncSession,
    current_user: User,
    restaurant_id: str,
    query: str | None = None,
    max_price: int | None = None,
    min_spice: int | None = None,
    max_spice: int | None = None,
    only_safe: bool = False,
) -> dict[str, Any]:
    """Retrieve a restaurant's menu using safe allowlisted fields (no description)."""
    rest = await db.get(Restaurant, restaurant_id.strip())
    if rest is None:
        raise GuardrailError(
            code="RESTAURANT_NOT_FOUND",
            message=f"Restaurant '{restaurant_id}' not found.",
            status_code=404,
            details={"restaurant_id": restaurant_id},
        )

    travel = compute_travel_minutes(current_user, rest)

    all_preps = (
        await db.scalars(select(Dish.prep_minutes).where(Dish.restaurant_id == rest.id))
    ).all()
    eta_range = (
        {"min": min(all_preps) + travel, "max": max(all_preps) + travel}
        if all_preps
        else {"min": travel, "max": travel}
    )

    stmt = select(Dish).where(Dish.restaurant_id == rest.id)
    if query and query.strip():
        stmt = stmt.where(Dish.name.ilike(f"%{query.strip()}%"))
    if max_price is not None:
        stmt = stmt.where(Dish.price <= max_price)
    if min_spice is not None:
        stmt = stmt.where(Dish.spice_level >= min_spice)
    if max_spice is not None:
        stmt = stmt.where(Dish.spice_level <= max_spice)
    stmt = stmt.order_by(Dish.id.asc())

    dishes = (await db.scalars(stmt)).all()
    serialized_dishes: list[dict[str, Any]] = []
    for dish in dishes:
        issues = evaluate_dish_safety(
            current_user.diet,
            current_user.allergens,
            dish.veg_type,
            dish.jain_friendly,
            dish.allergens,
        )
        is_safe = len(issues) == 0
        if only_safe and not is_safe:
            continue
        serialized_dishes.append(
            serialize_dish_safe(
                dish,
                eta_minutes=dish.prep_minutes + travel,
                is_safe=is_safe,
                safety_issues=issues,
            )
        )

    return {
        "restaurant": serialize_restaurant_safe(rest, eta_range_minutes=eta_range),
        "dishes": serialized_dishes,
        "count": len(serialized_dishes),
    }


async def view_cart(db: AsyncSession, current_user: User) -> dict[str, Any]:
    """Return the authenticated user's current cart summary."""
    rows = await _load_cart_rows(db, current_user.id)
    return _serialize_cart_from_rows(current_user, rows)


async def add_to_cart(
    db: AsyncSession,
    current_user: User,
    dish_id: str,
    quantity: int = 1,
    replace_cart: bool = False,
    mode: str = "add",
) -> dict[str, Any]:
    """Add, set, swap, or remove a dish in the cart after deterministic guardrail checks."""
    if mode not in ("add", "set"):
        raise GuardrailError(
            code="INVALID_MODE",
            message="Mode must be 'add' or 'set'.",
            status_code=400,
            details={"mode": mode},
        )

    cleaned_dish_id = dish_id.strip()

    # Handle removal cleanly when mode="set" and quantity=0.
    if mode == "set" and quantity == 0:
        await db.execute(
            delete(CartItem).where(
                CartItem.user_id == current_user.id,
                CartItem.dish_id == cleaned_dish_id,
            )
        )
        await db.commit()
        return await view_cart(db, current_user)

    if quantity <= 0:
        raise GuardrailError(
            code="INVALID_QUANTITY",
            message="Quantity must be greater than zero (or 0 with mode='set' to remove).",
            status_code=400,
            details={"quantity": quantity, "mode": mode},
        )

    dish = await db.get(Dish, cleaned_dish_id)
    if dish is None:
        raise GuardrailError(
            code="DISH_NOT_FOUND",
            message=f"Dish '{dish_id}' not found.",
            status_code=404,
            details={"dish_id": dish_id},
        )

    restaurant = await db.get(Restaurant, dish.restaurant_id)
    if restaurant is None:
        raise GuardrailError(
            code="RESTAURANT_NOT_FOUND",
            message=f"Restaurant '{dish.restaurant_id}' not found.",
            status_code=404,
        )

    # Hard deterministic guardrails
    check_restaurant_open(restaurant.is_open, restaurant.id, restaurant.name)
    check_diet(current_user.diet, dish.veg_type, dish.jain_friendly)
    check_allergens(current_user.allergens, dish.allergens)

    existing_items = (
        await db.scalars(select(CartItem).where(CartItem.user_id == current_user.id))
    ).all()

    if replace_cart and existing_items:
        # Clear entire cart even if existing items are from the same restaurant (single-call swap).
        await db.execute(delete(CartItem).where(CartItem.user_id == current_user.id))
        await db.flush()
        existing_items = []
    else:
        other_rest_ids = {
            ci.restaurant_id for ci in existing_items if ci.restaurant_id != restaurant.id
        }
        if other_rest_ids:
            raise GuardrailError(
                code="DIFFERENT_RESTAURANT",
                message="Cart contains items from another restaurant. Pass replace_cart=True to switch restaurants.",
                status_code=409,
                details={
                    "current_restaurant_id": next(iter(other_rest_ids)),
                    "new_restaurant_id": restaurant.id,
                },
            )

    matching = next((ci for ci in existing_items if ci.dish_id == dish.id), None)
    now = _utcnow()
    if matching is not None:
        matching.quantity = quantity if mode == "set" else matching.quantity + quantity
        matching.updated_at = now
    else:
        db.add(
            CartItem(
                user_id=current_user.id,
                restaurant_id=restaurant.id,
                dish_id=dish.id,
                quantity=quantity,
                updated_at=now,
            )
        )

    await db.commit()
    return await view_cart(db, current_user)


async def remove_from_cart(db: AsyncSession, current_user: User, dish_id: str) -> dict[str, Any]:
    """Remove a specific dish from the authenticated user's cart."""
    stmt = delete(CartItem).where(
        CartItem.user_id == current_user.id,
        CartItem.dish_id == dish_id.strip(),
    )
    result = await db.execute(stmt)
    if result.rowcount == 0:
        raise GuardrailError(
            code="CART_ITEM_NOT_FOUND",
            message=f"Dish '{dish_id}' is not in your cart.",
            status_code=404,
            details={"dish_id": dish_id},
        )
    await db.commit()
    return await view_cart(db, current_user)


async def clear_cart(db: AsyncSession, current_user: User) -> dict[str, Any]:
    """Clear all items from the authenticated user's cart."""
    await db.execute(delete(CartItem).where(CartItem.user_id == current_user.id))
    await db.commit()
    return await view_cart(db, current_user)


async def preview_order(db: AsyncSession, current_user: User) -> dict[str, Any]:
    """Re-validate cart and create a single-use, TTL-bound OrderConfirmation."""
    rows = await _load_cart_rows(db, current_user.id)
    if not rows:
        raise GuardrailError(
            code="EMPTY_CART",
            message="Your cart is empty.",
            status_code=400,
        )

    restaurant = rows[0][2]
    check_restaurant_open(restaurant.is_open, restaurant.id, restaurant.name)
    for _ci, dish, rest in rows:
        if rest.id != restaurant.id:
            raise GuardrailError(
                code="DIFFERENT_RESTAURANT",
                message="Cart contains items from multiple restaurants.",
                status_code=409,
            )
        check_diet(current_user.diet, dish.veg_type, dish.jain_friendly)
        check_allergens(current_user.allergens, dish.allergens)

    summary = _serialize_cart_from_rows(current_user, rows)
    fingerprint = compute_cart_fingerprint(
        restaurant_id=restaurant.id,
        delivery_address=current_user.address,
        total_amount=summary["total_amount"],
        items=[(dish.id, ci.quantity, dish.price) for ci, dish, _rest in rows],
    )

    now = _utcnow()
    expires_at = now + timedelta(seconds=settings.confirmation_ttl_seconds)

    confirmation = OrderConfirmation(
        user_id=current_user.id,
        restaurant_id=restaurant.id,
        cart_fingerprint=fingerprint,
        total_amount=summary["total_amount"],
        requires_high_value_confirm=summary["requires_high_value_confirm"],
        expires_at=expires_at,
        used=False,
        created_at=now,
    )
    db.add(confirmation)
    await db.commit()
    await db.refresh(confirmation)

    return {
        "confirmation_id": str(confirmation.id),
        "restaurant_id": restaurant.id,
        "restaurant_name": restaurant.name,
        "items": summary["items"],
        "subtotal": summary["subtotal"],
        "delivery_fee": summary["delivery_fee"],
        "total_amount": summary["total_amount"],
        "delivery_address": current_user.address,
        "eta_minutes": summary["eta_minutes"],
        "user_budget": current_user.budget,
        "exceeds_budget": summary["exceeds_budget"],
        "requires_high_value_confirm": summary["requires_high_value_confirm"],
        "cart_fingerprint": fingerprint,
        "expires_at": _as_utc(confirmation.expires_at).isoformat(),
    }


async def place_order(
    db: AsyncSession,
    current_user: User,
    confirmation_id: str,
    high_value_confirmed: bool = False,
) -> dict[str, Any]:
    """Place an order by atomically consuming a valid, matching confirmation."""
    cid = _parse_uuid(
        confirmation_id, "INVALID_OR_EXPIRED_CONFIRMATION", "confirmation_id"
    )
    now = _utcnow()

    confirmation = (
        await db.execute(
            select(OrderConfirmation).where(
                OrderConfirmation.id == cid,
                OrderConfirmation.user_id == current_user.id,
            )
        )
    ).scalar_one_or_none()
    if confirmation is None:
        raise GuardrailError(
            code="INVALID_OR_EXPIRED_CONFIRMATION",
            message="Confirmation ID is invalid or does not belong to this user.",
            status_code=400,
        )

    if confirmation.used or _as_utc(confirmation.expires_at) <= now:
        raise GuardrailError(
            code="INVALID_OR_EXPIRED_CONFIRMATION",
            message="Confirmation ID has already been used or has expired.",
            status_code=400,
        )

    rows = await _load_cart_rows(db, current_user.id)
    if not rows:
        raise GuardrailError(
            code="EMPTY_CART",
            message="Your cart is empty.",
            status_code=400,
        )

    restaurant = rows[0][2]
    check_restaurant_open(restaurant.is_open, restaurant.id, restaurant.name)
    for _ci, dish, rest in rows:
        if rest.id != restaurant.id:
            raise GuardrailError(
                code="CART_CHANGED",
                message="Cart contents changed since preview. Please call preview_order again.",
                status_code=409,
            )
        check_diet(current_user.diet, dish.veg_type, dish.jain_friendly)
        check_allergens(current_user.allergens, dish.allergens)

    summary = _serialize_cart_from_rows(current_user, rows)
    current_fingerprint = compute_cart_fingerprint(
        restaurant_id=restaurant.id,
        delivery_address=current_user.address,
        total_amount=summary["total_amount"],
        items=[(dish.id, ci.quantity, dish.price) for ci, dish, _rest in rows],
    )
    if (
        restaurant.id != confirmation.restaurant_id
        or current_fingerprint != confirmation.cart_fingerprint
    ):
        raise GuardrailError(
            code="CART_CHANGED",
            message="Cart or delivery address changed since preview. Please call preview_order again.",
            status_code=409,
        )

    if confirmation.requires_high_value_confirm and high_value_confirmed is not True:
        raise GuardrailError(
            code="HIGH_VALUE_CONFIRMATION_REQUIRED",
            message=f"Orders over ₹{settings.high_value_threshold} require explicit high_value_confirmed=True.",
            status_code=400,
            details={
                "total_amount": summary["total_amount"],
                "high_value_threshold": settings.high_value_threshold,
            },
        )

    # Atomic single-step consumption so concurrent requests can never create duplicate orders.
    bind = db.get_bind()
    db_now = now.replace(tzinfo=None) if bind is not None and bind.dialect.name == "sqlite" else now
    consume_stmt = (
        update(OrderConfirmation)
        .where(
            OrderConfirmation.id == cid,
            OrderConfirmation.user_id == current_user.id,
            OrderConfirmation.used.is_(False),
            OrderConfirmation.expires_at > db_now,
        )
        .values(used=True)
        .execution_options(synchronize_session=False)
    )
    consume_result = await db.execute(consume_stmt)
    if consume_result.rowcount != 1:
        await db.rollback()
        raise GuardrailError(
            code="INVALID_OR_EXPIRED_CONFIRMATION",
            message="Confirmation ID is invalid, already used, or expired.",
            status_code=400,
        )

    order = Order(
        user_id=current_user.id,
        restaurant_id=restaurant.id,
        items_snapshot=summary["items"],
        total_amount=summary["total_amount"],
        delivery_address=current_user.address,
        eta_minutes=summary["eta_minutes"],
        status="PLACED",
        created_at=now,
        updated_at=now,
    )
    db.add(order)
    await db.execute(delete(CartItem).where(CartItem.user_id == current_user.id))
    await db.commit()
    await db.refresh(order)

    return _serialize_order(order, restaurant_name=restaurant.name, now=now)


async def list_orders(
    db: AsyncSession, current_user: User, now: datetime | None = None
) -> dict[str, Any]:
    """List all orders belonging strictly to the authenticated user."""
    stmt = (
        select(Order, Restaurant.name)
        .join(Restaurant, Order.restaurant_id == Restaurant.id)
        .where(Order.user_id == current_user.id)
        .order_by(Order.created_at.desc())
    )
    rows = (await db.execute(stmt)).all()
    orders = [_serialize_order(order, restaurant_name=rest_name, now=now) for order, rest_name in rows]
    return {"orders": orders, "count": len(orders)}


async def track_order(
    db: AsyncSession,
    current_user: User,
    order_id: str,
    now: datetime | None = None,
) -> dict[str, Any]:
    """Fetch a single order belonging strictly to current_user with its live simulated status."""
    oid = _parse_uuid(order_id, "ORDER_NOT_FOUND", "order_id")
    stmt = (
        select(Order, Restaurant.name)
        .join(Restaurant, Order.restaurant_id == Restaurant.id)
        .where(Order.id == oid, Order.user_id == current_user.id)
    )
    row = (await db.execute(stmt)).first()
    if row is None:
        raise GuardrailError(
            code="ORDER_NOT_FOUND",
            message=f"Order '{order_id}' not found.",
            status_code=404,
            details={"order_id": order_id},
        )
    order, rest_name = row
    return _serialize_order(order, restaurant_name=rest_name, now=now)


async def cancel_order(
    db: AsyncSession,
    current_user: User,
    order_id: str,
    now: datetime | None = None,
) -> dict[str, Any]:
    """Cancel an order belonging strictly to current_user if still PLACED or ACCEPTED."""
    oid = _parse_uuid(order_id, "ORDER_NOT_FOUND", "order_id")
    current_time = _as_utc(now or _utcnow())

    stmt = (
        select(Order, Restaurant.name)
        .join(Restaurant, Order.restaurant_id == Restaurant.id)
        .where(Order.id == oid, Order.user_id == current_user.id)
    )
    row = (await db.execute(stmt)).first()
    if row is None:
        raise GuardrailError(
            code="ORDER_NOT_FOUND",
            message=f"Order '{order_id}' not found.",
            status_code=404,
            details={"order_id": order_id},
        )
    order, rest_name = row
    live_status = compute_order_status(order, now=current_time)

    if live_status not in CANCELLABLE_STATUSES:
        raise GuardrailError(
            code="ORDER_NOT_CANCELLABLE",
            message=f"Order cannot be cancelled while in status '{live_status}'.",
            status_code=409,
            details={"order_id": str(order.id), "status": live_status},
        )

    order.status = "CANCELLED"
    order.updated_at = current_time
    await db.commit()
    await db.refresh(order)

    return _serialize_order(order, restaurant_name=rest_name, now=current_time)
