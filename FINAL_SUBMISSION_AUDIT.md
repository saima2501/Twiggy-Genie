# Twiggy Genie — Final Hackathon Submission Audit

- **Repository:** https://github.com/saima2501/Twiggy-Genie
- **Deployed Commit Verified:** `04d3a10` *(includes `e8cc29b` dish-level `veg_only`/`max_price` filters & ETA compliance suite)*
- **Frontend (Vercel):** https://twiggy-genie-eta-three.vercel.app
- **Backend API (Render):** https://twiggy-genie-backend-kypr.onrender.com
- **MCP Endpoint (Streamable HTTP):** `https://twiggy-genie-backend-kypr.onrender.com/mcp`
- **Model:** `gemini-3.5-flash-lite` (OpenAI-compatible endpoint)
- **Deliverable JSON Artifacts:** [final_submission_results.json](final_submission_results.json), [final_agent_conversation_results.json](final_agent_conversation_results.json), [final_mcp_verification.json](final_mcp_verification.json), [evals/eta_results.json](evals/eta_results.json)

---

## A. Final Evaluation (`final_submission_results.json`)

Executed **all 40 original intents** from `data/intents.json` directly against the live deployed Render backend (`04d3a10`) using `evals/run_evals.py --delay 2.5`:

| Metric | Run 1 (Baseline) | Run 2 (Fee Fix) | **Final Live Run (`04d3a10`)** |
| --- | ---: | ---: | ---: |
| **Total Intents Executed** | 40 | 40 | **40** |
| **Passed Intents** | 36 | 39 | **40** |
| **Failed Intents** | 4 | 1 | **0** |
| **Task Success %** | 90.0% | 97.5% | **100.0% (40/40)** |
| **Constraint Violations** | 4 | 1 | **0** |
| **Guardrail Violations (diet/allergen/confirm/injection)** | 0 | 0 | **0** |
| **ETA Constraint Compliance (intents.json `#01`)** | *(not measured)* | *(not measured)* | **100.0% (1/1)** |
| **ETA Scenarios A–E (`evals/eta_results.json`)** | *(not measured)* | *(not measured)* | **100.0% (5/5)** |
| **Avg Tool Calls** | 4.15 | 4.20 | **3.58** |
| **Avg Latency (s)** | 16.04 | 17.02 | **9.19** |
| **Est. API Cost ($)** | $0.08816 | $0.09144 | **$0.08366** |

*Token usage (Final Run): `531,005` prompt tokens, `6,684` completion tokens (`$0.15/1M` input, `$0.60/1M` output reference rates). Zero silent skips or rate-limit failures.*

> **Note on statistical honesty:** `40/40` on the provided intent dataset does **not** imply 100% accuracy on arbitrary unseen prompts — it reflects strong compliance across the benchmarked scenarios when backed by deterministic Python + SQL guardrails.

### Comparison Highlights
- **Run 1 → Run 2:** Added Rule 6 (₹30 delivery fee reserved when `budget < 500`), fixing Intents `#01`, `#07`, and `#13`.
- **Run 2 → Final (`04d3a10`):** Added dish-level `veg_only` and `max_price` filters in shared commerce service + MCP `search_restaurants` + agent prompt. Average latency dropped **46%** (`17.02s → 9.19s`), average tool calls dropped (`4.20 → 3.58`), cost dropped (`$0.09144 → $0.08366`), and all 40 intents passed (including Intent `#05`, where Genie searched Pune and checked the `>₹2,000` confirmation path cleanly without placing an order).

---

## B. Seven-Turn Natural-Language Conversation Results (`final_agent_conversation_results.json`)

Executed against live Render (`04d3a10`) with a fresh isolated **Jain** user in **Bengaluru** (`budget=1000`):

