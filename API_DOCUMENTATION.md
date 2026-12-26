# API Documentation — Krikbuzz Live

Base URL (local): `http://localhost:5000/api`  
Auth header for protected routes: `Authorization: Bearer <token>`

## Health
| Method | Endpoint | Auth | Response |
|---|---|---|---|
| `GET` | `/api/health` | Public | `200 { status: "ok", service, database, environment, timestamp }` |

## Authentication
| Method | Endpoint | Auth | Request Body | Responses |
|---|---|---|---|---|
| `POST` | `/api/auth/signup` | Public (rate-limited) | `{ name, email, password }` (forces `FAN` role) | `201 { token, user }`, `400`, `409`, `429` |
| `POST` | `/api/auth/login` | Public (rate-limited) | `{ email, password }` | `200 { token, user }`, `400`, `401`, `429` |
| `GET` | `/api/auth/me` | Bearer | — | `200 { user }`, `401` |
| `POST` | `/api/auth/logout` | Public | — | `200 { status: "ok" }` |

## Matches & Live Feed
| Method | Endpoint | Auth | Notes |
|---|---|---|---|
| `GET` | `/api/matches` | Public | Lists matches including always-live `demo` |
| `GET` | `/api/matches/:id` | Public | Match details + innings scorecards (`404` if missing) |
| `GET` | `/api/matches/:id/balls?since=0` | Public | Balls with `sequenceNumber > since` sorted ascending |
| `GET` | `/api/matches/:id/simulator/status` | Public | Simulator running state & latest sequence number |
| `POST` | `/api/matches/:id/simulate` | `ADMIN` | Generates next ball immediately (`401`/`403`/`404`) |
| `POST` | `/api/matches/:id/simulator/start` | `ADMIN` | Idempotently starts 2.5s simulator loop |
| `POST` | `/api/matches/:id/simulator/stop` | `ADMIN` | Stops simulator loop |

## Predictions & Leaderboard
| Method | Endpoint | Auth | Request / Response |
|---|---|---|---|
| `GET` | `/api/matches/:id/leaderboard` | Public | `200 { leaderboard }` |
| `GET` | `/api/matches/:id/predictions` | Bearer | Current user's predictions for the match |
| `POST` | `/api/matches/:id/predictions` | Bearer | `{ over, bucket }` where `bucket` ∈ `0-5`, `6-10`, `11+`. `201`, `400` bad input, `403` locked/future over, `409` duplicate |

## Fan Chat & Moderation
| Method | Endpoint | Auth | Request / Response |
|---|---|---|---|
| `GET` | `/api/matches/:id/chat` | Public | `200 { messages, onlineCount }` (approved messages only) |
| `POST` | `/api/matches/:id/chat` | Bearer (5 req / 10s) | `{ text }` (1–300 chars, XSS sanitized, moderated). `201`, `400`, `422` blocked abuse, `429` rate limit |
| `PATCH` | `/api/matches/:id/chat/:messageId/moderate` | `ADMIN` | `{ moderationStatus: "APPROVED" \| "FLAGGED" \| "BLOCKED" }`. Emits `chat:moderated` |

## AI Commentary & Ask the Match
| Method | Endpoint | Auth | Request / Response |
|---|---|---|---|
| `GET` | `/api/matches/:id/summary` | Public | `200 { summaries }` (exactly 3 grounded highlights per completed innings) |
| `GET` | `/api/matches/:id/commentary` | Public | `200 { commentaries }` (linked by `ballId`) |
| `POST` | `/api/matches/:id/ask` | Public (10 req / 30s) | `{ question }` → `200 { answer, intent, source }` (`source`: `computed \| gemini \| refusal`), `400`, `404`, `429` |

## Socket.IO Events
- **Client → Server:** `match:join` `{ matchId, since }`
- **Server → Client:**
  - `match:ready` `{ matchId, lastSeq, replayed }`
  - `ball:new` `{ type: "ball", matchId, seq, inningsNumber, score, wickets, overs, runRate, ball, scorecard }`
  - `match:online` `{ matchId, count }`
  - `chat:message` `{ matchId, message }`
  - `chat:moderated` `{ matchId, messageId, moderationStatus }`
  - `commentary:ai` `{ matchId, ballId, commentary, source }`
  - `leaderboard:update` `{ matchId, leaderboard }`
  - `match:state` `{ matchId, matchStatus, currentInnings }`
