import { Router, Request, Response } from 'express';
import { env } from '../config/env';

const router = Router();

router.get('/health', (_req: Request, res: Response) => {
  res.status(200).json({
    status: 'ok',
    service: 'krikbuzz-live-ts-server',
    environment: env.nodeEnv,
    timestamp: new Date().toISOString(),
  });
});

export default router;
