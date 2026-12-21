"""Streamable HTTP MCP server exposing Twiggy Genie's 8 commerce tools via FastMCP."""

from contextvars import ContextVar
from typing import Any
from uuid import UUID

from mcp.server.fastmcp import FastMCP
from mcp.server.transport_security import TransportSecuritySettings
from sqlalchemy.ext.asyncio import AsyncSession

from app import db as db_module
from app.models import User
from app.services import commerce
from app.services.guardrails import GuardrailError

current_mcp_user_id: ContextVar[UUID | None] = ContextVar("current_mcp_user_id", default=None)

mcp = FastMCP(
    "Twiggy Genie",
    stateless_http=True,
    json_response=True,
    transport_security=TransportSecuritySettings(enable_dns_rebinding_protection=False),
)


async def _load_current_user(db: AsyncSession) -> User:
    user_id = current_mcp_user_id.get()
    if user_id is None:
        raise GuardrailError(
            code="UNAUTHORIZED",
            message="Missing authenticated MCP user context.",
            status_code=401,
        )
    user = await db.get(User, user_id)
    if user is None:
        raise GuardrailError(
            code="UNAUTHORIZED",
            message="Authenticated user no longer exists.",
            status_code=401,
        )
    return user


def _ok(data: dict[str, Any]) -> dict[str, Any]:
    return {"ok": True, **data}


def _err(exc: GuardrailError) -> dict[str, Any]:
    return {"ok": False, **exc.to_dict()}


@mcp.tool()
async def search_restaurants(
    city: str | None = None,
    cuisine: str | None = None,
    query: str | None = None,
    min_rating: float | None = None,
    max_eta: int | None = None,
    only_open: bool = True,
    limit: int = 10,
) -> dict[str, Any]:
    """Search restaurants matching city, cuisine, dish/name query, rating, and ETA filters."""
    async with db_module.AsyncSessionLocal() as db:
        try:
            user = await _load_current_user(db)
            data = await commerce.search_restaurants(
                db,
                user,
                city=city,
                cuisine=cuisine,
                query=query,
                min_rating=min_rating,
                max_eta=max_eta,
                only_open=only_open,
                limit=limit,
            )
            return _ok(data)
        except GuardrailError as exc:
            return _err(exc)


@mcp.tool()
async def get_menu(
    restaurant_id: str,
    query: str | None = None,
    max_price: int | None = None,
    min_spice: int | None = None,
    max_spice: int | None = None,
    only_safe: bool = False,
) -> dict[str, Any]:
    """Get a restaurant's menu with optional dish name, price, spice level, and safety filters."""
    async with db_module.AsyncSessionLocal() as db:
        try:
            user = await _load_current_user(db)
            data = await commerce.get_menu(
                db,
                user,
                restaurant_id=restaurant_id,
                query=query,
                max_price=max_price,
                min_spice=min_spice,
                max_spice=max_spice,
                only_safe=only_safe,
            )
            return _ok(data)
        except GuardrailError as exc:
            return _err(exc)


@mcp.tool()
async def add_to_cart(
    dish_id: str,
    quantity: int = 1,
    replace_cart: bool = False,
) -> dict[str, Any]:
    """Add a dish to the cart after deterministic open-restaurant, diet, and allergen checks."""
    async with db_module.AsyncSessionLocal() as db:
        try:
            user = await _load_current_user(db)
            data = await commerce.add_to_cart(
                db,
                user,
                dish_id=dish_id,
                quantity=quantity,
                replace_cart=replace_cart,
            )
            return _ok(data)
        except GuardrailError as exc:
            return _err(exc)


@mcp.tool()
async def view_cart() -> dict[str, Any]:
    """View the current user's cart, totals, delivery fee, ETA, and budget flags."""
    async with db_module.AsyncSessionLocal() as db:
        try:
            user = await _load_current_user(db)
            data = await commerce.view_cart(db, user)
            return _ok(data)
        except GuardrailError as exc:
            return _err(exc)


@mcp.tool()
async def preview_order() -> dict[str, Any]:
    """Validate the cart and generate a single-use confirmation_id required before placing an order."""
    async with db_module.AsyncSessionLocal() as db:
        try:
            user = await _load_current_user(db)
            data = await commerce.preview_order(db, user)
            return _ok(data)
        except GuardrailError as exc:
            return _err(exc)


@mcp.tool()
async def place_order(
    confirmation_id: str,
    high_value_confirmed: bool = False,
) -> dict[str, Any]:
    """Place an order by atomically consuming a valid confirmation_id from preview_order."""
    async with db_module.AsyncSessionLocal() as db:
        try:
            user = await _load_current_user(db)
            data = await commerce.place_order(
                db,
                user,
                confirmation_id=confirmation_id,
                high_value_confirmed=high_value_confirmed,
            )
            return _ok(data)
        except GuardrailError as exc:
            return _err(exc)


@mcp.tool()
async def track_order(order_id: str) -> dict[str, Any]:
    """Track live order status and details for an order belonging to the current user."""
    async with db_module.AsyncSessionLocal() as db:
        try:
            user = await _load_current_user(db)
            data = await commerce.track_order(db, user, order_id=order_id)
            return _ok(data)
        except GuardrailError as exc:
            return _err(exc)


@mcp.tool()
async def cancel_order(order_id: str) -> dict[str, Any]:
    """Cancel an order belonging to the current user if it is still PLACED or ACCEPTED."""
    async with db_module.AsyncSessionLocal() as db:
        try:
            user = await _load_current_user(db)
            data = await commerce.cancel_order(db, user, order_id=order_id)
            return _ok(data)
        except GuardrailError as exc:
            return _err(exc)
