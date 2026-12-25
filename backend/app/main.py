"""FastAPI application entrypoint for Twiggy Genie."""

import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import select
from starlette.types import ASGIApp, Receive, Scope, Send

from app import db as db_module
from app.auth import auth_router, eval_router, hash_token, profile_router
from app.config import settings
from app.models import User
from app.routers.chat import chat_router
from app.routers.commerce import commerce_router
from app.schemas import HealthResponse
from app.services.guardrails import GuardrailError
from app.services.mcp_server import current_mcp_user_id, mcp

# Build the Streamable HTTP ASGI app before entering lifespan so mcp.session_manager is initialized.
mcp_app = mcp.streamable_http_app()


async def _send_json_401(send: Send, message: str) -> None:
    body = json.dumps({"error": {"code": "UNAUTHORIZED", "message": message}}).encode("utf-8")
    await send(
        {
            "type": "http.response.start",
            "status": 401,
            "headers": [
                (b"content-type", b"application/json"),
                (b"content-length", str(len(body)).encode("ascii")),
                (b"www-authenticate", b"Bearer"),
            ],
        }
    )
    await send({"type": "http.response.body", "body": body})


class MCPAuthMiddleware:
    """Pure ASGI Bearer auth middleware protecting /mcp and propagating user_id via ContextVar."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope.get("path") not in ("/mcp", "/mcp/"):
            await self.app(scope, receive, send)
            return

        if scope.get("method") == "OPTIONS":
            await self.app(scope, receive, send)
            return

        headers = dict(scope.get("headers") or [])
        auth_header = headers.get(b"authorization", b"").decode("latin-1").strip()
        parts = auth_header.split(" ", 1)
        if len(parts) != 2 or parts[0].lower() != "bearer" or not parts[1].strip():
            await _send_json_401(send, "Missing or invalid Authorization bearer token.")
            return

        raw_token = parts[1].strip()
        token_digest = hash_token(raw_token)

        async with db_module.AsyncSessionLocal() as db:
            user_id = await db.scalar(select(User.id).where(User.token_hash == token_digest))

        if user_id is None:
            await _send_json_401(send, "Invalid bearer token.")
            return

        target_scope = scope
        if scope.get("path") == "/mcp/":
            target_scope = dict(scope)
            target_scope["path"] = "/mcp"
            target_scope["raw_path"] = b"/mcp"

        ctx_token = current_mcp_user_id.set(user_id)
        try:
            await self.app(target_scope, receive, send)
        finally:
            current_mcp_user_id.reset(ctx_token)


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    async with mcp.session_manager.run():
        yield


app = FastAPI(title=settings.app_name, lifespan=lifespan)

# Register MCPAuthMiddleware first so CORSMiddleware wraps it and adds CORS headers even on 401.
app.add_middleware(MCPAuthMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(GuardrailError)
async def guardrail_exception_handler(_request: Request, exc: GuardrailError) -> JSONResponse:
    return JSONResponse(status_code=exc.status_code, content=exc.to_dict())


@app.get("/health", response_model=HealthResponse, tags=["health"])
async def health_check() -> HealthResponse:
    return HealthResponse(status="ok")


app.include_router(auth_router)
app.include_router(profile_router)
app.include_router(eval_router)
app.include_router(commerce_router)
app.include_router(chat_router)

# Mount the MCP Streamable HTTP app last so it serves cleanly at /mcp without double-prefixing.
app.mount("/", mcp_app)
