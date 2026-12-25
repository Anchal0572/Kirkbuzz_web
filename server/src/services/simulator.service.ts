import { Ball, MatchStatus } from '@prisma/client';
import { Server as SocketIOServer } from 'socket.io';
import { matchRepository } from '../repositories/match.repository';
import { broadcastLiveBall } from '../sockets/matchSocket';
import { aiCommentaryService, getPlayersForBall } from './aiCommentary.service';
import {
  computeNextOverAndBall,
  getDeterministicOutcome,
  isLegalDelivery,
  shouldEndInnings,
  SimOutcome,
} from './cricketEngine';
import { formatScorecard } from './match.service';
import { predictionService } from './prediction.service';

const DEFAULT_INTERVAL_MS = 2500;

export class SimulatorService {
  private io: SocketIOServer | null = null;
  private timers = new Map<string, NodeJS.Timeout>();
  private queues = new Map<string, Promise<unknown>>();
  private inFlight = new Set<string>();

  attachIO(io: SocketIOServer): void {
    this.io = io;
  }

  private enqueue<T>(matchId: string, task: () => Promise<T>): Promise<T> {
    const prev = this.queues.get(matchId) ?? Promise.resolve();
    const next = prev.then(task, task);
    this.queues.set(
      matchId,
      next.finally(() => {
        if (this.queues.get(matchId) === next) {
          this.queues.delete(matchId);
        }
      }),
    );
    return next;
  }

  isRunning(matchId: string): boolean {
    return this.timers.has(matchId);
  }

  async getStatus(matchId: string) {
    const lastBall = await matchRepository.getLastBall(matchId);
    const match = await matchRepository.findById(matchId);
    return {
      matchId,
      running: this.isRunning(matchId),
      intervalMs: DEFAULT_INTERVAL_MS,
      matchStatus: match?.status ?? null,
      currentInnings: match?.currentInnings ?? null,
      lastSequenceNumber: lastBall?.sequenceNumber ?? 0,
    };
  }

