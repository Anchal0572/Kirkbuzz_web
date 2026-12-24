# Krikbuzz Live

A real-time, mobile-first cricket match centre with AI commentary, intent-verified match Q&A, over predictions, live leaderboard, moderated fan chat, and offline-ready PWA support.

## Live Link
- **Production URL (Render):** `https://<your-render-service>.onrender.com` *(replace after deploying via `render.yaml`)*
- **GitHub Repo:** https://github.com/Anchal0572/Kirkbuzz_web

## Test Logins (Demo Only — Used Nowhere Else)
> These are demo-only accounts intended solely for testing this competition app. Do **not** reuse these passwords anywhere else.

| Role | Email | Password |
|---|---|---|
| Demo Fan | `fan-demo@krikbuzz.live` | `KrikFanDemo#2026` *(sign up once if DB is fresh)* |
| Demo Admin | Set `ADMIN_EMAIL` in `.env` (e.g. `admin-demo@krikbuzz.live`) | Set `ADMIN_PASSWORD` in `.env` (e.g. `KrikAdminDemo#2026`) |

---

## Feature Status Table

| Feature | Status | Notes |
|---|---|---|
| Health check (`GET /api/health`) | Done | Returns `{"status":"ok"}` |
| Auth (signup/login, Bearer JWT, roles) | Done | `bcrypt`, email/password/name validation, login rate limit (`429`), prod `JWT_SECRET` guard |
| Live Demo Match (`demo`, 2.5s simulator) | Done | Match cycles (2 innings), target chase end, strike rotation, per-match queue |
| Bounded Replay (`GET /balls`, `WS /ws`) | Done | `since=0` → current cycle; `since>0` → gapless/deduped `seq > since` |
| Mobile-first Dark UI (`360px`) | Done | Focus trap + `Escape` in auth modal, wicket-only screen reader announcements |
| Over Predictions & Leaderboard | Done | Strict next unstarted over (`403` otherwise), `10/3/0` idempotent scoring, live WS updates |
| Fan Chat & Moderation | Done | `5 req / 10s` (`429`), whole-word + spaced-letter EN/Hinglish list + Gemini (`422`) |
| Ask The Match (AI) | Done | LLM maps `{intent, player}` only; code computes every answer from DB balls |
| 3-Style AI Commentary | Done | Instant templates, background batches, `429` backoff, contradiction guard |
| Persisted Innings Summary | Done | Exactly 3 fact-verified highlights saved & served via `GET /api/matches/:id/summary` |
| Win Probability Estimate | Done | Labelled `"estimate"`, clamped `1–99`, zero-division safe |
| Debug Page (`/debug`, `GET /api/debug`) | Done | Uses `countBalls()`, no secrets or user data |
| Web Push Wicket Alerts + Offline SW | Done | Permission asked only on button click; caches shell & last scorecard |
| GitHub Actions CI + Render Blueprint | Done | `.github/workflows/ci.yml` & `render.yaml` |

---

## Bounded Replay Rule
All balls are permanently stored in the database with an ever-increasing `seq` and a `cycle` number (each match cycle is 2 innings; after innings 2 ends, a new cycle starts at `innings = 1` while `seq` keeps increasing).
- When `since` is **missing or `0`** (`GET /api/matches/:id/balls` or `WS /ws?matchId=<id>&since=0`), the server replays only the **current match cycle** starting from its first ball.
- When `since > 0`, the server sends **every ball with `seq > since` in ascending order** before streaming live balls (gapless and deduplicated).

---

## API Contract

| Method & Path | Auth | Status Codes |
|---|---|---|
| `GET /api/health` | Public | `200 {"status":"ok"}` |
| `POST /api/auth/signup` | Public | `201`, `400`, `409` |
| `POST /api/auth/login` | Public | `200`, `400`, `401`, `429` |
| `GET /api/auth/me` | Bearer JWT | `200`, `401` |
| `GET /api/matches` | Public | `200` |
| `GET /api/matches/:id` | Public | `200`, `404` |
| `GET /api/matches/:id/balls?since=<seq>` | Public | `200`, `404` |
| `GET /api/matches/:id/summary` | Public | `200`, `404` |
| `GET /api/matches/:id/leaderboard` | Public | `200` |
| `POST /api/matches/:id/predictions` | Bearer JWT | `201`, `400`, `401`, `403`, `404`, `409` |
| `GET /api/matches/:id/predictions/me` | Bearer JWT | `200`, `401` |
| `GET /api/matches/:id/chat` | Public | `200` |
| `POST /api/matches/:id/chat` | Bearer JWT | `201`, `400`, `401`, `404`, `422`, `429` |
| `POST /api/matches/:id/ask` | Bearer JWT | `200`, `400`, `401` |
| `POST /api/matches/:id/simulate` | Admin JWT | `200`, `401`, `403`, `404` |
| `GET /api/debug` | Public | `200` |
| `GET /api/push/vapid-public-key` | Public | `200` |
| `POST /api/push/subscribe` | Public | `201`, `400` |
| `WS /ws?matchId=<id>&since=<seq>` | Public | Streams `ball`, `commentary`, `leaderboard`, `chat`, `innings_summary` |

---

## Local Setup & Commands

```bash
# 1. Configure environment
cp .env.example .env

# 2. Install dependencies
npm run install:all

# 3. Build frontend & start single server (UI + /api + /ws)
npm run build
npm start

# 4. Run tests
npm test --prefix server
npm test --prefix client

# 5. Run 30k-ball / 50-client WS load test
node scripts/loadTest.mjs

# 6. Run strict judge verifier against a live server
BASE_URL=https://<your-app>.onrender.com ADMIN_EMAIL=... ADMIN_PASSWORD=... node scripts/verify.mjs
```

---

## Environment Variables (`.env.example`)

| Variable | Description |
|---|---|
| `PORT` | Server port (default `5000`; auto-set by Render) |
| `NODE_ENV` | `development` or `production` |
| `MONGODB_URI` | MongoDB Atlas URI (falls back to in-memory store when unset locally) |
| `JWT_SECRET` | **Required in production** — server refuses to start without it |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Seeded admin account credentials |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | Primary LLM (default `gemini-3.5-flash-lite`) |
| `GROQ_API_KEY` / `GROQ_MODEL` | Fallback LLM (default `openai/gpt-oss-120b`) |
| `CLIENT_ORIGIN` | Allowed dev CORS origin (`http://localhost:5173`) |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | Web Push VAPID config |

---

## AI Usage Log

| Tool | What It Was Used For |
|---|---|
| Coding Assistant (Antigravity / Gemini) | Scaffolding phases, writing Express/WS/React modules, debugging edge cases (cycle rollover, moderation false positives, summary timing), writing Vitest/Supertest tests, load test script, and docs (`README.md`, `ARCHITECTURE.md`, `WALKTHROUGH.md`). |
| Google Gemini API (`gemini-3.5-flash-lite`, runtime) | Primary runtime provider for intent classification (`Ask The Match`), 3-style commentary batching, chat moderation fallback, and 3-highlight innings summaries. |
| Groq API (`openai/gpt-oss-120b`, runtime) | Automatic runtime fallback when Gemini fails or times out. |

See [ARCHITECTURE.md](ARCHITECTURE.md) for the full system design, data model, and 100,000-fan scaling analysis, and [WALKTHROUGH.md](WALKTHROUGH.md) for interview explanations.
