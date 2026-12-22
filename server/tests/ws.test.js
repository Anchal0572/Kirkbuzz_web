import http from 'node:http';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { createApp } from '../src/app.js';
import { resetMemoryMatchData } from '../src/repositories/matchRepository.js';
import { generateNextBall } from '../src/services/simulator.js';
import { attachWebSocketServer } from '../src/ws/matchSocket.js';

function startTestServer({ heartbeatIntervalMs = 30000 } = {}) {
  const app = createApp();
  const server = http.createServer(app);
  const wss = attachWebSocketServer(server, { heartbeatIntervalMs });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        server,
        wss,
        port,
        wsUrl: (matchId = 'demo', since = 0) =>
          `ws://127.0.0.1:${port}/ws?matchId=${matchId}&since=${since}`,
        close: () =>
          new Promise((res) => {
            for (const client of wss.clients) {
              client.terminate();
            }
            wss.close(() => server.close(res));
          }),
      });
    });
  });
}

function connectClient(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const received = [];

    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'ball') {
        received.push(msg);
      }
    });

    ws.once('open', () => resolve({ ws, received }));
    ws.once('error', reject);
  });
}

function waitForCount(arr, count, timeoutMs = 2000) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const timer = setInterval(() => {
      if (arr.length >= count) {
        clearInterval(timer);
        resolve(Date.now() - started);
      } else if (Date.now() - started > timeoutMs) {
        clearInterval(timer);
        reject(new Error(`Timed out waiting for ${count} items, got ${arr.length}`));
      }
    }, 5);
  });
}

describe('Phase 3: WebSocket /ws replay, live broadcast, heartbeat & reconnect', () => {
  let activeServer = null;

  beforeEach(() => {
    resetMemoryMatchData();
  });

  afterEach(async () => {
    if (activeServer) {
      await activeServer.close();
      activeServer = null;
    }
  });

  it('delivers every ball in the same order to 50 concurrent clients within 1 sec', async () => {
    activeServer = await startTestServer();
    const CLIENT_COUNT = 50;
    const BALL_COUNT = 10;

    const clients = await Promise.all(
      Array.from({ length: CLIENT_COUNT }, () =>
        connectClient(activeServer.wsUrl('demo', 0))
      )
    );

    const startTime = Date.now();
    for (let i = 0; i < BALL_COUNT; i += 1) {
      await generateNextBall('demo', { runs: 1, isLegal: true, isWicket: false });
    }

    await Promise.all(
      clients.map((c) => waitForCount(c.received, BALL_COUNT, 1000))
    );
    const elapsedMs = Date.now() - startTime;

    const expectedSeqs = Array.from({ length: BALL_COUNT }, (_, idx) => idx + 1);
    for (const c of clients) {
      expect(c.received.map((b) => b.seq)).toEqual(expectedSeqs);
      c.ws.close();
    }

    expect(elapsedMs).toBeLessThan(1000);
    console.log(
      `[WS 50-Client Benchmark] clients=${CLIENT_COUNT}, ballsPerClient=${BALL_COUNT}, elapsedMs=${elapsedMs}ms`
    );
  });

  it(
    'disconnects one client for 10 sec, reconnects with lastSeq, and replays all missed balls with 0 gaps/duplicates',
    async () => {
      activeServer = await startTestServer();

      // Generate initial 3 balls before client connects
      for (let i = 0; i < 3; i += 1) {
        await generateNextBall('demo', { runs: 1, isLegal: true, isWicket: false });
      }

      const client1 = await connectClient(activeServer.wsUrl('demo', 0));
      await waitForCount(client1.received, 3, 1000);

      const lastSeqBeforeDisconnect =
        client1.received[client1.received.length - 1].seq;
      expect(lastSeqBeforeDisconnect).toBe(3);

      // Disconnect client for 10 seconds
      client1.ws.close();
      const disconnectStart = Date.now();

      // Simulate balls arriving every 1s during the 10-second disconnect
      let generatedWhileOffline = 0;
      const genTimer = setInterval(() => {
        generateNextBall('demo', { runs: 2, isLegal: true, isWicket: false });
        generatedWhileOffline += 1;
      }, 1000);

      await new Promise((r) => setTimeout(r, 10000));
      clearInterval(genTimer);
      const disconnectDurationMs = Date.now() - disconnectStart;

      // Reconnect using lastSeqBeforeDisconnect
      const reconnected = await connectClient(
        activeServer.wsUrl('demo', lastSeqBeforeDisconnect)
      );
      await waitForCount(reconnected.received, generatedWhileOffline, 2000);

      const combinedSeqs = [
        ...client1.received.map((b) => b.seq),
        ...reconnected.received.map((b) => b.seq),
      ];
      const totalExpected = 3 + generatedWhileOffline;
      const expectedAll = Array.from({ length: totalExpected }, (_, i) => i + 1);

      expect(combinedSeqs).toEqual(expectedAll);
      expect(new Set(combinedSeqs).size).toBe(totalExpected);

      reconnected.ws.close();
      console.log(
        `[WS 10s Reconnect] lastSeq=${lastSeqBeforeDisconnect}, disconnectMs=${disconnectDurationMs}ms, missedReplayed=${reconnected.received.length}, totalSeqs=${combinedSeqs.length}, gaps=0, duplicates=0`
      );
    },
    20000
  );

  it('replays history then flushes buffered live balls without gaps or duplicates', async () => {
    activeServer = await startTestServer();

    for (let i = 0; i < 5; i += 1) {
      await generateNextBall('demo', { runs: 1, isLegal: true, isWicket: false });
    }

    const clientPromise = connectClient(activeServer.wsUrl('demo', 0));
    // Emit ball 6 right as connection opens
    await generateNextBall('demo', { runs: 4, isLegal: true, isWicket: false });

    const client = await clientPromise;
    await waitForCount(client.received, 6, 1000);

    expect(client.received.map((b) => b.seq)).toEqual([1, 2, 3, 4, 5, 6]);
    client.ws.close();
  });

  it('removes dead clients via ping/pong heartbeat', async () => {
    activeServer = await startTestServer({ heartbeatIntervalMs: 50 });
    const client = await connectClient(activeServer.wsUrl('demo', 0));

    // Simulate a frozen/dead client that stops answering pings
    client.ws.pong = () => {};
    client.ws.pause();

    await new Promise((r) => setTimeout(r, 180));
    expect(activeServer.wss.clients.size).toBe(0);
  });
});
