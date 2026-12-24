import http from 'node:http';
import { createRequire } from 'node:module';
import { createApp } from '../server/src/app.js';
import {
  ensureDemoMatch,
  seedMemoryBallsForLoadTest,
} from '../server/src/repositories/matchRepository.js';
import { generateNextBall } from '../server/src/services/simulator.js';
import { attachWebSocketServer } from '../server/src/ws/matchSocket.js';

const require = createRequire(import.meta.url);
const WebSocket = require('../server/node_modules/ws');

const OLD_BALL_COUNT = 30_000;
const CLIENT_COUNT = 50;
const LIVE_BALL_COUNT = 5;

function buildOldBalls(count) {
  const balls = new Array(count);
  for (let i = 0; i < count; i += 1) {
    const seq = i + 1;
    const cycle = Math.floor(i / 240) + 1;
    const posInCycle = i % 240;
    const innings = posInCycle < 120 ? 1 : 2;
    const posInInn = posInCycle % 120;
    const over = Math.floor(posInInn / 6) + 1;
    const ballInOver = (posInInn % 6) + 1;

    balls[i] = {
      id: `old-${seq}`,
      matchId: 'demo',
      seq,
      cycle,
      innings,
      over,
      ballInOver,
      batsman: 'Rohit Sharma',
      nonStriker: 'Yashasvi Jaiswal',
      bowler: 'Mitchell Starc',
      runs: 1,
      isWicket: false,
      isLegal: true,
      extraType: 'none',
      commentary: 'Historical delivery',
      createdAt: '2026-01-01T00:00:00.000Z',
    };
  }
  return balls;
}

async function main() {
  await ensureDemoMatch();
  const oldBalls = buildOldBalls(OLD_BALL_COUNT);
  seedMemoryBallsForLoadTest('demo', oldBalls);

  const app = createApp();
  const server = http.createServer(app);
  const wss = attachWebSocketServer(server);

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const wsUrl = `ws://127.0.0.1:${port}/ws?matchId=demo&since=${OLD_BALL_COUNT}`;

  const clients = await Promise.all(
    Array.from(
      { length: CLIENT_COUNT },
      () =>
        new Promise((resolve, reject) => {
          const ws = new WebSocket(wsUrl);
          const received = new Map(); // seq -> receivedTimestamp
          ws.on('message', (raw) => {
            const msg = JSON.parse(raw.toString());
            if (msg.type === 'ball' && msg.seq > OLD_BALL_COUNT) {
              received.set(msg.seq, Date.now());
            }
          });
          ws.once('open', () => resolve({ ws, received }));
          ws.once('error', reject);
        })
    )
  );

  const sentTimes = new Map(); // seq -> sentTimestamp
  for (let i = 0; i < LIVE_BALL_COUNT; i += 1) {
    const t0 = Date.now();
    const ball = await generateNextBall('demo', {
      runs: (i % 4) + 1,
      isLegal: true,
      isWicket: false,
    });
    sentTimes.set(ball.seq, t0);
  }

  // Wait up to 2s for all clients to receive all live balls
  const deadline = Date.now() + 2000;
  while (Date.now() < deadline) {
    if (clients.every((c) => c.received.size >= LIVE_BALL_COUNT)) break;
    await new Promise((r) => setTimeout(r, 10));
  }

  let maxLatencyMs = 0;
  let missing = 0;
  for (const c of clients) {
    for (const [seq, sentAt] of sentTimes.entries()) {
      const recAt = c.received.get(seq);
      if (!recAt) {
        missing += 1;
      } else {
        const lat = recAt - sentAt;
        if (lat > maxLatencyMs) maxLatencyMs = lat;
      }
    }
    c.ws.close();
  }

  await new Promise((res) => {
    for (const ws of wss.clients) ws.terminate();
    wss.close(() => server.close(res));
  });

  console.log(
    `[Load Test] oldBalls=${OLD_BALL_COUNT}, clients=${CLIENT_COUNT}, liveBalls=${LIVE_BALL_COUNT}, missing=${missing}, maxLatencyMs=${maxLatencyMs}ms`
  );

  const ok = missing === 0 && maxLatencyMs <= 1000;
  console.log(ok ? 'RESULT: PASS' : 'RESULT: FAIL');
  process.exit(ok ? 0 : 1);
}

main();
