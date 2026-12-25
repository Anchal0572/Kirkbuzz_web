import http from 'node:http';
import { UserRole } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { Server } from 'socket.io';
import { createApp } from './app';
import { env } from './config/env';
import { userRepository } from './repositories/user.repository';

async function seedAdminIfConfigured(): Promise<void> {
  if (!env.adminEmail || !env.adminPassword) return;
  try {
    const existing = await userRepository.findByEmail(env.adminEmail);
    if (existing) return;
    const passwordHash = await bcrypt.hash(env.adminPassword, 10);
    await userRepository.create({
      name: 'Match Admin',
      email: env.adminEmail,
      passwordHash,
      role: UserRole.ADMIN,
    });
    console.log(`[auth] Admin seeded: ${env.adminEmail}`);
  } catch (err) {
    console.warn('[auth] Admin seed skipped:', (err as Error).message);
  }
}

const app = createApp();
const server = http.createServer(app);

export const io = new Server(server, {
  cors: {
    origin: env.clientOrigin,
    methods: ['GET', 'POST'],
  },
});

io.on('connection', (socket) => {
  console.log(`[socket.io] client connected: ${socket.id}`);

  socket.on('disconnect', () => {
    console.log(`[socket.io] client disconnected: ${socket.id}`);
  });
});

seedAdminIfConfigured().finally(() => {
  server.listen(env.port, () => {
    console.log(`Krikbuzz Live (TS) server running at http://localhost:${env.port}`);
  });
});
