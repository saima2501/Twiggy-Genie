"""Phase 1 tests: seeding, idempotency, auth, eval token contract, and user isolation."""

import hashlib

import httpx
import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Dish, Restaurant, User
from app.schemas import CITY_DEFAULT_COORDS
from scripts.seed import seed_database


@pytest.mark.asyncio
async def test_health_check(client: httpx.AsyncClient) -> None:
    resp = await client.get("/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok"}


@pytest.mark.asyncio
async def test_seed_loads_and_is_idempotent(db_session: AsyncSession) -> None:
    r_count_1, d_count_1 = await seed_database(db_session)
    assert r_count_1 == 120
    assert d_count_1 == 3000

    # Re-run seeding to verify idempotency (no errors, no duplicate rows).
    r_count_2, d_count_2 = await seed_database(db_session)
    assert r_count_2 == 120
    assert d_count_2 == 3000

    total_restaurants = await db_session.scalar(select(func.count(Restaurant.id)))
    total_dishes = await db_session.scalar(select(func.count(Dish.id)))
    assert total_restaurants == 120
    assert total_dishes == 3000

    # Verify exact dataset IDs are preserved.
    r001 = await db_session.get(Restaurant, "R001")
    d0001 = await db_session.get(Dish, "D0001")
    assert r001 is not None
    assert d0001 is not None
    assert d0001.restaurant_id == "R001"

    # Verify spice_level 0 exists and allergens are normalized lowercase.
    zero_spice_count = await db_session.scalar(
        select(func.count(Dish.id)).where(Dish.spice_level == 0)
    )
    assert zero_spice_count is not None and zero_spice_count > 0

    all_allergens = (await db_session.scalars(select(Dish.allergens))).all()
    for allergen_list in all_allergens:
        for allergen in allergen_list:
            assert allergen == allergen.strip().lower()


@pytest.mark.asyncio
async def test_eval_token_hashes_token_and_authenticates_profile(
    client: httpx.AsyncClient, db_session: AsyncSession
) -> None:
    payload = {
        "diet": "jain",
        "allergens": ["Peanut", " DAIRY ", "peanut"],
        "city": "Bengaluru",
        "budget": 650,
    }
    resp = await client.post("/api/eval/token", json=payload)
    assert resp.status_code == 201
    raw_token = resp.json()["token"]
    assert isinstance(raw_token, str) and len(raw_token) >= 32

    expected_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()

    # Raw token must NEVER be stored in the DB.
    users = (await db_session.scalars(select(User))).all()
    assert len(users) == 1
    stored_user = users[0]
    assert stored_user.token_hash == expected_hash
    assert stored_user.token_hash != raw_token
    assert stored_user.email is None

    # Returned bearer token authenticates GET /api/profile with exact profile.
    profile_resp = await client.get(
        "/api/profile",
        headers={"Authorization": f"Bearer {raw_token}"},
    )
    assert profile_resp.status_code == 200
    profile = profile_resp.json()
    assert profile["diet"] == "jain"
    assert profile["allergens"] == ["peanut", "dairy"]
    assert profile["city"] == "Bengaluru"
    assert profile["budget"] == 650
    assert (profile["lat"], profile["lng"]) == CITY_DEFAULT_COORDS["Bengaluru"]
    assert "token_hash" not in profile
    assert "password_hash" not in profile


@pytest.mark.asyncio
async def test_eval_token_applies_defaults_when_optional_fields_omitted(
    client: httpx.AsyncClient,
) -> None:
    resp = await client.post("/api/eval/token", json={"diet": "veg", "city": "Pune"})
    assert resp.status_code == 201
    token = resp.json()["token"]

    profile_resp = await client.get(
        "/api/profile",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert profile_resp.status_code == 200
    profile = profile_resp.json()
    assert profile["diet"] == "veg"
    assert profile["city"] == "Pune"
    assert profile["allergens"] == []
    assert profile["budget"] == 500
    assert (profile["lat"], profile["lng"]) == CITY_DEFAULT_COORDS["Pune"]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "headers",
    [
        {},
        {"Authorization": "Bearer not-a-real-token"},
        {"Authorization": "Basic abcdef"},
        {"Authorization": "Bearer "},
    ],
)
async def test_missing_or_invalid_bearer_token_returns_401(
    client: httpx.AsyncClient, headers: dict[str, str]
) -> None:
    resp = await client.get("/api/profile", headers=headers)
    assert resp.status_code == 401


