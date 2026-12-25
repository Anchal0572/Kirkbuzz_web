# Architecture — Krikbuzz Live

## System Overview

```mermaid
flowchart LR
  Client["React + Vite Client\n(client/)"] -->|REST /api/*| Express["Express + TS Server\n(server/)"]
  Client <-->|Socket.IO /| SocketIO["Socket.IO Match Rooms\n(matchSocket.ts)"]
  Express --> Auth["JWT + RBAC + Rate Limiters"]
  Express --> Services["Match / Simulator / Prediction /\nModeration / AskMatch Services"]
  Services --> Repos["Prisma Repositories\n(PostgreSQL + In-Memory Fallback)"]
  Repos --> DB[("PostgreSQL\n(Prisma ORM)")]
  Services -.->|Async / Grounded| Gemini["Google Gemini API"]
  Services --> SocketIO
```

## Data Model (`server/prisma/schema.prisma`)
7 relational models with indexes and unique constraints:
- `User` (`id`, `name`, `email` unique, `passwordHash`, `role: FAN | ADMIN`)
- `Match` (`id`, `title`, `teamA`, `teamB`, `status`, `currentInnings`)
- `Innings` (`id`, `matchId`, `inningsNumber`, `battingTeam`, `bowlingTeam`, `runs`, `wickets`, `legalBalls`) — unique `(matchId, inningsNumber)`
- `Ball` (`id`, `matchId`, `inningsId`, `sequenceNumber`, `overNumber`, `ballNumber`, `runs`, `extras`, `wicket`, `eventType`, `commentary`) — unique `(matchId, sequenceNumber)`
- `Prediction` (`id`, `userId`, `matchId`, `inningsId`, `targetOver`, `predictedBucket`, `actualRuns`, `points`) — unique `(userId, matchId, inningsId, targetOver)`
- `ChatMessage` (`id`, `userId`, `matchId`, `message`, `moderationStatus: APPROVED | FLAGGED | BLOCKED`)
- `AICommentary` (`id`, `matchId`, `ballId` unique, `commentary`)

## Gapless Reconnect Replay Flow
1. Client connects via Socket.IO and emits `match:join` with `{ matchId, since: lastSeq }`.
2. Server registers the socket subscription with `replaying: true` and an empty `buffer[]` **before** querying the database.
3. Any live ball broadcast while the DB query is running is pushed to `buffer[]`.
4. Server sends all persisted balls where `sequenceNumber > since` in ascending order, skipping any `seq <= lastSentSeq`.
5. Server sorts and flushes `buffer[]` (deduping by `seq`), flips `replaying = false`, and emits `match:ready`.
6. Client (`useLiveMatch.ts`) also deduplicates incoming events by `seq` using a `Set<number>` and `lastSeqRef`.

## AI Grounding & Failure Isolation
- **AI Commentary (`aiCommentary.service.ts`):** Fired asynchronously after `broadcastLiveBall()` without `await`. Gemini failures, rate limits, or timeouts never block or delay the live scoreboard. Includes `ballId` deduplication, retries with backoff, timeout (`4000ms`), and deterministic grounded fallback.
- **Ask the Match (`askMatch.service.ts`):** Code computes all stats from stored balls before calling Gemini. Out-of-scope, missing-data, and prompt-injection questions are refused immediately. When Gemini rephrases a verified answer, every numeric token is checked against the DB answer; hallucinated numbers are rejected and replaced with the computed answer.

## What Breaks First at 100,000 Fans & How to Fix It
1. **Single-node Socket.IO memory & CPU:** Add Redis Pub/Sub adapter (`@socket.io/redis-adapter`) and scale Node instances horizontally behind a load balancer.
2. **Duplicate simulator timers across instances:** Use a distributed lock (Redis `SET NX EX`) so only one worker generates balls for match `demo`.
3. **In-process rate limit maps (`Map`):** Move auth/chat/ask rate limiters to Redis sliding-window counters so limits stay consistent across instances.
4. **Full-history queries (`getBallsSince(matchId, 0)`):** Add pagination / cursor limits and cache the latest innings scorecard snapshot in Redis.
