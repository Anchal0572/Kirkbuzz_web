# Deployment Guide — Krikbuzz Live

## Required Environment Variables
Set these in your hosting dashboard (never commit `.env`):

```env
NODE_ENV=production
PORT=5000
CLIENT_ORIGIN=https://your-frontend-url.example
DATABASE_URL="postgresql://user:pass@host:5432/krikbuzz_live?sslmode=require"
JWT_SECRET=<strong-random-secret-required-in-production>
ADMIN_EMAIL=admin@krikbuzz.live
ADMIN_PASSWORD=<strong-admin-password>
GEMINI_API_KEY=<your-gemini-api-key>
GEMINI_MODEL=gemini-3.5-flash-lite
```

Frontend (`client/`):
```env
VITE_API_URL=https://your-backend-url.example/api
VITE_SOCKET_URL=https://your-backend-url.example
```

> **Note:** When `NODE_ENV=production`, the server **refuses to start** if `JWT_SECRET` is missing or left at its development placeholder.

## Build & Start Commands
- **Server build:** `npm run build --prefix server`
- **Prisma generate & migrate:**
  ```bash
  npm run prisma:generate --prefix server
  npx prisma migrate deploy --schema=server/prisma/schema.prisma
  ```
- **Server start:** `npm run start --prefix server`
- **Client build:** `npm run build --prefix client` (outputs `client/dist/`)

## Post-Deploy Verification
1. Check `GET https://<backend>/api/health` → expect `{"status":"ok","database":"connected"}`.
2. Confirm `GET https://<backend>/api/matches` returns match `demo` with increasing `sequenceNumber` values.
3. Run `POST /api/auth/login` with your configured `ADMIN_EMAIL` and `ADMIN_PASSWORD`.
4. Open the frontend Match Centre, Fan Chat, Predictions, and AI Assistant pages and confirm live Socket.IO updates.