@pytest.mark.asyncio
async def test_eval_users_are_completely_isolated(
    client: httpx.AsyncClient, db_session: AsyncSession
) -> None:
    resp_a = await client.post(
        "/api/eval/token",
        json={"diet": "veg", "allergens": ["peanut"], "city": "Mumbai", "budget": 400},
    )
    resp_b = await client.post(
        "/api/eval/token",
        json={"diet": "nonveg", "allergens": ["shellfish"], "city": "Delhi", "budget": 900},
    )
    assert resp_a.status_code == 201
    assert resp_b.status_code == 201

    token_a = resp_a.json()["token"]
    token_b = resp_b.json()["token"]
    assert token_a != token_b

    headers_a = {"Authorization": f"Bearer {token_a}"}
    headers_b = {"Authorization": f"Bearer {token_b}"}

    profile_a = (await client.get("/api/profile", headers=headers_a)).json()
    profile_b = (await client.get("/api/profile", headers=headers_b)).json()
    assert profile_a["id"] != profile_b["id"]

    # Mutate User A and confirm User B is untouched.
    patch_a = await client.patch(
        "/api/profile",
        headers=headers_a,
        json={"diet": "eggetarian", "city": "Hyderabad", "budget": 1200, "allergens": ["Soy"]},
    )
    assert patch_a.status_code == 200
    updated_a = patch_a.json()
    assert updated_a["diet"] == "eggetarian"
    assert updated_a["city"] == "Hyderabad"
    assert (updated_a["lat"], updated_a["lng"]) == CITY_DEFAULT_COORDS["Hyderabad"]
    assert updated_a["budget"] == 1200
    assert updated_a["allergens"] == ["soy"]

    refetched_b = (await client.get("/api/profile", headers=headers_b)).json()
    assert refetched_b == profile_b

    user_count = await db_session.scalar(select(func.count(User.id)))
    assert user_count == 2


@pytest.mark.asyncio
async def test_signup_and_login_flow_rotates_token(
    client: httpx.AsyncClient, db_session: AsyncSession
) -> None:
    signup_payload = {
        "email": "Alice@Example.com",
        "password": "strongpassword123",
        "city": "Chennai",
        "address": "12 Anna Salai, Chennai",
        "diet": "veg",
        "allergens": ["Gluten"],
        "budget": 700,
    }
    signup_resp = await client.post("/api/auth/signup", json=signup_payload)
    assert signup_resp.status_code == 201
    signup_data = signup_resp.json()
    first_token = signup_data["token"]
    assert signup_data["user"]["email"] == "alice@example.com"
    assert signup_data["user"]["allergens"] == ["gluten"]
    assert (signup_data["user"]["lat"], signup_data["user"]["lng"]) == CITY_DEFAULT_COORDS["Chennai"]

    # Password is stored hashed, not plaintext.
    db_user = await db_session.scalar(select(User).where(User.email == "alice@example.com"))
    assert db_user is not None
    assert db_user.password_hash != "strongpassword123"
    assert db_user.token_hash == hashlib.sha256(first_token.encode("utf-8")).hexdigest()

    # Duplicate email returns 409.
    dup_resp = await client.post("/api/auth/signup", json=signup_payload)
    assert dup_resp.status_code == 409

    # Wrong password returns 401.
    bad_login = await client.post(
        "/api/auth/login",
        json={"email": "alice@example.com", "password": "wrongpassword"},
    )
    assert bad_login.status_code == 401

    # Valid login issues a new token and invalidates the old one.
    login_resp = await client.post(
        "/api/auth/login",
        json={"email": "ALICE@example.com", "password": "strongpassword123"},
    )
    assert login_resp.status_code == 200
    second_token = login_resp.json()["token"]
    assert second_token != first_token

    old_profile = await client.get(
        "/api/profile", headers={"Authorization": f"Bearer {first_token}"}
    )
    assert old_profile.status_code == 401

    new_profile = await client.get(
        "/api/profile", headers={"Authorization": f"Bearer {second_token}"}
    )
    assert new_profile.status_code == 200
    assert new_profile.json()["email"] == "alice@example.com"
