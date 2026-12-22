import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

// Public match endpoints (stubs for Phase 1; full match engine in upcoming phases)
router.get('/', (_req, res) => {
  return res.status(200).json({ matches: [] });
});

router.get('/:id/balls', (_req, res) => {
  return res.status(200).json({ balls: [] });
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

// Admin-only endpoint
router.post('/:id/simulate', requireAuth, requireRole('admin'), (req, res) => {
  return res.status(200).json({
    ok: true,
    matchId: req.params.id,
    simulatedBy: req.user.email,
  });
});

export default router;
