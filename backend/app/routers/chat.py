"""Chat REST and SSE streaming endpoints backed by GenieAgent."""

import json
from collections.abc import AsyncGenerator
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from fastapi.security import HTTPAuthorizationCredentials
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent.genie import GenieAgent
from app.auth import bearer_scheme, get_current_user
from app.db import get_db
from app.models import User

chat_router = APIRouter(prefix="/api", tags=["chat"])

_default_agent = GenieAgent()


def get_agent() -> GenieAgent:
    """Dependency returning the GenieAgent instance (overridable in tests)."""
    return _default_agent


def _extract_raw_token(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> str:
    if credentials is None or credentials.scheme.lower() != "bearer" or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid Authorization bearer token.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return credentials.credentials


class ChatRequest(BaseModel):
    session_id: str | None = None
    message: str = Field(min_length=1)


class ChatUsage(BaseModel):
    prompt_tokens: int
    completion_tokens: int
    latency_ms: int


class ChatResponse(BaseModel):
    session_id: str
    reply: str
    tool_calls: list[dict[str, Any]]
    cart: dict[str, Any]
    usage: ChatUsage


def _format_sse(event: str, data: dict[str, Any]) -> str:
    return f"event: {event}\ndata: {json.dumps(data)}\n\n"


@chat_router.post("/chat", response_model=ChatResponse)
async def chat(
    payload: ChatRequest,
    current_user: User = Depends(get_current_user),
    raw_token: str = Depends(_extract_raw_token),
    db: AsyncSession = Depends(get_db),
    agent: GenieAgent = Depends(get_agent),
) -> dict[str, Any]:
    """Run a single conversational turn with Genie over /mcp."""
    return await agent.run_turn(
        db=db,
        user=current_user,
        raw_token=raw_token,
        message=payload.message,
        session_id=payload.session_id,
    )


@chat_router.post("/chat/stream")
async def chat_stream(
    payload: ChatRequest,
    current_user: User = Depends(get_current_user),
    raw_token: str = Depends(_extract_raw_token),
    db: AsyncSession = Depends(get_db),
    agent: GenieAgent = Depends(get_agent),
) -> StreamingResponse:
    """Stream Genie tool calls, tool results, assistant tokens, cart updates, and done via SSE."""

    async def event_generator() -> AsyncGenerator[str, None]:
        async for ev in agent.execute_turn_events(
            db=db,
            user=current_user,
            raw_token=raw_token,
            message=payload.message,
            session_id=payload.session_id,
            stream_tokens=True,
        ):
            name = ev["event"]
            data = ev["data"]
            if name == "done":
                yield _format_sse(
                    "done",
                    {"session_id": data["session_id"], "usage": data["usage"]},
                )
            else:
                yield _format_sse(name, data)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
