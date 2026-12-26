# AI Usage Log — Krikbuzz Live

## Product AI Features (Runtime)
| Feature | Provider / Model | Grounding & Safety Controls |
|---|---|---|
| Live Ball Commentary | Google Gemini (`GEMINI_MODEL`, default `gemini-3.5-flash-lite`) | Async fire-and-forget; grounded strictly in ball JSON; retries + 4s timeout; `ballId` dedupe; deterministic fallback |
| Chat Moderation | Local whole-word/deobfuscation filter + Gemini (3s timeout) | Local list runs first; Gemini adds context; timeout/failure falls back safely without breaking live chat |
| Ask the Match Q&A | DB-computed facts + optional Gemini phrasing | Code calculates every stat from DB; prompt-injection & out-of-scope questions refused; numeric verification rejects ungrounded AI numbers |

## Development AI Usage
- AI coding assistance was used to scaffold TypeScript modules, Prisma schema, React UI pages, unit tests, audit scripts, and documentation.
- All business rules (cricket overs/legal balls, prediction locking/scoring, RBAC, rate limiting, and grounding guards) were explicitly specified and verified by automated tests and audit scripts.
