"""Idempotent dataset seeder for Twiggy Genie restaurants and dishes."""

import asyncio
import json
from pathlib import Path

from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.db import AsyncSessionLocal, init_db
from app.models import Dish, Restaurant
from app.schemas import normalize_allergens


def _load_json(path: Path) -> list[dict]:
    with path.open("r", encoding="utf-8") as fh:
        data = json.load(fh)
    if not isinstance(data, list):
        raise ValueError(f"Expected JSON array in {path}")
    return data


def _prepare_restaurants(raw_restaurants: list[dict]) -> list[dict]:
    return [
        {
            "id": str(item["id"]),
            "name": str(item["name"]),
            "city": str(item["city"]),
            "cuisine": str(item["cuisine"]),
            "description": str(item["description"]),
            "lat": float(item["lat"]),
            "lng": float(item["lng"]),
            "rating": float(item["rating"]),
            "open_hours": str(item["open_hours"]),
            "is_open": bool(item["is_open"]),
            "price_band": int(item["price_band"]),
        }
        for item in raw_restaurants
    ]


def _prepare_dishes(raw_dishes: list[dict]) -> list[dict]:
    return [
        {
            "id": str(item["id"]),
            "restaurant_id": str(item["restaurant_id"]),
            "name": str(item["name"]),
            "veg_type": str(item["veg_type"]),
            "jain_friendly": bool(item["jain_friendly"]),
            "spice_level": int(item["spice_level"]),
            "allergens": normalize_allergens(item.get("allergens")),
            "price": int(item["price"]),
            "prep_minutes": int(item["prep_minutes"]),
            "rating": float(item["rating"]),
        }
        for item in raw_dishes
    ]


async def _upsert_rows(session: AsyncSession, model, rows: list[dict], batch_size: int = 500) -> None:
    """Upsert rows by primary key using dialect-native ON CONFLICT DO UPDATE when supported."""
    if not rows:
        return

    bind = session.get_bind()
    dialect_name = bind.dialect.name if bind is not None else ""

    if dialect_name in {"postgresql", "sqlite"}:
        insert_fn = pg_insert if dialect_name == "postgresql" else sqlite_insert
        update_cols = [col for col in rows[0] if col != "id"]
        for start in range(0, len(rows), batch_size):
            batch = rows[start : start + batch_size]
            stmt = insert_fn(model).values(batch)
            stmt = stmt.on_conflict_do_update(
                index_elements=["id"],
                set_={col: getattr(stmt.excluded, col) for col in update_cols},
            )
            await session.execute(stmt)
    else:
        for row in rows:
            await session.merge(model(**row))


async def seed_database(session: AsyncSession, data_dir: Path | None = None) -> tuple[int, int]:
    """Seed restaurants and dishes idempotently; returns (restaurants_count, dishes_count)."""
    target_dir = data_dir or settings.data_dir
    restaurants = _prepare_restaurants(_load_json(target_dir / "restaurants.json"))
    dishes = _prepare_dishes(_load_json(target_dir / "dishes.json"))

    await _upsert_rows(session, Restaurant, restaurants)
    await _upsert_rows(session, Dish, dishes)
    await session.commit()

    return len(restaurants), len(dishes)


async def main() -> None:
    await init_db()
    async with AsyncSessionLocal() as session:
        restaurant_count, dish_count = await seed_database(session)
    print(f"Seeded {restaurant_count} restaurants and {dish_count} dishes.")


if __name__ == "__main__":
    asyncio.run(main())
