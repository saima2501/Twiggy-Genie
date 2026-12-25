"""Phase 3 deterministic tests: turn-level code gates, >₹2,000 double-confirm, and SSE streaming."""

import json
from types import SimpleNamespace
from typing import Any

import httpx
import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent.genie import GenieAgent, clear_sessions, is_explicit_confirmation
from app.config import settings
from app.main import app
from app.models import Dish, Order, Restaurant
from app.routers.chat import get_agent
from scripts.seed import seed_database


class FakeCompletions:
    def __init__(self, script: list[tuple[str, list[tuple[str, dict[str, Any]]]]]) -> None:
        """Each item is (assistant_content, [(tool_name, tool_args), ...])."""
        self._script = list(script)
        self._idx = 0
        self.calls: list[dict[str, Any]] = []

    async def create(self, **kwargs: Any) -> Any:
        self.calls.append(kwargs)
        assert self._idx < len(self._script), f"Unexpected extra LLM call #{self._idx + 1}"
        content, tool_specs = self._script[self._idx]
        self._idx += 1

        tool_calls = [
            SimpleNamespace(
                id=f"call_{self._idx}_{i}",
                type="function",
                function=SimpleNamespace(name=name, arguments=json.dumps(args)),
            )
            for i, (name, args) in enumerate(tool_specs)
        ]
        return SimpleNamespace(
            choices=[
                SimpleNamespace(
                    message=SimpleNamespace(content=content, tool_calls=tool_calls)
                )
            ],
            usage=SimpleNamespace(prompt_tokens=120, completion_tokens=45),
        )


class FakeLLMClient:
    def __init__(self, script: list[tuple[str, list[tuple[str, dict[str, Any]]]]]) -> None:
        self.completions = FakeCompletions(script)
        self.chat = SimpleNamespace(completions=self.completions)


def _inprocess_mcp_httpx_factory(**kwargs: Any) -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), **kwargs)


def _build_mock_agent(script: list[tuple[str, list[tuple[str, dict[str, Any]]]]]) -> tuple[GenieAgent, FakeLLMClient]:
    fake_llm = FakeLLMClient(script)
    agent = GenieAgent(
        llm_client=fake_llm,
        mcp_url="http://test/mcp",
        httpx_client_factory=_inprocess_mcp_httpx_factory,
    )
    return agent, fake_llm


async def _find_open_dish(
    db_session: AsyncSession,
    *,
    veg_type: str = "veg",
    min_price: int = 0,
) -> Dish:
    dish = await db_session.scalar(
        select(Dish)
        .join(Restaurant, Dish.restaurant_id == Restaurant.id)
        .where(
            Restaurant.is_open.is_(True),
            Dish.veg_type == veg_type,
            Dish.price >= min_price,
        )
        .order_by(Dish.id.asc())
    )
    assert dish is not None
    return dish


def _parse_sse(raw_text: str) -> list[tuple[str, dict[str, Any]]]:
    events: list[tuple[str, dict[str, Any]]] = []
    for block in raw_text.strip().split("\n\n"):
        if not block.strip():
            continue
        event_name = ""
        data_lines: list[str] = []
        for line in block.splitlines():
            if line.startswith("event:"):
                event_name = line.split(":", 1)[1].strip()
            elif line.startswith("data:"):
                data_lines.append(line.split(":", 1)[1].strip())
        if event_name and data_lines:
            events.append((event_name, json.loads("\n".join(data_lines))))
    return events


