# Always-Live Demo Match Fix Report

## Root Cause
Previously, `server/src/services/simulator.service.ts` marked the `demo` match as `MatchStatus.COMPLETED` and called `this.stop('demo')` as soon as Innings 2 ended (all out, 120 legal balls, or target chased — observed live at `Seq #238`). Because `Innings` used `@@unique([matchId, inningsNumber])`, there was no logical cycle boundary to start a fresh match without deleting or overwriting historical records.

## Changes Made (Backward-Compatible)
1. **Prisma Schema (`server/prisma/schema.prisma`)**
   - Added `currentCycle Int @default(1)` and `simulatorEnabled Boolean @default(true)` to `Match`.
   - Added `cycle Int @default(1)` to `Innings` and updated uniqueness from `@@unique([matchId, inningsNumber])` → `@@unique([matchId, cycle, inningsNumber])`.
   - Added `cycle Int @default(1)` to `Ball` with index `@@index([matchId, cycle, sequenceNumber])` while keeping `@@unique([matchId, sequenceNumber])` strictly match-scoped and monotonic forever.
   - Regenerated Prisma Client (`v6.19.3`).
2. **Match Repository (`server/src/repositories/match.repository.ts`)**
   - Updated `getOrCreateInnings` to key by `(matchId, cycle, inningsNumber)`.
   - Added optimistic CAS transition `advanceMatchCycle(matchId, fromCycle)` (wrapped in `prisma.$transaction` on PostgreSQL and synchronous check in memory) to prevent duplicate cycle creation under concurrent callers.
   - Added `findSimulatorEnabledMatches()` and `getBallsByCycle(matchId, cycle)`.
   - Preserved all historical balls and completed innings forever (zero deletions).
3. **Simulator Service (`server/src/services/simulator.service.ts`)**
   - `demo` match **never stops** after Innings 2: it atomically advances `currentCycle`, resets `currentInnings` to `1`, keeps `status = LIVE`, pre-creates fresh Innings 1, and continues `sequenceNumber` monotonically (`prevSeq + 1`).
   - Added `recoverEnabledSimulators()` so server startup automatically resumes persistently enabled simulators (and recovers a completed `demo` match into the next cycle).
   - Non-demo matches retain existing `COMPLETED` + stop behavior.
   - Emits `cycle` on `ball:new` and `{ matchStatus, currentInnings, currentCycle, cycleReset }` on `match:state` (additive, backward-compatible).
4. **Cycle Isolation in Q&A, Predictions & UI**
   - `server/src/services/askMatch.service.ts`: computes facts strictly from `match.currentCycle`.
   - `server/src/routes/matches.routes.ts`: passes `match.currentCycle` when creating predictions and persists `simulatorEnabled` on admin start/stop.
   - `server/src/index.ts`: calls `simulatorService.recoverEnabledSimulators(2500)` on startup.
   - `client/src/pages/MatchCentrePage.tsx`: fixed Innings 2 scoreboard header so live score/overs display under the actual batting team (`IND` for Inn 1, `AUS` for Inn 2).

## Executed Verification Results
- **`npm test --prefix server` (`DATABASE_URL` cleared for isolated memory tests):** **31/31 passed** (6 suites, 0 failed)
  - New suite `Always-live demo match cycle lifecycle & integrity` (5/5):
    - 3 complete demo cycles run without stopping (`39` contiguous balls `seq 1..39`, Cycle 1/2/3 innings preserved, Cycle 4 starts cleanly at `seq=40`, Ask-the-Match facts isolated to Cycle 4).
    - Concurrent `advanceMatchCycle('demo', 1)` calls only advance once to Cycle `2`.
    - 10 concurrent `simulateNextBall('demo')` calls produce contiguous unique `[1..10]`.
    - Restart recovery (`stopAll()` → `recoverEnabledSimulators()`) resumes `'demo'` and continues `seq`.
    - Repository rejects duplicate `sequenceNumber`.
- **`npm run build`:** **PASS** (`server` `tsc` + `client` `tsc -b && vite build`).
- **`npm run lint`:** **PASS** (ESLint clean on both `server/` and `client/`).
- **`node server/scripts/auditApi.mjs`:** **11/11 passed**.
- **`node server/scripts/testRealtime50.mjs`:** **PASS** (`clients=50, balls=5, orderErrors=0, maxLatencyMs=30ms`, reconnect replay `ok=true`).

## Remaining Limitations (Honest Disclosure)
- **Live PostgreSQL Migration Not Yet Executed Locally:** `server/.env` contains the Neon `DATABASE_URL`, but this machine's local DNS could not resolve `ep-quiet-unit-bss2cbb0.c-7.ap-southeast-1.aws.neon.tech` (`P1001`). Run `npx prisma db push --skip-generate` in Render's Build Command on deploy so the new `currentCycle`, `simulatorEnabled`, and `cycle` columns are applied in Neon.
- **Single-Instance Process Queue:** The per-match queue (`this.queues`) prevents concurrency within one Node process. Scaling to multiple backend replicas requires a distributed lock (e.g. Redis `SET NX EX`).
