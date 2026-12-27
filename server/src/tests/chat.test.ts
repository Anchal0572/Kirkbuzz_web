import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { ModerationStatus } from '@prisma/client';
import type { Request, Response } from 'express';
import { chatRateLimiter, resetChatRateLimit } from '../middlewares/rateLimit.middleware';
import { chatRepository, resetMemoryChat } from '../repositories/chat.repository';
import {
  checkLocalModeration,
  moderateChatMessage,
  sanitizeMessageText,
} from '../services/moderation.service';

describe('Fan chat persistence & moderation', () => {
  beforeEach(() => {
    resetMemoryChat();
    resetChatRateLimit();
  });

  it('persists approved messages and hides moderated messages from recent list', async () => {
    const saved = await chatRepository.create({
      userId: 'user-1',
      userName: 'Anchal',
      matchId: 'demo',
      message: 'What a six by Surya!',
    });

    const before = await chatRepository.findRecentByMatch('demo');
    assert.equal(before.length, 1);
    assert.equal(before[0].message, 'What a six by Surya!');
    assert.equal(before[0].user.name, 'Anchal');

    const updated = await chatRepository.updateModerationStatus(saved.id, ModerationStatus.BLOCKED);
    assert.equal(updated?.moderationStatus, ModerationStatus.BLOCKED);

    const after = await chatRepository.findRecentByMatch('demo');
    assert.equal(after.length, 0);
  });

  it('sanitizes HTML tags and control characters to prevent XSS', () => {
    const dirty = '<script>alert(1)</script>Hello <b>world</b>!\u0000';
    assert.equal(sanitizeMessageText(dirty), 'alert(1)Hello world!');
  });

  it('allows normal cricket talk without false positives', () => {
    assert.equal(checkLocalModeration("Rohit's hit!").allowed, true);
    assert.equal(checkLocalModeration('Wash it away').allowed, true);
    assert.equal(checkLocalModeration('mash it over covers').allowed, true);
    assert.equal(checkLocalModeration('he killed that bowler').allowed, true);
  });

  it('blocks direct, spaced, threat, and symbol-obfuscated abuse', () => {
    assert.equal(checkLocalModeration('you are an idiot fuck').allowed, false);
    assert.equal(checkLocalModeration('idiot').allowed, false);
    assert.equal(checkLocalModeration('kutta kamina').allowed, false);
    assert.equal(checkLocalModeration('I will kill you').allowed, false);
    assert.equal(checkLocalModeration('kill u bro').allowed, false);
    assert.equal(checkLocalModeration('f u c k').allowed, false);
    assert.equal(checkLocalModeration('f*u*c*k').allowed, false);
    assert.equal(checkLocalModeration('b.h.o.s.d.i').allowed, false);
  });

  it('falls back safely when AI moderation fails or times out', async () => {
    const result = await moderateChatMessage('Great bowling by Bumrah!', {
      aiCheck: async () => {
        throw new Error('Gemini unavailable');
      },
    });
    assert.equal(result.allowed, true);
    assert.equal(result.source, 'fallback');

    const blocked = await moderateChatMessage('Borderline text', {
      aiCheck: async () => 'BLOCK',
    });
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.source, 'ai');
  });

  it('rate limits each user to 5 messages per 10 seconds (6th returns 429)', () => {
    const makeRes = () => {
      let statusCode = 200;
      const res = {
        status(code: number) {
          statusCode = code;
          return res;
        },
        json() {
          return res;
        },
        getStatus() {
          return statusCode;
        },
      };
      return res;
    };

    const req = { user: { id: 'fan-42' } } as unknown as Request;
    let passed = 0;

    for (let i = 0; i < 5; i += 1) {
      const res = makeRes();
      chatRateLimiter(req, res as unknown as Response, () => {
        passed += 1;
      });
      assert.equal(res.getStatus(), 200);
    }
    assert.equal(passed, 5);

    const sixthRes = makeRes();
    chatRateLimiter(req, sixthRes as unknown as Response, () => {
      passed += 1;
    });
    assert.equal(sixthRes.getStatus(), 429);
    assert.equal(passed, 5);
  });
});
