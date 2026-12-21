"""Authentication, token hashing, profile endpoints, and eval token contract."""

import hashlib
import secrets

import bcrypt
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db
from app.models import User
from app.schemas import (
    CITY_DEFAULT_COORDS,
    AuthResponse,
    EvalTokenRequest,
    EvalTokenResponse,
    LoginRequest,
    ProfileUpdateRequest,
    SignupRequest,
    UserResponse,
)

bearer_scheme = HTTPBearer(auto_error=False)

auth_router = APIRouter(prefix="/api/auth", tags=["auth"])
profile_router = APIRouter(prefix="/api/profile", tags=["profile"])
eval_router = APIRouter(prefix="/api/eval", tags=["eval"])


def generate_raw_token() -> str:
    """Generate a cryptographically secure bearer token."""
    return secrets.token_urlsafe(32)


def hash_token(raw_token: str) -> str:
    """Compute SHA-256 hex digest of a raw bearer token."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def hash_password(password: str) -> str:
    """Hash a plaintext password with bcrypt."""
    encoded = password.encode("utf-8")
    if len(encoded) > 72:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Password exceeds maximum length of 72 bytes.",
        )
    return bcrypt.hashpw(encoded, bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    """Verify a plaintext password against a stored bcrypt hash."""
    encoded = password.encode("utf-8")
    if len(encoded) > 72:
        return False
    return bcrypt.checkpw(encoded, password_hash.encode("utf-8"))


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    """Authenticate a request using Authorization: Bearer <token>."""
    if credentials is None or credentials.scheme.lower() != "bearer" or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid Authorization bearer token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token_digest = hash_token(credentials.credentials)
    result = await db.execute(select(User).where(User.token_hash == token_digest))
    user = result.scalar_one_or_none()
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid bearer token.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


@auth_router.post("/signup", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
async def signup(payload: SignupRequest, db: AsyncSession = Depends(get_db)) -> AuthResponse:
    """Register a new user and return a freshly issued bearer token."""
    default_lat, default_lng = CITY_DEFAULT_COORDS[payload.city]
    lat = payload.lat if payload.lat is not None else default_lat
    lng = payload.lng if payload.lng is not None else default_lng

    raw_token = generate_raw_token()
    user = User(
        email=payload.email,
        password_hash=hash_password(payload.password),
        token_hash=hash_token(raw_token),
        city=payload.city,
        address=payload.address.strip(),
        lat=lat,
        lng=lng,
        diet=payload.diet,
        allergens=payload.allergens,
        budget=payload.budget,
    )
    db.add(user)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A user with this email already exists.",
        ) from exc

    await db.refresh(user)
    return AuthResponse(token=raw_token, user=UserResponse.model_validate(user))


@auth_router.post("/login", response_model=AuthResponse)
async def login(payload: LoginRequest, db: AsyncSession = Depends(get_db)) -> AuthResponse:
    """Verify credentials, rotate bearer token, and return the new token + profile."""
    result = await db.execute(select(User).where(User.email == payload.email))
    user = result.scalar_one_or_none()
    if user is None or not user.password_hash or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    raw_token = generate_raw_token()
    user.token_hash = hash_token(raw_token)
    await db.commit()
    await db.refresh(user)
    return AuthResponse(token=raw_token, user=UserResponse.model_validate(user))


@profile_router.get("", response_model=UserResponse)
async def get_profile(current_user: User = Depends(get_current_user)) -> UserResponse:
    """Return the authenticated user's profile."""
    return UserResponse.model_validate(current_user)


@profile_router.patch("", response_model=UserResponse)
async def update_profile(
    payload: ProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserResponse:
    """Partially update the authenticated user's profile."""
    updates = payload.model_dump(exclude_unset=True)

    if "city" in updates and updates["city"] is not None:
        new_city = updates["city"]
        current_user.city = new_city
        default_lat, default_lng = CITY_DEFAULT_COORDS[new_city]
        if "lat" not in updates or updates["lat"] is None:
            current_user.lat = default_lat
        if "lng" not in updates or updates["lng"] is None:
            current_user.lng = default_lng

    if "address" in updates and updates["address"] is not None:
        current_user.address = updates["address"].strip()
    if "lat" in updates and updates["lat"] is not None:
        current_user.lat = updates["lat"]
    if "lng" in updates and updates["lng"] is not None:
        current_user.lng = updates["lng"]
    if "diet" in updates and updates["diet"] is not None:
        current_user.diet = updates["diet"]
    if "allergens" in updates and updates["allergens"] is not None:
        current_user.allergens = updates["allergens"]
    if "budget" in updates and updates["budget"] is not None:
        current_user.budget = updates["budget"]

    await db.commit()
    await db.refresh(current_user)
    return UserResponse.model_validate(current_user)


@eval_router.post("/token", response_model=EvalTokenResponse, status_code=status.HTTP_201_CREATED)
async def create_eval_token(
    payload: EvalTokenRequest,
    db: AsyncSession = Depends(get_db),
) -> EvalTokenResponse:
    """Create a fresh isolated eval user with default city coordinates and return its bearer token."""
    lat, lng = CITY_DEFAULT_COORDS[payload.city]
    raw_token = generate_raw_token()

    user = User(
        email=None,
        password_hash=None,
        token_hash=hash_token(raw_token),
        city=payload.city,
        address=f"{payload.city} City Center",
        lat=lat,
        lng=lng,
        diet=payload.diet,
        allergens=payload.allergens,
        budget=payload.budget,
    )
    db.add(user)
    await db.commit()
    return EvalTokenResponse(token=raw_token)
