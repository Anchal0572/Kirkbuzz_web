import { WebSocket, WebSocketServer } from 'ws';
import { getBallsSince } from '../repositories/matchRepository.js';
import { matchEvents } from '../services/simulator.js';

const activeClientsByMatch = new Map(); // matchId -> Set<clientState>

export function hasConnectedViewers(matchId) {
  const set = activeClientsByMatch.get(matchId);
  return Boolean(set && set.size > 0);
}

export function getConnectedClientCount() {
  let total = 0;
  for (const set of activeClientsByMatch.values()) {
    total += set.size;
  }
  return total;
}

/**
 * Attaches a raw `ws` WebSocket server on `/ws` to the given HTTP server.
 * Supports `?matchId=<id>&since=<seq>` with gapless/deduped replay-to-live handoff
 * and ping/pong heartbeat to prune dead clients.
 */
export function attachWebSocketServer(
  httpServer,
  { heartbeatIntervalMs = 30000 } = {}
) {
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });
  const clientsByMatch = activeClientsByMatch;

  function addClient(matchId, clientState) {
    if (!clientsByMatch.has(matchId)) {
      clientsByMatch.set(matchId, new Set());
    }
    clientsByMatch.get(matchId).add(clientState);
  }

  function removeClient(matchId, clientState) {
    const set = clientsByMatch.get(matchId);
    if (!set) return;
    set.delete(clientState);
    if (set.size === 0) {
      clientsByMatch.delete(matchId);
    }
  }

  function sendBall(clientState, ball) {
    if (clientState.ws.readyState !== WebSocket.OPEN) return;
    if (ball.seq <= clientState.lastSentSeq) return;

    clientState.ws.send(JSON.stringify({ type: 'ball', ...ball }));
    clientState.lastSentSeq = ball.seq;
  }

  function onBallEmitted(ball) {
    const subscribers = clientsByMatch.get(ball.matchId);
    if (!subscribers) return;

    for (const clientState of subscribers) {
      if (clientState.replaying) {
        clientState.buffer.push(ball);
      } else {
        sendBall(clientState, ball);
      }
    }
  }

  function onLeaderboardUpdated({ matchId, leaderboard }) {
    const subscribers = clientsByMatch.get(matchId);
    if (!subscribers) return;

    const payload = JSON.stringify({ type: 'leaderboard', matchId, leaderboard });
    for (const clientState of subscribers) {
      if (clientState.ws.readyState === WebSocket.OPEN) {
        clientState.ws.send(payload);
      }
    }
  }

  function onChatMessage(message) {
    const subscribers = clientsByMatch.get(message.matchId);
    if (!subscribers) return;

    const payload = JSON.stringify({ type: 'chat', ...message });
    for (const clientState of subscribers) {
      if (clientState.ws.readyState === WebSocket.OPEN) {
        clientState.ws.send(payload);
      }
    }
  }

  function onCommentaryUpgraded({ matchId, seq, commentaryStyles }) {
    const subscribers = clientsByMatch.get(matchId);
    if (!subscribers) return;

    const payload = JSON.stringify({
      type: 'commentary',
      matchId,
      seq,
      commentaryStyles,
    });
    for (const clientState of subscribers) {
      if (clientState.ws.readyState === WebSocket.OPEN) {
        clientState.ws.send(payload);
      }
    }
  }

  function onInningsSummary({ matchId, innings, highlights }) {
    const subscribers = clientsByMatch.get(matchId);
    if (!subscribers) return;

    const payload = JSON.stringify({
      type: 'innings_summary',
      matchId,
      innings,
      highlights,
    });
    for (const clientState of subscribers) {
      if (clientState.ws.readyState === WebSocket.OPEN) {
        clientState.ws.send(payload);
      }
    }
  }

  matchEvents.on('ball', onBallEmitted);
  matchEvents.on('leaderboard', onLeaderboardUpdated);
  matchEvents.on('chat', onChatMessage);
  matchEvents.on('commentary', onCommentaryUpgraded);
  matchEvents.on('innings_summary', onInningsSummary);

  wss.on('connection', async (ws, req) => {
    const url = new URL(req.url || '/ws', 'http://localhost');
    const matchId = url.searchParams.get('matchId') || 'demo';
    const rawSince = Number.parseInt(url.searchParams.get('since') || '0', 10);
    const since = Number.isNaN(rawSince) || rawSince < 0 ? 0 : rawSince;

    ws.isAlive = true;
    ws.on('pong', () => {
      ws.isAlive = true;
    });

    const clientState = {
      ws,
      matchId,
      replaying: true,
      buffer: [],
      lastSentSeq: since,
    };

    // Register before async DB read so live balls emitted during replay are buffered.
    addClient(matchId, clientState);

    ws.on('close', () => {
      removeClient(matchId, clientState);
    });

    ws.on('error', () => {
      removeClient(matchId, clientState);
    });

    try {
      const history = await getBallsSince(matchId, since);
      for (const ball of history) {
        sendBall(clientState, ball);
      }

      // Flush buffered live balls in seq order, skipping any already sent.
      clientState.buffer.sort((a, b) => a.seq - b.seq);
      for (const bufferedBall of clientState.buffer) {
        sendBall(clientState, bufferedBall);
      }
      clientState.buffer = [];
      clientState.replaying = false;
    } catch {
      clientState.buffer = [];
      clientState.replaying = false;
    }
  });

  const heartbeatTimer = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.isAlive === false) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, heartbeatIntervalMs);

  wss.on('close', () => {
    clearInterval(heartbeatTimer);
    matchEvents.off('ball', onBallEmitted);
    matchEvents.off('leaderboard', onLeaderboardUpdated);
    matchEvents.off('chat', onChatMessage);
    matchEvents.off('commentary', onCommentaryUpgraded);
    matchEvents.off('innings_summary', onInningsSummary);
  });

  return wss;
}
