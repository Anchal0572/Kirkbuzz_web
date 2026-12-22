import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  findMatchById,
  getBallsSince,
  listMatches,
} from '../repositories/matchRepository.js';
import { computeScorecard } from '../services/scorecard.js';
import { generateNextBall } from '../services/simulator.js';

const router = Router();

// Public: list matches with scorecard computed from balls
router.get('/', async (_req, res) => {
  try {
    const matches = await listMatches();
    const enriched = await Promise.all(
      matches.map(async (match) => {
        const balls = await getBallsSince(match.matchId, 0);
        return {
          ...match,
          scorecard: computeScorecard(balls),
        };
      })
    );
    return res.status(200).json({ matches: enriched });
  } catch {
    return res.status(500).json({ error: 'Failed to fetch matches' });
  }
});

// Public: get balls after seq > since, sorted ascending by seq
router.get('/:id/balls', async (req, res) => {
  try {
    const matchId = req.params.id;
    const match = await findMatchById(matchId);
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const parsedSince = Number.parseInt(req.query.since ?? '0', 10);
    const since = Number.isNaN(parsedSince) || parsedSince < 0 ? 0 : parsedSince;

    const balls = await getBallsSince(matchId, since);
    return res.status(200).json({ balls });
  } catch {
    return res.status(500).json({ error: 'Failed to fetch balls' });
  }
});

router.get('/:id/leaderboard', (_req, res) => {
  return res.status(200).json({ leaderboard: [] });
});

// Protected fan/authenticated endpoints
router.post('/:id/predictions', requireAuth, (req, res) => {
  return res.status(201).json({ ok: true, matchId: req.params.id, userId: req.user.id });
});

router.post('/:id/chat', requireAuth, (req, res) => {
  return res.status(201).json({ ok: true, matchId: req.params.id, userId: req.user.id });
});

router.post('/:id/ask', requireAuth, (req, res) => {
  return res.status(200).json({ answer: 'AI Q&A coming in next phase' });
});

// Admin-only endpoint: generate and persist the next ball immediately
router.post('/:id/simulate', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const ball = await generateNextBall(req.params.id, req.body?.outcome || null);
    return res.status(200).json({
      ok: true,
      matchId: req.params.id,
      simulatedBy: req.user.email,
      ball,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Simulation failed' });
  }
});

export default router;
