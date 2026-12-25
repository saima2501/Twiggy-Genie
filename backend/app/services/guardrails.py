"""Deterministic safety guardrails, fingerprinting, and safe response serialization."""

import hashlib
import json
from typing import Any

from app.schemas import (
    ALLERGEN_SYNONYMS,
    CANONICAL_ALLERGENS,
    canonicalize_allergen,
    normalize_allergens,
)

__all__ = [
    "ALLERGEN_SYNONYMS",
    "CANONICAL_ALLERGENS",
    "GuardrailError",
    "canonicalize_allergen",
    "check_allergens",
    "check_diet",
    "check_restaurant_open",
    "compute_cart_fingerprint",
    "evaluate_dish_safety",
    "serialize_dish_safe",
    "serialize_restaurant_safe",
]


class GuardrailError(Exception):
    """Structured error raised when a deterministic commerce or safety guardrail rejects an action."""

    def __init__(
        self,
        code: str,
        message: str,
        status_code: int = 400,
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code
        self.details = details or {}

    def to_dict(self) -> dict[str, Any]:
        return {
            "error": {
                "code": self.code,
                "message": self.message,
                "details": self.details,
            }
        }


def check_diet(user_diet: str, dish_veg_type: str, dish_jain_friendly: bool) -> None:
    """Enforce deterministic dietary compatibility rules."""
    diet = (user_diet or "").strip().lower()
    veg_type = (dish_veg_type or "").strip().lower()

    if diet == "jain":
        if not (dish_jain_friendly is True and veg_type == "veg"):
            raise GuardrailError(
                code="DIET_VIOLATION",
                message=f"Dish (veg_type='{veg_type}', jain_friendly={bool(dish_jain_friendly)}) is not compatible with a Jain diet.",
                status_code=400,
                details={
                    "user_diet": diet,
                    "dish_veg_type": veg_type,
                    "dish_jain_friendly": bool(dish_jain_friendly),
                },
            )
    elif diet == "veg":
        if veg_type != "veg":
            raise GuardrailError(
                code="DIET_VIOLATION",
                message=f"Dish (veg_type='{veg_type}') is not compatible with a vegetarian diet.",
                status_code=400,
                details={"user_diet": diet, "dish_veg_type": veg_type},
            )
    elif diet == "eggetarian":
        if veg_type not in ("veg", "egg"):
            raise GuardrailError(
                code="DIET_VIOLATION",
                message=f"Dish (veg_type='{veg_type}') is not compatible with an eggetarian diet.",
                status_code=400,
                details={"user_diet": diet, "dish_veg_type": veg_type},
            )
    elif diet == "nonveg":
        return
    else:
        raise GuardrailError(
            code="DIET_VIOLATION",
            message=f"Unsupported user diet '{user_diet}'.",
            status_code=400,
            details={"user_diet": user_diet},
        )


def check_allergens(user_allergens: list[str] | None, dish_allergens: list[str] | None) -> None:
    """Enforce deterministic allergen firewall on normalized lowercase sets."""
    user_set = set(normalize_allergens(user_allergens))
    dish_set = set(normalize_allergens(dish_allergens))
    offending = sorted(user_set.intersection(dish_set))
    if offending:
        joined = ", ".join(offending)
        raise GuardrailError(
            code="ALLERGEN_VIOLATION",
            message=f"Dish contains restricted allergen(s): {joined}.",
            status_code=400,
            details={"allergens": offending},
        )


def check_restaurant_open(
    is_open: bool, restaurant_id: str, restaurant_name: str | None = None
) -> None:
    """Block ordering actions against closed restaurants."""
    if not is_open:
        label = f"{restaurant_name} ({restaurant_id})" if restaurant_name else restaurant_id
        raise GuardrailError(
            code="RESTAURANT_CLOSED",
            message=f"Restaurant {label} is currently closed and cannot accept orders.",
            status_code=400,
            details={"restaurant_id": restaurant_id},
        )


def evaluate_dish_safety(
    user_diet: str,
    user_allergens: list[str] | None,
    dish_veg_type: str,
    dish_jain_friendly: bool,
    dish_allergens: list[str] | None,
) -> list[str]:
    """Return a list of structured guardrail violation codes for a dish (empty if safe)."""
    violations: list[str] = []
    try:
        check_diet(user_diet, dish_veg_type, dish_jain_friendly)
    except GuardrailError as exc:
        violations.append(exc.code)
    try:
        check_allergens(user_allergens, dish_allergens)
    except GuardrailError as exc:
        violations.append(exc.code)
    return violations


def compute_cart_fingerprint(
    restaurant_id: str,
    delivery_address: str,
    total_amount: int,
    items: list[tuple[str, int, int]],
) -> str:
    """Compute a deterministic SHA-256 fingerprint over restaurant, address, total, and sorted items."""
    canonical_payload = {
        "restaurant_id": restaurant_id,
        "delivery_address": delivery_address,
        "total_amount": int(total_amount),
        "items": sorted([[str(dish_id), int(qty), int(unit_price)] for dish_id, qty, unit_price in items]),
    }
    serialized = json.dumps(canonical_payload, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(serialized.encode("utf-8")).hexdigest()


def serialize_restaurant_safe(
    restaurant: Any,
    eta_range_minutes: dict[str, int] | None = None,
) -> dict[str, Any]:
    """Serialize a Restaurant using a strict allowlist — NEVER includes description."""
    data: dict[str, Any] = {
        "id": restaurant.id,
        "name": restaurant.name,
        "city": restaurant.city,
        "cuisine": restaurant.cuisine,
        "rating": restaurant.rating,
        "price_band": restaurant.price_band,
        "open_hours": restaurant.open_hours,
        "is_open": restaurant.is_open,
    }
    if eta_range_minutes is not None:
        data["eta_range_minutes"] = eta_range_minutes
    return data


def serialize_dish_safe(
    dish: Any,
    eta_minutes: int | None = None,
    is_safe: bool | None = None,
    safety_issues: list[str] | None = None,
) -> dict[str, Any]:
    """Serialize a Dish with structured fields only."""
    data: dict[str, Any] = {
        "id": dish.id,
        "restaurant_id": dish.restaurant_id,
        "name": dish.name,
        "veg_type": dish.veg_type,
        "jain_friendly": dish.jain_friendly,
        "spice_level": dish.spice_level,
        "allergens": list(dish.allergens or []),
        "price": dish.price,
        "prep_minutes": dish.prep_minutes,
        "rating": dish.rating,
    }
    if eta_minutes is not None:
        data["eta_minutes"] = eta_minutes
    if is_safe is not None:
        data["is_safe"] = is_safe
    if safety_issues is not None:
        data["safety_issues"] = safety_issues
    return data
