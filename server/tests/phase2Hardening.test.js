import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { validateProductionEnv } from '../src/config/env.js';
import {
  resetChatRateLimit,
  resetLoginRateLimit,
} from '../src/middleware/rateLimit.js';
import { resetMemoryChat } from '../src/repositories/chatRepository.js';
import { resetMemoryMatchData } from '../src/repositories/matchRepository.js';
import { resetMemoryPredictions } from '../src/repositories/predictionRepository.js';
import { resetMemoryUsers } from '../src/repositories/userRepository.js';
import { checkLocalModeration } from '../src/services/moderation.js';
import { generateNextBall } from '../src/services/simulator.js';

const app = createApp();

async function signupFan(name, email, password = 'Password123') {
  const res = await request(app).post('/api/auth/signup').send({
    name,
    email,
    password,
  });
  return res.body.token;
}

describe('Phase 2 (Hardening): Predictions, Moderation, Chat & Auth', () => {
  beforeEach(() => {
    resetMemoryMatchData();
    resetMemoryUsers();
    resetMemoryPredictions();
    resetMemoryChat();
    resetChatRateLimit();
    resetLoginRateLimit();
  });

  describe('Predictions: strict next unstarted over + 404 unknown match', () => {
    it('returns 404 for unknown match id', async () => {
      const token = await signupFan('Fan A', 'fana@test.com');
      const res = await request(app)
        .post('/api/matches/nonexistent/predictions')
        .set('Authorization', `Bearer ${token}`)
        .send({ innings: 1, over: 1, bucket: '6-10' });
      expect(res.status).toBe(404);
    });

    it('accepts ONLY the next over that has not started (rejects further ahead with 403)', async () => {
      const token = await signupFan('Fan A', 'fana@test.com');

      // Before any ball: ONLY (innings 1, over 1) is allowed; over 2 is too far ahead -> 403
      const tooFar1 = await request(app)
        .post('/api/matches/demo/predictions')
        .set('Authorization', `Bearer ${token}`)
        .send({ innings: 1, over: 2, bucket: '6-10' });
      expect(tooFar1.status).toBe(403);

      const valid1 = await request(app)
        .post('/api/matches/demo/predictions')
        .set('Authorization', `Bearer ${token}`)
        .send({ innings: 1, over: 1, bucket: '6-10' });
      expect(valid1.status).toBe(201);

      // Start over 1 (1 ball) -> now ONLY (innings 1, over 2) is allowed
      await generateNextBall('demo', { runs: 1, isLegal: true, isWicket: false });

      const started = await request(app)
        .post('/api/matches/demo/predictions')
        .set('Authorization', `Bearer ${token}`)
        .send({ innings: 1, over: 1, bucket: '0-5' });
      expect(started.status).toBe(403);

      const tooFar2 = await request(app)
        .post('/api/matches/demo/predictions')
        .set('Authorization', `Bearer ${token}`)
        .send({ innings: 1, over: 3, bucket: '11+' });
      expect(tooFar2.status).toBe(403);

      const valid2 = await request(app)
        .post('/api/matches/demo/predictions')
        .set('Authorization', `Bearer ${token}`)
        .send({ innings: 1, over: 2, bucket: '6-10' });
      expect(valid2.status).toBe(201);

      // Duplicate on valid next over -> 409
      const dup = await request(app)
        .post('/api/matches/demo/predictions')
        .set('Authorization', `Bearer ${token}`)
        .send({ innings: 1, over: 2, bucket: '0-5' });
      expect(dup.status).toBe(409);
    });

    it('allows innings 2 over 1 immediately after innings 1 ends', async () => {
      const token = await signupFan('Fan A', 'fana@test.com');

      // End innings 1 via 10 wickets
      for (let i = 0; i < 10; i += 1) {
        await generateNextBall('demo', { runs: 1, isLegal: true, isWicket: true });
      }

      // Over 3 of innings 1 must be 403
      const wrong = await request(app)
        .post('/api/matches/demo/predictions')
        .set('Authorization', `Bearer ${token}`)
        .send({ innings: 1, over: 3, bucket: '6-10' });
      expect(wrong.status).toBe(403);

      // Over 1 of innings 2 must be 201
      const ok = await request(app)
        .post('/api/matches/demo/predictions')
        .set('Authorization', `Bearer ${token}`)
        .send({ innings: 2, over: 1, bucket: '6-10' });
      expect(ok.status).toBe(201);
    });
  });

  describe('Moderation: whole words & spaced-out abuse only', () => {
    it('allows normal cricket talk that previously triggered false positives', () => {
      const safe = [
        "Rohit's hit!",
        'Wash it away',
        'mash it',
        'he killed that bowler',
        'massive class shot from Kohli',
        'classic boundary!',
      ];
      for (const msg of safe) {
        expect(checkLocalModeration(msg).allowed).toBe(true);
      }
    });

    it('still blocks direct and spaced/symbol-tricked abuse', () => {
      const bad = [
        'f u c k you',
        'f*u*c*k',
        'b.h.o.s.d.i',
        'm@d@rch0d',
        'c h u t ! y a',
        'what a shit shot',
        'shut up mc',
      ];
      for (const msg of bad) {
        expect(checkLocalModeration(msg).allowed).toBe(false);
      }
    });
  });

  describe('Chat: unknown match returns 404', () => {
    it('returns 404 on POST /api/matches/:id/chat for unknown match', async () => {
      const token = await signupFan('Chat Fan', 'chatfan@test.com');
      const res = await request(app)
        .post('/api/matches/unknown-match/chat')
        .set('Authorization', `Bearer ${token}`)
        .send({ text: 'Hello!' });
      expect(res.status).toBe(404);
    });
  });

  describe('Auth: validation, login rate limit & production JWT_SECRET guard', () => {
    it('rejects bad email, short password (<8), and bad name length with 400', async () => {
      const badEmail = await request(app).post('/api/auth/signup').send({
        name: 'Valid Name',
        email: 'not-an-email',
        password: 'Password123',
      });
      expect(badEmail.status).toBe(400);

      const shortPass = await request(app).post('/api/auth/signup').send({
        name: 'Valid Name',
        email: 'ok@test.com',
        password: 'short',
      });
      expect(shortPass.status).toBe(400);

      const shortName = await request(app).post('/api/auth/signup').send({
        name: 'A',
        email: 'ok2@test.com',
        password: 'Password123',
      });
      expect(shortName.status).toBe(400);

      const longName = await request(app).post('/api/auth/signup').send({
        name: 'A'.repeat(61),
        email: 'ok3@test.com',
        password: 'Password123',
      });
      expect(longName.status).toBe(400);
    });

    it('rate limits repeated login attempts (429)', async () => {
      let saw429 = false;
      for (let i = 0; i < 12; i += 1) {
        const res = await request(app).post('/api/auth/login').send({
          email: 'nobody@test.com',
          password: 'WrongPassword123',
        });
        if (res.status === 429) {
          saw429 = true;
          break;
        }
      }
      expect(saw429).toBe(true);
    });

    it('refuses to start in production without JWT_SECRET', () => {
      expect(() =>
        validateProductionEnv({ nodeEnv: 'production', rawJwtSecret: '' })
      ).toThrow(/JWT_SECRET/);
    });
  });
});
