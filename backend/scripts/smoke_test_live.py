"""CLI smoke test for any local or deployed Twiggy Genie backend URL."""

import argparse
import json
import sys
from typing import Any

import httpx

EXPECTED_TOOLS = {
    "search_restaurants",
    "get_menu",
    "add_to_cart",
    "view_cart",
    "preview_order",
    "place_order",
    "track_order",
    "cancel_order",
}


def _record(results: list[tuple[str, bool, str]], name: str, passed: bool, detail: str) -> None:
    results.append((name, passed, detail))
    status = "PASS" if passed else "FAIL"
    print(f"[{status}] {name}: {detail}")


def _extract_tool_payload(body: dict[str, Any]) -> dict[str, Any]:
    content = body.get("result", {}).get("content", [])
    if content and isinstance(content[0], dict) and "text" in content[0]:
        return json.loads(content[0]["text"])
    return {}


def run_smoke_test(base_url: str, timeout: float = 30.0) -> int:
    base = base_url.rstrip("/")
    results: list[tuple[str, bool, str]] = []

    with httpx.Client(base_url=base, timeout=timeout) as client:
        # 1. GET /health
        try:
            r_health = client.get("/health")
            ok = r_health.status_code == 200 and r_health.json().get("status") == "ok"
            _record(results, "Health check (/health)", ok, f"status={r_health.status_code}")
        except Exception as exc:
            _record(results, "Health check (/health)", False, str(exc))
            return _print_summary(results)

        # 2. POST /api/eval/token
        token = ""
        try:
            r_tok = client.post(
                "/api/eval/token",
                json={
                    "diet": "veg",
                    "allergens": ["peanut"],
                    "city": "Bengaluru",
                    "budget": 500,
                },
            )
            token = r_tok.json().get("token", "") if r_tok.status_code in (200, 201) else ""
            ok = r_tok.status_code in (200, 201) and len(token) >= 20
            _record(
                results,
                "Eval token (/api/eval/token)",
                ok,
                f"status={r_tok.status_code}, token_len={len(token)}",
            )
        except Exception as exc:
            _record(results, "Eval token (/api/eval/token)", False, str(exc))
            return _print_summary(results)

        if not token:
            return _print_summary(results)

        # 3. Unauthenticated POST /mcp must return 401
        try:
            r_unauth = client.post(
                "/mcp",
                json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"},
            )
            _record(
                results,
                "Unauthenticated /mcp blocked",
                r_unauth.status_code == 401,
                f"status={r_unauth.status_code} (expected 401)",
            )
        except Exception as exc:
            _record(results, "Unauthenticated /mcp blocked", False, str(exc))

        mcp_headers = {
            "Authorization": f"Bearer {token}",
            "Accept": "application/json, text/event-stream",
            "Content-Type": "application/json",
        }

        # 4a. MCP initialize
        try:
            r_init = client.post(
                "/mcp",
                headers=mcp_headers,
                json={
                    "jsonrpc": "2.0",
                    "id": 1,
                    "method": "initialize",
                    "params": {
                        "protocolVersion": "2025-03-26",
                        "capabilities": {},
                        "clientInfo": {"name": "smoke-test", "version": "1.0.0"},
                    },
                },
            )
            ok = r_init.status_code == 200 and "result" in r_init.json()
            _record(results, "MCP initialize", ok, f"status={r_init.status_code}")
        except Exception as exc:
            _record(results, "MCP initialize", False, str(exc))

        # 4b. MCP tools/list (verify all 8 exact tools)
        try:
            r_list = client.post(
                "/mcp",
                headers=mcp_headers,
                json={"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}},
            )
            tools = r_list.json().get("result", {}).get("tools", []) if r_list.status_code == 200 else []
            found = {t.get("name") for t in tools if isinstance(t, dict)}
            missing = sorted(EXPECTED_TOOLS - found)
            extra = sorted(found - EXPECTED_TOOLS)
            ok = r_list.status_code == 200 and found == EXPECTED_TOOLS
            _record(
                results,
                "MCP tools/list (8 tools)",
                ok,
                f"found={len(found)}, missing={missing}, extra={extra}",
            )
        except Exception as exc:
            _record(results, "MCP tools/list (8 tools)", False, str(exc))

        # 4c. MCP search_restaurants guardrail check (no description exposed)
        try:
            r_search = client.post(
                "/mcp",
                headers=mcp_headers,
                json={
                    "jsonrpc": "2.0",
                    "id": 3,
                    "method": "tools/call",
                    "params": {
                        "name": "search_restaurants",
                        "arguments": {"city": "Bengaluru", "limit": 5},
                    },
                },
            )
            payload = _extract_tool_payload(r_search.json()) if r_search.status_code == 200 else {}
            restaurants = payload.get("restaurants", [])
            has_desc = any("description" in item for item in restaurants if isinstance(item, dict))
            ok = r_search.status_code == 200 and payload.get("ok") is True and not has_desc
            _record(
                results,
                "MCP search_restaurants (no description)",
                ok,
                f"status={r_search.status_code}, count={len(restaurants)}, description_present={has_desc}",
            )
        except Exception as exc:
            _record(results, "MCP search_restaurants (no description)", False, str(exc))

    return _print_summary(results)


def _print_summary(results: list[tuple[str, bool, str]]) -> int:
    passed = sum(1 for _, ok, _ in results if ok)
    total = len(results)
    print(f"\nSmoke test summary: {passed}/{total} checks passed.")
    return 0 if passed == total else 1


def main() -> int:
    parser = argparse.ArgumentParser(description="Smoke test a live Twiggy Genie deployment.")
    parser.add_argument(
        "--base-url",
        required=True,
        help="Base URL of the deployed backend (e.g., https://your-backend.onrender.com)",
    )
    parser.add_argument("--timeout", type=float, default=30.0, help="HTTP timeout in seconds")
    args = parser.parse_args()
    return run_smoke_test(args.base_url, timeout=args.timeout)


if __name__ == "__main__":
    sys.exit(main())
