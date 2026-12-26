# Twiggy Genie — Final Pre-Submission Report

- **Date:** 2026-12-26
- **Repository:** https://github.com/saima2501/Twiggy-Genie
- **Branch:** `main`
- **Expected & Actual Latest Commit:** `9a980fcd075d9a21ae8e9e06c0da98b02c3fd578` (`9a980fc`)
- **Frontend (Vercel):** https://twiggy-genie-eta-three.vercel.app
- **Backend (Render):** https://twiggy-genie-backend-kypr.onrender.com
- **MCP Endpoint:** `https://twiggy-genie-backend-kypr.onrender.com/mcp`

> **Zero application code was modified** during this verification-only pass.

---

## 1. GitHub Verification

| Check | Status | Evidence |
| --- | :---: | --- |
| Local HEAD matches expected `9a980fc` | **VERIFIED** | `9a980fcd075d9a21ae8e9e06c0da98b02c3fd578` |
| Remote `origin/main` matches `9a980fc` | **VERIFIED** | `git ls-remote origin refs/heads/main` → `9a980fcd075d9a21ae8e9e06c0da98b02c3fd578` |
| Working tree clean prior to new reports | **VERIFIED** | `git status --short` returned empty |
| `final_submission_results.json` on `origin/main` | **VERIFIED** | `PRESENT` |
| `final_agent_conversation_results.json` on `origin/main` | **VERIFIED** | `PRESENT` |
| `final_mcp_verification.json` on `origin/main` | **VERIFIED** | `PRESENT` |
| `FINAL_SUBMISSION_AUDIT.md` on `origin/main` | **VERIFIED** | `PRESENT` |
| `JUDGE_WALKTHROUGH.md` on `origin/main` | **VERIFIED** | `PRESENT` |

---

## 2. Vercel Production Verification

| Check | Status | Evidence |
| --- | :---: | --- |
| Public frontend URL loads `200` | **VERIFIED** | `GET https://twiggy-genie-eta-three.vercel.app/` → `200` (`33,884` bytes) |
| Active aliased production deployment is `Ready` | **VERIFIED** | `dpl_BNZrFZbSWSGAxnFqZVfix2qnusgJ` (`status: ● Ready`, aliased to `twiggy-genie-eta-three.vercel.app`, built from `frontend/` via CLI on `ec7d2cd` — no frontend code changed since) |
| Frontend bundle points to live Render backend | **VERIFIED** | `FRONTEND_POINTS_TO_RENDER=True` (embeds `https://twiggy-genie-backend-kypr.onrender.com`) |
| Render backend health check | **VERIFIED** | `GET /health` → `200 {"status":"ok"}` |
| **Latest Git-triggered auto-deployment (`9a980fc`)** | **FAILED** | `twiggy-genie-pmdx52fav-saima2501s-projects.vercel.app` errored in `5s`: `[Error: > Couldn't find any 'pages' or 'app' directory. Please create one under the project root]` |

**Root Cause of Vercel Git Auto-Deploy Failure:**
Vercel's Git integration **Root Directory** is unset (pointing to repo root `/`) instead of `frontend`. The 4 Git-triggered deploys since CLI deploy `dpl_BNZrFZbSWSGAxnFqZVfix2qnusgJ` all failed in `5s` for this exact reason. *(Per instructions, Vercel configuration was NOT modified and no redeploy was triggered.)*

**Exact Manual Fix Required (10 seconds):**
1. Open Vercel Dashboard → Project **`twiggy-genie`** → **Settings** → **General** → **Root Directory**.
2. Set Root Directory to **`frontend`** and click **Save**.
3. Trigger **Redeploy** on the latest `main` commit.

---

## 3. Judge Walkthrough Review

Read complete [JUDGE_WALKTHROUGH.md](JUDGE_WALKTHROUGH.md) (62 lines) and cross-checked against actual code and deliverables:

| Check | Status | Notes |
| --- | :---: | --- |
| Live URLs accurate | **VERIFIED** | Vercel, Render, `/mcp`, GitHub URLs match live services |
| Demo steps match implementation | **VERIFIED** | Quick Demo, Guardrails tab, Explore tab, ToolCallPill, `Confirm & Place Order`, SSE OrderTrackingCard |
| Auth & user isolation covered | **VERIFIED** | `POST /api/eval/token`, SHA-256 `token_hash`, Bearer auth on `/mcp` |
| Veg, price, diet & allergen filters covered | **VERIFIED** | `veg_only=true`, `max_price=270` (`300-30`), Jain, Allergen Trap |
| ETA filtering covered | **VERIFIED** | `max_eta=30` and impossible `max_eta=15` |
| All 8 MCP tools accurately described | **VERIFIED** | Matches `backend/app/services/mcp_server.py` |
| Preview-before-order & separate-turn confirmation | **VERIFIED** | Gate 1 `SAME_TURN_ORDER_BLOCKED`, atomic `UPDATE ... used = FALSE`, `>₹2,000` double-confirm |
| Known limitations disclosed | **VERIFIED** | Token TTL, in-memory `SessionState`, external MCP boundary, GUI Inspector note |
| Live browser rehearsal performed in this session | **NOT VERIFIED** | Disclosed honestly in [FINAL_DEMO_CHECKLIST.md](FINAL_DEMO_CHECKLIST.md) |

Created [FINAL_DEMO_CHECKLIST.md](FINAL_DEMO_CHECKLIST.md).

---

## 4. Deliverables Cross-Check

All five JSON/Markdown deliverables were parsed and cross-checked for exact consistency:

