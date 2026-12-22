import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import {
  createBall,
  resetMemoryMatchData,
} from '../src/repositories/matchRepository.js';
import { resetMemoryPredictions } from '../src/repositories/predictionRepository.js';
import { resetMemoryUsers } from '../src/repositories/userRepository.js';
import {
  calculateBucketPoints,
  scorePendingOvers,
} from '../src/services/predictionScorer.js';
import { generateNextBall } from '../src/services/simulator.js';

const app = createApp();

async function signupFan(name, email) {
  const res = await request(app).post('/api/auth/signup').send({
    name,
    email,
    password: 'Password123',
  });
  return res.body.token;
}

describe('Phase 5: Predictions & Leaderboard', () => {
  beforeEach(() => {
    resetMemoryMatchData();
    resetMemoryUsers();
    resetMemoryPredictions();
  });

  it('returns 400 for bad bucket, bad innings, or bad over', async () => {
    const token = await signupFan('Fan A', 'a@test.com');

    const badBucket = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token}`)
      .send({ innings: 1, over: 2, bucket: '15+' });
    expect(badBucket.status).toBe(400);

    const badInnings = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token}`)
      .send({ innings: 0, over: 2, bucket: '0-5' });
    expect(badInnings.status).toBe(400);

    const badOver = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token}`)
      .send({ innings: 1, over: 21, bucket: '6-10' });
    expect(badOver.status).toBe(400);
  });

  it('returns 409 on duplicate prediction for same (userId, matchId, innings, over)', async () => {
    const token = await signupFan('Fan A', 'a@test.com');

    const first = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token}`)
      .send({ innings: 1, over: 2, bucket: '6-10' });
    expect(first.status).toBe(201);

    const second = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token}`)
      .send({ innings: 1, over: 2, bucket: '11+' });
    expect(second.status).toBe(409);
  });

  it('locks an over as soon as its first ball (even wide/no-ball) is bowled -> 403', async () => {
    const token = await signupFan('Fan A', 'a@test.com');

    // Bowl an illegal ball (wide) as the very first ball of over 1
    const wideBall = await generateNextBall('demo', {
      runs: 1,
      isLegal: false,
      isWicket: false,
      extraType: 'wide',
    });
    expect(wideBall.over).toBe(1);

    // Over 1 is now locked -> 403
    const lockedRes = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token}`)
      .send({ innings: 1, over: 1, bucket: '0-5' });
    expect(lockedRes.status).toBe(403);

    // Over 2 (next over) is still allowed -> 201
    const nextOverRes = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token}`)
      .send({ innings: 1, over: 2, bucket: '6-10' });
    expect(nextOverRes.status).toBe(201);
  });

  it('scores exact=10, adjacent=3, non-adjacent ("0-5" vs "11+")=0, and includes extras', async () => {
    expect(calculateBucketPoints('0-5', 3)).toBe(10);
    expect(calculateBucketPoints('0-5', 7)).toBe(3);
    expect(calculateBucketPoints('0-5', 12)).toBe(0);
    expect(calculateBucketPoints('11+', 2)).toBe(0);
    expect(calculateBucketPoints('11+', 8)).toBe(3);

    const token1 = await signupFan('Exact User', 'exact@test.com');
    const token2 = await signupFan('Adj User', 'adj@test.com');
    const token3 = await signupFan('Miss User', 'miss@test.com');

    // Over 1: 4 runs total ("0-5") -> Exact ("0-5") = 10, Adj ("6-10") = 3, Miss ("11+") = 0
    await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token1}`)
      .send({ innings: 1, over: 1, bucket: '0-5' });

    await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token2}`)
      .send({ innings: 1, over: 1, bucket: '6-10' });

    await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token3}`)
      .send({ innings: 1, over: 1, bucket: '11+' });

    // Bowl 6 legal balls totaling 4 runs -> bucket "0-5"
    await generateNextBall('demo', { runs: 4, isLegal: true, isWicket: false });
    for (let i = 0; i < 5; i += 1) {
      await generateNextBall('demo', { runs: 0, isLegal: true, isWicket: false });
    }

    const lbRes = await request(app).get('/api/matches/demo/leaderboard');
    expect(lbRes.status).toBe(200);
    expect(lbRes.body.leaderboard).toEqual([
      expect.objectContaining({ name: 'Exact User', points: 10, scoredCount: 1 }),
      expect.objectContaining({ name: 'Adj User', points: 3, scoredCount: 1 }),
      expect.objectContaining({ name: 'Miss User', points: 0, scoredCount: 1 }),
    ]);

    // Over 2: verify extras are included in over runs (5 legal runs + 1 wide = 6 -> "6-10")
    await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token2}`)
      .send({ innings: 1, over: 2, bucket: '6-10' });

    await generateNextBall('demo', { runs: 1, isLegal: false, isWicket: false, extraType: 'wide' });
    await generateNextBall('demo', { runs: 4, isLegal: true, isWicket: false });
    await generateNextBall('demo', { runs: 1, isLegal: true, isWicket: false });
    for (let i = 0; i < 4; i += 1) {
      await generateNextBall('demo', { runs: 0, isLegal: true, isWicket: false });
    }

    const lbAfterOver2 = await request(app).get('/api/matches/demo/leaderboard');
    const adjUser = lbAfterOver2.body.leaderboard.find((u) => u.name === 'Adj User');
    expect(adjUser.points).toBe(13); // 3 from over 1 + 10 from over 2 (including wide)
  });

  it('is idempotent when scoring runs twice and scores pending overs after restart', async () => {
    const token = await signupFan('Restart Fan', 'restart@test.com');

    await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token}`)
      .send({ innings: 1, over: 1, bucket: '11+' });

    // Insert 6 legal balls directly (simulating DB state before restart without scorer having run)
    for (let seq = 1; seq <= 6; seq += 1) {
      await createBall({
        matchId: 'demo',
        seq,
        innings: 1,
        over: 1,
        ballInOver: seq,
        batsman: 'Rohit Sharma',
        bowler: 'Mitchell Starc',
        runs: 2,
        isWicket: false,
        isLegal: true,
        commentary: 'Two runs',
      });
    }

    // Run scorer once (e.g., on restart) -> 12 runs -> "11+" -> 10 points
    const firstRun = await scorePendingOvers('demo');
    expect(firstRun.scoredCount).toBe(1);

    // Run scorer a second time -> 0 newly scored, no double points!
    const secondRun = await scorePendingOvers('demo');
    expect(secondRun.scoredCount).toBe(0);

    const lbRes = await request(app).get('/api/matches/demo/leaderboard');
    expect(lbRes.body.leaderboard[0].points).toBe(10);
  });
});
