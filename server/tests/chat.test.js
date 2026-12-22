import http from 'node:http';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { createApp } from '../src/app.js';
import { resetChatRateLimit } from '../src/middleware/rateLimit.js';
import { resetMemoryChat } from '../src/repositories/chatRepository.js';
import { resetMemoryMatchData } from '../src/repositories/matchRepository.js';
import { resetMemoryUsers } from '../src/repositories/userRepository.js';
import { moderateMessage } from '../src/services/moderation.js';
import { attachWebSocketServer } from '../src/ws/matchSocket.js';

const app = createApp();

async function signupFan(name, email) {
  const res = await request(app).post('/api/auth/signup').send({
    name,
    email,
    password: 'Password123',
  });
  return res.body.token;
}

describe('Phase 6: Fan Chat, Rate Limit & Moderation', () => {
  let activeServer = null;

  beforeEach(() => {
    resetMemoryChat();
    resetMemoryMatchData();
    resetMemoryUsers();
    resetChatRateLimit();
  });

  afterEach(async () => {
    if (activeServer) {
      await new Promise((res) => {
        for (const c of activeServer.wss.clients) c.terminate();
        activeServer.wss.close(() => activeServer.server.close(res));
      });
      activeServer = null;
    }
  });

  it('returns 400 for empty text or text over 300 characters', async () => {
    const token = await signupFan('Fan 1', 'fan1@test.com');

    const emptyRes = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ text: '   ' });
    expect(emptyRes.status).toBe(400);

    const longRes = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ text: 'a'.repeat(301) });
    expect(longRes.status).toBe(400);
  });

  it('allows normal cricket talk ("he killed that bowler") and broadcasts via WS with type="chat"', async () => {
    const server = http.createServer(app);
    const wss = attachWebSocketServer(server);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    activeServer = { server, wss };
    const { port } = server.address();

    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=0`);
    const chatFrames = [];
    await new Promise((resolve) => {
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'chat') chatFrames.push(msg);
      });
      ws.once('open', resolve);
    });

    const token = await signupFan('Cricket Fan', 'cricket@test.com');
    const res = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ text: 'What a six! He killed that bowler!' });

    expect(res.status).toBe(201);
    expect(res.body.message.text).toBe('What a six! He killed that bowler!');

    await new Promise((r) => setTimeout(r, 50));
    expect(chatFrames).toHaveLength(1);
    expect(chatFrames[0]).toMatchObject({
      type: 'chat',
      matchId: 'demo',
      text: 'What a six! He killed that bowler!',
    });

    // Recent messages load on GET /api/matches/:id/chat
    const historyRes = await request(app).get('/api/matches/demo/chat');
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.messages).toHaveLength(1);
    ws.close();
  });

  it('blocks abuse with spacing/symbol tricks -> 422, nothing saved or broadcast', async () => {
    const server = http.createServer(app);
    const wss = attachWebSocketServer(server);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    activeServer = { server, wss };
    const { port } = server.address();

    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=0`);
    const chatFrames = [];
    await new Promise((resolve) => {
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'chat') chatFrames.push(msg);
      });
      ws.once('open', resolve);
    });

    const token = await signupFan('Abuse Tester', 'abuse@test.com');
    const tricks = [
      'f u c k you',
      'f*u*c*k',
      'b.h.o.s.d.i',
      'm@d@rch0d',
      'c h u t ! y a',
    ];

    for (const trick of tricks) {
      const res = await request(app)
        .post('/api/matches/demo/chat')
        .set('Authorization', `Bearer ${token}`)
        .send({ text: trick });
      expect(res.status).toBe(422);
    }

    await new Promise((r) => setTimeout(r, 30));
    expect(chatFrames).toHaveLength(0);

    const historyRes = await request(app).get('/api/matches/demo/chat');
    expect(historyRes.body.messages).toHaveLength(0);
    ws.close();
  });

  it('applies local word list even if Gemini fails or times out (3 sec)', async () => {
    const failingGemini = async () => {
      throw new Error('Gemini API down');
    };
    const slowGemini = () =>
      new Promise((resolve) => setTimeout(() => resolve('ALLOW'), 200));

    // Local list still blocks when Gemini fails
    const blocked = await moderateMessage('b.h.o.s.d.i', {
      geminiCheck: failingGemini,
    });
    expect(blocked.allowed).toBe(false);

    // Normal cricket talk still allowed when Gemini fails
    const allowedOnError = await moderateMessage('he killed that bowler', {
      geminiCheck: failingGemini,
    });
    expect(allowedOnError.allowed).toBe(true);

    // Timeout fallback allows clean message
    const allowedOnTimeout = await moderateMessage('great yorker!', {
      geminiCheck: slowGemini,
      timeoutMs: 20,
    });
    expect(allowedOnTimeout.allowed).toBe(true);

    // Gemini BLOCK works when healthy
    const blockedByGemini = await moderateMessage('subtle harassment', {
      geminiCheck: async () => 'BLOCK',
    });
    expect(blockedByGemini.allowed).toBe(false);
  });

  it('enforces 5 requests per 10 sec per user (6th -> 429), counting rejected messages too', async () => {
    const token = await signupFan('Spammer', 'spam@test.com');

    // Mix of valid (201), invalid (400), and moderated (422) = 5 requests total
    const r1 = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ text: 'Nice shot!' });
    expect(r1.status).toBe(201);

    const r2 = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ text: '' }); // rejected 400 — still counts!
    expect(r2.status).toBe(400);

    const r3 = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ text: 'f*u*c*k' }); // rejected 422 — still counts!
    expect(r3.status).toBe(422);

    const r4 = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ text: 'Go India!' });
    expect(r4.status).toBe(201);

    const r5 = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ text: 'Sixer!' });
    expect(r5.status).toBe(201);

    // 6th request within 10 sec -> 429!
    const r6 = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ text: 'Another message' });
    expect(r6.status).toBe(429);
  });
});