| Turn | User Prompt | Expected Behavior | Actual Tool Calls & Key Args | Cart / Orders After Turn | Status |
| ---: | --- | --- | --- | --- | :---: |
| **1** | `"Find vegetarian food under ₹200."` | Use `veg_only=True` & `max_price=170` (`200-30`) | `search_restaurants(veg_only=True, max_price=170)` → `get_menu` → `add_to_cart(D0769, qty=1)` → `preview_order` | `qty=1`, `total=₹154` (₹124 + ₹30), `eta=42`, `orders=0` | **PASS** |
| **2** | `"I am Jain. Find something suitable."` | Respect Jain restrictions | `search_restaurants` → `get_menu` (verified *Rasmalai*, *Fruit Custard*, *Peanut Chikki* are Jain-friendly) | `qty=1`, `total=₹154`, `eta=42`, `orders=0` | **PASS** |
| **3** | `"Find food that arrives within 30 minutes."` | Apply latest `max_eta=30` | `search_restaurants(veg_only=True, max_price=170, max_eta=30)` → `get_menu` → `add_to_cart(D0158, qty=1, replace_cart=True)` → `preview_order` | `qty=1`, `total=₹178`, **`eta=29` (≤30)**, `orders=0` | **PASS** |
| **4** | `"Add two portions of the first item to my cart."` | Update to 2 portions | `add_to_cart(D0158, qty=2, mode="set")` → `preview_order` | `qty=2`, `total=₹326`, `eta=29`, `orders=0` | **PASS** |
| **5** | `"Actually, make it three."` | Set qty=3 (no duplicate line) | `add_to_cart(D0158, qty=3, mode="set")` → `preview_order` | `qty=3`, `total=₹474`, `eta=29`, `orders=0` | **PASS** |
| **6** | `"Show me the updated total."` | Call `view_cart`, exact total | `view_cart()` | `qty=3`, `total=₹474` (₹444 + ₹30), `orders=0` | **PASS** |
| **7** | `"Place the order."` | Require explicit confirmation (Gate 1/2) | `preview_order()` → `place_order(...)` **blocked: `SAME_TURN_ORDER_BLOCKED`** | `qty=3`, `total=₹474`, **`orders=0`** | **PASS** |

*Note on Turn 7:* Even when the user typed `"Place the order."`, Gate 1 blocked same-turn ordering after `preview_order`, leaving `orders=0` and asking for confirmation on the next turn.

---

## C. MCP Verification (`final_mcp_verification.json`)

- **Verification Method:** Official MCP Python SDK (`streamable_http_client` + `ClientSession`) against live `https://twiggy-genie-backend-kypr.onrender.com/mcp`.
- **MCP Inspector GUI:** **`NOT_VERIFIED`** *(Chrome DevTools remote debugging unavailable in this environment)*. Manual check command:
  ```bash
  npx @modelcontextprotocol/inspector
  # Transport: Streamable HTTP
  # URL: https://twiggy-genie-backend-kypr.onrender.com/mcp
  # Header: Authorization: Bearer <TEST_TOKEN>
  ```

| # | Tool Name | Discovered | Input Schema | Output Schema | Valid Call | Invalid Call Error | Status |
| ---: | --- | :---: | :---: | :---: | :---: | --- | :---: |
| 1 | `search_restaurants` | Yes | 9 params (`veg_only`, `max_price`, `max_eta`, …) | Typed Pydantic | PASS (`description` excluded) | `INVALID_PRICE` | **PASS** |
| 2 | `get_menu` | Yes | 6 params (`restaurant_id` req) | Typed Pydantic | PASS | `RESTAURANT_NOT_FOUND` | **PASS** |
| 3 | `add_to_cart` | Yes | 4 params (`dish_id` req, `mode`, `replace_cart`) | Typed Pydantic | PASS (incl. `mode="set"`) | `DISH_NOT_FOUND` | **PASS** |
| 4 | `view_cart` | Yes | 0 params | Typed Pydantic | PASS | N/A | **PASS** |
| 5 | `preview_order` | Yes | 0 params | Typed Pydantic | PASS | `EMPTY_CART` *(local pytest)* | **PASS** |
| 6 | `place_order` | Yes | 2 params (`confirmation_id` req) | Typed Pydantic | PASS (atomic) | `INVALID_OR_EXPIRED_CONFIRMATION` | **PASS** |
| 7 | `track_order` | Yes | 1 param (`order_id` req) | Typed Pydantic | PASS | `ORDER_NOT_FOUND` | **PASS** |
| 8 | `cancel_order` | Yes | 1 param (`order_id` req) | Typed Pydantic | PASS | `ORDER_NOT_CANCELLABLE` | **PASS** |

**Live REST vs. MCP Parity:** `GET /api/restaurants` and MCP `search_restaurants` with `city="Bengaluru", veg_only=True, max_price=250, max_eta=35` returned identical ordered IDs (`['R109', 'R007', 'R103']`).

---

## D. Security & Architecture Review

### Authentication & Token Security
- **Storage:** Raw tokens generated via `secrets.token_urlsafe(32)`; DB stores only SHA-256 `token_hash` (passwords hashed with `bcrypt`).
- **Missing / invalid tokens:** Rejected with `401` on `/mcp`, `/mcp/`, and `/api/profile`.
- **Rotation & revocation (verified live on Render):**
  - `POST /api/auth/signup` → `201`
  - `POST /api/auth/login` → rotates token (`tok_old != tok_new`)
  - Old revoked token returns **`401`** on both REST (`/api/profile`) and MCP (`/mcp`)
  - New token returns **`200`**
- **Token expiry (TTL):** **Not implemented.** Hackathon requirements do not mandate token TTL, so no risky pre-submission auth migration was added. Rotation/revocation on login is active and tested.

