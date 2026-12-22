# Krikbuzz Live

A real-time cricket match centre with live ball-by-ball updates, over predictions, leaderboard, fan chat, and AI match Q&A.

## Tech Stack
- **Frontend (`client/`)**: React, Vite, Tailwind CSS
- **Backend (`server/`)**: Node.js, Express, `ws` (WebSocket), MongoDB Atlas (Mongoose)
- **Auth**: `bcryptjs` + `jsonwebtoken` (Bearer JWT)
- **AI**: Google Gemini API (primary) + Groq API (backup)
- **Testing**: Vitest + Supertest

## Project Structure
```
Krikbuzz_project/
├── client/          # React + Vite + Tailwind UI
│   └── src/
├── server/          # Express + ws + Mongoose API
│   └── src/
├── .env.example     # Environment variable template
├── .gitignore
├── package.json     # Root scripts
└── README.md
```

## Setup
1. Copy `.env.example` to `.env` and fill in your `MONGODB_URI`, `JWT_SECRET`, and `GEMINI_API_KEY` (plus optional `GROQ_API_KEY`).
2. Install dependencies:
   ```bash
   npm run install:all
   ```
3. Run development servers (in separate terminals):
   ```bash
   npm run dev:server
   npm run dev:client
   ```
4. Run tests:
   ```bash
   npm test
   ```
