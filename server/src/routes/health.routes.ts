import { Router, Request, Response } from 'express';
import { env } from '../config/env';
import { checkDatabaseConnection } from '../config/prisma';

const router = Router();

router.get('/health', async (_req: Request, res: Response) => {
  const dbConnected = env.databaseUrl.trim() ? await checkDatabaseConnection() : false;

  res.status(200).json({
    status: 'ok',
    service: 'krikbuzz-live-ts-server',
    database: dbConnected ? 'connected' : env.databaseUrl.trim() ? 'disconnected' : 'memory-fallback',
    environment: env.nodeEnv,
    timestamp: new Date().toISOString(),
  });
});

export default router;
