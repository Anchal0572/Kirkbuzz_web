import http from 'node:http';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const WebSocket = require('../node_modules/ws');
const { Server } = require('../node_modules/socket.io');
const { createApp } = require('../dist/app');
const { attachMatchSocketHandlers } = require('../dist/sockets/matchSocket');
const { attachRawWsServer, closeRawWsServer } = require('../dist/sockets/rawWsServer');
const { simulatorService } = require('../dist/services/simulator.service');
const { matchRepository } = require('../dist/repositories/match.repository');

const CLIENT_COUNT = 50;
const LIVE_BALLS = 5;

function connectRawWs(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const received = [];
    const timestamps = new Map();

    ws.on('message', (data) => {
      const msg = JSON.parse(data.toString());
      if (msg.type === 'ball') {
        received.push(msg.seq);
        timestamps.set(msg.seq, Date.now());
      }
    });

    ws.once('open', () => resolve({ ws, received, timestamps }));
    ws.once('error', reject);
  });
}

async function waitForCount(clients, target, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (clients.every((c) => c.received.length >= target)) return;
    await new Promise((r) => setTimeout(r, 10));
  }
}

async function main() {
  await matchRepository.ensureDemoMatch();

  const app = createApp();
  const server = http.createServer(app);
  const io = new Server(server, { cors: { origin: '*' } });
  simulatorService.attachIO(io);
  attachMatchSocketHandlers(io);
  attachRawWsServer(server);

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseWs = `ws://127.0.0.1:${port}/ws`;

  // 1. Connect 50 simultaneous raw /ws clients
  const clients = await Promise.all(
    Array.from({ length: CLIENT_COUNT }, () => connectRawWs(`${baseWs}?matchId=demo&since=0`)),
  );

  // 2. Simulate LIVE_BALLS and measure max latency + ordering across all 50 raw WS clients
  const sentTimes = new Map();
  const expectedSeqs = [];
  for (let i = 0; i < LIVE_BALLS; i += 1) {
    const t0 = Date.now();
    const ball = await simulatorService.simulateNextBall('demo');
    sentTimes.set(ball.sequenceNumber, t0);
    expectedSeqs.push(ball.sequenceNumber);
  }

  await waitForCount(clients, LIVE_BALLS, 2000);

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
    `[Raw /ws 50-Client Test] clients=${CLIENT_COUNT}, balls=${LIVE_BALLS}, orderErrors=${orderErrors}, maxLatencyMs=${maxLatencyMs}ms`,
  );

  // 3. Reconnect replay test: disconnect client 0, bowl 4 missed balls, reconnect with since=lastSeq
  const lastSeq = expectedSeqs[expectedSeqs.length - 1];
  clients[0].ws.close();

  const missedSeqs = [];
  for (let i = 0; i < 4; i += 1) {
    const b = await simulatorService.simulateNextBall('demo');
    missedSeqs.push(b.sequenceNumber);
  }

  const reconnected = await connectRawWs(`${baseWs}?matchId=demo&since=${lastSeq}`);
  await waitForCount([reconnected], missedSeqs.length, 2000);
  const replayOk = JSON.stringify(reconnected.received) === JSON.stringify(missedSeqs);
  console.log(
    `[Raw /ws Reconnect Replay] lastSeq=${lastSeq}, expected=[${missedSeqs.join(',')}], replayed=[${reconnected.received.join(',')}], ok=${replayOk}`,
  );

  // Cleanup
  reconnected.ws.close();
  for (let i = 1; i < clients.length; i += 1) clients[i].ws.close();
  closeRawWsServer();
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
