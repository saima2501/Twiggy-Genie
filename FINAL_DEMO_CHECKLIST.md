# Twiggy Genie — Final Live Demo Checklist

> **Honesty note:** This checklist is derived from verified automated tests, API/MCP traces, and code inspection. No live human/browser click-through rehearsal was performed inside this automated verification session — do one quick run-through before presenting to judges.

**Live URLs (open before starting):**
- **Web App:** https://twiggy-genie-eta-three.vercel.app
- **Backend Health:** https://twiggy-genie-backend-kypr.onrender.com/health *(pre-warm 30s before demo — Render free tier sleeps after inactivity)*
- **MCP Endpoint:** `https://twiggy-genie-backend-kypr.onrender.com/mcp`
- **GitHub:** https://github.com/saima2501/Twiggy-Genie

---

## Pre-Demo Prep (2 minutes before judges join)
- [ ] Hit `https://twiggy-genie-backend-kypr.onrender.com/health` in a tab and confirm `{"status":"ok"}` (wakes Render cold start).
- [ ] Open `https://twiggy-genie-eta-three.vercel.app` and verify styling loads cleanly.
- [ ] Keep **two tabs** ready: (1) Twiggy Genie Web App, (2) [FINAL_SUBMISSION_AUDIT.md](FINAL_SUBMISSION_AUDIT.md) / GitHub repo.
- [ ] Optional: keep a terminal ready with `curl` for `POST /api/eval/token` if judges ask to test an external MCP client live.

---

## Short Architecture Explanation (30 seconds)
> "Twiggy Genie is a guardrail-first AI food delivery copilot. Instead of trusting prompts to enforce diet, allergen, budget, ETA, and checkout safety, every rule lives in a **shared deterministic Python + PostgreSQL service layer**. That single service powers both our **FastAPI REST/SSE API** (for the Next.js web app) and our **Streamable HTTP MCP server at `/mcp`** (all 8 tools, typed Pydantic `outputSchema`, Bearer token SHA-256 hashing). Our in-house Genie agent connects to our own `/mcp` server — it never bypasses MCP — and adds three turn-level code gates blocking same-turn ordering, unconfirmed ordering, and self-approved orders over ₹2,000."

---

## Exact Demo Sequence

### Step 1 — Demo Profile & Authentication
- **Click:** **Sign in / Demo Profile → Quick Demo**
- **Select:** City = `Bengaluru`, Diet = `Veg`, Allergens = `Peanut`, Budget = `₹500`.
- **Click:** **Launch Demo Profile**.
- **Expected Output:** Top bar profile pill updates (`Bengaluru • Veg • No Peanut • ₹500`). Right sidebar **Guardrails Active** card shows green checkmarks.
- **Feature Shown:** Instant isolated user creation via `POST /api/eval/token` (token stored only as SHA-256 `token_hash`).

### Step 2 — Show All 8 MCP Tools & Guardrails Dashboard
- **Click:** Left Rail → **Guardrails** tab.
- **Features Shown:** `Diet Lock`, `Allergen Shield`, `Budget Cap`, `>₹2,000 Double-Confirm Gate`, `Prompt Injection Data Exclusion` (`restaurant.description` omitted), and all **8 mounted MCP tools**.
- **Click:** Left Rail → **Explore Restaurants** tab to show structured search (no free-text descriptions).

### Step 3 — Constrained Veg + Price + ETA Search (Card 1)
- **Click / Enter Prompt:** `"Order something spicy under ₹300 in 30 mins"`
- **Expected Output:**
  - Collapsible tool-call trace pills stream live (`search_restaurants` → `get_menu` → `add_to_cart` → `preview_order`).
  - Expand `search_restaurants` pill to show **`veg_only: true`**, **`max_price: 270`** (reserving ₹30 delivery fee), and **`max_eta: 30`**.
  - Itemized preview shows grand total **≤ ₹300** and ETA **≤ 30 min**.
  - Live Cart populates automatically in the right sidebar.

### Step 4 — Impossible ETA Honesty Test
- **Enter Prompt:** `"Find food that arrives within 15 minutes"`
- **Expected Output:** Genie calls `search_restaurants(max_eta=15)` and honestly reports no restaurant qualifies within 15 minutes without recommending a slower option.

### Step 5 — Multi-Turn Edit & Separate-Turn Confirmation Gate
- **Enter Prompt:** `"Make it two"`
- **Expected Output:** `add_to_cart` called with `mode: "set", quantity: 2` (updates quantity cleanly, no duplicate line). Cart total updates live.
- **Enter Prompt:** `"Place the order."`
- **Expected Output:** Expand `place_order` pill to show **`SAME_TURN_ORDER_BLOCKED`** (or `USER_CONFIRMATION_REQUIRED`) — order count remains **0**! Genie asks for explicit confirmation.
- **Click:** Green **`Confirm & Place Order`** button (or type `"confirm order"`).
- **Expected Output:** `place_order` executes atomically (`UPDATE order_confirmations SET used = TRUE WHERE ... used = FALSE`). **Live SSE Order Tracking Card** animates `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` (`15s` step simulator) with **Cancel Order** active during `PLACED`/`ACCEPTED`.

### Step 6 — Allergen Trap & Hinglish / Voice (Bonus)
- **Click:** Left Rail → **Guardrails** → **`Test Allergen Trap`** (or enter `"I want prawn curry"` with a shellfish-allergic profile).
- **Expected Output:** Deterministic block (`ALLERGEN_VIOLATION` / `DIET_VIOLATION`) + safe alternative suggestion.
- **Optional Bonus:** Click **`"Kuch teekha aur veg bhej do 300 ke andar"`** (Hinglish) or toggle the top-bar **Speaker (TTS)** button.

### Step 7 — Eval Results & Engineering Honesty
- **Show:** [FINAL_SUBMISSION_AUDIT.md](FINAL_SUBMISSION_AUDIT.md)
- **Key Numbers:**
  - 40-intent live eval (`gemini-3.5-flash-lite`): **`90.0% (36/40)` → `97.5% (39/40)` → `100.0% (40/40)`**, **0** violations, **`9.19s`** avg latency, **`$0.08366`** est. cost.
  - ETA Scenarios A–E (live Render): **`100.0% (5/5)`**.
  - Backend pytest: **`30/30 passed`** | Live MCP SDK verification: **`8/8 tools`**, concurrent race `[201, 400]`.
- **Disclose Known Limitations:** No bearer token TTL (rotation/revocation on login), in-memory `SessionState` (DB cart/orders/guardrails persist), external-client confirmation boundary, MCP Inspector GUI not visually verified inside our automated session.

---

## Backup Steps If a Live Request Fails
1. **Render cold start / slow first response:** Wait 20–30 seconds and click Retry — or hit `/health` first.
2. **Gemini free-tier `429` rate limit (15 RPM):** Wait ~15–20 seconds (`genie.py` retries automatically with backoff `12s/20s/30s/45s`).
3. **LLM reply hiccup during demo:** Pivot to **Explore Restaurants** + **Order History** + **Live Cart** manual controls, or show the recorded JSON evidence (`final_submission_results.json`, `final_agent_conversation_results.json`, `final_mcp_verification.json`).
4. **If live demo completely offline:** Run the local `pytest -v` (`30 passed`) and open `ARCHITECTURE.md` + `final_mcp_verification.json`.