| Claim / Artifact | Status | Verified Value |
| --- | :---: | --- |
| Live 40-intent eval (`final_submission_results.json`) | **VERIFIED** | `40` executed, `40` passed, `0` failed, `100.0%`, `0` violations, `avg_tool_calls=3.58`, `avg_latency_s=9.186`, `est_cost_usd=0.083661` |
| ETA compliance in `final_submission_results.json` | **VERIFIED** | `1/1` (`100.0%`) |
| ETA Scenarios A–E (`evals/eta_results.json`) | **VERIFIED** | `5/5` (`100.0%`), `0` failed |
| 7-turn live conversation (`final_agent_conversation_results.json`) | **VERIFIED** | `7/7` HTTP `200`, `commit=04d3a10`, `total`: `154 → 154 → 178 (eta=29) → 326 → 474 → 474 → 474`, `orders=0` on all 7 turns |
| MCP tools (`final_mcp_verification.json`) | **VERIFIED** | `8/8` discovered, `8/8` `valid_ok=True`, `8/8` `has_output_schema=True`, `rest_vs_mcp_parity.exact_match=True` (`['R109', 'R007', 'R103']`) |
| Auth & confirmation security (`final_mcp_verification.json`) | **VERIFIED** | Missing/invalid `/mcp` `401`, login rotates token, old revoked token `401` on REST & MCP, `cart_mutation_invalidates_confirmation=True`, concurrent `[201, 400]`, replay `INVALID_OR_EXPIRED_CONFIRMATION`, cross-user `400`/`404` |
| Backend pytest suite *(verified earlier on unchanged code)* | **VERIFIED** | `30 passed in 46.51s` |
| Frontend production build *(verified earlier on unchanged code)* | **VERIFIED** | `npm run build` exited `0` (0 TypeScript/lint/build errors) |
| Vercel-to-Render connectivity | **VERIFIED** | `FRONTEND_POINTS_TO_RENDER=True`, live CORS `200` (`ACAO=*`) |
| MCP Inspector GUI click-through | **NOT VERIFIED** | Explicitly marked `NOT_VERIFIED` in `final_mcp_verification.json` |

---

## 5. Security Scan

Scanned **10 files** (`final_submission_results.json`, `final_agent_conversation_results.json`, `final_mcp_verification.json`, `FINAL_SUBMISSION_AUDIT.md`, `JUDGE_WALKTHROUGH.md`, `evals/eta_results.json`, `evals/results.json`, `evals/results_run1.json`, `README.md`, `ARCHITECTURE.md`) against regexes for Google `AQ.`, OpenAI `sk-`, Groq `gsk_`, Google `AIza`, raw `Bearer` tokens, hardcoded passwords, and non-local Postgres credentials:

| Check | Status | Result |
| --- | :---: | --- |
| Secret scan across deliverables & docs | **VERIFIED** | **`TOTAL_SECRET_HITS = 0`** |
| Real money / real food orders placed | **VERIFIED** | None (test users & synthetic dataset only) |
| Existing evidence files preserved | **VERIFIED** | None modified or overwritten |

---

## 6. Known Limitations

1. **Vercel Git Root Directory misconfiguration (`FAILED` auto-deploy):** Git auto-deploys fail in `5s` because Root Directory is unset instead of `frontend`. Live site `https://twiggy-genie-eta-three.vercel.app` continues serving the healthy CLI-deployed `dpl_BNZrFZbSWSGAxnFqZVfix2qnusgJ` (`Ready`).
2. **MCP Inspector GUI:** `NOT_VERIFIED` visually (verified via official Python MCP SDK `ClientSession` + `streamable_http_client`).
3. **Bearer token TTL:** Not implemented (tokens rotate/revoke on login, stored only as SHA-256 `token_hash`).
4. **In-memory `SessionState`:** Conversation history resets across worker restarts (carts, orders, confirmations, profiles, and guardrails persist in PostgreSQL).
5. **Expired `confirmation_id`:** Verified locally in pytest (`test_expired_confirmation_rejected`); live TTL is `300s`.
6. **External-client confirmation boundary:** Server guarantees preview-before-buy, fingerprint integrity, and atomic single-use consumption, but cannot cryptographically verify a human clicked "yes" inside third-party clients.
7. **Live browser rehearsal:** Not performed inside this automated pass.

---

## 7. Final Submission Verdict

**Verdict: `READY WITH KNOWN LIMITATIONS`**

**Why:**
- GitHub `main` (`9a980fc`), all 5 deliverables, secret scan (`0` hits), Render backend (`200`), live MCP SDK (`8/8`), 40-intent live eval (`40/40`), ETA scenarios (`5/5`), 7-turn conversation (`7/7`), backend tests (`30/30`), and active Vercel site (`200`, `Ready`, pointing to Render) are all **VERIFIED**.
- **Not marked unconditional `READY`** because: (1) Vercel Git auto-deploy Root Directory needs to be set to `frontend` so future pushes deploy cleanly, (2) MCP Inspector GUI and live browser rehearsal were not performed here, and (3) documented design limitations (no token TTL, in-memory `SessionState`).

### Note on Pushing These Two New Reports
Because the Vercel Git auto-deploy check **FAILED** (Root Directory unset), I did **not** commit or push `FINAL_DEMO_CHECKLIST.md` and `FINAL_PRE_SUBMISSION_REPORT.md` yet — pushing would trigger another `5s` failed Vercel auto-deploy notification. Once you set Vercel's Root Directory to `frontend` (or tell me to push anyway), I can commit and push just these two Markdown reports.

**Development is now stopped.**
