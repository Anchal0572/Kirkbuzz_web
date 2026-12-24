# Krikbuzz Live

A real-time, mobile-first cricket match centre with AI commentary, fact-verified match Q&A, over predictions, live leaderboard, moderated fan chat, and offline-ready PWA support.

## Live Link
- **Production URL (Render):** `https://<your-render-service>.onrender.com` *(replace after deploying to Render)*
- **GitHub Repo:** https://github.com/Anchal0572/Kirkbuzz_web

---

## Bounded Replay Rule
All balls are permanently stored in the database with an ever-increasing `seq` and a `cycle` number (each match cycle is 2 innings; after innings 2 ends, a new cycle starts at `innings = 1` while `seq` keeps increasing).
- When `since` is **missing or `0`** (`GET /api/matches/:id/balls` or `WS /ws?matchId=<id>&since=0`), the server replays only the **current match cycle** starting from its first ball.
- When `since > 0`, the server sends **every ball with `seq > since` in ascending order** before streaming live balls (gapless and deduplicated).

---

## Architecture Diagram

```mermaid
flowchart LR
  U["Browser / Mobile PWA (React + Vite + Tailwind)"] -->|REST /api/*| E["Express Server (server/src/app.js)"]
  U <-->|WebSocket /ws?matchId=demo&since=seq| WS["ws Server (matchSocket.js)"]
  E --> SIM["2.5s Demo Simulator (simulator.js)"]
  SIM -->|1. Save first| DB["MongoDB Atlas (Mongoose)"]
  SIM -->|2. Emit event| WS
  SIM -->|Background batch| AI["Centralized AI Gateway (server/utils/ai.js)"]
  E --> MOD["Chat Moderation (Local + AI)"]
  E --> ASK["Ask The Match (Facts + Number Verifier)"]
  MOD --> AI
  ASK --> AI
  AI --> G["Gemini (Primary)"]
  AI -.->|Fallback| GR["Groq (Backup)"]
  SIM -->|On wicket| WP["Web Push (VAPID)"]
```

---

## API Contract

| Method & Path | Auth | Purpose |
|---|---|---|
| `GET /api/health` | Public | Returns `{"status":"ok"}` |
| `POST /api/auth/signup` | Public | `{email,password,name}` → `201 {"token","user"}` (always forces `role: "fan"`) |
| `POST /api/auth/login` | Public | `{email,password}` → `200 {"token","user"}` |
| `GET /api/matches` | Public | Lists matches (`demo` always live) with computed scorecard & win estimate |
| `GET /api/matches/:id/balls?since=<seq>` | Public | Sorted balls with `seq > since` |
| `WS /ws?matchId=<id>&since=<seq>` | Public | Replays missed balls then streams live balls (`type: "ball"`), `commentary`, `leaderboard`, `chat`, `innings_summary` |
| `POST /api/matches/:id/predictions` | Bearer JWT | `{innings,over,bucket}` (`"0-5"`, `"6-10"`, `"11+"`); `403` if over started, `409` if duplicate |
| `GET /api/matches/:id/predictions/me` | Bearer JWT | Current user's predictions |
| `GET /api/matches/:id/leaderboard` | Public | Ranked leaderboard (exact=10, adjacent=3, else=0; idempotent scoring) |
| `GET /api/matches/:id/chat` | Public | Recent 50 chat messages |
| `POST /api/matches/:id/chat` | Bearer JWT | `{text}` (1–300 chars), rate-limited `5/10s` (`429`), moderated (`422`) |
| `POST /api/matches/:id/ask` | Bearer JWT | `{question}` → `{"answer"}` (fact-verified; missing data → `"Data me nahi hai"`) |
| `POST /api/matches/:id/simulate` | Admin JWT | Adds next ball immediately (`401` no/bad token, `403` fan, `200` admin) |
| `GET /api/debug` | Public | Safe diagnostics: `totalBalls`, `wsClients`, `secondsSinceLastBall`, `llmCalls`, `predictionsScored` |
| `GET /api/push/vapid-public-key` | Public | Returns VAPID public key |
| `POST /api/push/subscribe` | Public | Stores Web Push subscription |

---

## Environment Variables (`.env.example`)

| Variable | Description |
|---|---|
| `PORT` | Server port (default `5000`; auto-set by Render) |
| `NODE_ENV` | `development` or `production` |
| `MONGODB_URI` | MongoDB Atlas connection string (optional locally; falls back to in-memory store for tests) |
| `JWT_SECRET` | Secret key for signing Bearer JWTs |
| `ADMIN_EMAIL` | Seeded admin account email |
| `ADMIN_PASSWORD` | Seeded admin account password |
| `GEMINI_API_KEY` | Google AI Studio Gemini API key (primary LLM) |
| `GEMINI_MODEL` | Gemini model name (default `gemini-3.5-flash-lite`) |
| `GROQ_API_KEY` | Groq API key (fallback LLM) |
| `GROQ_MODEL` | Groq model name (default `llama-3.3-70b-versatile`) |
| `CLIENT_ORIGIN` | Allowed CORS origin for local dev (`http://localhost:5173`) |
| `VAPID_PUBLIC_KEY` | Web Push public key (`npx web-push generate-vapid-keys`) |
| `VAPID_PRIVATE_KEY` | Web Push private key |
| `VAPID_SUBJECT` | Contact URI (e.g., `mailto:admin@krikbuzz.live`) |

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

# 4. Run full Vitest + Supertest suite (43 tests)
npm test --prefix server

# 5. Run live judge verification script
BASE_URL=https://<your-app>.onrender.com ADMIN_EMAIL=... ADMIN_PASSWORD=... node scripts/verify.mjs
```

---

## What Is Different
- **Raw `ws` (no Socket.IO) with gapless replay-to-live buffer:** Live balls emitted during async DB replay are buffered and flushed sorted/deduped by `seq` so reconnecting clients never see a gap or duplicate.
- **Anti-hallucination AI Q&A:** Match facts are computed deterministically from DB balls; every number in the LLM's output is verified against those facts before returning, preventing prompt-injected numbers.
- **Zero-wait 3-style commentary:** Template lines (`Hinglish`, `Pro`, `Short`) ship instantly with every ball; LLM upgrades them in background batches only when viewers are connected.
- **Idempotent prediction scoring:** Atomic pending→scored transition prevents double points even on restarts or repeated calls.
- **Local-first Hinglish + English moderation:** Catches spacing/leetspeak tricks (`f*u*c*k`, `b.h.o.s.d.i`) even if Gemini fails or times out, while allowing normal cricket talk (`"he killed that bowler"`).

## Known Limitations
- **In-memory fallback & push subscriptions:** When `MONGODB_URI` is unset, users/matches/balls use in-memory maps; Web Push subscriptions are also stored in memory (reset on server restart).
- **Single-instance WS broadcast:** Current `EventEmitter` broadcasts within a single Node process (horizontal scaling would add Redis pub/sub).
- **iOS Web Push:** Requires iOS 16.4+ and the site added to the Home Screen as a standalone PWA (not supported in a normal Safari tab).
- **Render Free Tier cold start:** Free web services spin down after inactivity, pausing the simulator until woken.
