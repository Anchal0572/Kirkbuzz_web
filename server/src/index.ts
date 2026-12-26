import http from 'node:http';
import { UserRole } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { Server } from 'socket.io';
import { createApp } from './app';
import { env } from './config/env';
import { matchRepository } from './repositories/match.repository';
import { userRepository } from './repositories/user.repository';
import { simulatorService } from './services/simulator.service';
import { redisBus } from './services/redisBus.service';
import { attachMatchSocketHandlers, broadcastLiveBall, LiveBallPayload } from './sockets/matchSocket';
import { attachRawWsServer } from './sockets/rawWsServer';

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

simulatorService.attachIO(io);
attachMatchSocketHandlers(io);
attachRawWsServer(server);

seedAdminIfConfigured()
  .then(async () => {
    await redisBus.init((event) => {
      if (event.kind === 'ball') {
        broadcastLiveBall(event.payload as LiveBallPayload);
      }
    });
    await matchRepository.ensureDemoMatch();
    await simulatorService.recoverEnabledSimulators(2500);
  })
  .catch((err) => {
    console.warn('[startup] demo simulator init warning:', (err as Error).message);
  })
  .finally(() => {
    server.listen(env.port, () => {
      console.log(`Krikbuzz Live (TS) server running at http://localhost:${env.port}`);
    });
  });
