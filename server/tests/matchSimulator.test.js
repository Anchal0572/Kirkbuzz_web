import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import {
  getBallsSince,
  resetMemoryMatchData,
} from '../src/repositories/matchRepository.js';
import { resetMemoryUsers } from '../src/repositories/userRepository.js';
import { computeScorecard } from '../src/services/scorecard.js';
import { seedAdmin } from '../src/services/seedAdmin.js';
import { generateNextBall, matchEvents } from '../src/services/simulator.js';

describe('Phase 2: Match, Ball, Scorecard & Simulator', () => {
  beforeEach(() => {
    resetMemoryMatchData();
    resetMemoryUsers();
  });

  it('handles zero legal balls safely in scorecard (runRate = 0, overs = "0.0")', () => {
    const emptyCard = computeScorecard([]);
    expect(emptyCard).toEqual({
      innings: 1,
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      overs: '0.0',
      runRate: 0,
    });

    const onlyExtras = computeScorecard([
      { innings: 1, runs: 1, isWicket: false, isLegal: false },
    ]);
    expect(onlyExtras.runs).toBe(1);
    expect(onlyExtras.overs).toBe('0.0');
    expect(onlyExtras.runRate).toBe(0);
  });

  it('computes 6 legal balls = 1.0 over and 7 legal balls = 1.1 overs (1-based overs)', async () => {
    for (let i = 0; i < 6; i += 1) {
      const b = await generateNextBall('demo', { runs: 1, isLegal: true, isWicket: false });
      expect(b.over).toBe(1);
      expect(b.ballInOver).toBe(i + 1);
    }

    let balls = await getBallsSince('demo', 0);
    let card = computeScorecard(balls);
    expect(card.overs).toBe('1.0');
    expect(card.runs).toBe(6);
    expect(card.runRate).toBe(6);

    const seventh = await generateNextBall('demo', { runs: 4, isLegal: true, isWicket: false });
    expect(seventh.over).toBe(2);
    expect(seventh.ballInOver).toBe(1);

    balls = await getBallsSince('demo', 0);
    card = computeScorecard(balls);
    expect(card.overs).toBe('1.1');
    expect(card.runs).toBe(10);
  });

  it('wide and no-ball do not advance the over', async () => {
    for (let i = 0; i < 6; i += 1) {
      await generateNextBall('demo', { runs: 1, isLegal: true, isWicket: false });
    }

    const wide = await generateNextBall('demo', {
      runs: 1,
      isLegal: false,
      isWicket: false,
      extraType: 'wide',
    });
    const noBall = await generateNextBall('demo', {
      runs: 1,
      isLegal: false,
      isWicket: false,
      extraType: 'noball',
    });

    expect(wide.isLegal).toBe(false);
    expect(noBall.isLegal).toBe(false);

    let balls = await getBallsSince('demo', 0);
    let card = computeScorecard(balls);
    expect(card.overs).toBe('1.0');
    expect(card.legalBalls).toBe(6);
    expect(card.runs).toBe(8);

    const nextLegal = await generateNextBall('demo', { runs: 2, isLegal: true, isWicket: false });
    expect(nextLegal.over).toBe(2);
    expect(nextLegal.ballInOver).toBe(1);

    balls = await getBallsSince('demo', 0);
    card = computeScorecard(balls);
    expect(card.overs).toBe('1.1');
  });

  it('returns sorted balls with no gap or duplicate for since=0 and since=50', async () => {
    const app = createApp();

    for (let i = 0; i < 60; i += 1) {
      await generateNextBall('demo', { runs: 1, isLegal: true, isWicket: false });
    }

    const resAll = await request(app).get('/api/matches/demo/balls?since=0');
    expect(resAll.status).toBe(200);
    expect(resAll.body.balls).toHaveLength(60);
    expect(resAll.body.balls[0].seq).toBe(1);
    expect(resAll.body.balls[59].seq).toBe(60);

    const resAfter50 = await request(app).get('/api/matches/demo/balls?since=50');
    expect(resAfter50.status).toBe(200);
    expect(resAfter50.body.balls).toHaveLength(10);
    expect(resAfter50.body.balls.map((b) => b.seq)).toEqual([
      51, 52, 53, 54, 55, 56, 57, 58, 59, 60,
    ]);
  });

  it('resumes seq, innings, over, and score after server/app restart without repeating seq', async () => {
    // Before restart: 6 balls bowled
    for (let i = 0; i < 6; i += 1) {
      await generateNextBall('demo', { runs: 2, isLegal: true, isWicket: false });
    }

    // Simulate creating a fresh app instance (restart) while DB/store persists
    const restartedApp = createApp();

    const nextBall = await generateNextBall('demo', { runs: 4, isLegal: true, isWicket: false });
    expect(nextBall.seq).toBe(7);
    expect(nextBall.innings).toBe(1);
    expect(nextBall.over).toBe(2);
    expect(nextBall.ballInOver).toBe(1);

    const matchesRes = await request(restartedApp).get('/api/matches');
    expect(matchesRes.status).toBe(200);
    const demo = matchesRes.body.matches.find((m) => m.matchId === 'demo');
    expect(demo).toBeTruthy();
    expect(demo.status).toBe('live');
    expect(demo.scorecard.runs).toBe(16);
    expect(demo.scorecard.overs).toBe('1.1');
  });

  it('starts innings + 1 after 10 wickets or 20 overs without repeating seq', async () => {
    // Bowl 10 wickets in innings 1
    for (let i = 0; i < 10; i += 1) {
      const b = await generateNextBall('demo', { runs: 0, isLegal: true, isWicket: true });
      expect(b.innings).toBe(1);
    }

    // Next ball must start innings 2, over 1, ballInOver 1, seq 11
    const firstOfInnings2 = await generateNextBall('demo', {
      runs: 6,
      isLegal: true,
      isWicket: false,
    });
    expect(firstOfInnings2.seq).toBe(11);
    expect(firstOfInnings2.innings).toBe(2);
    expect(firstOfInnings2.over).toBe(1);
    expect(firstOfInnings2.ballInOver).toBe(1);
  });

  it('saves ball to DB before emitting the ball event', async () => {
    let foundInDbWhenEmitted = false;

    const listener = async (emittedBall) => {
      const balls = await getBallsSince('demo', emittedBall.seq - 1);
      foundInDbWhenEmitted = balls.some((b) => b.seq === emittedBall.seq);
    };

    matchEvents.once('ball', listener);
    const saved = await generateNextBall('demo', { runs: 1, isLegal: true, isWicket: false });
    // Wait a microtask for async listener check
    await new Promise((r) => setTimeout(r, 10));

    expect(saved.seq).toBe(1);
    expect(foundInDbWhenEmitted).toBe(true);
  });

  it('allows admin to add the next ball via POST /api/matches/:id/simulate', async () => {
    const app = createApp();
    await seedAdmin({
      email: 'admin@krikbuzz.live',
      password: 'AdminSecretPassword!',
    });

    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'admin@krikbuzz.live',
      password: 'AdminSecretPassword!',
    });

    const simRes = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${loginRes.body.token}`)
      .send({});

    expect(simRes.status).toBe(200);
    expect(simRes.body.ok).toBe(true);
    expect(simRes.body.ball.seq).toBe(1);

    const ballsRes = await request(app).get('/api/matches/demo/balls?since=0');
    expect(ballsRes.body.balls).toHaveLength(1);
  });
});