  async simulateNextBall(matchId: string, overrideOutcome?: SimOutcome): Promise<Ball> {
    return this.enqueue(matchId, async () => {
      const match = await matchRepository.findById(matchId);
      if (!match) {
        throw new Error(`Match ${matchId} not found`);
      }

      if (match.status === MatchStatus.COMPLETED) {
        throw new Error(`Match ${matchId} is already completed`);
      }

      if (match.status !== MatchStatus.LIVE) {
        await matchRepository.updateMatchState(matchId, { status: MatchStatus.LIVE });
      }

      const lastBall = await matchRepository.getLastBall(matchId);
      const sequenceNumber = (lastBall?.sequenceNumber ?? 0) + 1;

      const inningsNumber = match.currentInnings;
      const battingTeam = inningsNumber === 1 ? match.teamA : match.teamB;
      const bowlingTeam = inningsNumber === 1 ? match.teamB : match.teamA;
      const innings = await matchRepository.getOrCreateInnings(
        matchId,
        inningsNumber,
        battingTeam,
        bowlingTeam,
      );

      const outcome = overrideOutcome ?? getDeterministicOutcome(sequenceNumber);
      const legal = isLegalDelivery(outcome.eventType);
      const { overNumber, ballNumber } = computeNextOverAndBall(innings.legalBalls, legal);

      const { ball, innings: updatedInnings } = await matchRepository.recordBall({
        matchId,
        inningsId: innings.id,
        sequenceNumber,
        overNumber,
        ballNumber,
        runs: outcome.runs,
        extras: outcome.extras,
        wicket: outcome.wicket,
        eventType: outcome.eventType,
        commentary: outcome.commentary,
      });

      const inn1 = match.innings.find((i) => i.inningsNumber === 1);
      const target = inningsNumber === 2 && inn1 ? inn1.runs + 1 : null;

      const inningsDone = shouldEndInnings({
        inningsNumber,
        legalBalls: updatedInnings.legalBalls,
        wickets: updatedInnings.wickets,
        runs: updatedInnings.runs,
        target,
      });

      let nextStatus: MatchStatus = MatchStatus.LIVE;
      let nextInnings = inningsNumber;

      if (inningsDone) {
        if (inningsNumber === 1) {
          nextInnings = 2;
          await matchRepository.updateMatchState(matchId, { currentInnings: 2 });
        } else {
          nextStatus = MatchStatus.COMPLETED;
          await matchRepository.updateMatchState(matchId, { status: MatchStatus.COMPLETED });
          this.stop(matchId);
        }
      }

      const scorecard = formatScorecard(updatedInnings);

      const livePayload = {
        type: 'ball' as const,
        matchId,
        seq: ball.sequenceNumber,
        inningsNumber,
        score: scorecard.runs,
        wickets: scorecard.wickets,
        overs: scorecard.overs,
        runRate: scorecard.runRate,
        ball,
        scorecard,
      };

      // Gapless room-aware broadcast (buffers for replaying clients, dedupes by seq).
      broadcastLiveBall(livePayload);

      // Fire-and-forget AI commentary: never blocks the live scoreboard or ball feed.
      const { batterName, bowlerName } = getPlayersForBall(ball.sequenceNumber);
      void aiCommentaryService.generateAndBroadcastAsync({
        matchId,
        ballId: ball.id,
        matchTitle: match.title,
        battingTeam,
        bowlingTeam,
        batterName,
        bowlerName,
        runs: ball.runs,
        extras: ball.extras,
        wicket: ball.wicket,
        eventType: ball.eventType,
        score: scorecard.runs,
        wickets: scorecard.wickets,
        overs: scorecard.overs,
        fallbackCommentary: ball.commentary,
      });

      // Score predictions once an over completes (6th legal ball or innings ended).
      if ((legal && ball.ballNumber === 6) || inningsDone) {
        const scoredCount = await predictionService.scoreCompletedOver(
          matchId,
          innings.id,
          ball.overNumber,
        );
        if (scoredCount > 0 && this.io) {
          const leaderboard = await predictionService.getLeaderboard(matchId);
          this.io.to(`match:${matchId}`).emit('leaderboard:update', {
            matchId,
            leaderboard,
          });
        }
      }

      // Update status/innings metadata if transition occurred.
      if (this.io && inningsDone) {
        this.io.to(`match:${matchId}`).emit('match:state', {
          matchId,
          matchStatus: nextStatus,
          currentInnings: nextInnings,
        });
      }

      return ball;
    });
  }

  /**
   * Idempotently starts the automatic simulator loop for a match.
   * Calling start() multiple times never creates duplicate loops.
   */
  start(matchId: string, intervalMs = DEFAULT_INTERVAL_MS): boolean {
    if (this.timers.has(matchId)) {
      return false; // already running
    }

    const timer = setInterval(async () => {
      if (this.inFlight.has(matchId)) return;
      this.inFlight.add(matchId);
      try {
        await this.simulateNextBall(matchId);
      } catch (err) {
        console.error(`[simulator:${matchId}] tick error:`, (err as Error).message);
        if (String((err as Error).message).includes('completed')) {
          this.stop(matchId);
        }
      } finally {
        this.inFlight.delete(matchId);
      }
    }, intervalMs);

    this.timers.set(matchId, timer);
    console.log(`[simulator:${matchId}] started (${intervalMs}ms interval)`);
    return true;
  }

  stop(matchId: string): boolean {
    const timer = this.timers.get(matchId);
    if (!timer) return false;
    clearInterval(timer);
    this.timers.delete(matchId);
    console.log(`[simulator:${matchId}] stopped`);
    return true;
  }

  stopAll(): void {
    for (const matchId of Array.from(this.timers.keys())) {
      this.stop(matchId);
    }
  }
}

export const simulatorService = new SimulatorService();
