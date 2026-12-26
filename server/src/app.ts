import cors from 'cors';
import express, { Express } from 'express';
import { env } from './config/env';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler';
import { securityHeaders } from './middlewares/securityHeaders';
import adminRoutes from './routes/admin.routes';
import authRoutes from './routes/auth.routes';
import healthRoutes from './routes/health.routes';
import matchRoutes from './routes/matches.routes';
import pushRoutes from './routes/push.routes';

export function createApp(): Express {
  const app = express();

  app.use(securityHeaders);
  app.use(cors({ origin: env.clientOrigin, credentials: true }));
  app.use(express.json({ limit: '100kb' }));

  app.use('/api', healthRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/matches', matchRoutes);
  app.use('/api/push', pushRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
