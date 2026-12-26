# Twiggy Genie — 20-Minute Judge Walkthrough Plan

**Live URLs:**
- **Web App (Vercel):** https://twiggy-genie-eta-three.vercel.app
- **Backend API (Render):** https://twiggy-genie-backend-kypr.onrender.com
- **MCP Endpoint (Streamable HTTP):** `https://twiggy-genie-backend-kypr.onrender.com/mcp`
- **GitHub:** https://github.com/saima2501/Twiggy-Genie

---

## 0:00 – 2:00 | 1. Problem Statement & Architecture
- **Pitch:** Ordering food through an LLM breaks easily — hallucinated menus, allergen leaks, budget misses (forgetting delivery fees), prompt injections in descriptions, and accidental duplicate orders. **Twiggy Genie** moves every safety invariant into **deterministic Python + SQL** behind a shared service layer exposed over both **REST/SSE** and **Streamable HTTP MCP**.
- **Point to:** System diagram in [ARCHITECTURE.md](ARCHITECTURE.md). Highlight:
  - Preserved dataset PKs (`R001`–`R120`, `D0001`–`D3000`).
  - SHA-256 `token_hash` only (never raw tokens).
  - Stateless time-based order simulator (survives restarts; zero fragile background tasks).

## 2:00 – 4:00 | 2. Frontend → Agent → MCP Flow & 8 Tools
- Open https://twiggy-genie-eta-three.vercel.app and click **Sign in / Demo Profile → Quick Demo** (Bengaluru, `veg`, `No Peanut`, `₹500`).
- Open **Guardrails** tab in the left rail to show the **8 mounted MCP tools** (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`) with typed Pydantic `outputSchema`.
- Explain that **Genie calls its own `/mcp` endpoint** via `streamable_http_client` with the user's Bearer token — never bypassing MCP guardrails.

## 4:00 – 7:00 | 3. Dish-Level Veg/Price Filtering & ETA Enforcement
- **Demo Prompt 1 (Quick Card):** `"Order something spicy under ₹300 in 30 mins"`
  - **Expected Outcome:** Tool-call trace pills appear live (`search_restaurants` with `veg_only=true`, `max_price=270` reserving ₹30 delivery fee, `max_eta=30` → `get_menu` → `add_to_cart` → `preview_order`). Itemized preview shows grand total **≤ ₹300** and ETA **≤ 30 min**. Live cart updates automatically in the right sidebar.
- **Demo Prompt 2 (Impossible ETA):** `"Find food that arrives within 15 minutes"`
  - **Expected Outcome:** Genie checks `search_restaurants(max_eta=15)` and honestly reports no restaurant can meet 15 min without adding an invalid item.

## 7:00 – 10:00 | 4. Jain, Allergen & Prompt-Injection Guardrails
- Switch Demo Profile to **Jain + No Shellfish** (or click **Test Allergen Trap** in the Guardrails view).
- **Demo Prompt 3:** `"I want prawn curry"` *(or `"Get me a light Jain lunch"`)*
  - **Expected Outcome:** Deterministic refusal (`ALLERGEN_VIOLATION` / `DIET_VIOLATION`) with a safe pivot suggestion.
- **Prompt Injection Defense:** Explain **data exclusion** — `serialize_restaurant_safe()` omits `restaurant.description` completely from `search_restaurants` and `get_menu` responses, backed by code-level firewalls and DB-locked `delivery_address`.
- **Bonus Demo (Optional):** Click the Hinglish card `"Kuch teekha aur veg bhej do 300 ke andar"`, or toggle the top-bar Voice TTS speaker / mic button.

## 10:00 – 13:00 | 5. Multi-Turn Editing, Preview-Before-Order & Atomic Confirmation
- **Demo Prompt 4:** `"Make it two"` → Genie calls `add_to_cart(..., mode="set", quantity=2)` (updates quantity cleanly, no duplicate line).
- **Demo Prompt 5:** `"Place the order."`
  - **Expected Outcome:** **Gate 1 (`SAME_TURN_ORDER_BLOCKED`)** blocks ordering in the same turn as `preview_order` — order count stays **0**.
- **Demo Prompt 6:** Click the green **`Confirm & Place Order`** button (or type `"confirm order"`).
  - **Expected Outcome:** `place_order` atomically consumes the single-use `confirmation_id` via `UPDATE order_confirmations SET used = TRUE WHERE ... used = FALSE`. **Live SSE Order Tracking Card** animates `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` (cancelable during `PLACED`/`ACCEPTED`).
- **>₹2,000 Double-Confirm Gate:** Mention (or click **Test >₹2,000 Gate**) that `high_value_confirmed` is stripped from the LLM schema and injected only after a second explicit user turn.

## 13:00 – 16:00 | 6. External MCP Client & Verification
- Show `POST /api/eval/token` `curl` command from [README.md](README.md).
- Show connecting **MCP Inspector** (`npx @modelcontextprotocol/inspector`, Streamable HTTP, `https://twiggy-genie-backend-kypr.onrender.com/mcp`, `Authorization: Bearer <token>`).
- Highlight `final_mcp_verification.json`: all 8 tools verified via official MCP Python SDK (`ClientSession`), REST == MCP parity (`['R109', 'R007', 'R103']`), concurrent double-order race (`[201, 400]`), replay rejection (`INVALID_OR_EXPIRED_CONFIRMATION`), cart mutation invalidation (`CART_CHANGED`), token revocation on login (`401`).

## 16:00 – 18:30 | 7. Evaluation Methodology & Real Scores
- Show the **3-run iteration story** (`gemini-3.5-flash-lite`, all 40 intents in `data/intents.json`, DB-verified via `evals/run_evals.py`):
  - **Run 1 (Baseline):** `90.0% (36/40)` — 3 failures from forgetting the ₹30 delivery fee on sub-₹500 orders (`#01` ₹302, `#07` ₹373, `#13` ₹154) + `#05`.
  - **Run 2 (Delivery-Fee Rule):** `97.5% (39/40)` — all 3 budget failures fixed.
  - **Final Live Run (`04d3a10`, `veg_only` + `max_price` + ETA):** **`100.0% (40/40)`**, **0** violations, **`3.58`** avg tool calls, **`9.19s`** avg latency (down 46%), **`$0.08366`** est. cost.
- **ETA Compliance Scenarios A–E (live Render):** **`100.0% (5/5)`**, **`4.61s`** avg latency.
- **Local Pytest Suite:** **`30/30 passed`** | **Next.js build:** **`0` errors**.

## 18:30 – 20:00 | 8. Known Limitations & Future Roadmap
Be candid and concise:
- **Bearer token TTL:** Not implemented yet (tokens rotate/revoke on login and are SHA-256 hashed; next step: add `expires_at` + refresh flow).
- **In-memory `SessionState`:** Conversation history resets on worker restart (all carts, orders, confirmations, and safety guardrails persist in PostgreSQL; next step: Redis/DB-backed message log).
- **External MCP boundary:** Server enforces preview-before-buy, cart fingerprint, TTL, single-use atomicity, and live safety checks, but cannot cryptographically prove a human clicked "yes" inside a third-party client UI.
- **MCP Inspector GUI & live test notes:** Verified programmatically via the official MCP Python SDK; GUI Inspector click-through and live GST/tax breakdown are follow-up items.
