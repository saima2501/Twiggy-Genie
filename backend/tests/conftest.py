"""Pytest fixtures for Phase 1 using an isolated async SQLite database."""

import os
import sys
from collections.abc import AsyncGenerator
from pathlib import Path

import httpx
import pytest
import pytest_asyncio
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

# Ensure `backend/` is importable when invoking `pytest` directly.
BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

# Set a SQLite URL before importing app modules so no PostgreSQL server is required locally.
os.environ.setdefault("DATABASE_URL", "sqlite+aiosqlite:///:memory:")

from app import db as db_module  # noqa: E402
from app.db import Base, build_async_engine, get_db  # noqa: E402
from app.main import app  # noqa: E402


@pytest_asyncio.fixture
async def test_session_factory(
    tmp_path: Path,
) -> AsyncGenerator[async_sessionmaker[AsyncSession], None]:
    db_file = tmp_path / "test_twiggy_genie.db"
    test_engine = build_async_engine(f"sqlite+aiosqlite:///{db_file}")

    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(
        bind=test_engine,
        class_=AsyncSession,
        expire_on_commit=False,
        autoflush=False,
    )

    async def _override_get_db() -> AsyncGenerator[AsyncSession, None]:
        async with session_factory() as session:
            yield session

    previous_session_local = db_module.AsyncSessionLocal
    db_module.AsyncSessionLocal = session_factory
    app.dependency_overrides[get_db] = _override_get_db
    try:
        yield session_factory
    finally:
        app.dependency_overrides.clear()
        db_module.AsyncSessionLocal = previous_session_local
        await test_engine.dispose()


@pytest_asyncio.fixture
async def db_session(
    test_session_factory: async_sessionmaker[AsyncSession],
) -> AsyncGenerator[AsyncSession, None]:
    async with test_session_factory() as session:
        yield session


@pytest_asyncio.fixture
async def client(
    test_session_factory: async_sessionmaker[AsyncSession],
) -> AsyncGenerator[httpx.AsyncClient, None]:
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac


@pytest_asyncio.fixture
async def mcp_lifespan() -> AsyncGenerator[None, None]:
    """Run FastMCP's session manager in a single task so enter/exit share the same cancel scope."""
    import asyncio

    import anyio

    from app.services.mcp_server import mcp

    sm = mcp.session_manager
    if getattr(sm, "_has_started", False):
        sm._has_started = False
        sm._run_lock = anyio.Lock()

    started = asyncio.Event()
    stop = asyncio.Event()

    async def _runner() -> None:
        async with app.router.lifespan_context(app):
            started.set()
            await stop.wait()

    task = asyncio.create_task(_runner())
    await started.wait()
    try:
        yield
    finally:
        stop.set()
        await task
