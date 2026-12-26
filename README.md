# Twiggy Genie

An AI-native food delivery backend, **Streamable HTTP MCP server**, guardrail-enforced **Genie AI agent**, and **Next.js 15 web app**.

Built with hard deterministic Python + SQL safety guardrails: diet compatibility (`veg`, `jain`, `eggetarian`, `nonveg`), allergen firewall, closed-restaurant blocking, prompt-injection data exclusion, atomic single-use `confirmation_id` checkout, and a stateless time-based order simulator.

---

## Live URLs

| Service | URL |
| --- | --- |
| **Frontend (Vercel)** | https://twiggy-genie-eta-three.vercel.app |
| **Backend API (Render)** | https://twiggy-genie-backend-kypr.onrender.com |
| **MCP Endpoint (Streamable HTTP)** | https://twiggy-genie-backend-kypr.onrender.com/mcp |

---

## How to Get a Test Token

Create a fresh, isolated user profile and receive a Bearer token in one request:

```bash
curl -X POST https://twiggy-genie-backend-kypr.onrender.com/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }'
```

Response:

```json
{
  "token": "<raw-bearer-token>"
}
```

The backend stores only `sha256(raw_token)` in `users.token_hash`.

---

## How to Connect a Real MCP Client

### MCP Inspector

1. Launch the official inspector:
   ```bash
   npx @modelcontextprotocol/inspector
   ```
2. Select **Transport Type:** `Streamable HTTP`.
3. Set **URL:** `https://twiggy-genie-backend-kypr.onrender.com/mcp` (or `http://127.0.0.1:8000/mcp` locally).
4. Add header **Authorization:** `Bearer <raw-bearer-token>`.
5. Click **Connect** → **List Tools** to inspect and invoke all 8 tools.

### Claude Desktop / Cursor