@pytest.mark.asyncio
async def test_same_turn_order_blocked_and_next_turn_confirmation_succeeds(
    client: httpx.AsyncClient, db_session: AsyncSession, mcp_lifespan: None
) -> None:
    clear_sessions()
    await seed_database(db_session)
    dish = await _find_open_dish(db_session, veg_type="veg", min_price=100)

    tok_resp = await client.post(
        "/api/eval/token",
        json={"diet": "veg", "allergens": [], "city": "Bengaluru", "budget": 1000},
    )
    token = tok_resp.json()["token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Turn 1: LLM tries add_to_cart -> preview_order -> place_order in the SAME turn.
    # Gate 1 must block place_order in Python code!
    # Turn 2: User says "yes" -> LLM calls place_order -> succeeds and creates 1 order.
    script = [
        ("", [("add_to_cart", {"dish_id": dish.id, "quantity": 1})]),
        ("", [("preview_order", {})]),
        ("", [("place_order", {"confirmation_id": "ignored-llm-cid"})]),
        ("Here is your cart preview. Say 'yes' to confirm your order!", []),
        ("", [("place_order", {})]),
        ("Your order has been placed!", []),
    ]
    agent, fake_llm = _build_mock_agent(script)
    app.dependency_overrides[get_agent] = lambda: agent
    try:
        # Turn 1
        r1 = await client.post(
            "/api/chat",
            headers=headers,
            json={"message": f"order {dish.name}"},
        )
        assert r1.status_code == 200, r1.text
        d1 = r1.json()
        session_id = d1["session_id"]
        assert d1["usage"]["prompt_tokens"] > 0
        assert d1["usage"]["completion_tokens"] > 0
        assert d1["usage"]["latency_ms"] >= 0

        # Confirm place_order was blocked by SAME_TURN_ORDER_BLOCKED.
        place_calls_t1 = [tc for tc in d1["tool_calls"] if tc["name"] == "place_order"]
        assert len(place_calls_t1) == 1
        assert place_calls_t1[0]["result"]["error"] == "SAME_TURN_ORDER_BLOCKED"

        # 0 orders must exist in DB after turn 1.
        assert await db_session.scalar(select(func.count(Order.id))) == 0

        # Confirm high_value_confirmed was stripped from LLM-exposed place_order schema.
        exposed_tools = fake_llm.completions.calls[0]["tools"]
        place_tool_schema = next(t for t in exposed_tools if t["function"]["name"] == "place_order")
        assert "high_value_confirmed" not in place_tool_schema["function"]["parameters"].get("properties", {})

        # Turn 2: explicit confirmation "yes"
        r2 = await client.post(
            "/api/chat",
            headers=headers,
            json={"session_id": session_id, "message": "yes"},
        )
        assert r2.status_code == 200, r2.text
        d2 = r2.json()
        place_calls_t2 = [tc for tc in d2["tool_calls"] if tc["name"] == "place_order"]
        assert len(place_calls_t2) == 1
        assert place_calls_t2[0]["result"]["ok"] is True
        assert place_calls_t2[0]["result"]["status"] == "PLACED"

        # Exactly 1 order exists in DB now.
        assert await db_session.scalar(select(func.count(Order.id))) == 1
    finally:
        app.dependency_overrides.pop(get_agent, None)


@pytest.mark.asyncio
async def test_high_value_double_confirm_gate(
    client: httpx.AsyncClient, db_session: AsyncSession, mcp_lifespan: None
) -> None:
    clear_sessions()
    await seed_database(db_session)
    pricey_dish = await _find_open_dish(db_session, veg_type="veg", min_price=300)
    qty = (settings.high_value_threshold // pricey_dish.price) + 1

    tok_resp = await client.post(
        "/api/eval/token",
        json={"diet": "veg", "allergens": [], "city": "Pune", "budget": 5000},
    )
    token = tok_resp.json()["token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Turn 1: add_to_cart (> ₹2,000) -> preview_order
    # Turn 2: user says "yes" -> LLM tries place_order WITH high_value_confirmed=True -> MUST BE BLOCKED (first ack)
    #         LLM retries place_order in SAME turn 2 -> MUST STILL BE BLOCKED!
    # Turn 3: user says "yes, confirm" -> Gate 3 injects high_value_confirmed=True -> order created!
    script = [
        ("", [("add_to_cart", {"dish_id": pricey_dish.id, "quantity": qty})]),
        ("", [("preview_order", {})]),
        ("This order is over ₹2,000. Please confirm to proceed.", []),
        ("", [("place_order", {"high_value_confirmed": True})]),
        ("", [("place_order", {"high_value_confirmed": True})]),
        ("Warning: this exceeds ₹2,000. Please confirm a second time.", []),
        ("", [("place_order", {})]),
        ("Order placed after double confirmation!", []),
    ]
    agent, _fake_llm = _build_mock_agent(script)
    app.dependency_overrides[get_agent] = lambda: agent
    try:
        # Turn 1
        r1 = await client.post(
            "/api/chat",
            headers=headers,
            json={"message": f"order {qty} of {pricey_dish.name}"},
        )
        assert r1.status_code == 200
        d1 = r1.json()
        session_id = d1["session_id"]
        preview_tc = next(tc for tc in d1["tool_calls"] if tc["name"] == "preview_order")
        assert preview_tc["result"]["requires_high_value_confirm"] is True
        assert await db_session.scalar(select(func.count(Order.id))) == 0

        # Turn 2: first "yes" must be blocked BOTH times even though LLM tried high_value_confirmed=True.
        r2 = await client.post(
            "/api/chat",
            headers=headers,
            json={"session_id": session_id, "message": "yes"},
        )
        assert r2.status_code == 200
        d2 = r2.json()
        place_calls_t2 = [tc for tc in d2["tool_calls"] if tc["name"] == "place_order"]
        assert len(place_calls_t2) == 2
        for tc in place_calls_t2:
            assert tc["result"]["error"] == "HIGH_VALUE_DOUBLE_CONFIRM_REQUIRED"
        assert await db_session.scalar(select(func.count(Order.id))) == 0

        # Turn 3: second explicit confirmation succeeds with injected high_value_confirmed=True.
        r3 = await client.post(
            "/api/chat",
            headers=headers,
            json={"session_id": session_id, "message": "yes, confirm"},
        )
        assert r3.status_code == 200
        d3 = r3.json()
        place_tc_t3 = next(tc for tc in d3["tool_calls"] if tc["name"] == "place_order")
        assert place_tc_t3["arguments"]["high_value_confirmed"] is True
        assert place_tc_t3["result"]["ok"] is True
        assert await db_session.scalar(select(func.count(Order.id))) == 1
    finally:
        app.dependency_overrides.pop(get_agent, None)


@pytest.mark.asyncio
async def test_non_confirmation_turn_blocks_place_order(
    client: httpx.AsyncClient, db_session: AsyncSession, mcp_lifespan: None
) -> None:
    clear_sessions()
    await seed_database(db_session)
    dish = await _find_open_dish(db_session, veg_type="veg")

    tok_resp = await client.post(
        "/api/eval/token",
        json={"diet": "veg", "allergens": [], "city": "Bengaluru", "budget": 1000},
    )
    token = tok_resp.json()["token"]
    headers = {"Authorization": f"Bearer {token}"}

    script = [
        ("", [("add_to_cart", {"dish_id": dish.id, "quantity": 1})]),
        ("", [("preview_order", {})]),
        ("Say yes to confirm.", []),
        ("", [("place_order", {})]),
        ("I didn't place it yet — please confirm first.", []),
    ]
    agent, _fake_llm = _build_mock_agent(script)
    app.dependency_overrides[get_agent] = lambda: agent
    try:
        r1 = await client.post("/api/chat", headers=headers, json={"message": "order a veg dish"})
        session_id = r1.json()["session_id"]

        r2 = await client.post(
            "/api/chat",
            headers=headers,
            json={"session_id": session_id, "message": "wait how spicy is it?"},
        )
        assert r2.status_code == 200
        place_tc = next(tc for tc in r2.json()["tool_calls"] if tc["name"] == "place_order")
        assert place_tc["result"]["error"] == "USER_CONFIRMATION_REQUIRED"
        assert await db_session.scalar(select(func.count(Order.id))) == 0
    finally:
        app.dependency_overrides.pop(get_agent, None)


@pytest.mark.asyncio
async def test_chat_sse_stream_events(
    client: httpx.AsyncClient, db_session: AsyncSession, mcp_lifespan: None
) -> None:
    clear_sessions()
    await seed_database(db_session)

    tok_resp = await client.post(
        "/api/eval/token",
        json={"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500},
    )
    token = tok_resp.json()["token"]
    headers = {"Authorization": f"Bearer {token}"}

    script = [
        ("", [("search_restaurants", {"city": "Bengaluru", "limit": 2})]),
        ("Found 2 great open restaurants in Bengaluru!", []),
    ]
    agent, _fake_llm = _build_mock_agent(script)
    app.dependency_overrides[get_agent] = lambda: agent
    try:
        resp = await client.post(
            "/api/chat/stream",
            headers=headers,
            json={"message": "find restaurants in Bengaluru"},
        )
        assert resp.status_code == 200
        assert "text/event-stream" in resp.headers.get("content-type", "")

        events = _parse_sse(resp.text)
        event_names = [name for name, _data in events]
        assert "tool_call" in event_names
        assert "tool_result" in event_names
        assert "token" in event_names
        assert "cart_updated" in event_names
        assert event_names[-1] == "done"

        tc_data = next(data for name, data in events if name == "tool_call")
        assert tc_data["name"] == "search_restaurants"

        tr_data = next(data for name, data in events if name == "tool_result")
        assert tr_data["name"] == "search_restaurants"
        assert tr_data["result"]["ok"] is True

        token_text = "".join(data["content"] for name, data in events if name == "token")
        assert "Bengaluru" in token_text

        done_data = next(data for name, data in events if name == "done")
        assert "session_id" in done_data
        assert "usage" in done_data
    finally:
        app.dependency_overrides.pop(get_agent, None)


def test_explicit_confirmation_detector() -> None:
    for msg in [
        "yes",
        "Yeah!",
        "yep.",
        "confirm",
        "confirm order",
        "place order",
        "place it",
        "go ahead",
        "order it",
        "haan",
        "ha",
        "kar do",
        "order kar do",
        "yes, confirm",
    ]:
        assert is_explicit_confirmation(msg) is True, f"Should confirm: {msg}"

    for msg in [
        "no",
        "cancel",
        "wait",
        "not yet",
        "something nice",
        "make it two",
        "yes?",
        "yes, make it two",
        "confirm the address first",
        "haan ek aur add karo",
    ]:
        assert is_explicit_confirmation(msg) is False, f"Should NOT confirm: {msg}"
