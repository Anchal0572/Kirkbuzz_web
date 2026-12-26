# Raw WebSocket Proof (RFC 6455) — Krikbuzz Live

- **Test Date:** `2026-12-26T12:51:26Z` (`2026-12-26 18:21 IST`)
- **Environment:** Windows, Node.js (PowerShell 5.1), local loopback (`127.0.0.1`), `ws` native RFC 6455 server on path `/ws` alongside Socket.IO on the same HTTP server (`DATABASE_URL` cleared for isolated in-memory repository execution).
- **Exact Command Executed:**
  ```powershell
  $env:DATABASE_URL=" "; node server/scripts/proofRawWs.mjs
  ```
- **Exit Code:** `0`

## Summary Table

| # | Test | Result | Evidence |
|---|---|---|---|
| 1a | HTTP GET Upgrade Handshake (`/ws?matchId=demo&since=0`) | **PASS** | `101 Switching Protocols`, `Upgrade: websocket`, `Connection: Upgrade`, valid `Sec-WebSocket-Accept` |
| 1b | Invalid `since` & unknown `matchId` handling | **PASS** | Both stayed open safely (`invalidSinceOpen: true`, `unknownMatchOpen: true`, `unknownMatchEvents: 0`) |
| 2 | Live ball event delivery (`since=15` → `seq=16`) | **PASS** | Received exact persisted ball `seq: 16`, `matchId: "demo"`, `cycle: 1`, `score: 28`, `wickets: 1`, `overs: "2.1"` |
| 3a | Replay `since=0` (balls `1..16`) | **PASS** | `since0Count: 16`, `since0Exact: true` (strictly ascending, no gaps, no duplicates) |
| 3b | Replay `since=10` (balls `11..16`) | **PASS** | `since10Seqs: [11,12,13,14,15,16]`, `since10Exact: true` |
| 4 | Replay / Live race condition (`since=0` + 3 concurrent balls) | **PASS** | `receivedCount: 19`, `expectedCount: 19`, `allUnique: true`, `exactOrder: true` |
| 5a | Multi-match isolation (`demo` vs `other-match`) | **PASS** | `otherMatchReceivedDemoBalls: 0` |
| 5b | Raw `/ws` vs Socket.IO compatibility (`seq=20`) | **PASS** | `rawSeq: 20`, `socketIoSeq: 20`, `sameBallId: true`, `sameScorecard: true` |
| 6a | Load Test: 50 raw WebSocket clients | **PASS** | `50/50` connected, `orderErrors: 0`, `disconnects: 0`, **`maxLatencyMs: 15ms`** (target ≤ 1000ms) |
| 6b | Load Test: 50 Socket.IO clients | **PASS** | `50/50` connected, `orderErrors: 0`, `disconnects: 0`, **`maxLatencyMs: 20ms`** (target ≤ 1000ms) |
| 6c | Load Test: 100 mixed clients (50 raw `ws` + 50 Socket.IO) | **PASS** | `100/100` connected, `orderErrors: 0`, `disconnects: 0`, **`maxLatencyMs: 35ms`** (target ≤ 1000ms) |

## Exact Executed Details

### 1. RFC 6455 HTTP Upgrade Handshake
```json
{
  "status": "101 Switching Protocols",
  "upgrade": "websocket",
  "connection": "Upgrade",
  "secWebSocketAccept": "AG95cU1dIYbzcJIu8K28EzCqRp0=",
  "acceptValid": true
}
```

### 2. Actual Live Event Sample (`seq=16`)
```json
{
  "type": "ball",
  "matchId": "demo",
  "seq": 16,
  "cycle": 1,
  "inningsNumber": 1,
  "score": 28,
  "wickets": 1,
  "overs": "2.1",
  "runRate": 12.92,
  "ballCreatedAt": "2026-12-26T12:51:26.084Z"
}
```

### 3. Replay & Race Condition Output
```json
{
  "replay": {
    "since0Count": 16,
    "since0Exact": true,
    "since10Seqs": [11, 12, 13, 14, 15, 16],
    "since10Exact": true
  },
  "raceCondition": {
    "receivedCount": 19,
    "expectedCount": 19,
    "allUnique": true,
    "exactOrder": true
  }
}
```

### 4. Multi-Match Isolation & Socket.IO Compatibility
```json
{
  "otherMatchReceivedDemoBalls": 0,
  "rawSeq": 20,
  "socketIoSeq": 20,
  "sameBallId": true,
  "sameScorecard": true
}
```

### 5. Load Tests (50 Raw WS, 50 Socket.IO, 100 Mixed)
```json
{
  "loadRaw50": {
    "clients": 50,
    "connected": 50,
    "orderErrors": 0,
    "disconnects": 0,
    "maxLatencyMs": 15
  },
  "loadIo50": {
    "clients": 50,
    "connected": 50,
    "orderErrors": 0,
    "disconnects": 0,
    "maxLatencyMs": 20
  },
  "loadMixed100": {
    "totalClients": 100,
    "raw": 50,
    "socketIo": 50,
    "orderErrors": 0,
    "disconnects": 0,
    "maxLatencyMs": 35
  }
}
```

## Notes & Scope
- Zero defects were found in `server/src/sockets/rawWsServer.ts` or `server/src/sockets/matchSocket.ts`. (During proof script authoring, a typo in the test script's `RFC6455_GUID` constant was fixed before re-running.)
- Tests executed against the in-memory repository fallback locally because Neon PostgreSQL DNS is unreachable from this network; the exact same `rawWsServer.ts` code path runs against Prisma/PostgreSQL in production.