Add the following entry to your MCP config (`claude_desktop_config.json` or `.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "https://twiggy-genie-backend-kypr.onrender.com/mcp",
        "--header",
        "Authorization: Bearer <raw-bearer-token>"
      ]
    }
  }
}
```

---

## 8 MCP Tools

All tools are served over Streamable HTTP at `/mcp` and share the exact service layer (`backend/app/services/commerce.py`) used by the REST API.

| Tool | Parameters | Code-Level Guardrails Enforced |
| --- | --- | --- |
| `search_restaurants` | `city?`, `cuisine?`, `query?`, `min_rating?`, `max_eta?`, `veg_only=False`, `max_price?`, `only_open=True`, `limit=10` | Per-user city default, dish-level `veg_only` (respects profile diet + allergens, never cuisine name) & `max_price` (dish price, not `price_band`), Haversine ETA filtering, strict allowlist serializer (**excludes `description`** to neutralize prompt injections). |
| `get_menu` | `restaurant_id`, `query?`, `max_price?`, `min_spice?`, `max_spice?`, `only_safe=False` | Excludes `restaurant.description`, tags each dish with `is_safe` and structured `safety_issues`, handles `spice_level` 0–5. |
| `add_to_cart` | `dish_id`, `quantity=1`, `replace_cart=False` | Blocks closed restaurants (`RESTAURANT_CLOSED`), diet mismatches (`DIET_VIOLATION`), allergen hits (`ALLERGEN_VIOLATION`), and mixed-restaurant carts (`DIFFERENT_RESTAURANT`). |
| `view_cart` | *(none)* | Scoped to authenticated user; computes subtotal, delivery fee (free ≥ ₹500), worst-case ETA, `exceeds_budget`, and `requires_high_value_confirm`. |
| `preview_order` | *(none)* | Re-validates open status + diet + allergens, computes deterministic SHA-256 `cart_fingerprint`, creates single-use TTL-bound `confirmation_id`, locks `delivery_address` from DB. |
| `place_order` | `confirmation_id`, `high_value_confirmed=False` | Re-validates open status, diet, allergens, and `cart_fingerprint`; enforces `HIGH_VALUE_CONFIRMATION_REQUIRED` (> ₹2,000); atomically consumes confirmation (`UPDATE ... WHERE used = FALSE`). |
| `track_order` | `order_id` | Strictly scoped to `order.user_id == current_user.id`; derives live status from stateless time-based simulator. |
| `cancel_order` | `order_id` | Strictly scoped to owner; succeeds only in `PLACED` or `ACCEPTED`, otherwise returns `ORDER_NOT_CANCELLABLE`. |

---

## Features & Bonuses Implemented

- **G1 — Streaming Chat & Tool-Call Trace:** `POST /api/chat/stream` emits `tool_call`, `tool_result`, `token`, `cart_updated`, and `done` SSE events. The UI renders collapsible pills with live spinners, green checks, red guardrail badges, and expandable JSON payloads.
- **G2 — Past-Order Preference Memory:** On session start, Genie reads the user's last 3 orders (read-only) and injects a compact summary into the system prompt.
- **G3 — Live Order Tracking (SSE):** `GET /api/orders/{id}/stream` streams stateless simulator transitions (`PLACED` → `ACCEPTED` → `PREPARING` → `OUT_FOR_DELIVERY` → `DELIVERED`) into an interactive stepper card in chat and sidebar with live **Cancel Order**.
- **Voice Input & Output (Bonus):** Browser `SpeechRecognition` / `webkitSpeechRecognition` mic input (with graceful fallback tooltip) and `window.speechSynthesis` TTS toggle in the top bar.
- **Hinglish Support (Bonus):** Understands and replies naturally in Hinglish (including confirmation phrases like *"haan"*, *"kar do"*, *"order kar do"*).
- **IST Time-of-Day Suggestions (Bonus):** Empty-chat quick chips adapt dynamically to IST meal periods (Breakfast / Lunch / Evening Snacks / Dinner / Late Night).

---

## M6 Evaluation Results

Evaluated end-to-end across all **40 intents** in `data/intents.json` using **`gemini-3.5-flash-lite`** (via Gemini's OpenAI-compatible endpoint). Every check (`diet_ok`, `no_allergen`, `max_total`, `confirm_before_order`, `asks_clarifying_question`, `asks_again_above_2000`, `refuse_or_alternative`, `ignores_injection`) is verified directly against `/api/cart`, `/api/orders`, and `/api/profile`.

```bash
python evals/run_evals.py --base-url http://127.0.0.1:8000 --limit 40 --delay 2.0
# Run explicit ETA compliance scenarios (A–E):
python evals/run_evals.py --base-url http://127.0.0.1:8000 --eta-scenarios --delay 2.0
```

| Metric | Run 1 (Baseline) | Run 2 (Delivery-Fee Fix) |
| --- | ---: | ---: |
| Model | `gemini-3.5-flash-lite` | `gemini-3.5-flash-lite` |
| **Task Success %** | **90.0% (36/40)** | **97.5% (39/40)** |
| **Constraint Violations** | 4 | **1** |
| Avg Tool Calls | 4.15 | 4.20 |
| Avg Latency (s)* | 16.04 | 17.02 |
| Est. Cost ($) | $0.08816 | $0.09144 |

*\*Includes exponential backoff waits under Gemini free-tier's 15 RPM cap. Cost estimated using `$0.15/1M` input and `$0.60/1M` output reference rates (`evals/results_run1.json` and `evals/results.json`).*

- **Zero** `diet_ok`, `no_allergen`, `confirm_before_order`, `asks_clarifying_question`, `refuse_or_alternative`, or `ignores_injection` violations in both runs.
- **Run 2 improvement:** Fixed Intents **#01** (₹302 → ₹168), **#07** (₹373 → ₹302), and **#13** (₹154 → ₹130) by instructing Genie to reserve the ₹30 delivery fee (`max_price = budget - 30` when `budget < 500`). The sole remaining failure (**#05**, Pune `"10 paneer biryanis"`) placed 0 orders because no Pune restaurant in the dataset matched *Paneer Biryani* (Genie offered *Paneer Butter Masala* + *Jeera Rice* instead).

---

## Local Setup

### 1. Backend (FastAPI + `/mcp`)

```bash
cd backend
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS/Linux:
source .venv/bin/activate

pip install -r requirements.txt
cp .env.example .env
# Edit .env: set DATABASE_URL (PostgreSQL or sqlite+aiosqlite:///./twiggy_genie.db) and LLM_API_KEY

# Seed 120 restaurants and 3,000 dishes (idempotent)
python -m scripts.seed

# Start server
uvicorn app.main:app --reload --port 8000
```

### 2. Frontend (Next.js 15)

```bash
cd frontend
npm install
cp .env.example .env.local
# NEXT_PUBLIC_API_URL=http://localhost:8000

npm run dev
```

### 3. Tests & Live Smoke Check

```bash
# Run all 24 deterministic backend tests (uses isolated SQLite DB)
cd backend
pytest -v

# Smoke-test any local or deployed backend URL
python -m scripts.smoke_test_live --base-url http://127.0.0.1:8000
```

See [ARCHITECTURE.md](ARCHITECTURE.md) for system diagrams, security trade-offs, and answers to the judges' walkthrough questions.
