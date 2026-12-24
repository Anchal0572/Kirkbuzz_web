import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { resetLoginRateLimit } from '../src/middleware/rateLimit.js';
import { findUserByEmail, resetMemoryUsers } from '../src/repositories/userRepository.js';
import { seedAdmin } from '../src/services/seedAdmin.js';

const app = createApp();

describe('Phase 1: Health, Auth, JWT Middleware & Roles', () => {
  beforeEach(() => {
    resetMemoryUsers();
    resetLoginRateLimit();
  });

  describe('GET /api/health', () => {
    it('returns 200 {"status":"ok"} publicly', async () => {
      const res = await request(app).get('/api/health');
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ status: 'ok' });
    });
  });

  describe('POST /api/auth/signup', () => {
    it('returns 400 when required fields are missing', async () => {
      const res = await request(app).post('/api/auth/signup').send({
        email: 'fan@example.com',
      });
      expect(res.status).toBe(400);
    });

    it('creates a fan user, hashes password, and never returns passwordHash', async () => {
      const res = await request(app).post('/api/auth/signup').send({
        name: 'Virat Fan',
        email: 'fan@example.com',
        password: 'StrongPassword123',
      });

      expect(res.status).toBe(201);
      expect(res.body.token).toBeTruthy();
      expect(res.body.user).toMatchObject({
        name: 'Virat Fan',
        email: 'fan@example.com',
        role: 'fan',
      });
      expect(res.body.user.passwordHash).toBeUndefined();

      const stored = await findUserByEmail('fan@example.com');
      expect(stored).toBeTruthy();
      expect(stored.passwordHash).toBeTruthy();
      expect(stored.passwordHash).not.toBe('StrongPassword123');
    });

    it('forces role="fan" even if body sends role:"admin"', async () => {
      const res = await request(app).post('/api/auth/signup').send({
        name: 'Sneaky User',
        email: 'sneaky@example.com',
        password: 'Password123',
        role: 'admin',
      });

      expect(res.status).toBe(201);
      expect(res.body.user.role).toBe('fan');
    });

    it('returns 409 on duplicate email', async () => {
      await request(app).post('/api/auth/signup').send({
        name: 'First',
        email: 'dup@example.com',
        password: 'Password123',
      });

      const res = await request(app).post('/api/auth/signup').send({
        name: 'Second',
        email: 'DUP@example.com',
        password: 'Password456',
      });

      expect(res.status).toBe(409);
    });
  });

  describe('POST /api/auth/login', () => {
    it('returns 400 when email or password is missing', async () => {
      const res = await request(app).post('/api/auth/login').send({
        email: 'fan@example.com',
      });
      expect(res.status).toBe(400);
    });

    it('returns 401 on wrong password', async () => {
      await request(app).post('/api/auth/signup').send({
        name: 'Fan',
        email: 'fan@example.com',
        password: 'CorrectPassword',
      });

      const res = await request(app).post('/api/auth/login').send({
        email: 'fan@example.com',
        password: 'WrongPassword',
      });
      expect(res.status).toBe(401);
    });

    it('returns 401 when user does not exist', async () => {
      const res = await request(app).post('/api/auth/login').send({
        email: 'ghost@example.com',
        password: 'Password123',
      });
      expect(res.status).toBe(401);
    });

    it('returns 200 with token and user (without passwordHash) on valid login', async () => {
      await request(app).post('/api/auth/signup').send({
        name: 'Fan',
        email: 'fan@example.com',
        password: 'CorrectPassword',
      });

      const res = await request(app).post('/api/auth/login').send({
        email: 'fan@example.com',
        password: 'CorrectPassword',
      });
      expect(res.status).toBe(200);
      expect(res.body.token).toBeTruthy();
      expect(res.body.user.email).toBe('fan@example.com');
      expect(res.body.user.role).toBe('fan');
      expect(res.body.user.passwordHash).toBeUndefined();
    });
  });

  describe('Public vs Protected routes & Admin role enforcement', () => {
    it('allows public access to matches, balls, and leaderboard', async () => {
      const [m, b, l] = await Promise.all([
        request(app).get('/api/matches'),
        request(app).get('/api/matches/demo/balls'),
        request(app).get('/api/matches/demo/leaderboard'),
      ]);

      expect(m.status).toBe(200);
      expect(b.status).toBe(200);
      expect(l.status).toBe(200);
    });

    it('requires token on predictions, chat, and ask', async () => {
      const [p, c, a] = await Promise.all([
        request(app).post('/api/matches/demo/predictions').send({}),
        request(app).post('/api/matches/demo/chat').send({ text: 'hi' }),
        request(app).post('/api/matches/demo/ask').send({ question: 'score?' }),
      ]);

      expect(p.status).toBe(401);
      expect(c.status).toBe(401);
      expect(a.status).toBe(401);
    });

    it('enforces 401 (no/invalid token), 403 (fan token), and 200 (admin token) on /simulate', async () => {
      // 1. No token -> 401
      const noTokenRes = await request(app).post('/api/matches/demo/simulate');
      expect(noTokenRes.status).toBe(401);

      // 2. Invalid token -> 401
      const badTokenRes = await request(app)
        .post('/api/matches/demo/simulate')
        .set('Authorization', 'Bearer invalid.jwt.token');
      expect(badTokenRes.status).toBe(401);

      // 3. Fan token -> 403
      const fanSignup = await request(app).post('/api/auth/signup').send({
        name: 'Fan User',
        email: 'fan@example.com',
        password: 'FanPassword123',
      });
      const fanToken = fanSignup.body.token;

      const fanRes = await request(app)
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${fanToken}`);
      expect(fanRes.status).toBe(403);

      // Also verify fan token works on fan-protected routes
      const askRes = await request(app)
        .post('/api/matches/demo/ask')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({ question: 'Who is batting?' });
      expect(askRes.status).toBe(200);

      // 4. Seeded Admin token -> 200
      await seedAdmin({
        email: 'admin@krikbuzz.live',
        password: 'AdminSecretPassword!',
      });
      const adminLogin = await request(app).post('/api/auth/login').send({
        email: 'admin@krikbuzz.live',
        password: 'AdminSecretPassword!',
      });
      expect(adminLogin.status).toBe(200);
      expect(adminLogin.body.user.role).toBe('admin');

      const adminRes = await request(app)
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${adminLogin.body.token}`);
      expect(adminRes.status).toBe(200);
    });
  });
});
