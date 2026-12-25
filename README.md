# Krikbuzz Live — TypeScript Foundation

Clean, modular foundation for **Krikbuzz Live – AI Powered Real-Time Cricket Match Centre**.

## Tech Stack
- **Frontend (`client/`)**: React, Vite, TypeScript, Tailwind CSS v4, Axios, Socket.IO Client
- **Backend (`server/`)**: Node.js, Express, TypeScript, PostgreSQL, Prisma ORM, Socket.IO
- **Auth & AI (configured in `.env.example`)**: JWT, `bcryptjs`, Gemini API
- **Tooling**: ESLint, Prettier

## Folder Structure
```
Krikbuzz_project/
├── client/
│   ├── src/
│   │   ├── api/client.ts          # Axios client + interceptors
│   │   ├── hooks/useSocketStatus.ts
│   │   ├── App.tsx                # Responsive application shell
│   │   ├── main.tsx
│   │   └── index.css              # Tailwind CSS entry
│   ├── eslint.config.mjs
│   ├── package.json
│   ├── tsconfig.json
│   └── vite.config.ts
├── server/
│   ├── prisma/schema.prisma       # PostgreSQL Prisma schema
│   ├── src/
│   │   ├── config/env.ts
│   │   ├── middlewares/errorHandler.ts
│   │   ├── routes/health.routes.ts
│   │   ├── app.ts
│   │   └── index.ts               # Express + Socket.IO entry
│   ├── eslint.config.mjs
│   ├── package.json
│   └── tsconfig.json
├── .env.example
├── .gitignore
├── .prettierrc
└── package.json
```

## Setup & Run
```bash
cd krikbuzz-ts
cp .env.example .env
npm run install:all

# Run in separate terminals
npm run dev:server   # http://localhost:5000 (GET /api/health)
npm run dev:client   # http://localhost:5173
```

## Realtime Architecture (Socket.IO)
- Clients emit `match:join` with `{ matchId, since }` (plus optional JWT in `socket.handshake.auth.token`).
- Before querying persisted deliveries, the server registers the client in `replaying: true` mode with an empty `buffer[]` so no live ball emitted during DB replay is lost.
- The server replays all balls where `sequenceNumber > since` in ascending order, flushes buffered live balls sorted by `seq` while skipping duplicates (`seq <= lastSentSeq`), emits `match:ready`, and transitions to live streaming.
- On disconnect/reconnect, `useLiveMatch.ts` automatically re-emits `match:join` with its last received `sequenceNumber` and deduplicates by `seq`.
- REST fallback endpoint: `GET /api/matches/:id/balls?since=<sequenceNumber>`.

## Scripts
- `npm run build` — Type-check & build both `server/` and `client/`
- `npm run lint` — ESLint on both `server/` and `client/`
- `npm run format` — Prettier format on both `server/` and `client/`

## PostgreSQL & Prisma Setup
1. Set `DATABASE_URL` in `.env` (never commit `.env`):
   ```env
   DATABASE_URL="postgresql://postgres:postgres@localhost:5432/krikbuzz_live?schema=public"
   ```
2. Validate schema & generate Prisma client:
   ```bash
   npm run prisma:validate --prefix server
   npm run prisma:generate --prefix server
   ```
3. Run migrations (creates all 7 tables + indexes + constraints):
   ```bash
   npm run prisma:migrate --prefix server -- --name init
   ```
4. Seed sample users (`admin@krikbuzz.live`, `fan@krikbuzz.live`), matches, innings, balls, and AI commentary:
   ```bash
   npm run prisma:seed --prefix server
   ```
