import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const WebSocket = require('../node_modules/ws');
const { Server } = require('../node_modules/socket.io');
const { io: ioClient } = require('../../client/node_modules/socket.io-client');
const { createApp } = require('../dist/app');
const { attachMatchSocketHandlers } = require('../dist/sockets/matchSocket');
const { attachRawWsServer, closeRawWsServer } = require('../dist/sockets/rawWsServer');
const { simulatorService } = require('../dist/services/simulator.service');
const { matchRepository, resetMemoryMatches } = require('../dist/repositories/match.repository');

const RFC6455_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

function computeAcceptKey(key) {
  return crypto.createHash('sha1').update(`${key}${RFC6455_GUID}`).digest('base64');
}

function rawHttpUpgrade(port, path) {
  return new Promise((resolve, reject) => {
    const key = crypto.randomBytes(16).toString('base64');
    const expectedAccept = computeAcceptKey(key);

    const req = http.request({
      host: '127.0.0.1',
      port,
      path,
      headers: {
        Connection: 'Upgrade',
        Upgrade: 'websocket',
        'Sec-WebSocket-Key': key,
        'Sec-WebSocket-Version': '13',
      },
    });

    req.on('upgrade', (res, socket) => {
      const actualAccept = res.headers['sec-websocket-accept'];
      socket.destroy();
      resolve({
        statusCode: res.statusCode,
        statusMessage: res.statusMessage,
        headers: res.headers,
        key,
        expectedAccept,
        actualAccept,
        acceptValid: actualAccept === expectedAccept,
      });
    });

    req.on('response', (res) => {
      resolve({ statusCode: res.statusCode, statusMessage: res.statusMessage, headers: res.headers });
    });

    req.on('error', reject);
    req.end();
  });
}

function connectRawWs(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const events = [];
    const timestamps = new Map();
    let closedEarly = false;

    ws.on('message', (data) => {
      const msg = JSON.parse(data.toString());
      if (msg.type === 'ball') {
        events.push(msg);
        timestamps.set(msg.seq, Date.now());
      }
    });
    ws.on('close', () => {
      closedEarly = true;
    });
    ws.once('open', () => {
      closedEarly = false;
      resolve({ ws, events, timestamps, wasClosedEarly: () => closedEarly });
    });
    ws.once('error', reject);
  });
}

function connectSocketIO(url, matchId, since = 0) {
  return new Promise((resolve, reject) => {
    const socket = ioClient(url, { transports: ['websocket'], reconnection: false });
    const events = [];
    const timestamps = new Map();

    socket.on('ball:new', (msg) => {
      events.push(msg);
      timestamps.set(msg.seq, Date.now());
    });
    socket.once('connect', () => socket.emit('match:join', { matchId, since }));
    socket.once('match:ready', () => resolve({ socket, events, timestamps }));
    socket.once('connect_error', reject);
  });
}

async function waitFor(predicate, timeoutMs = 2500) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return true;
    await new Promise((r) => setTimeout(r, 10));
  }
  return predicate();
}

function isStrictlySequential(seqs, expected) {
  return JSON.stringify(seqs) === JSON.stringify(expected);
}

