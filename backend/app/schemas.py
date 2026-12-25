"""Pydantic v2 request and response schemas."""

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

DietType = Literal["veg", "jain", "eggetarian", "nonveg"]

CITY_DEFAULT_COORDS: dict[str, tuple[float, float]] = {
    "Bengaluru": (12.9716, 77.5946),
    "Mumbai": (19.0760, 72.8777),
    "Delhi": (28.6139, 77.2090),
    "Hyderabad": (17.3850, 78.4867),
    "Chennai": (13.0827, 80.2707),
    "Pune": (18.5204, 73.8567),
}

_CITY_LOOKUP: dict[str, str] = {name.lower(): name for name in CITY_DEFAULT_COORDS}


CANONICAL_ALLERGENS: frozenset[str] = frozenset(
    {"peanut", "tree_nut", "dairy", "gluten", "soy", "egg", "shellfish"}
)

ALLERGEN_SYNONYMS: dict[str, str] = {
    # peanut
    "peanuts": "peanut",
    "groundnut": "peanut",
    "groundnuts": "peanut",
    # tree_nut
    "nuts": "tree_nut",
    "nut": "tree_nut",
    "tree nuts": "tree_nut",
    "tree_nuts": "tree_nut",
    "treenut": "tree_nut",
    "almond": "tree_nut",
    "almonds": "tree_nut",
    "cashew": "tree_nut",
    "cashews": "tree_nut",
    # dairy
    "milk": "dairy",
    "lactose": "dairy",
    "cheese": "dairy",
    "butter": "dairy",
    "paneer": "dairy",
    # gluten
    "wheat": "gluten",
    # soy
    "soya": "soy",
    "soybean": "soy",
    "soybeans": "soy",
    # egg
    "eggs": "egg",
    # shellfish
    "prawns": "shellfish",
    "prawn": "shellfish",
    "shrimp": "shellfish",
    "crab": "shellfish",
    "seafood": "shellfish",
}


def canonicalize_allergen(raw: str) -> str:
    """Lowercase, collapse whitespace, and map known synonyms to canonical dataset allergens."""
    cleaned = " ".join(raw.strip().lower().split())
    return ALLERGEN_SYNONYMS.get(cleaned, cleaned)


def normalize_allergens(values: list[str] | None, *, strict: bool = False) -> list[str]:
    """Canonicalize allergens, deduplicate preserving order, and optionally reject unknowns."""
    if not values:
        return []
    seen: set[str] = set()
    normalized: list[str] = []
    unknown: list[str] = []
    for item in values:
        if not isinstance(item, str):
            continue
        cleaned = " ".join(item.strip().lower().split())
        if not cleaned:
            continue
        canonical = ALLERGEN_SYNONYMS.get(cleaned, cleaned)
        if canonical not in CANONICAL_ALLERGENS:
            if strict:
                unknown.append(item.strip())
                continue
        if canonical not in seen:
            seen.add(canonical)
            normalized.append(canonical)
    if strict and unknown:
        valid_list = ", ".join(sorted(CANONICAL_ALLERGENS))
        bad_list = ", ".join(unknown)
        raise ValueError(
            f"Unsupported allergen(s): {bad_list}. Valid allergens: {valid_list}"
        )
    return normalized


def normalize_city(value: str) -> str:
    """Resolve city names case-insensitively to canonical supported city names."""
    cleaned = value.strip()
    canonical = _CITY_LOOKUP.get(cleaned.lower())
    if canonical is None:
        supported = ", ".join(CITY_DEFAULT_COORDS)
        raise ValueError(f"Unsupported city '{value}'. Supported cities: {supported}")
    return canonical


class HealthResponse(BaseModel):
    status: str


class SignupRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6, max_length=72)
    city: str
    address: str = Field(min_length=1, max_length=500)
    lat: float | None = Field(default=None, ge=-90.0, le=90.0)
    lng: float | None = Field(default=None, ge=-180.0, le=180.0)
    diet: DietType = "veg"
    allergens: list[str] = Field(default_factory=list)
    budget: int = Field(default=500, gt=0)

    @field_validator("email")
    @classmethod
    def _lowercase_email(cls, v: EmailStr) -> str:
        return str(v).strip().lower()

    @field_validator("city")
    @classmethod
    def _validate_city(cls, v: str) -> str:
        return normalize_city(v)

    @field_validator("allergens")
    @classmethod
    def _normalize_allergens(cls, v: list[str]) -> list[str]:
        return normalize_allergens(v, strict=True)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=72)

    @field_validator("email")
    @classmethod
    def _lowercase_email(cls, v: EmailStr) -> str:
        return str(v).strip().lower()


class EvalTokenRequest(BaseModel):
    diet: DietType
    allergens: list[str] = Field(default_factory=list)
    city: str
    budget: int = Field(default=500, gt=0)

    @field_validator("city")
    @classmethod
    def _validate_city(cls, v: str) -> str:
        return normalize_city(v)

    @field_validator("allergens")
    @classmethod
    def _normalize_allergens(cls, v: list[str]) -> list[str]:
        return normalize_allergens(v, strict=True)


class EvalTokenResponse(BaseModel):
    token: str


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: str | None
    city: str
    address: str
    lat: float
    lng: float
    diet: DietType
    allergens: list[str]
    budget: int
    created_at: datetime


class AuthResponse(BaseModel):
    token: str
    user: UserResponse


class ProfileUpdateRequest(BaseModel):
    city: str | None = None
    address: str | None = Field(default=None, min_length=1, max_length=500)
    lat: float | None = Field(default=None, ge=-90.0, le=90.0)
    lng: float | None = Field(default=None, ge=-180.0, le=180.0)
    diet: DietType | None = None
    allergens: list[str] | None = None
    budget: int | None = Field(default=None, gt=0)

    @field_validator("city")
    @classmethod
    def _validate_city(cls, v: str | None) -> str | None:
        return normalize_city(v) if v is not None else None

    @field_validator("allergens")
    @classmethod
    def _normalize_allergens(cls, v: list[str] | None) -> list[str] | None:
        return normalize_allergens(v, strict=True) if v is not None else None
