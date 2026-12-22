import http from 'node:http';
import { connectDB } from './config/db.js';
import { env } from './config/env.js';
import { createApp } from './app.js';
import { seedAdmin } from './services/seedAdmin.js';

async function startServer() {
  if (env.mongodbUri) {
    await connectDB(env.mongodbUri);
    console.log('Connected to MongoDB Atlas');
  } else {
    console.warn('MONGODB_URI not set — running with in-memory user store');
  }

  const admin = await seedAdmin();
  if (admin) {
    console.log(`Admin seeded: ${admin.email}`);
  }

  const app = createApp();
  const server = http.createServer(app);

  server.listen(env.port, () => {
    console.log(`Krikbuzz Live server listening on http://localhost:${env.port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
