# Krikbuzz Live — AI-Powered Real-Time Cricket Match Centre

**Live Demo (Single URL — UI + `/api/*` + `/ws` + Socket.IO):** https://krikbuzz-live-jj2o.onrender.com  
**Health Check:** https://krikbuzz-live-jj2o.onrender.com/api/health  
**Database:** Neon PostgreSQL (`connected`) • **AI:** Google Gemini (`gemini-3.5-flash-lite`) • **Uptime:** Monitored every 5 min via UptimeRobot

A full-stack, real-time cricket match centre featuring an automatic ball-by-ball simulator, gapless RFC 6455 `/ws` + Socket.IO streaming, over-by-over predictions with live `10/3/0` leaderboard, moderated fan chat (`5/10s`, HTTP `422`), async Gemini AI commentary, grounded **Ask the Match** Q&A, and 3-highlight innings summaries.

## Tech Stack
- **Frontend (`client/`):** React 19, Vite, TypeScript, Tailwind CSS v4, React Router, Axios, Socket.IO Client, Lucide Icons
- **Backend (`server/`):** Node.js, Express, TypeScript, Socket.IO, PostgreSQL, Prisma ORM (with in-memory fallback when `DATABASE_URL` is unset), JWT, `bcryptjs`
- **AI:** Google Gemini API (`gemini-3.5-flash-lite` configurable via `GEMINI_MODEL`)
- **Quality:** ESLint, Prettier, `node:test` (`tsx --test`), end-to-end API audit script, 50-client Socket.IO load script

## Quick Start

```bash
cp .env.example .env
npm run install:all

# Terminal 1 — Backend (http://localhost:5000)
npm run dev:server

# Terminal 2 — Frontend (http://localhost:5173)
npm run dev:client
```

## Database Setup (PostgreSQL + Prisma)
```bash
# Set DATABASE_URL in .env first
npm run prisma:validate --prefix server
npm run prisma:generate --prefix server
npm run prisma:migrate --prefix server -- --name init
npm run prisma:seed --prefix server
```

## Key Features
| Feature | Status | Notes |
|---|---|---|
| M1 Auth & RBAC (`FAN` / `ADMIN`) | PASS | `bcryptjs`, JWT, server-side role enforcement, production `JWT_SECRET` guard |
| M2 Live Match Simulator & Balls | PASS | Deterministic 2.5s simulator, strict `sequenceNumber`, legal overs/CRR |
| M3 Realtime Socket.IO Streaming | PASS | 50-client test: `orderErrors=0`, `maxLatencyMs=19ms`, gapless reconnect replay |
| M4 Predictions & Leaderboard | PASS | `0-5`, `6-10`, `11+`, locked once over starts, **`10` exact / `3` adjacent / `0` else**, idempotent |
| M5 Moderated Fan Chat | PASS | Realtime rooms, **5/10s rate limit (`429`)**, whole-word + AI moderation (`422`), admin controls |
| M6 Gemini AI Commentary & Ask the Match | PASS | Async fire-and-forget commentary, DB-grounded Q&A, refusal/fallback guards |
| G1 Optional Redis Pub/Sub | Code Ready | Not live-enabled (requires `REDIS_URL`) |
| G2 Innings Summary (3 Highlights) | PASS (Live) | `GET /api/matches/:id/summary` + Socket.IO `innings:summary` |
| Bonus (Voice Ask, Offline PWA, Wicket Push) | Code Ready | PWA assets & VAPID key endpoint live (`200`); real-phone push/offline not yet verified on device |
| M7 Mobile UI & Accessibility | PASS | Responsive dark UI, loading/empty/error states, ARIA labels, Vitest component tests (3/3) |

## Seeded Test Logins (Demo Only — Passwords Used Nowhere Else)
> Seeded via `npm run prisma:seed --prefix server` (override via `ADMIN_EMAIL` / `ADMIN_PASSWORD` env vars in production).
- **Fan:** `fan@krikbuzz.live` / `KrikFanDemo#2026`
- **Admin:** `admin@krikbuzz.live` / `KrikAdminDemo#2026` *(or your configured `SEED_ADMIN_PASSWORD` / `ADMIN_PASSWORD`)*

## Single-URL Production Deploy (Render)
Express automatically serves `client/dist` when built, so **one single live URL** serves React UI, `/api/*`, `/ws`, and `/socket.io/`. See `render.yaml` for the exact build/start commands.

## Scripts
- `npm run build` — Build both `server/` and `client/`
- `npm run lint` — Run ESLint on `server/` and `client/`
- `npm test --prefix server` — Run all unit tests (31 tests, 6 suites, run without `DATABASE_URL`)
- `npm test --prefix client` — Run frontend component tests (3 tests, Vitest)
- `node server/scripts/auditApi.mjs` — Run end-to-end API audit (11/11 checks)
- `node server/scripts/testRealtime50.mjs` — Run 50-client Socket.IO latency & replay test

## Documentation
- [ARCHITECTURE.md](ARCHITECTURE.md)
- [API_DOCUMENTATION.md](API_DOCUMENTATION.md)
- [TESTING.md](TESTING.md)
- [AI_USAGE.md](AI_USAGE.md)
- [DEPLOYMENT.md](DEPLOYMENT.md)
