import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import {
  resetChatRateLimit,
  resetLoginRateLimit,
} from '../src/middleware/rateLimit.js';
import { resetMemoryChat } from '../src/repositories/chatRepository.js';
import { resetMemoryMatchData } from '../src/repositories/matchRepository.js';
import { resetMemoryPredictions } from '../src/repositories/predictionRepository.js';
import { resetMemorySummaries } from '../src/repositories/summaryRepository.js';
import { resetMemoryUsers } from '../src/repositories/userRepository.js';
import { seedAdmin } from '../src/services/seedAdmin.js';

const app = createApp();

describe('API Contract Tests (All Required Endpoints & Status Codes)', () => {
  beforeEach(() => {
    resetMemoryMatchData();
    resetMemoryUsers();
    resetMemoryPredictions();
    resetMemoryChat();
    resetMemorySummaries();
    resetChatRateLimit();
    resetLoginRateLimit();
  });

  it('verifies every endpoint and status code in the competition contract', async () => {
    // 1. Health
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body).toEqual({ status: 'ok' });

    // 2. Auth signup & login
    const badSignup = await request(app).post('/api/auth/signup').send({ email: 'bad' });
    expect(badSignup.status).toBe(400);

    const signup = await request(app).post('/api/auth/signup').send({
      name: 'Contract Fan',
      email: 'contract-fan@test.com',
      password: 'DemoFanPassword123!',
    });
    expect(signup.status).toBe(201);
    expect(signup.body.token).toBeTruthy();
    expect(signup.body.user.role).toBe('fan');

    const dupSignup = await request(app).post('/api/auth/signup').send({
      name: 'Contract Fan',
      email: 'contract-fan@test.com',
      password: 'DemoFanPassword123!',
    });
    expect(dupSignup.status).toBe(409);

    const wrongLogin = await request(app).post('/api/auth/login').send({
      email: 'contract-fan@test.com',
      password: 'WrongPassword123!',
    });
    expect(wrongLogin.status).toBe(401);

    const login = await request(app).post('/api/auth/login').send({
      email: 'contract-fan@test.com',
      password: 'DemoFanPassword123!',
    });
    expect(login.status).toBe(200);
    const fanToken = login.body.token;

    // 3. Matches, single match, balls, summary, leaderboard
    const matches = await request(app).get('/api/matches');
    expect(matches.status).toBe(200);
    expect(matches.body.matches.some((m) => m.matchId === 'demo' && m.status === 'live')).toBe(true);

    expect((await request(app).get('/api/matches/demo')).status).toBe(200);
    expect((await request(app).get('/api/matches/missing')).status).toBe(404);
    expect((await request(app).get('/api/matches/demo/balls?since=0')).status).toBe(200);
    expect((await request(app).get('/api/matches/missing/balls?since=0')).status).toBe(404);
    expect((await request(app).get('/api/matches/demo/summary')).status).toBe(200);
    expect((await request(app).get('/api/matches/missing/summary')).status).toBe(404);
    expect((await request(app).get('/api/matches/demo/leaderboard')).status).toBe(200);

    // 4. Simulate authz + unknown match
    expect((await request(app).post('/api/matches/demo/simulate')).status).toBe(401);
    expect(
      (await request(app).post('/api/matches/demo/simulate').set('Authorization', `Bearer ${fanToken}`)).status
    ).toBe(403);

    await seedAdmin({ email: 'demo-admin@krikbuzz.live', password: 'DemoAdminPassword123!' });
    const adminLogin = await request(app).post('/api/auth/login').send({
      email: 'demo-admin@krikbuzz.live',
      password: 'DemoAdminPassword123!',
    });
    const adminToken = adminLogin.body.token;

    expect(
      (await request(app).post('/api/matches/missing/simulate').set('Authorization', `Bearer ${adminToken}`)).status
    ).toBe(404);
    const sim = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(sim.status).toBe(200);
    expect(sim.body.ball.seq).toBe(1);

    // 5. Predictions: 401, 400, 404, 403 (locked & too far), 201, 409
    expect((await request(app).post('/api/matches/demo/predictions').send({})).status).toBe(401);
    expect(
      (await request(app)
        .post('/api/matches/demo/predictions')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({ innings: 1, over: 2, bucket: 'bad' })).status
    ).toBe(400);
    expect(
      (await request(app)
        .post('/api/matches/missing/predictions')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({ innings: 1, over: 2, bucket: '6-10' })).status
    ).toBe(404);
    expect(
      (await request(app)
        .post('/api/matches/demo/predictions')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({ innings: 1, over: 1, bucket: '6-10' })).status
    ).toBe(403);
    expect(
      (await request(app)
        .post('/api/matches/demo/predictions')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({ innings: 1, over: 5, bucket: '6-10' })).status
    ).toBe(403);
    expect(
      (await request(app)
        .post('/api/matches/demo/predictions')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({ innings: 1, over: 2, bucket: '6-10' })).status
    ).toBe(201);
    expect(
      (await request(app)
        .post('/api/matches/demo/predictions')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({ innings: 1, over: 2, bucket: '11+' })).status
    ).toBe(409);

    // 6. Ask The Match: 401, 400, 200
    expect((await request(app).post('/api/matches/demo/ask').send({ question: 'score?' })).status).toBe(401);
    expect(
      (await request(app)
        .post('/api/matches/demo/ask')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({ question: '' })).status
    ).toBe(400);
    const ask = await request(app)
      .post('/api/matches/demo/ask')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ question: 'What is the score?' });
    expect(ask.status).toBe(200);
    expect(typeof ask.body.answer).toBe('string');

    // 7. Chat: 401, 404, 400, 422, 201, 429
    expect((await request(app).post('/api/matches/demo/chat').send({ text: 'hi' })).status).toBe(401);
    expect(
      (await request(app)
        .post('/api/matches/missing/chat')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({ text: 'hi' })).status
    ).toBe(404);
    expect(
      (await request(app)
        .post('/api/matches/demo/chat')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({ text: '' })).status
    ).toBe(400);
    expect(
      (await request(app)
        .post('/api/matches/demo/chat')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({ text: 'f*u*c*k' })).status
    ).toBe(422);
    expect(
      (await request(app)
        .post('/api/matches/demo/chat')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({ text: "Rohit's hit!" })).status
    ).toBe(201);
    expect(
      (await request(app)
        .post('/api/matches/demo/chat')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({ text: 'Wash it away!' })).status
    ).toBe(201);
    // 6th message in 10s -> 429
    expect(
      (await request(app)
        .post('/api/matches/demo/chat')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({ text: 'Too fast!' })).status
    ).toBe(429);
  });
});