async function main() {
  resetMemoryMatches();
  await matchRepository.ensureDemoMatch();

  const app = createApp();
  const server = http.createServer(app);
  const io = new Server(server, { cors: { origin: '*' } });
  simulatorService.attachIO(io);
  attachMatchSocketHandlers(io);
  attachRawWsServer(server);

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const httpBase = `http://127.0.0.1:${port}`;
  const wsBase = `ws://127.0.0.1:${port}/ws`;

  const results = {};

  // 1. Handshake & query validation
  const hs = await rawHttpUpgrade(port, '/ws?matchId=demo&since=0');
  assert.equal(hs.statusCode, 101);
  assert.equal(hs.headers.upgrade?.toLowerCase(), 'websocket');
  assert.equal(hs.headers.connection?.toLowerCase(), 'upgrade');
  assert.equal(hs.acceptValid, true);
  results.handshake = {
    status: `${hs.statusCode} ${hs.statusMessage}`,
    upgrade: hs.headers.upgrade,
    connection: hs.headers.connection,
    secWebSocketAccept: hs.actualAccept,
    acceptValid: hs.acceptValid,
  };

  // Safe handling of invalid since & unknown match
  const invalidSinceClient = await connectRawWs(`${wsBase}?matchId=demo&since=not-a-number`);
  const unknownMatchClient = await connectRawWs(`${wsBase}?matchId=does-not-exist&since=0`);
  await new Promise((r) => setTimeout(r, 120));
  results.invalidHandling = {
    invalidSinceOpen: invalidSinceClient.ws.readyState === WebSocket.OPEN,
    unknownMatchOpen: unknownMatchClient.ws.readyState === WebSocket.OPEN,
    unknownMatchEvents: unknownMatchClient.events.length,
  };
  invalidSinceClient.ws.close();
  unknownMatchClient.ws.close();

  // Seed 15 known balls (seq 1..15)
  for (let i = 0; i < 15; i += 1) {
    await simulatorService.simulateNextBall('demo');
  }

  // 2. Live event test
  const liveClient = await connectRawWs(`${wsBase}?matchId=demo&since=15`);
  await new Promise((r) => setTimeout(r, 50));
  const b16 = await simulatorService.simulateNextBall('demo');
  const got16 = await waitFor(() => liveClient.events.length >= 1);
  assert.ok(got16);
  const sampleEvent = liveClient.events[0];
  assert.equal(sampleEvent.type, 'ball');
  assert.equal(sampleEvent.seq, 16);
  assert.equal(sampleEvent.matchId, 'demo');
  assert.equal(sampleEvent.ball.id, b16.id);
  results.liveEventSample = {
    type: sampleEvent.type,
    matchId: sampleEvent.matchId,
    seq: sampleEvent.seq,
    cycle: sampleEvent.cycle,
    inningsNumber: sampleEvent.inningsNumber,
    score: sampleEvent.score,
    wickets: sampleEvent.wickets,
    overs: sampleEvent.overs,
    runRate: sampleEvent.runRate,
    ballCreatedAt: sampleEvent.ball.createdAt,
  };
  liveClient.ws.close();

  // 3. Replay test (since=0 and since=10)
  const replay0 = await connectRawWs(`${wsBase}?matchId=demo&since=0`);
  await waitFor(() => replay0.events.length >= 16);
  const seqs0 = replay0.events.map((e) => e.seq);
  const expected0 = Array.from({ length: 16 }, (_, i) => i + 1);
  assert.ok(isStrictlySequential(seqs0, expected0));
  replay0.ws.close();

  const replay10 = await connectRawWs(`${wsBase}?matchId=demo&since=10`);
  await waitFor(() => replay10.events.length >= 6);
  const seqs10 = replay10.events.map((e) => e.seq);
  const expected10 = [11, 12, 13, 14, 15, 16];
  assert.ok(isStrictlySequential(seqs10, expected10));
  replay10.ws.close();

  results.replay = {
    since0Count: seqs0.length,
    since0Exact: isStrictlySequential(seqs0, expected0),
    since10Seqs: seqs10,
    since10Exact: isStrictlySequential(seqs10, expected10),
  };

  // 4. Replay / live race condition test
  const racePromise = connectRawWs(`${wsBase}?matchId=demo&since=0`);
  const raceBalls = Promise.all([
    simulatorService.simulateNextBall('demo'),
    simulatorService.simulateNextBall('demo'),
    simulatorService.simulateNextBall('demo'),
  ]);
  const [raceClient] = await Promise.all([racePromise, raceBalls]);
  await waitFor(() => raceClient.events.length >= 19);
  const raceSeqs = raceClient.events.map((e) => e.seq);
  const expectedRace = Array.from({ length: 19 }, (_, i) => i + 1);
  const raceUnique = new Set(raceSeqs).size === raceSeqs.length;
  results.raceCondition = {
    receivedCount: raceSeqs.length,
    expectedCount: 19,
    allUnique: raceUnique,
    exactOrder: isStrictlySequential(raceSeqs, expectedRace),
  };
  raceClient.ws.close();

  // 5. Isolation & Socket.IO compatibility
  const isoDemo = await connectRawWs(`${wsBase}?matchId=demo&since=19`);
  const isoOther = await connectRawWs(`${wsBase}?matchId=other-match&since=0`);
  const compatIo = await connectSocketIO(httpBase, 'demo', 19);
  await new Promise((r) => setTimeout(r, 80));

  const b20 = await simulatorService.simulateNextBall('demo');
  await waitFor(() => isoDemo.events.length >= 1 && compatIo.events.length >= 1);
  await new Promise((r) => setTimeout(r, 80));

  const rawB20 = isoDemo.events[0];
  const ioB20 = compatIo.events[0];
  results.isolationAndCompat = {
    otherMatchReceivedDemoBalls: isoOther.events.length,
    rawSeq: rawB20?.seq,
    socketIoSeq: ioB20?.seq,
    sameBallId: rawB20?.ball?.id === ioB20?.ball?.id && rawB20?.ball?.id === b20.id,
    sameScorecard:
      rawB20?.score === ioB20?.score &&
      rawB20?.wickets === ioB20?.wickets &&
      rawB20?.overs === ioB20?.overs,
  };
  isoDemo.ws.close();
  isoOther.ws.close();
  compatIo.socket.disconnect();

  // 6A. Load test: 50 raw WS clients
  const runLoadRaw = async (count) => {
    const last = (await matchRepository.getLastBall('demo')).sequenceNumber;
    const clients = await Promise.all(
      Array.from({ length: count }, () => connectRawWs(`${wsBase}?matchId=demo&since=${last}`)),
    );
    const sentAt = new Map();
    const expected = [];
    for (let i = 0; i < 5; i += 1) {
      const t0 = Date.now();
      const b = await simulatorService.simulateNextBall('demo');
      sentAt.set(b.sequenceNumber, t0);
      expected.push(b.sequenceNumber);
    }
    await waitFor(() => clients.every((c) => c.events.length >= 5), 3000);
    let maxLatencyMs = 0;
    let orderErrors = 0;
    let disconnects = 0;
    for (const c of clients) {
      if (c.ws.readyState !== WebSocket.OPEN) disconnects += 1;
      if (!isStrictlySequential(c.events.map((e) => e.seq), expected)) orderErrors += 1;
      for (const [seq, t0] of sentAt.entries()) {
        const rec = c.timestamps.get(seq);
        if (rec && rec - t0 > maxLatencyMs) maxLatencyMs = rec - t0;
      }
      c.ws.close();
    }
    return { clients: count, connected: clients.length, orderErrors, disconnects, maxLatencyMs };
  };

  // 6B. Load test: 50 Socket.IO clients
  const runLoadIo = async (count) => {
    const last = (await matchRepository.getLastBall('demo')).sequenceNumber;
    const clients = await Promise.all(
      Array.from({ length: count }, () => connectSocketIO(httpBase, 'demo', last)),
    );
    const sentAt = new Map();
    const expected = [];
    for (let i = 0; i < 5; i += 1) {
      const t0 = Date.now();
      const b = await simulatorService.simulateNextBall('demo');
      sentAt.set(b.sequenceNumber, t0);
      expected.push(b.sequenceNumber);
    }
    await waitFor(() => clients.every((c) => c.events.length >= 5), 3000);
    let maxLatencyMs = 0;
    let orderErrors = 0;
    let disconnects = 0;
    for (const c of clients) {
      if (!c.socket.connected) disconnects += 1;
      if (!isStrictlySequential(c.events.map((e) => e.seq), expected)) orderErrors += 1;
      for (const [seq, t0] of sentAt.entries()) {
        const rec = c.timestamps.get(seq);
        if (rec && rec - t0 > maxLatencyMs) maxLatencyMs = rec - t0;
      }
      c.socket.disconnect();
    }
    return { clients: count, connected: clients.length, orderErrors, disconnects, maxLatencyMs };
  };

  // 6C. Mixed load test: 50 raw WS + 50 Socket.IO = 100 simultaneous clients
  const runLoadMixed = async () => {
    const last = (await matchRepository.getLastBall('demo')).sequenceNumber;
    const [rawClients, ioClients] = await Promise.all([
      Promise.all(
        Array.from({ length: 50 }, () => connectRawWs(`${wsBase}?matchId=demo&since=${last}`)),
      ),
      Promise.all(Array.from({ length: 50 }, () => connectSocketIO(httpBase, 'demo', last))),
    ]);
    const sentAt = new Map();
    const expected = [];
    for (let i = 0; i < 5; i += 1) {
      const t0 = Date.now();
      const b = await simulatorService.simulateNextBall('demo');
      sentAt.set(b.sequenceNumber, t0);
      expected.push(b.sequenceNumber);
    }
    await waitFor(
      () =>
        rawClients.every((c) => c.events.length >= 5) &&
        ioClients.every((c) => c.events.length >= 5),
      4000,
    );

    let maxLatencyMs = 0;
    let orderErrors = 0;
    let disconnects = 0;
    for (const c of rawClients) {
      if (c.ws.readyState !== WebSocket.OPEN) disconnects += 1;
      if (!isStrictlySequential(c.events.map((e) => e.seq), expected)) orderErrors += 1;
      for (const [seq, t0] of sentAt.entries()) {
        const rec = c.timestamps.get(seq);
        if (rec && rec - t0 > maxLatencyMs) maxLatencyMs = rec - t0;
      }
      c.ws.close();
    }
    for (const c of ioClients) {
      if (!c.socket.connected) disconnects += 1;
      if (!isStrictlySequential(c.events.map((e) => e.seq), expected)) orderErrors += 1;
      for (const [seq, t0] of sentAt.entries()) {
        const rec = c.timestamps.get(seq);
        if (rec && rec - t0 > maxLatencyMs) maxLatencyMs = rec - t0;
      }
      c.socket.disconnect();
    }
    return { totalClients: 100, raw: 50, socketIo: 50, orderErrors, disconnects, maxLatencyMs };
  };

  results.loadRaw50 = await runLoadRaw(50);
  results.loadIo50 = await runLoadIo(50);
  results.loadMixed100 = await runLoadMixed();

  closeRawWsServer();
  io.close();
  server.close();

  console.log(JSON.stringify(results, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
