import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import {
  countBalls,
  createBall,
  resetMemoryMatchData,
} from '../src/repositories/matchRepository.js';
import { resetMemoryPredictions } from '../src/repositories/predictionRepository.js';
import { resetMemoryUsers } from '../src/repositories/userRepository.js';
import { seedAdmin } from '../src/services/seedAdmin.js';
import { generateNextBall } from '../src/services/simulator.js';

const app = createApp();

describe('Phase 1 (Hardening): Cycle, Strike Rotation, Queue, 404 & Bounded Replay', () => {
  beforeEach(() => {
    resetMemoryMatchData();
    resetMemoryUsers();
    resetMemoryPredictions();
  });

  it('starts a new match cycle (cycle+1, innings=1, seq keeps increasing) when innings 2 ends by target passed', async () => {
    // Innings 1: 10 wickets with 10 runs total -> target for innings 2 is 11
    for (let i = 0; i < 9; i += 1) {
      await generateNextBall('demo', { runs: 1, isLegal: true, isWicket: true });
    }
    await generateNextBall('demo', { runs: 1, isLegal: true, isWicket: true });
    // Now innings 1 has 10 runs, 10 wickets (seq 1..10)

    // Innings 2: first ball is a 6 (runs=6, target=11)
    const b11 = await generateNextBall('demo', { runs: 6, isLegal: true, isWicket: false });
    expect(b11.cycle).toBe(1);
    expect(b11.innings).toBe(2);
    expect(b11.seq).toBe(11);

    // Innings 2: second ball is a 6 (total 12 >= target 11 -> innings 2 complete!)
    const b12 = await generateNextBall('demo', { runs: 6, isLegal: true, isWicket: false });
    expect(b12.cycle).toBe(1);
    expect(b12.innings).toBe(2);
    expect(b12.seq).toBe(12);

    // Next ball must start Cycle 2, Innings 1, Over 1, Seq 13!
    const b13 = await generateNextBall('demo', { runs: 4, isLegal: true, isWicket: false });
    expect(b13.cycle).toBe(2);
    expect(b13.innings).toBe(1);
    expect(b13.over).toBe(1);
    expect(b13.ballInOver).toBe(1);
    expect(b13.seq).toBe(13);

    // Bounded replay: GET /balls?since=0 returns ONLY current cycle (seq 13)
    const since0 = await request(app).get('/api/matches/demo/balls?since=0');
    expect(since0.status).toBe(200);
    expect(since0.body.balls.map((b) => b.seq)).toEqual([13]);

    // GET /balls?since=10 returns EVERY ball after 10 across cycles (11, 12, 13)
    const since10 = await request(app).get('/api/matches/demo/balls?since=10');
    expect(since10.status).toBe(200);
    expect(since10.body.balls.map((b) => b.seq)).toEqual([11, 12, 13]);

    // /api/debug counts ALL balls in DB (13), not just current cycle
    expect(await countBalls('demo')).toBe(13);
    const dbg = await request(app).get('/api/debug');
    expect(dbg.body.totalBalls).toBe(13);
  });

  it('tracks strike rotation: odd runs swap, wicket replaces striker, end of over swaps, wide/no-ball handled', async () => {
    // Ball 1: Rohit on strike, scores 1 -> swap (Jaiswal on strike)
    const b1 = await generateNextBall('demo', { runs: 1, isLegal: true, isWicket: false });
    expect(b1.batsman).toBe('Rohit Sharma');

    // Ball 2: Jaiswal faces, wide (1 extra, 0 running) -> still Jaiswal on strike
    const b2 = await generateNextBall('demo', {
      runs: 1,
      isLegal: false,
      isWicket: false,
      extraType: 'wide',
    });
    expect(b2.batsman).toBe('Yashasvi Jaiswal');

    // Ball 3: Jaiswal faces, 0 runs -> still Jaiswal
    const b3 = await generateNextBall('demo', { runs: 0, isLegal: true, isWicket: false });
    expect(b3.batsman).toBe('Yashasvi Jaiswal');

    // Ball 4: Jaiswal OUT -> Kohli replaces Jaiswal on strike
    const b4 = await generateNextBall('demo', { runs: 0, isLegal: true, isWicket: true });
    expect(b4.batsman).toBe('Yashasvi Jaiswal');

    // Ball 5: Kohli faces, scores 2 -> Kohli stays
    const b5 = await generateNextBall('demo', { runs: 2, isLegal: true, isWicket: false });
    expect(b5.batsman).toBe('Virat Kohli');

    // Ball 6: Kohli faces, scores 0 -> still Kohli
    const b6 = await generateNextBall('demo', { runs: 0, isLegal: true, isWicket: false });
    expect(b6.batsman).toBe('Virat Kohli');

    // Ball 7 (6th legal ball of over 1): Kohli faces, scores 0 -> end of over swaps to Rohit!
    const b7 = await generateNextBall('demo', { runs: 0, isLegal: true, isWicket: false });
    expect(b7.batsman).toBe('Virat Kohli');
    expect(b7.ballInOver).toBe(6);

    // Ball 8 (1st legal ball of over 2): Rohit should be on strike after end-of-over swap!
    const b8 = await generateNextBall('demo', { runs: 4, isLegal: true, isWicket: false });
    expect(b8.over).toBe(2);
    expect(b8.ballInOver).toBe(1);
    expect(b8.batsman).toBe('Rohit Sharma');
  });

  it('serializes concurrent generateNextBall calls via per-match queue so seq never collides', async () => {
    const results = await Promise.all([
      generateNextBall('demo', { runs: 1, isLegal: true, isWicket: false }),
      generateNextBall('demo', { runs: 2, isLegal: true, isWicket: false }),
      generateNextBall('demo', { runs: 3, isLegal: true, isWicket: false }),
      generateNextBall('demo', { runs: 4, isLegal: true, isWicket: false }),
      generateNextBall('demo', { runs: 6, isLegal: true, isWicket: false }),
    ]);

    const seqs = results.map((b) => b.seq).sort((a, b) => a - b);
    expect(seqs).toEqual([1, 2, 3, 4, 5]);
  });

  it('returns 404 on POST /api/matches/:id/simulate for unknown match id', async () => {
    await seedAdmin({ email: 'admin@krikbuzz.live', password: 'AdminPassword123!' });
    const login = await request(app).post('/api/auth/login').send({
      email: 'admin@krikbuzz.live',
      password: 'AdminPassword123!',
    });

    const res = await request(app)
      .post('/api/matches/does-not-exist/simulate')
      .set('Authorization', `Bearer ${login.body.token}`)
      .send({});
    expect(res.status).toBe(404);
  });

  it('scopes prediction uniqueness and locking to the current match cycle', async () => {
    const fan = await request(app).post('/api/auth/signup').send({
      name: 'Cycle Fan',
      email: 'cycle@test.com',
      password: 'Password123',
    });
    const token = fan.body.token;

    // Predict Cycle 1, Inn 1, Over 1
    const p1 = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token}`)
      .send({ innings: 1, over: 1, bucket: '6-10' });
    expect(p1.status).toBe(201);
    expect(p1.body.prediction.cycle).toBe(1);

    // Finish Cycle 1 quickly: 10 wickets in inn 1 (1 run each -> target 11), then 2 sixes in inn 2
    for (let i = 0; i < 10; i += 1) {
      await generateNextBall('demo', { runs: 1, isLegal: true, isWicket: true });
    }
    await generateNextBall('demo', { runs: 6, isLegal: true, isWicket: false });
    await generateNextBall('demo', { runs: 6, isLegal: true, isWicket: false });

    // Now we are in Cycle 2, Inn 1, Over 1 (no balls bowled yet in Cycle 2!)
    // Predicting Inn 1, Over 1 must succeed (NOT 403 locked, NOT 409 duplicate!)
    const p2 = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token}`)
      .send({ innings: 1, over: 1, bucket: '0-5' });
    expect(p2.status).toBe(201);
    expect(p2.body.prediction.cycle).toBe(2);
  });
});
