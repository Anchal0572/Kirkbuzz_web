import { ModerationStatus, UserRole } from '@prisma/client';
import { Request, Response, Router } from 'express';
import { isPrismaUniqueError } from '../config/prisma';
import { AuthenticatedRequest, requireAuth, requireRole } from '../middlewares/auth.middleware';
import { askRateLimiter, chatRateLimiter } from '../middlewares/rateLimit.middleware';
import { aiCommentaryRepository } from '../repositories/aiCommentary.repository';
import { chatRepository } from '../repositories/chat.repository';
import { matchRepository } from '../repositories/match.repository';
import { predictionRepository } from '../repositories/prediction.repository';
import { askMatchService, sanitizeQuestion } from '../services/askMatch.service';
import { getInningsSummaries } from '../services/inningsSummary.service';
import { matchService } from '../services/match.service';
import { moderateChatMessage, sanitizeMessageText } from '../services/moderation.service';
import {
  formatBucketLabel,
  getNextOpenOver,
  parseBucket,
  predictionService,
} from '../services/prediction.service';
import { simulatorService } from '../services/simulator.service';
import { emitChatMessage, emitChatModerated, getOnlineCount } from '../sockets/matchSocket';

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

// Public: match leaderboard
router.get('/:id/leaderboard', async (req: Request, res: Response) => {
  try {
    const matchId = String(req.params.id);
    const match = await matchRepository.findById(matchId);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    const leaderboard = await predictionService.getLeaderboard(matchId);
    res.status(200).json({ leaderboard });
  } catch {
    res.status(500).json({ error: 'Failed to fetch leaderboard' });
  }
});

// Protected: current user's predictions for this match
router.get(
  '/:id/predictions',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const matchId = String(req.params.id);
      const match = await matchRepository.findById(matchId);
      if (!match) {
        res.status(404).json({ error: 'Match not found' });
        return;
      }
      const rows = await predictionRepository.findByUser(matchId, req.user!.id);
      const predictions = rows.map((p) => ({
        ...p,
        bucket: formatBucketLabel(p.predictedBucket),
      }));
      res.status(200).json({ predictions });
    } catch {
      res.status(500).json({ error: 'Failed to fetch predictions' });
    }
  },
);

// Protected: submit prediction for the next unstarted over
router.post(
  '/:id/predictions',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const matchId = String(req.params.id);
      const match = await matchRepository.findById(matchId);
      if (!match) {
        res.status(404).json({ error: 'Match not found' });
        return;
      }

      const body = (req.body ?? {}) as {
        innings?: unknown;
        over?: unknown;
        targetOver?: unknown;
        bucket?: unknown;
        predictedBucket?: unknown;
      };

      const targetOver = Number(body.targetOver ?? body.over);
      const parsedBucket = parseBucket(body.predictedBucket ?? body.bucket);
      const hasInnings = body.innings !== undefined && body.innings !== null;
      const requestedInnings = hasInnings ? Number(body.innings) : match.currentInnings;

      if (
        !Number.isInteger(requestedInnings) ||
        requestedInnings < 1 ||
        requestedInnings > 2 ||
        !Number.isInteger(targetOver) ||
        targetOver < 1 ||
        targetOver > 20 ||
        !parsedBucket
      ) {
        res.status(400).json({
          error:
            'Valid integer innings (1-2), over (1-20), and bucket ("0-5", "6-10", "11+") are required',
        });
        return;
      }

      const inningsNumber = match.currentInnings;
      if (requestedInnings !== inningsNumber) {
        res.status(403).json({
          error:
            requestedInnings < inningsNumber
              ? `Innings ${requestedInnings} is already completed and locked`
              : `Only the current innings (Innings ${inningsNumber}) can be predicted`,
        });
        return;
      }
      const battingTeam = inningsNumber === 1 ? match.teamA : match.teamB;
      const bowlingTeam = inningsNumber === 1 ? match.teamB : match.teamA;
      const innings = await matchRepository.getOrCreateInnings(
        matchId,
        inningsNumber,
        battingTeam,
        bowlingTeam,
        match.currentCycle,
      );

      const inningsBalls = (
        await matchRepository.getBallsByCycle(matchId, match.currentCycle)
      ).filter((b) => b.inningsId === innings.id);
      const currentOverCandidate = Math.floor(innings.legalBalls / 6) + 1;
      const hasAnyBallInCurrentOver = inningsBalls.some(
        (b) => b.overNumber === currentOverCandidate,
      );
      const nextOpenOver = getNextOpenOver(innings.legalBalls, hasAnyBallInCurrentOver);

      if (targetOver !== nextOpenOver) {
        res.status(403).json({
          error:
            targetOver < nextOpenOver
              ? `Over ${targetOver} is already locked`
              : `Only the next unstarted over (Over ${nextOpenOver}) can be predicted`,
        });
        return;
      }

      // Never trust client-submitted points/actualRuns
      const created = await predictionRepository.create({
        userId: req.user!.id,
        userName: req.user!.name,
        matchId,
        inningsId: innings.id,
        targetOver,
        predictedBucket: parsedBucket,
      });

      res.status(201).json({
        prediction: {
          ...created,
          bucket: formatBucketLabel(created.predictedBucket),
        },
      });
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (isPrismaUniqueError(err) || code === 'P2002') {
        res.status(409).json({ error: 'You already submitted a prediction for this over' });
        return;
      }
      res.status(500).json({ error: 'Failed to submit prediction' });
    }
  },
);

