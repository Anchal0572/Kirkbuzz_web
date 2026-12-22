import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { resetMemoryMatchData } from '../src/repositories/matchRepository.js';
import { resetMemoryPredictions } from '../src/repositories/predictionRepository.js';
import {
  getSubscriptionCount,
  resetPushSubscriptions,
  saveSubscription,
  sendWicketNotification,
} from '../src/services/pushService.js';
import { generateNextBall } from '../src/services/simulator.js';
import { computeWinProbability } from '../src/services/winPredictor.js';
import { resetAiStats } from '../utils/ai.js';

const app = createApp();

describe('Phase 8: Debug, Win Predictor & Web Push', () => {
  beforeEach(() => {
    resetMemoryMatchData();
    resetMemoryPredictions();
    resetPushSubscriptions();
    resetAiStats();
  });

  it('GET /api/debug returns diagnostics with no secrets or user data', async () => {
    await generateNextBall('demo', { runs: 4, isLegal: true, isWicket: false });

    const res = await request(app).get('/api/debug');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      totalBalls: 1,
      wsClients: 0,
      predictionsScored: 0,
    });
    expect(typeof res.body.secondsSinceLastBall).toBe('number');
    expect(res.body.llmCalls).toHaveProperty('totalCalls');

    const serialized = JSON.stringify(res.body);
    expect(serialized).not.toContain('JWT_SECRET');
    expect(serialized).not.toContain('passwordHash');
    expect(serialized).not.toContain('email');
  });

  it('computes win probability labelled "estimate", clamped 1-99, with no divide-by-zero', () => {
    // 0 balls (no divide by zero)
    const empty = computeWinProbability([]);
    expect(empty.label).toBe('estimate');
    expect(empty.battingTeamPct).toBeGreaterThanOrEqual(1);
    expect(empty.battingTeamPct).toBeLessThanOrEqual(99);

    // Extreme high RR in 1st innings -> clamped to <= 99
    const highInnings1 = [
      { innings: 1, runs: 36, isLegal: true, isWicket: false },
    ];
    const p1 = computeWinProbability(highInnings1);
    expect(p1.label).toBe('estimate');
    expect(p1.battingTeamPct).toBe(99);
    expect(p1.bowlingTeamPct).toBe(1);

    // Chase: target reached (runsNeeded = 0) -> 99
    const chaseWon = [
      { innings: 1, runs: 10, isLegal: true, isWicket: false },
      { innings: 2, runs: 11, isLegal: true, isWicket: false },
    ];
    const pChaseWon = computeWinProbability(chaseWon);
    expect(pChaseWon.label).toBe('estimate');
    expect(pChaseWon.battingTeamPct).toBe(99);

    // Chase: 10 wickets lost -> 1 (no divide by zero)
    const chaseAllOut = [
      { innings: 1, runs: 100, isLegal: true, isWicket: false },
      ...Array.from({ length: 10 }, () => ({
        innings: 2,
        runs: 0,
        isLegal: true,
        isWicket: true,
      })),
    ];
    const pLost = computeWinProbability(chaseAllOut);
    expect(pLost.battingTeamPct).toBe(1);
  });

  it('exposes VAPID public key, validates push subscriptions, and sends wicket alerts', async () => {
    const keyRes = await request(app).get('/api/push/vapid-public-key');
    expect(keyRes.status).toBe(200);
    expect(typeof keyRes.body.publicKey).toBe('string');
    expect(keyRes.body.publicKey.length).toBeGreaterThan(20);

    const badSub = await request(app).post('/api/push/subscribe').send({});
    expect(badSub.status).toBe(400);

    const goodSub = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/fake-endpoint-1',
      keys: { p256dh: 'fake-p256dh', auth: 'fake-auth' },
    };
    const subRes = await request(app).post('/api/push/subscribe').send(goodSub);
    expect(subRes.status).toBe(201);
    expect(getSubscriptionCount()).toBe(1);

    // Non-wicket ball should NOT send notification
    const sentDot = await sendWicketNotification(
      { matchId: 'demo', seq: 1, isWicket: false, batsman: 'Rohit' },
      async () => {}
    );
    expect(sentDot).toBe(0);

    // Wicket ball sends notification
    let receivedPayload = null;
    const sentWicket = await sendWicketNotification(
      {
        matchId: 'demo',
        seq: 2,
        isWicket: true,
        batsman: 'Rohit Sharma',
        bowler: 'Mitchell Starc',
        commentary: 'Clean bowled!',
      },
      async (_sub, payload) => {
        receivedPayload = JSON.parse(payload);
      }
    );
    expect(sentWicket).toBe(1);
    expect(receivedPayload.title).toContain('WICKET!');

    // Expired subscription (410) gets removed automatically
    saveSubscription({
      endpoint: 'https://fcm.googleapis.com/fcm/send/expired',
      keys: { p256dh: 'p', auth: 'a' },
    });
    await sendWicketNotification(
      { matchId: 'demo', seq: 3, isWicket: true, batsman: 'Kohli', bowler: 'Starc' },
      async (sub) => {
        if (sub.endpoint.includes('expired')) {
          const err = new Error('Gone');
          err.statusCode = 410;
          throw err;
        }
      }
    );
    expect(getSubscriptionCount()).toBe(1);
  });
});
