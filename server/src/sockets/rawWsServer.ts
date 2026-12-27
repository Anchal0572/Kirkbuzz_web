import http from 'node:http';
import { URL } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import { ChatMessageWithUser } from '../repositories/chat.repository';
import { matchRepository } from '../repositories/match.repository';
import { formatScorecard } from '../services/match.service';
import type { LiveBallPayload } from './matchSocket';

interface RawWsClient {
  ws: WebSocket;
  matchId: string;
  replaying: boolean;
  buffer: LiveBallPayload[];
  lastSentSeq: number;
  isAlive: boolean;
}

const clientsByMatch = new Map<string, Set<RawWsClient>>();
let wssInstance: WebSocketServer | null = null;
let heartbeatTimer: NodeJS.Timeout | null = null;

function addClient(client: RawWsClient): void {
  let set = clientsByMatch.get(client.matchId);
  if (!set) {
    set = new Set();
    clientsByMatch.set(client.matchId, set);
  }
  set.add(client);
}

function removeClient(client: RawWsClient): void {
  const set = clientsByMatch.get(client.matchId);
  if (!set) return;
  set.delete(client);
  if (set.size === 0) clientsByMatch.delete(client.matchId);
}

function sendSerializedIfNew(
  client: RawWsClient,
  seq: number,
  serialized: string,
): void {
  if (client.ws.readyState !== WebSocket.OPEN) return;
  if (seq <= client.lastSentSeq) return;
  client.ws.send(serialized);
  client.lastSentSeq = seq;
}

export function getRawWsClientCount(matchId?: string): number {
  if (matchId) return clientsByMatch.get(matchId)?.size ?? 0;
  let total = 0;
  for (const set of clientsByMatch.values()) total += set.size;
  return total;
}

/**
 * Broadcasts a persisted ball payload to all raw /ws clients subscribed to matchId.
 * Serializes JSON once per broadcast for low latency across large fan counts.
 */
export function broadcastRawWsBall(payload: LiveBallPayload): void {
  const set = clientsByMatch.get(payload.matchId);
  if (!set || set.size === 0) return;

  const serialized = JSON.stringify(payload);
  for (const client of set) {
    if (client.replaying) {
      client.buffer.push(payload);
    } else {
      sendSerializedIfNew(client, payload.seq, serialized);
    }
  }
}

export function broadcastRawWsChat(matchId: string, message: ChatMessageWithUser): void {
  const set = clientsByMatch.get(matchId);
  if (!set || set.size === 0) return;

  const serialized = JSON.stringify({ type: 'chat', matchId, message });
  for (const client of set) {
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(serialized);
    }
  }
}

export function broadcastRawWsCommentary(
  matchId: string,
  payload: { ballId: string; commentary: string; source: 'gemini' | 'fallback' | 'cache' },
): void {
  const set = clientsByMatch.get(matchId);
  if (!set || set.size === 0) return;

  const serialized = JSON.stringify({ type: 'commentary', matchId, ...payload });
  for (const client of set) {
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(serialized);
    }
  }
}

/**
 * Attaches a raw WebSocket server at path /ws on the same HTTP server as Socket.IO.
 * Uses noServer: true so /socket.io/ upgrade requests remain untouched.
 */
export function attachRawWsServer(server: http.Server): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true });
  wssInstance = wss;

  server.on('upgrade', (req, socket, head) => {
    try {
      const host = req.headers.host || 'localhost';
      const url = new URL(req.url || '/', `http://${host}`);
      if (url.pathname !== '/ws') {
        // Leave non-/ws upgrades (such as /socket.io/) to Socket.IO.
        return;
      }

      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', async (ws: WebSocket, req: http.IncomingMessage) => {
    const host = req.headers.host || 'localhost';
    const url = new URL(req.url || '/ws', `http://${host}`);
    const matchId = (url.searchParams.get('matchId') || 'demo').trim() || 'demo';
    const rawSince = Number(url.searchParams.get('since') ?? '0');
    const since = Number.isFinite(rawSince) && rawSince > 0 ? Math.floor(rawSince) : 0;

    const client: RawWsClient = {
      ws,
      matchId,
      replaying: true,
      buffer: [],
      lastSentSeq: since,
      isAlive: true,
    };

    // Register BEFORE async DB query so live balls emitted during replay are buffered.
    addClient(client);

    ws.on('pong', () => {
      client.isAlive = true;
    });
    ws.on('close', () => {
      removeClient(client);
    });
    ws.on('error', () => {
      removeClient(client);
    });

    try {
      const match = await matchRepository.findById(matchId);
      const inningsMap = new Map((match?.innings ?? []).map((inn) => [inn.id, inn]));
      const missed = await matchRepository.getBallsSince(matchId, since);

      // Compute exact running score up to each replayed ball (even when since > 0).
      const runningByInnings = new Map<
        string,
        { runs: number; wickets: number; legalBalls: number }
      >();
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

        const payload: LiveBallPayload = {
          type: 'ball',
          matchId,
          seq: ball.sequenceNumber,
          cycle: ball.cycle,
          inningsNumber: innMeta?.inningsNumber ?? 1,
          score: scorecard.runs,
          wickets: scorecard.wickets,
          overs: scorecard.overs,
          runRate: scorecard.runRate,
          ball,
          scorecard,
        };

        sendSerializedIfNew(client, payload.seq, JSON.stringify(payload));
      }

      // Flush buffered live balls in strictly ascending seq order, skipping duplicates.
      client.buffer.sort((a, b) => a.seq - b.seq);
      for (const buffered of client.buffer) {
        sendSerializedIfNew(client, buffered.seq, JSON.stringify(buffered));
      }
      client.buffer = [];
      client.replaying = false;
    } catch {
      client.buffer = [];
      client.replaying = false;
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'error', error: 'Failed to replay match history' }));
      }
    }
  });

  // Heartbeat ping/pong every 30s to terminate dead clients cleanly.
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  heartbeatTimer = setInterval(() => {
    for (const set of clientsByMatch.values()) {
      for (const client of set) {
        if (!client.isAlive) {
          removeClient(client);
          client.ws.terminate();
          continue;
        }
        client.isAlive = false;
        if (client.ws.readyState === WebSocket.OPEN) {
          client.ws.ping();
        }
      }
    }
  }, 30_000);
  heartbeatTimer.unref?.();

  return wss;
}

export function closeRawWsServer(): void {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
  for (const set of clientsByMatch.values()) {
    for (const client of set) {
      client.ws.close();
    }
  }
  clientsByMatch.clear();
  wssInstance?.close();
  wssInstance = null;
}