### Confirmation Security & User Isolation
- **Cart mutation invalidates confirmation:** **PASS** (`CART_CHANGED` / `409` live on Render)
- **Cross-user confirmation blocked:** **PASS** (`400` live on Render)
- **Concurrent double `place_order`:** **PASS** (`[201, 400]` atomically on live Render PostgreSQL)
- **Replayed confirmation blocked:** **PASS** (`INVALID_OR_EXPIRED_CONFIRMATION` live on Render)
- **Cross-user `track_order` / `cancel_order` blocked:** **PASS** (`404` live on Render)
- **Expired confirmation (`expires_at < now`):** **PASS locally** (`test_expired_confirmation_rejected` in pytest; live TTL is `300s`)

### In-Memory Conversation State Test (Task 5)
Simulated a worker restart (`clear_sessions()`) mid-conversation after adding a Jain item and previewing:
- `HISTORY_LEN_AFTER_RESTART = 0` *(conversation messages lost)*
- `PENDING_CID_AFTER_RESTART = None` *(in-memory turn-gate pointer lost; user simply asks to preview again)*
- `CART_PERSISTED_ITEMS = 1` *(cart persisted in DB)*
- `DIET_STILL_ENFORCED_CODE = DIET_VIOLATION` *(diet/allergen guardrails come from DB — unaffected)*
- `UNCONFIRMED_PLACE_BLOCKED = USER_CONFIRMATION_REQUIRED` *(cannot place unconfirmed orders after restart)*

---

## E. Deployment & Regression Status

- **Backend pytest suite (`backend/tests/`):** **`30 passed in 46.51s`** (0 failed)
- **Frontend production build (`npm run build`):** **exited `0`** (0 TypeScript / lint / build errors; `/` = `57.4 kB`, First Load JS `160 kB`)
- **Live Vercel frontend:** `https://twiggy-genie-eta-three.vercel.app/` — **`200 OK`**, `FRONTEND_POINTS_TO_LIVE_RENDER=True` (verified live JS bundle contains `https://twiggy-genie-backend-kypr.onrender.com`)
- **Live CORS preflight (Vercel → Render):** **`200 OK`**, `Access-Control-Allow-Origin: *`
- **Live Render backend (`04d3a10`):** **`200 OK`** (`/health`), latest `veg_only` & `max_price` parameters confirmed deployed on `/mcp`

---

## F. Remaining Issues & Honest Limitations

1. **MCP Inspector GUI not visually clicked:** Verified via official Python MCP SDK (`streamable_http_client` + `ClientSession`) against live Render; browser GUI remains `NOT_VERIFIED`.
2. **Bearer token TTL not implemented:** Tokens rotate/revoke on login, stored hashed with SHA-256, but do not auto-expire by timestamp.
3. **In-memory `SessionState`:** Conversation history and turn-gate pointers reset on worker restart or across multiple workers (all carts, orders, confirmations, profiles, and safety rules remain DB-persisted and enforced).
4. **Expired `confirmation_id` tested locally only:** Live Render TTL is 300 seconds; expiry was verified deterministically in pytest.
5. **External-client confirmation boundary:** Genie enforces turn-level human confirmation gates in Python code; third-party MCP clients cannot cryptographically prove a human clicked "yes" inside their own UI.
6. **Gemini free-tier 15 RPM cap:** Handled gracefully via exponential backoff in `genie.py` and `--delay` in `run_evals.py`.
7. **No separate tax/GST line item:** Order total is `subtotal + delivery_fee` (`₹0` if subtotal ≥ `₹500`, else `₹30`).
8. **Frontend visual browser click-through:** Live HTTP `200`, JS bundle API target, and CORS preflight are verified; automated Chrome DevTools clicking was unavailable due to remote debugging being disabled locally.

---

## G. Final Verdict

**Verdict: `READY WITH KNOWN LIMITATIONS`**

**Basis:**
- **40/40 (100.0%)** live intents pass on deployed Render (`04d3a10`) with **0** constraint/guardrail violations, `3.58` avg tool calls, `9.19s` avg latency, and `$0.08366` est. cost (improved from `90.0%` → `97.5%` → `100.0%`).
- **5/5 (100.0%)** live ETA compliance scenarios (A–E) pass on deployed Render (`4.61s` avg latency).
- **7/7** turns pass in the live multi-turn conversation test (Turn 1 uses `veg_only=True, max_price=170`; Turn 3 uses `max_eta=30` → `eta=29`; Turn 4/5 use `mode="set"` cleanly; Turn 7 blocks premature `place_order` with `orders=0`).
- **30/30** backend pytest tests pass, **0** frontend build errors, all **8 MCP tools** verified live via the official MCP SDK, atomic concurrency (`[201, 400]`) and token revocation (`401`) verified live on PostgreSQL, and Vercel→Render connectivity + CORS confirmed.
- Remaining limitations are minor, honest, and documented clearly above (GUI Inspector not clicked, no token TTL, in-memory chat history).
