import http from 'node:http';
import { createApp } from './app.js';
import { connectDB } from './config/db.js';
import { env, validateProductionEnv } from './config/env.js';
import { ensureDemoMatch } from './repositories/matchRepository.js';
import { scorePendingOvers } from './services/predictionScorer.js';
import { seedAdmin } from './services/seedAdmin.js';
import { startDemoSimulator } from './services/simulator.js';
import { attachWebSocketServer } from './ws/matchSocket.js';

async function startServer() {
  validateProductionEnv();

  if (env.mongodbUri) {
    await connectDB(env.mongodbUri);
    console.log('Connected to MongoDB Atlas');
  } else {
    console.warn('MONGODB_URI not set — running with in-memory store');
  }

  const admin = await seedAdmin();
  if (admin) {
    console.log(`Admin seeded: ${admin.email}`);
  }

  await ensureDemoMatch();
  await scorePendingOvers('demo');

  const app = createApp();
  const server = http.createServer(app);
  const wss = attachWebSocketServer(server);

  const stopSimulator = startDemoSimulator({ intervalMs: 2500 });

  server.listen(env.port, () => {
    console.log(`Krikbuzz Live server listening on http://localhost:${env.port}`);
  });

  function shutdown(signal) {
    console.log(`Received ${signal}, shutting down gracefully...`);
    stopSimulator();
    for (const client of wss.clients) {
      client.close(1001, 'Server restarting');
    }
    wss.close(() => {
      server.close(() => {
        process.exit(0);
      });
    });
    setTimeout(() => process.exit(1), 5000).unref();
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
