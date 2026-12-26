"""Streamable HTTP MCP server exposing Twiggy Genie's 8 commerce tools via FastMCP."""

from contextvars import ContextVar
from typing import Any, Literal
from uuid import UUID

from mcp.server.fastmcp import FastMCP
from mcp.server.transport_security import TransportSecuritySettings
from pydantic import BaseModel, Field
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


# ---------------------------------------------------------------------------
# Typed Pydantic v2 Output Schemas (exposed as outputSchema in tools/list)
# ---------------------------------------------------------------------------

class ErrorDetailOutput(BaseModel):
    code: str
    message: str
    details: dict[str, Any] = Field(default_factory=dict)


class EtaRangeOutput(BaseModel):
    min: int
    max: int


class RestaurantSummaryOutput(BaseModel):
    id: str
    name: str
    city: str
    cuisine: str
    rating: float
    price_band: int
    open_hours: str
    is_open: bool
    eta_range_minutes: EtaRangeOutput | None = None


class DishSummaryOutput(BaseModel):
    id: str
    restaurant_id: str
    name: str
    veg_type: str
    jain_friendly: bool
    spice_level: int
    allergens: list[str] = Field(default_factory=list)
    price: int
    prep_minutes: int
    rating: float
    eta_minutes: int | None = None
    is_safe: bool | None = None
    safety_issues: list[str] = Field(default_factory=list)


class CartItemOutput(BaseModel):
    dish_id: str
    name: str
    veg_type: str
    jain_friendly: bool
    allergens: list[str] = Field(default_factory=list)
    unit_price: int
    quantity: int
    line_total: int
    prep_minutes: int


class SearchRestaurantsOutput(BaseModel):
    ok: bool
    error: ErrorDetailOutput | None = None
    restaurants: list[RestaurantSummaryOutput] = Field(default_factory=list)
    count: int = 0
    city: str | None = None


class GetMenuOutput(BaseModel):
    ok: bool
    error: ErrorDetailOutput | None = None
    restaurant: RestaurantSummaryOutput | None = None
    dishes: list[DishSummaryOutput] = Field(default_factory=list)
    count: int = 0


class CartOutput(BaseModel):
    ok: bool
    error: ErrorDetailOutput | None = None
    restaurant_id: str | None = None
    restaurant_name: str | None = None
    items: list[CartItemOutput] = Field(default_factory=list)
    subtotal: int = 0
    delivery_fee: int = 0
    total_amount: int = 0
    eta_minutes: int = 0
    user_budget: int = 0
    exceeds_budget: bool = False
    requires_high_value_confirm: bool = False


class PreviewOrderOutput(BaseModel):
    ok: bool
    error: ErrorDetailOutput | None = None
    confirmation_id: str | None = None
    restaurant_id: str | None = None
    restaurant_name: str | None = None
    items: list[CartItemOutput] = Field(default_factory=list)
    subtotal: int = 0
    delivery_fee: int = 0
    total_amount: int = 0
    delivery_address: str | None = None
    eta_minutes: int = 0
    user_budget: int = 0
    exceeds_budget: bool = False
    requires_high_value_confirm: bool = False
    cart_fingerprint: str | None = None
    expires_at: str | None = None


class _OrderBaseOutput(BaseModel):
    ok: bool
    error: ErrorDetailOutput | None = None
    order_id: str | None = None
    id: str | None = None
    restaurant_id: str | None = None
    restaurant_name: str | None = None
    items: list[CartItemOutput] = Field(default_factory=list)
    total_amount: int = 0
    delivery_address: str | None = None
    eta_minutes: int = 0
    status: str | None = None
    cancellable: bool = False
    created_at: str | None = None
    updated_at: str | None = None


class PlaceOrderOutput(_OrderBaseOutput):
    pass


class TrackOrderOutput(_OrderBaseOutput):
    pass


class CancelOrderOutput(_OrderBaseOutput):
    pass


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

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


# ---------------------------------------------------------------------------
# 8 MCP Tools
# ---------------------------------------------------------------------------

