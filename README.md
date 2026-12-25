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

## Scripts
- `npm run build` — Type-check & build both `server/` and `client/`
- `npm run lint` — ESLint on both `server/` and `client/`
- `npm run format` — Prettier format on both `server/` and `client/`
