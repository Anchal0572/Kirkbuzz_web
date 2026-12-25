import { UserRole } from '@prisma/client';
import { Request, Response, Router } from 'express';
import { requireAuth, requireRole } from '../middlewares/auth.middleware';
import { matchRepository } from '../repositories/match.repository';
import { matchService } from '../services/match.service';
import { simulatorService } from '../services/simulator.service';

const router = Router();

// Public: list matches
router.get('/', async (_req: Request, res: Response) => {
  try {
    const matches = await matchService.listMatches();
    res.status(200).json({ matches });
  } catch {
    res.status(500).json({ error: 'Failed to fetch matches' });
  }
});

// Public: single match with innings scorecards
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const match = await matchService.getMatchWithScorecard(String(req.params.id));
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    res.status(200).json({ match });
  } catch {
    res.status(500).json({ error: 'Failed to fetch match' });
  }
});

// Public: balls after seq > since
router.get('/:id/balls', async (req: Request, res: Response) => {
  try {
    const matchId = String(req.params.id);
    const match = await matchRepository.findById(matchId);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    const parsedSince = Number.parseInt(String(req.query.since ?? '0'), 10);
    const since = Number.isNaN(parsedSince) || parsedSince < 0 ? 0 : parsedSince;
    const balls = await matchRepository.getBallsSince(matchId, since);
    res.status(200).json({ balls });
  } catch {
    res.status(500).json({ error: 'Failed to fetch balls' });
  }
});

// Public: simulator status
router.get('/:id/simulator/status', async (req: Request, res: Response) => {
  try {
    const status = await simulatorService.getStatus(String(req.params.id));
    res.status(200).json(status);
  } catch {
    res.status(500).json({ error: 'Failed to get simulator status' });
  }
});

// ADMIN ONLY: generate next ball immediately
router.post(
  '/:id/simulate',
  requireAuth,
  requireRole(UserRole.ADMIN),
  async (req: Request, res: Response) => {
    try {
      const matchId = String(req.params.id);
      const match = await matchRepository.findById(matchId);
      if (!match) {
        res.status(404).json({ error: 'Match not found' });
        return;
      }
      const ball = await simulatorService.simulateNextBall(matchId);
      res.status(200).json({ status: 'ok', ball });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  },
);

// ADMIN ONLY: start automatic 2.5s simulator loop (idempotent)
router.post(
  '/:id/simulator/start',
  requireAuth,
  requireRole(UserRole.ADMIN),
  async (req: Request, res: Response) => {
    const matchId = String(req.params.id);
    const match = await matchRepository.findById(matchId);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    const started = simulatorService.start(matchId);
    const status = await simulatorService.getStatus(matchId);
    res.status(200).json({ started, ...status });
  },
);

// ADMIN ONLY: stop automatic simulator loop
router.post(
  '/:id/simulator/stop',
  requireAuth,
  requireRole(UserRole.ADMIN),
  async (req: Request, res: Response) => {
    const matchId = String(req.params.id);
    const stopped = simulatorService.stop(matchId);
    const status = await simulatorService.getStatus(matchId);
    res.status(200).json({ stopped, ...status });
  },
);

export default router;
