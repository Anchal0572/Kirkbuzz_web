import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { chatRateLimiter } from '../middleware/rateLimit.js';
import { VALID_BUCKETS } from '../models/Prediction.js';
import {
  createChatMessage,
  getRecentChatMessages,
} from '../repositories/chatRepository.js';
import {
  findMatchById,
  getBallsSince,
  getCurrentCycleBalls,
  listMatches,
} from '../repositories/matchRepository.js';
import {
  createPrediction,
  findPredictionsByUser,
  getLeaderboard,
} from '../repositories/predictionRepository.js';
import { getInningsSummariesForCycle } from '../repositories/summaryRepository.js';
import { moderateMessage } from '../services/moderation.js';
import { askMatchQuestion } from '../services/askMatch.js';
import { computeScorecard } from '../services/scorecard.js';
import {
  generateNextBall,
  getNextPredictableOver,
  isMatchCycleComplete,
  matchEvents,
} from '../services/simulator.js';
import { computeWinProbability } from '../services/winPredictor.js';

const router = Router();

// Public: list matches with scorecard computed from balls
router.get('/', async (_req, res) => {
  try {
    const matches = await listMatches();
    const enriched = await Promise.all(
      matches.map(async (match) => {
        const balls = await getCurrentCycleBalls(match.matchId);
        return {
          ...match,
          scorecard: computeScorecard(balls),
          winProbability: computeWinProbability(balls),
        };
      })
    );
    return res.status(200).json({ matches: enriched });
  } catch {
    return res.status(500).json({ error: 'Failed to fetch matches' });
  }
});

// Public: get single match metadata with live scorecard and win estimate
router.get('/:id', async (req, res) => {
  try {
    const match = await findMatchById(req.params.id);
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }
    const balls = await getCurrentCycleBalls(match.matchId);
    return res.status(200).json({
      match: {
        ...match,
        scorecard: computeScorecard(balls),
        winProbability: computeWinProbability(balls),
        totalBalls: balls.length,
      },
    });
  } catch {
    return res.status(500).json({ error: 'Failed to fetch match' });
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

// Public: get persisted innings summaries for the current match cycle (for late joiners)
router.get('/:id/summary', async (req, res) => {
  try {
    const match = await findMatchById(req.params.id);
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }
    const cycleBalls = await getCurrentCycleBalls(match.matchId);
    const currentCycle = cycleBalls.length > 0 ? cycleBalls[cycleBalls.length - 1].cycle || 1 : 1;
    const summaries = await getInningsSummariesForCycle(match.matchId, currentCycle);
    return res.status(200).json({ cycle: currentCycle, summaries });
  } catch {
    return res.status(500).json({ error: 'Failed to fetch summaries' });
  }
});

// Public: get match prediction leaderboard
router.get('/:id/leaderboard', async (req, res) => {
  try {
    const leaderboard = await getLeaderboard(req.params.id);
    return res.status(200).json({ leaderboard });
  } catch {
    return res.status(500).json({ error: 'Failed to fetch leaderboard' });
  }
});

// Protected: get current user's predictions for a match
router.get('/:id/predictions/me', requireAuth, async (req, res) => {
  try {
    const predictions = await findPredictionsByUser(req.params.id, req.user.id);
    return res.status(200).json({ predictions });
  } catch {
    return res.status(500).json({ error: 'Failed to fetch predictions' });
  }
});

// Protected: submit over prediction {innings, over, bucket}
router.post('/:id/predictions', requireAuth, async (req, res) => {
  try {
    const matchId = req.params.id;
    const { innings, over, bucket } = req.body || {};

    if (
      !Number.isInteger(innings) ||
      innings < 1 ||
      !Number.isInteger(over) ||
      over < 1 ||
      over > 20 ||
      !VALID_BUCKETS.includes(bucket)
    ) {
      return res.status(400).json({
        error: 'Valid integer innings (>=1), over (1-20), and bucket ("0-5", "6-10", "11+") are required',
      });
    }

    const match = await findMatchById(matchId);
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const rawCycleBalls = await getCurrentCycleBalls(matchId);
    const nextOpen = getNextPredictableOver(rawCycleBalls);
    if (innings !== nextOpen.innings || over !== nextOpen.over) {
      return res.status(403).json({
        error: `Only the next unstarted over is allowed (Innings ${nextOpen.innings}, Over ${nextOpen.over})`,
      });
    }

    const currentCycle = nextOpen.cycle;

    const prediction = await createPrediction({
      userId: req.user.id,
      userName: req.user.name,
      matchId,
      cycle: currentCycle,
      innings,
      over,
      bucket,
    });

    return res.status(201).json({ prediction });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({
        error: 'You already submitted a prediction for this over',
      });
    }
    return res.status(500).json({ error: 'Failed to save prediction' });
  }
});

// Public: get recent chat messages for a match
router.get('/:id/chat', async (req, res) => {
  try {
    const messages = await getRecentChatMessages(req.params.id, 50);
    return res.status(200).json({ messages });
  } catch {
    return res.status(500).json({ error: 'Failed to fetch chat messages' });
  }
});

// Protected: post chat message (rate-limited: 5 req / 10s, moderated)
router.post('/:id/chat', requireAuth, chatRateLimiter, async (req, res) => {
  try {
    const matchId = req.params.id;
    const match = await findMatchById(matchId);
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }
    const rawText = req.body?.text;

    if (typeof rawText !== 'string') {
      return res.status(400).json({ error: 'Message text is required' });
    }

    const trimmed = rawText.trim();
    if (trimmed.length === 0 || trimmed.length > 300) {
      return res.status(400).json({
        error: 'Message must be between 1 and 300 characters',
      });
    }

    const moderation = await moderateMessage(trimmed);
    if (!moderation.allowed) {
      return res.status(422).json({ error: moderation.reason });
    }

    const message = await createChatMessage({
      matchId,
      userId: req.user.id,
      userName: req.user.name,
      text: trimmed,
    });

    matchEvents.emit('chat', message);
    return res.status(201).json({ message });
  } catch {
    return res.status(500).json({ error: 'Failed to send chat message' });
  }
});

router.post('/:id/ask', requireAuth, async (req, res) => {
  try {
    const question = req.body?.question;
    if (typeof question !== 'string' || !question.trim()) {
      return res.status(400).json({ error: 'question is required' });
    }
    const answer = await askMatchQuestion(req.params.id, question.trim());
    return res.status(200).json({ answer });
  } catch {
    return res.status(500).json({ error: 'Failed to answer question' });
  }
});

// Admin-only endpoint: generate and persist the next ball immediately
router.post('/:id/simulate', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const match = await findMatchById(req.params.id);
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }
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
