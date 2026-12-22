import cors from 'cors';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from './config/env.js';
import { getBallsSince, getLastBall } from './repositories/matchRepository.js';
import { countScoredPredictions } from './repositories/predictionRepository.js';
import authRoutes from './routes/auth.js';
import matchRoutes from './routes/matches.js';
import pushRoutes from './routes/push.js';
import { getAiStats } from './utils/ai.js';
import { getConnectedClientCount } from './ws/matchSocket.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDistDir = path.resolve(__dirname, '../../client/dist');

export function createApp() {
  const app = express();

  app.use(cors({ origin: env.clientOrigin }));
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  app.get('/api/debug', async (_req, res) => {
    try {
      const [balls, lastBall, predictionsScored] = await Promise.all([
        getBallsSince('demo', 0),
        getLastBall('demo'),
        countScoredPredictions(),
      ]);
      const secondsSinceLastBall = lastBall?.createdAt
        ? Math.max(0, Math.floor((Date.now() - new Date(lastBall.createdAt).getTime()) / 1000))
        : null;

      return res.status(200).json({
        totalBalls: balls.length,
        wsClients: getConnectedClientCount(),
        secondsSinceLastBall,
        llmCalls: getAiStats(),
        predictionsScored,
      });
    } catch {
      return res.status(500).json({ error: 'Debug stats unavailable' });
    }
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/matches', matchRoutes);
  app.use('/api/push', pushRoutes);

  // Serve React production build from the same Express server when available.
  if (fs.existsSync(clientDistDir)) {
    app.use(express.static(clientDistDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/ws')) {
        return next();
      }
      return res.sendFile(path.join(clientDistDir, 'index.html'));
    });
  }

  return app;
}
