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
import { generateInningsSummary } from './inningsSummary.service';
import { predictionService } from './prediction.service';
import { pushService } from './push.service';

const DEFAULT_INTERVAL_MS = 2500;
const ALWAYS_LIVE_MATCH_ID = 'demo';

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
    const tail = next.then(
      () => undefined,
      () => undefined,
    );
    this.queues.set(
      matchId,
      tail.finally(() => {
        if (this.queues.get(matchId) === tail) {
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
      simulatorEnabled: match?.simulatorEnabled ?? false,
      intervalMs: DEFAULT_INTERVAL_MS,
      matchStatus: match?.status ?? null,
      currentCycle: match?.currentCycle ?? null,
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

      const isAlwaysLive = matchId === ALWAYS_LIVE_MATCH_ID;

      // Auto-recover completed always-live demo match into a fresh cycle instead of failing.
      let activeCycle = match.currentCycle;
      let activeInningsNumber = match.currentInnings;
      if (match.status === MatchStatus.COMPLETED) {
        if (!isAlwaysLive) {
          throw new Error(`Match ${matchId} is already completed`);
        }
        const advanced = await matchRepository.advanceMatchCycle(matchId, match.currentCycle);
        activeCycle = advanced.currentCycle;
        activeInningsNumber = advanced.currentInnings;
      } else if (match.status !== MatchStatus.LIVE) {
        await matchRepository.updateMatchState(matchId, { status: MatchStatus.LIVE });
      }

      const lastBall = await matchRepository.getLastBall(matchId);
      const sequenceNumber = (lastBall?.sequenceNumber ?? 0) + 1;

      const battingTeam = activeInningsNumber === 1 ? match.teamA : match.teamB;
      const bowlingTeam = activeInningsNumber === 1 ? match.teamB : match.teamA;
      const innings = await matchRepository.getOrCreateInnings(
        matchId,
        activeInningsNumber,
        battingTeam,
        bowlingTeam,
        activeCycle,
      );

      const outcome = overrideOutcome ?? getDeterministicOutcome(sequenceNumber);
      const legal = isLegalDelivery(outcome.eventType);
      const { overNumber, ballNumber } = computeNextOverAndBall(innings.legalBalls, legal);

      const { ball, innings: updatedInnings } = await matchRepository.recordBall({
        matchId,
        inningsId: innings.id,
        cycle: activeCycle,
        sequenceNumber,
        overNumber,
        ballNumber,
        runs: outcome.runs,
        extras: outcome.extras,
        wicket: outcome.wicket,
        eventType: outcome.eventType,
        commentary: outcome.commentary,
      });

      // Compare target strictly against Innings 1 of the SAME cycle.
      const inn1 = match.innings.find(
        (i) => i.cycle === activeCycle && i.inningsNumber === 1,
      );
      const target = activeInningsNumber === 2 && inn1 ? inn1.runs + 1 : null;

      const inningsDone = shouldEndInnings({
        inningsNumber: activeInningsNumber,
        legalBalls: updatedInnings.legalBalls,
        wickets: updatedInnings.wickets,
        runs: updatedInnings.runs,
        target,
      });

      let nextStatus: MatchStatus = MatchStatus.LIVE;
      let nextInnings = activeInningsNumber;
      let nextCycle = activeCycle;
      let cycleReset = false;

      if (inningsDone) {
        if (activeInningsNumber === 1) {
          nextInnings = 2;
          await matchRepository.updateMatchState(matchId, {
            currentInnings: 2,
            status: MatchStatus.LIVE,
          });
          // Pre-create fresh Innings 2 record for the active cycle.
          await matchRepository.getOrCreateInnings(
            matchId,
            2,
            match.teamB,
            match.teamA,
            activeCycle,
          );
        } else if (isAlwaysLive) {
          // Always-live demo lifecycle: preserve all historical innings & balls,
          // advance logical cycle atomically, keep match-scoped sequenceNumber monotonic.
          const advanced = await matchRepository.advanceMatchCycle(matchId, activeCycle);
          nextCycle = advanced.currentCycle;
          nextInnings = 1;
          nextStatus = MatchStatus.LIVE;
          cycleReset = true;

          // Pre-create fresh Innings 1 record for the new cycle.
          await matchRepository.getOrCreateInnings(
            matchId,
            1,
            match.teamA,
            match.teamB,
            nextCycle,
          );
        } else {
          nextStatus = MatchStatus.COMPLETED;
          await matchRepository.updateMatchState(matchId, {
            status: MatchStatus.COMPLETED,
            simulatorEnabled: false,
          });
          this.stop(matchId);
        }
      }

      const scorecard = formatScorecard(updatedInnings);

      const livePayload = {
        type: 'ball' as const,
        matchId,
        seq: ball.sequenceNumber,
        cycle: activeCycle,
        inningsNumber: activeInningsNumber,
        score: scorecard.runs,
        wickets: scorecard.wickets,
        overs: scorecard.overs,
        runRate: scorecard.runRate,
        ball,
        scorecard,
      };

      // Gapless room-aware broadcast (buffers for replaying clients, dedupes by seq).
      broadcastLiveBall(livePayload);

      // Fire-and-forget wicket push notification (never blocks the live scoreboard).
      if (ball.wicket) {
        void pushService.sendWicketAlert({
          matchId,
          title: `WICKET! ${match.title}`,
          body: `${battingTeam} ${scorecard.runs}/${scorecard.wickets} (${scorecard.overs} ov) — ${ball.commentary}`,
        });
      }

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

      // Emit innings or cycle transition event + 3-highlight summary so connected clients stay synchronized.
      if (inningsDone) {
        const summary = await generateInningsSummary(
          matchId,
          activeCycle,
          activeInningsNumber,
          battingTeam,
        );
        if (this.io) {
          this.io.to(`match:${matchId}`).emit('innings:summary', summary);
          this.io.to(`match:${matchId}`).emit('match:state', {
            matchId,
            matchStatus: nextStatus,
            currentInnings: nextInnings,
            currentCycle: nextCycle,
            cycleReset,
          });
        }
      }

      return ball;
    });
  }

  /**
   * Restores simulators that were persistently marked enabled (e.g. after server restart).
   */
  async recoverEnabledSimulators(intervalMs = DEFAULT_INTERVAL_MS): Promise<string[]> {
    const enabled = await matchRepository.findSimulatorEnabledMatches();
    const resumed: string[] = [];
    for (const match of enabled) {
      if (match.id !== ALWAYS_LIVE_MATCH_ID && match.status === MatchStatus.COMPLETED) {
        continue;
      }
      if (match.id === ALWAYS_LIVE_MATCH_ID && match.status === MatchStatus.COMPLETED) {
        await matchRepository.advanceMatchCycle(match.id, match.currentCycle);
      }
      if (this.start(match.id, intervalMs)) {
        resumed.push(match.id);
      }
    }
    return resumed;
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
        if (matchId !== ALWAYS_LIVE_MATCH_ID && String((err as Error).message).includes('completed')) {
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