// Public: grounded 3-highlight innings summaries (G2)
router.get('/:id/summary', async (req: Request, res: Response) => {
  const matchId = String(req.params.id);
  const match = await matchRepository.findById(matchId);
  if (!match) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }
  const summaries = getInningsSummaries(matchId);
  res.status(200).json({ summaries });
});

// Public (rate-limited): grounded Ask the Match AI endpoint
router.post('/:id/ask', askRateLimiter, async (req: Request, res: Response) => {
  try {
    const matchId = String(req.params.id);
    const rawQuestion = (req.body as { question?: unknown } | undefined)?.question;
    if (typeof rawQuestion !== 'string') {
      res.status(400).json({ error: 'A question string is required' });
      return;
    }

    const question = sanitizeQuestion(rawQuestion);
    if (question.length === 0 || question.length > 300) {
      res.status(400).json({ error: 'Question must be between 1 and 300 characters' });
      return;
    }

    const result = await askMatchService.ask(matchId, question);
    if (!result) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }

    res.status(200).json({
      answer: result.answer,
      intent: result.intent,
      source: result.source,
    });
  } catch {
    res.status(500).json({ error: 'Failed to answer question' });
  }
});

// Public: recent AI-generated commentaries for this match (keyed by ballId on client)
router.get('/:id/commentary', async (req: Request, res: Response) => {
  try {
    const matchId = String(req.params.id);
    const match = await matchRepository.findById(matchId);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    const commentaries = await aiCommentaryRepository.findByMatch(matchId, 100);
    res.status(200).json({ commentaries });
  } catch {
    res.status(500).json({ error: 'Failed to load AI commentary' });
  }
});

// Public: recent approved chat messages + online count
router.get('/:id/chat', async (req: Request, res: Response) => {
  try {
    const matchId = String(req.params.id);
    const match = await matchRepository.findById(matchId);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    const messages = await chatRepository.findRecentByMatch(matchId, 50);
    res.status(200).json({ messages, onlineCount: getOnlineCount(matchId) });
  } catch {
    res.status(500).json({ error: 'Failed to load chat messages' });
  }
});

// Protected: post a chat message (5/10s rate limit, sanitize XSS, local + AI moderation)
router.post(
  '/:id/chat',
  requireAuth,
  chatRateLimiter,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const matchId = String(req.params.id);
      const match = await matchRepository.findById(matchId);
      if (!match) {
        res.status(404).json({ error: 'Match not found' });
        return;
      }

      const rawText = (req.body as { text?: unknown; message?: unknown } | undefined)?.text ??
        (req.body as { text?: unknown; message?: unknown } | undefined)?.message;
      if (typeof rawText !== 'string') {
        res.status(400).json({ error: 'Message text is required' });
        return;
      }

      const sanitized = sanitizeMessageText(rawText);
      if (sanitized.length === 0 || sanitized.length > 300) {
        res.status(400).json({ error: 'Message must be between 1 and 300 characters' });
        return;
      }

      const moderation = await moderateChatMessage(sanitized);
      if (!moderation.allowed) {
        res.status(422).json({
          error: moderation.reason || 'Message blocked by chat moderation',
          source: moderation.source,
        });
        return;
      }

      const message = await chatRepository.create({
        userId: req.user!.id,
        userName: req.user!.name,
        matchId,
        message: sanitized,
        moderationStatus: ModerationStatus.APPROVED,
      });

      emitChatMessage(matchId, message);
      res.status(201).json({ message });
    } catch {
      res.status(500).json({ error: 'Failed to send chat message' });
    }
  },
);

// ADMIN ONLY: moderate an existing chat message
router.patch(
  '/:id/chat/:messageId/moderate',
  requireAuth,
  requireRole(UserRole.ADMIN),
  async (req: Request, res: Response) => {
    try {
      const matchId = String(req.params.id);
      const messageId = String(req.params.messageId);
      const status = String(
        (req.body as { moderationStatus?: unknown; status?: unknown } | undefined)
          ?.moderationStatus ??
          (req.body as { moderationStatus?: unknown; status?: unknown } | undefined)?.status ??
          '',
      ).toUpperCase();

      if (
        status !== ModerationStatus.APPROVED &&
        status !== ModerationStatus.FLAGGED &&
        status !== ModerationStatus.BLOCKED
      ) {
        res.status(400).json({
          error: 'moderationStatus must be APPROVED, FLAGGED, or BLOCKED',
        });
        return;
      }

      const updated = await chatRepository.updateModerationStatus(
        messageId,
        status as ModerationStatus,
      );
      if (!updated) {
        res.status(404).json({ error: 'Chat message not found' });
        return;
      }

      emitChatModerated(matchId, {
        messageId: updated.id,
        moderationStatus: updated.moderationStatus,
      });

      res.status(200).json({ message: updated });
    } catch {
      res.status(500).json({ error: 'Failed to moderate message' });
    }
  },
);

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
    await matchRepository.updateMatchState(matchId, { simulatorEnabled: true });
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
    if (req.params.id === 'demo') {
      res.status(403).json({ error: 'Demo match is always live' });
      return;
    }
    const matchId = String(req.params.id);
    const match = await matchRepository.findById(matchId);
    if (match) {
      await matchRepository.updateMatchState(matchId, { simulatorEnabled: false });
    }
    const stopped = simulatorService.stop(matchId);
    const status = await simulatorService.getStatus(matchId);
    res.status(200).json({ stopped, ...status });
  },
);

export default router;
