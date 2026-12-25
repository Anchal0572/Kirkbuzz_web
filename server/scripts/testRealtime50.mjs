import http from 'node:http';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { Server } = require('../node_modules/socket.io');
const { io: ioClient } = require('../../client/node_modules/socket.io-client');
const { createApp } = require('../dist/app');
const { attachMatchSocketHandlers } = require('../dist/sockets/matchSocket');
const { simulatorService } = require('../dist/services/simulator.service');
const { matchRepository } = require('../dist/repositories/match.repository');

const CLIENT_COUNT = 50;
const LIVE_BALLS = 5;

async function connectSocket(url, matchId, since = 0) {
  return new Promise((resolve, reject) => {
    const socket = ioClient(url, {
      transports: ['websocket'],
      reconnection: false,
    });
    const received = [];
    const timestamps = new Map();

    socket.on('ball:new', (evt) => {
      received.push(evt.seq);
      timestamps.set(evt.seq, Date.now());
    });

    socket.once('connect', () => {
      socket.emit('match:join', { matchId, since });
    });

    socket.once('match:ready', () => resolve({ socket, received, timestamps }));
    socket.once('connect_error', reject);
  });
}

async function main() {
  await matchRepository.ensureDemoMatch();

  const app = createApp();
  const server = http.createServer(app);
  const io = new Server(server, { cors: { origin: '*' } });
  simulatorService.attachIO(io);
  attachMatchSocketHandlers(io);

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const url = `http://127.0.0.1:${port}`;

  // 1. Connect 50 simultaneous clients
  const clients = await Promise.all(
    Array.from({ length: CLIENT_COUNT }, () => connectSocket(url, 'demo', 0)),
  );

  // 2. Simulate LIVE_BALLS and measure max delivery latency across all 50 clients
  const sentTimes = new Map();
  const expectedSeqs = [];
  for (let i = 0; i < LIVE_BALLS; i += 1) {
    const t0 = Date.now();
    const ball = await simulatorService.simulateNextBall('demo');
    sentTimes.set(ball.sequenceNumber, t0);
    expectedSeqs.push(ball.sequenceNumber);
  }

  const deadline = Date.now() + 2000;
  while (Date.now() < deadline) {
    if (clients.every((c) => c.received.length >= LIVE_BALLS)) break;
    await new Promise((r) => setTimeout(r, 10));
  }

  let maxLatencyMs = 0;
  let orderErrors = 0;
  for (const c of clients) {
    if (JSON.stringify(c.received) !== JSON.stringify(expectedSeqs)) {
      orderErrors += 1;
    }
    for (const [seq, sentAt] of sentTimes.entries()) {
      const recAt = c.timestamps.get(seq);
      if (recAt) {
        const lat = recAt - sentAt;
        if (lat > maxLatencyMs) maxLatencyMs = lat;
      }
    }
  }

  console.log(
    `[50-Client Test] clients=${CLIENT_COUNT}, balls=${LIVE_BALLS}, orderErrors=${orderErrors}, maxLatencyMs=${maxLatencyMs}ms`,
  );

  // 3. Reconnect replay test: disconnect client 0, bowl 4 missed balls, reconnect with since=lastSeq
  const lastSeqBeforeDisconnect = expectedSeqs[expectedSeqs.length - 1];
  clients[0].socket.disconnect();

  const missedSeqs = [];
  for (let i = 0; i < 4; i += 1) {
    const b = await simulatorService.simulateNextBall('demo');
    missedSeqs.push(b.sequenceNumber);
  }

  const reconnected = await connectSocket(url, 'demo', lastSeqBeforeDisconnect);
  const replayOk = JSON.stringify(reconnected.received) === JSON.stringify(missedSeqs);
  console.log(
    `[Reconnect Replay] lastSeq=${lastSeqBeforeDisconnect}, expected=[${missedSeqs.join(',')}], replayed=[${reconnected.received.join(',')}], ok=${replayOk}`,
  );

  // Cleanup
  reconnected.socket.disconnect();
  for (let i = 1; i < clients.length; i += 1) {
    clients[i].socket.disconnect();
  }
  io.close();
  server.close();

  const pass = orderErrors === 0 && maxLatencyMs <= 1000 && replayOk;
  console.log(pass ? 'RESULT: PASS' : 'RESULT: FAIL');
  process.exit(pass ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