@mcp.tool()
async def search_restaurants(
    city: str | None = None,
    cuisine: str | None = None,
    query: str | None = None,
    min_rating: float | None = None,
    max_eta: int | None = None,
    veg_only: bool = False,
    max_price: int | None = None,
    only_open: bool = True,
    limit: int = 10,
) -> SearchRestaurantsOutput:
    """Search restaurants matching city, cuisine, query, rating, ETA, veg_only (actual dish diet + profile), and max_price (dish-level affordability) filters."""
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
                veg_only=veg_only,
                max_price=max_price,
                only_open=only_open,
                limit=limit,
            )
            return SearchRestaurantsOutput(ok=True, **data)
        except GuardrailError as exc:
            return SearchRestaurantsOutput(ok=False, error=ErrorDetailOutput(**exc.to_dict()["error"]))


@mcp.tool()
async def get_menu(
    restaurant_id: str,
    query: str | None = None,
    max_price: int | None = None,
    min_spice: int | None = None,
    max_spice: int | None = None,
    only_safe: bool = False,
) -> GetMenuOutput:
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
            return GetMenuOutput(ok=True, **data)
        except GuardrailError as exc:
            return GetMenuOutput(ok=False, error=ErrorDetailOutput(**exc.to_dict()["error"]))


@mcp.tool()
async def add_to_cart(
    dish_id: str,
    quantity: int = 1,
    replace_cart: bool = False,
    mode: Literal["add", "set"] = "add",
) -> CartOutput:
    """Add, set quantity, swap (replace_cart=True), or remove (mode='set', quantity=0) a dish in the cart."""
    async with db_module.AsyncSessionLocal() as db:
        try:
            user = await _load_current_user(db)
            data = await commerce.add_to_cart(
                db,
                user,
                dish_id=dish_id,
                quantity=quantity,
                replace_cart=replace_cart,
                mode=mode,
            )
            return CartOutput(ok=True, **data)
        except GuardrailError as exc:
            return CartOutput(ok=False, error=ErrorDetailOutput(**exc.to_dict()["error"]))


@mcp.tool()
async def view_cart() -> CartOutput:
    """View the current user's cart, totals, delivery fee, ETA, and budget flags."""
    async with db_module.AsyncSessionLocal() as db:
        try:
            user = await _load_current_user(db)
            data = await commerce.view_cart(db, user)
            return CartOutput(ok=True, **data)
        except GuardrailError as exc:
            return CartOutput(ok=False, error=ErrorDetailOutput(**exc.to_dict()["error"]))


@mcp.tool()
async def preview_order() -> PreviewOrderOutput:
    """Validate the cart and generate a single-use confirmation_id required before placing an order."""
    async with db_module.AsyncSessionLocal() as db:
        try:
            user = await _load_current_user(db)
            data = await commerce.preview_order(db, user)
            return PreviewOrderOutput(ok=True, **data)
        except GuardrailError as exc:
            return PreviewOrderOutput(ok=False, error=ErrorDetailOutput(**exc.to_dict()["error"]))


@mcp.tool()
async def place_order(
    confirmation_id: str,
    high_value_confirmed: bool = False,
) -> PlaceOrderOutput:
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
            return PlaceOrderOutput(ok=True, **data)
        except GuardrailError as exc:
            return PlaceOrderOutput(ok=False, error=ErrorDetailOutput(**exc.to_dict()["error"]))


@mcp.tool()
async def track_order(order_id: str) -> TrackOrderOutput:
    """Track live order status and details for an order belonging to the current user."""
    async with db_module.AsyncSessionLocal() as db:
        try:
            user = await _load_current_user(db)
            data = await commerce.track_order(db, user, order_id=order_id)
            return TrackOrderOutput(ok=True, **data)
        except GuardrailError as exc:
            return TrackOrderOutput(ok=False, error=ErrorDetailOutput(**exc.to_dict()["error"]))


@mcp.tool()
async def cancel_order(order_id: str) -> CancelOrderOutput:
    """Cancel an order belonging to the current user if it is still PLACED or ACCEPTED."""
    async with db_module.AsyncSessionLocal() as db:
        try:
            user = await _load_current_user(db)
            data = await commerce.cancel_order(db, user, order_id=order_id)
            return CancelOrderOutput(ok=True, **data)
        except GuardrailError as exc:
            return CancelOrderOutput(ok=False, error=ErrorDetailOutput(**exc.to_dict()["error"]))
