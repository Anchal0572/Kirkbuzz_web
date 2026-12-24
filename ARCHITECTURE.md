# Krikbuzz Live — Architecture

## 1. High-Level System Diagram

```mermaid
flowchart LR
  U["React + Vite + Tailwind PWA"] -->|REST /api/*| E["Express Server (app.js)"]
  U <-->|WebSocket /ws?matchId=demo&since=seq| WS["ws Server (matchSocket.js)"]
  E --> SIM["2.5s Demo Simulator (Per-match Queue)"]
  SIM -->|1. Save first| DB["MongoDB Atlas (Mongoose)"]
  SIM -->|Update O(1)| CACHE["Current-Cycle In-Memory Cache"]
  SIM -->|2. Emit event| WS
  WS -->|JSON.stringify once| U
  SIM -->|Background batch + 429 backoff| AI["Centralized AI Gateway (server/utils/ai.js)"]
  E --> MOD["Chat Moderation (Local + AI)"]
  E --> ASK["Ask The Match (Intent-Only + Code Facts)"]
  MOD --> AI
  ASK --> AI
  AI --> G["Gemini (gemini-3.5-flash-lite)"]
  AI -.->|Fallback| GR["Groq (openai/gpt-oss-120b)"]
  SIM -->|On wicket| WP["Web Push (VAPID + sw.js)"]
  SIM -->|On innings end| SUM["InningsSummary (DB)"]
```

---

## 2. Data Model (Mongoose Collections & Indexes)

| Collection | Key Fields | Indexes |
|---|---|---|
| `Match` | `matchId`, `title`, `teamA`, `teamB`, `status`, `format`, `venue` | `{ matchId: 1 }` unique |
| `Ball` | `matchId`, `seq`, `cycle`, `innings`, `over`, `ballInOver`, `batsman`, `nonStriker`, `bowler`, `runs`, `isWicket`, `isLegal`, `extraType`, `commentary`, `commentaryStyles` | `{ matchId: 1, seq: 1 }` unique; `{ matchId: 1, cycle: 1, seq: 1 }`; `{ matchId: 1, cycle: 1, innings: 1, over: 1 }` |
| `Prediction` | `userId`, `userName`, `matchId`, `cycle`, `innings`, `over`, `bucket`, `points`, `status` | `{ userId: 1, matchId: 1, cycle: 1, innings: 1, over: 1 }` unique |
| `ChatMessage` | `matchId`, `userId`, `userName`, `text`, `createdAt` | `{ matchId: 1, createdAt: 1 }` |
| `InningsSummary` | `matchId`, `cycle`, `innings`, `highlights[3]`, `createdAt` | `{ matchId: 1, cycle: 1, innings: 1 }` unique |
| `User` | `name`, `email`, `passwordHash`, `role` (`fan` \| `admin`) | `{ email: 1 }` unique (`passwordHash` stripped in `toJSON`) |

---

## 3. Reconnect & Gapless Replay Protocol

1. Client connects to `WS /ws?matchId=demo&since=<lastSeq>`.
2. Server registers the socket with `replaying: true` and an empty `buffer[]` **before** awaiting the DB query.
3. While history is fetched:
   - If `since <= 0` → bounded replay of the **current match cycle only**.
   - If `since > 0` → every ball with `seq > since` in ascending order.
   - Any live ball emitted during that async read is pushed into `clientState.buffer`.
4. After sending history, the server sorts `buffer`, skips any `ball.seq <= clientState.lastSentSeq`, flushes the rest, and sets `replaying = false`.
5. Each live broadcast calls `JSON.stringify` **once** and sends the pre-serialized frame to every open subscriber.
6. On reconnect, the client also triggers reloads of scorecard (`/api/matches`), leaderboard (`/api/matches/:id/leaderboard`), chat (`/api/matches/:id/chat`), and innings summary (`/api/matches/:id/summary`).

---

## 4. How AI Is Kept From Inventing Numbers

- **Ask The Match (Intent-Only Architecture):**
  - The untrusted user question is passed to the LLM with a strict instruction to return **only** `{ "intent": "<one of 11 allowed intents | unknown>", "player": "<name | null>" }`.
  - **Code computes every answer and number** directly from `computeMatchFacts(currentCycleBalls)` (score, CRR, RRR, target, top scorer, batter runs/balls/SR/4s/6s, top wicket taker, bowler figures, extras, wickets, last completed over).
  - Off-topic queries (weather, 2011 World Cup), unknown players, and prompt injections return `"I don't have that data / Data me nahi hai"`.
  - If both Gemini and Groq fail, a deterministic rule-based intent parser handles the same intents with zero downtime.
- **Commentary Contradiction Guard:**
  - Every ball immediately receives a code-built template line in 3 styles (`Hinglish`, `Pro`, `Short`).
  - Background LLM upgrades are validated by `validateCommentaryAgainstBall()` — if the AI line mentions `SIX` when `runs !== 6`, `FOUR` when `runs !== 4`, or `OUT/WICKET` when `!isWicket`, it is rejected and the template line stays.
  - On `429`/quota errors, a `30s` backoff pauses batching to protect free-tier limits.
- **Innings Summary Verification:**
  - After each innings' final ball, 3 highlights are generated; `highlightsNumbersAreValid()` verifies every number exists in the computed facts JSON, otherwise falls back to deterministic code-made highlights.

---

## 5. What Breaks First at 100,000 Concurrent Fans (and How to Fix It)

| Bottleneck | Why It Breaks First | How to Fix |
|---|---|---|
| **1. Single Node.js Event Loop & WS Connections** | One process cannot efficiently hold 100k TLS/WebSocket sockets and fan out every ball in a single loop. | Run multiple stateless WS gateway nodes behind a load balancer (L4/L7) and use **Redis Pub/Sub** (or Kafka/NATS) so the simulator publishes once and every WS node fans out locally. |
| **2. In-Memory State (Rate Limiters, Cycle Cache, Push Subs)** | `Map`-based rate limiters, cache, and push subscriptions diverge across multiple server instances and vanish on restart. | Move rate limiting to **Redis** (`INCR` + `EXPIRE`), share current-cycle state via Redis, and store Web Push subscriptions in **MongoDB**. |
| **3. Read Burst on Reconnect (`GET /api/matches`, `/balls`, `/chat`)** | If 100k fans reconnect simultaneously after a brief outage (thundering herd), MongoDB gets flooded with identical reads. | Serve `since=0` snapshots from **CDN / Redis cache** with short TTL + ETags, add jittered exponential backoff on the client, and use MongoDB read replicas. |
| **4. Chat Fan-Out & Write Throughput** | 100k users in one global chat room creates extreme broadcast amplification (`N²` message delivery). | Shard chat into **regional/topic rooms**, batch WS chat frames every 200–500ms, and persist chat asynchronously via a queue. |
| **5. LLM Quota & Latency** | User-triggered AI moderation/Ask calls hit free-tier RPM limits almost instantly. | Cache common Ask responses per `seq`, enforce strict per-user quotas, run moderation asynchronously with local fast-path rules, and use tiered/dedicated LLM capacity. |
