import { Ball, ModerationStatus } from '@prisma/client';
import { Server as SocketIOServer, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { matchRepository } from '../repositories/match.repository';
import { ChatMessageWithUser } from '../repositories/chat.repository';
import { formatScorecard, ScorecardSummary } from '../services/match.service';
import {
  broadcastRawWsBall,
  broadcastRawWsChat,
  broadcastRawWsCommentary,
} from './rawWsServer';

export interface LiveBallPayload {
  type: 'ball';
  matchId: string;
  seq: number;
  cycle?: number;
  inningsNumber: number;
  score: number;
  wickets: number;
  overs: string;
  runRate: number;
  ball: Ball;
  scorecard: ScorecardSummary;
}

interface ClientSubscription {
  socket: Socket;
  matchId: string;
  replaying: boolean;
  buffer: LiveBallPayload[];
  lastSentSeq: number;
}

const subscriptionsByMatch = new Map<string, Set<ClientSubscription>>();
const socketSubs = new WeakMap<Socket, Map<string, ClientSubscription>>();
let ioInstance: SocketIOServer | null = null;

export function getOnlineCount(matchId: string): number {
  return subscriptionsByMatch.get(matchId)?.size ?? 0;
}

function emitOnlineCount(matchId: string): void {
  if (!ioInstance) return;
  ioInstance.to(`match:${matchId}`).emit('match:online', {
    matchId,
    count: getOnlineCount(matchId),
  });
}

export function emitChatMessage(matchId: string, message: ChatMessageWithUser): void {
  if (ioInstance) {
    ioInstance.to(`match:${matchId}`).emit('chat:message', {
      matchId,
      message,
    });
  }
  broadcastRawWsChat(matchId, message);
}

export function emitChatModerated(
  matchId: string,
  payload: { messageId: string; moderationStatus: ModerationStatus },
): void {
  if (!ioInstance) return;
  ioInstance.to(`match:${matchId}`).emit('chat:moderated', {
    matchId,
    ...payload,
  });
}

export function emitAICommentary(
  matchId: string,
  payload: { ballId: string; commentary: string; source: 'gemini' | 'fallback' | 'cache' },
): void {
  if (ioInstance) {
    ioInstance.to(`match:${matchId}`).emit('commentary:ai', {
      matchId,
      ...payload,
    });
  }
  broadcastRawWsCommentary(matchId, payload);
}

function getSubMap(socket: Socket): Map<string, ClientSubscription> {
  let map = socketSubs.get(socket);
  if (!map) {
    map = new Map();
    socketSubs.set(socket, map);
  }
  return map;
}

function addSubscription(matchId: string, sub: ClientSubscription): void {
  let set = subscriptionsByMatch.get(matchId);
  if (!set) {
    set = new Set();
    subscriptionsByMatch.set(matchId, set);
  }
  set.add(sub);
  getSubMap(sub.socket).set(matchId, sub);
}

function removeSocketFromAllMatches(socket: Socket): void {
  const map = socketSubs.get(socket);
  if (!map) return;
  const affectedMatches: string[] = [];
  for (const [matchId, sub] of map.entries()) {
    const set = subscriptionsByMatch.get(matchId);
    if (set) {
      set.delete(sub);
      if (set.size === 0) subscriptionsByMatch.delete(matchId);
      affectedMatches.push(matchId);
    }
  }
  map.clear();
  for (const matchId of affectedMatches) {
    emitOnlineCount(matchId);
  }
}

function sendIfNew(sub: ClientSubscription, payload: LiveBallPayload): void {
  if (!sub.socket.connected) return;
  if (payload.seq <= sub.lastSentSeq) return;
  sub.socket.emit('ball:new', payload);
  sub.lastSentSeq = payload.seq;
}

/**
 * Broadcasts a persisted ball payload to all subscribed clients in the match room.
 * Clients currently replaying DB history buffer the payload to avoid gaps or duplicates.
 */
export function broadcastLiveBall(payload: LiveBallPayload): void {
  broadcastRawWsBall(payload);
  const subscribers = subscriptionsByMatch.get(payload.matchId);
  if (!subscribers) return;

  for (const sub of subscribers) {
    if (sub.replaying) {
      sub.buffer.push(payload);
    } else {
      sendIfNew(sub, payload);
    }
  }
}

export function attachMatchSocketHandlers(io: SocketIOServer): void {
  ioInstance = io;
  io.on('connection', (socket: Socket) => {
    // Optionally decode JWT if provided (never blocks public viewing of demo match).
    const rawToken = socket.handshake.auth?.token;
    if (typeof rawToken === 'string' && rawToken.trim()) {
      try {
        const decoded = jwt.verify(rawToken, env.jwtSecret) as { sub: string; email: string };
        socket.data.userId = decoded.sub;
        socket.data.email = decoded.email;
      } catch {
        socket.data.userId = null;
      }
    }

    socket.on('match:join', async (data: { matchId?: string; since?: number } = {}) => {
      const matchId = typeof data.matchId === 'string' && data.matchId.trim()
        ? data.matchId.trim()
        : 'demo';
      const rawSince = Number(data.since ?? 0);
      const since = Number.isFinite(rawSince) && rawSince > 0 ? Math.floor(rawSince) : 0;

      // Remove prior subscription for the same matchId on this socket if re-joining.
      const prev = getSubMap(socket).get(matchId);
      if (prev) {
        subscriptionsByMatch.get(matchId)?.delete(prev);
      }

      const sub: ClientSubscription = {
        socket,
        matchId,
        replaying: true,
        buffer: [],
        lastSentSeq: since,
      };

      // Register BEFORE async DB query so live balls arriving during replay are buffered.
      socket.join(`match:${matchId}`);
      addSubscription(matchId, sub);
      emitOnlineCount(matchId);

      try {
        const match = await matchRepository.findById(matchId);
        const inningsMap = new Map(
          (match?.innings ?? []).map((inn) => [inn.id, inn]),
        );

        const missed = await matchRepository.getBallsSince(matchId, since);
        const runningByInnings = new Map<string, { runs: number; wickets: number; legalBalls: number }>();

        // Compute exact running score up to each replayed ball (even when since > 0).
        if (since > 0 && missed.length > 0) {
          const neededInnings = new Set(missed.map((b) => b.inningsId));
          const priorBalls = await matchRepository.getBallsByCycle(matchId, missed[0].cycle);
          for (const pb of priorBalls) {
            if (pb.sequenceNumber > since || !neededInnings.has(pb.inningsId)) continue;
            const isLegal = pb.eventType !== 'WIDE' && pb.eventType !== 'NO_BALL';
            const acc = runningByInnings.get(pb.inningsId) ?? {
              runs: 0,
              wickets: 0,
              legalBalls: 0,
            };
            acc.runs += pb.runs + pb.extras;
            acc.wickets += pb.wicket ? 1 : 0;
            acc.legalBalls += isLegal ? 1 : 0;
            runningByInnings.set(pb.inningsId, acc);
          }
        }

        for (const ball of missed) {
          const isLegal = ball.eventType !== 'WIDE' && ball.eventType !== 'NO_BALL';
          let acc = runningByInnings.get(ball.inningsId);
          if (!acc) {
            acc = { runs: 0, wickets: 0, legalBalls: 0 };
            runningByInnings.set(ball.inningsId, acc);
          }

          acc.runs += ball.runs + ball.extras;
          acc.wickets += ball.wicket ? 1 : 0;
          acc.legalBalls += isLegal ? 1 : 0;

          const scorecard = formatScorecard(acc);
          const innMeta = inningsMap.get(ball.inningsId);

          sendIfNew(sub, {
            type: 'ball',
            matchId,
            seq: ball.sequenceNumber,
            inningsNumber: innMeta?.inningsNumber ?? 1,
            score: scorecard.runs,
            wickets: scorecard.wickets,
            overs: scorecard.overs,
            runRate: scorecard.runRate,
            ball,
            scorecard,
          });
        }

        // Flush buffered live balls sorted by seq, skipping duplicates.
        sub.buffer.sort((a, b) => a.seq - b.seq);
        for (const buffered of sub.buffer) {
          sendIfNew(sub, buffered);
        }
        sub.buffer = [];
        sub.replaying = false;

        socket.emit('match:ready', { matchId, lastSeq: sub.lastSentSeq, replayed: missed.length });
      } catch {
        sub.buffer = [];
        sub.replaying = false;
        socket.emit('match:error', { matchId, error: 'Failed to replay match history' });
      }
    });

    socket.on('disconnect', () => {
      removeSocketFromAllMatches(socket);
    });
  });
}
