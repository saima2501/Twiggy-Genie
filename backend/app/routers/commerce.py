"""Thin authenticated REST endpoints wrapping services/commerce.py."""

import asyncio
import json
from collections.abc import AsyncGenerator
from typing import Any, Literal

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app import db as db_module
from app.auth import get_current_user
from app.db import get_db
from app.models import User
from app.services import commerce

commerce_router = APIRouter(prefix="/api", tags=["commerce"])


class AddCartItemRequest(BaseModel):
    dish_id: str = Field(min_length=1)
    quantity: int = Field(default=1, ge=0)
    replace_cart: bool = False
    mode: Literal["add", "set"] = "add"


class PlaceOrderRequest(BaseModel):
    confirmation_id: str = Field(min_length=1)
    high_value_confirmed: bool = False


@commerce_router.get("/restaurants")
async def search_restaurants(
    city: str | None = Query(default=None),
    cuisine: str | None = Query(default=None),
    query: str | None = Query(default=None),
    min_rating: float | None = Query(default=None, ge=0.0, le=5.0),
    max_eta: int | None = Query(default=None, gt=0),
    veg_only: bool = Query(default=False),
    max_price: int | None = Query(default=None, gt=0),
    only_open: bool = Query(default=True),
    limit: int = Query(default=10, ge=1, le=50),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    return await commerce.search_restaurants(
        db,
        current_user,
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


@commerce_router.get("/restaurants/{restaurant_id}/menu")
async def get_restaurant_menu(
    restaurant_id: str,
    query: str | None = Query(default=None),
    max_price: int | None = Query(default=None, gt=0),
    min_spice: int | None = Query(default=None, ge=0, le=5),
    max_spice: int | None = Query(default=None, ge=0, le=5),
    only_safe: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    return await commerce.get_menu(
        db,
        current_user,
        restaurant_id=restaurant_id,
        query=query,
        max_price=max_price,
        min_spice=min_spice,
        max_spice=max_spice,
        only_safe=only_safe,
    )


@commerce_router.get("/cart")
async def get_cart(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    return await commerce.view_cart(db, current_user)


@commerce_router.post("/cart/items")
async def add_cart_item(
    payload: AddCartItemRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    return await commerce.add_to_cart(
        db,
        current_user,
        dish_id=payload.dish_id,
        quantity=payload.quantity,
        replace_cart=payload.replace_cart,
        mode=payload.mode,
    )


@commerce_router.delete("/cart/items/{dish_id}")
async def delete_cart_item(
    dish_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    return await commerce.remove_from_cart(db, current_user, dish_id=dish_id)


@commerce_router.delete("/cart")
async def clear_user_cart(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    return await commerce.clear_cart(db, current_user)


@commerce_router.post("/orders/preview")
async def preview_user_order(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    return await commerce.preview_order(db, current_user)


@commerce_router.post("/orders", status_code=201)
async def create_order(
    payload: PlaceOrderRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    return await commerce.place_order(
        db,
        current_user,
        confirmation_id=payload.confirmation_id,
        high_value_confirmed=payload.high_value_confirmed,
    )


@commerce_router.get("/orders")
async def list_user_orders(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    return await commerce.list_orders(db, current_user)


@commerce_router.get("/orders/{order_id}")
async def get_order(
    order_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    return await commerce.track_order(db, current_user, order_id=order_id)


@commerce_router.post("/orders/{order_id}/cancel")
async def cancel_user_order(
    order_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    return await commerce.cancel_order(db, current_user, order_id=order_id)


@commerce_router.get("/orders/{order_id}/stream")
async def stream_order_status(
    order_id: str,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> StreamingResponse:
    """Server-Sent Events stream pushing live order status until DELIVERED or CANCELLED."""
    # Validate ownership & existence before starting the SSE stream.
    initial_order = await commerce.track_order(db, current_user, order_id=order_id)

    async def event_generator() -> AsyncGenerator[str, None]:
        last_status: str | None = None
        current_payload = initial_order
        while True:
            if await request.is_disconnected():
                break

            status_value = current_payload["status"]
            if status_value != last_status:
                yield f"event: status\ndata: {json.dumps(current_payload)}\n\n"
                last_status = status_value

            if status_value in commerce.TERMINAL_STATUSES:
                break

            await asyncio.sleep(1.0)
            async with db_module.AsyncSessionLocal() as poll_db:
                fresh_user = await poll_db.get(User, current_user.id)
                if fresh_user is None:
                    break
                current_payload = await commerce.track_order(poll_db, fresh_user, order_id=order_id)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
