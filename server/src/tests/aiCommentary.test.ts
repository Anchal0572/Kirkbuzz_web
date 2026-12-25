import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { BallEventType, MatchStatus } from '@prisma/client';
import {
  aiCommentaryRepository,
  resetMemoryAICommentary,
} from '../repositories/aiCommentary.repository';
import { matchRepository } from '../repositories/match.repository';
import {
  aiCommentaryService,
  BallCommentaryInput,
  buildGroundedPrompt,
  generateFallbackCommentary,
} from '../services/aiCommentary.service';
import { simulatorService } from '../services/simulator.service';

function makeInput(overrides: Partial<BallCommentaryInput> = {}): BallCommentaryInput {
  return {
    matchId: 'demo',
    ballId: 'ball-101',
    matchTitle: 'IND vs AUS - Live T20',
    battingTeam: 'India',
    bowlingTeam: 'Australia',
    batterName: 'Suryakumar Yadav',
    bowlerName: 'Mitchell Starc',
    runs: 6,
    extras: 0,
    wicket: false,
    eventType: BallEventType.NORMAL,
    score: 48,
    wickets: 1,
    overs: '4.2',
    fallbackCommentary: 'Huge six over deep square leg!',
    ...overrides,
  };
}

describe('AI commentary service (Gemini grounded)', () => {
  beforeEach(() => {
    resetMemoryAICommentary();
  });

  it('builds a strictly grounded prompt containing only supplied ball facts', () => {
    const prompt = buildGroundedPrompt(makeInput());
    assert.match(prompt, /Suryakumar Yadav/);
    assert.match(prompt, /Mitchell Starc/);
    assert.match(prompt, /48\/1/);
    assert.match(prompt, /4\.2/);
    assert.match(prompt, /Do NOT invent player statistics/i);
  });

  it('retries transient failures and succeeds on a later attempt', async () => {
    let calls = 0;
    const result = await aiCommentaryService.generateForBall(makeInput({ ballId: 'ball-retry' }), {
      maxRetries: 2,
      retryDelayMs: 1,
      aiGenerate: async () => {
        calls += 1;
        if (calls === 1) throw new Error('429 rate limited');
        return 'Suryakumar launches Starc for six as India reach 48/1 in 4.2 overs!';
      },
    });

    assert.equal(calls, 2);
    assert.equal(result.source, 'gemini');
    assert.match(result.commentary, /48\/1/);
  });

  it('returns fallback commentary and persists it when Gemini fails', async () => {
    const input = makeInput({ ballId: 'ball-fallback', runs: 4, score: 52, overs: '4.3' });
    const result = await aiCommentaryService.generateForBall(input, {
      maxRetries: 1,
      retryDelayMs: 1,
      aiGenerate: async () => {
        throw new Error('Gemini unavailable');
      },
    });

    assert.equal(result.source, 'fallback');
    assert.equal(result.commentary, generateFallbackCommentary(input));
    const saved = await aiCommentaryRepository.findByBallId('ball-fallback');
    assert.equal(saved?.commentary, result.commentary);
  });

  it('deduplicates AI calls for the same ballId using stored commentary', async () => {
    let calls = 0;
    const input = makeInput({ ballId: 'ball-dedupe' });

    const first = await aiCommentaryService.generateForBall(input, {
      aiGenerate: async () => {
        calls += 1;
        return 'Crisp six into the stands!';
      },
    });
    const second = await aiCommentaryService.generateForBall(input, {
      aiGenerate: async () => {
        calls += 1;
        return 'Should never be called twice';
      },
    });

    assert.equal(calls, 1);
    assert.equal(first.source, 'gemini');
    assert.equal(second.source, 'cache');
    assert.equal(second.commentary, first.commentary);
  });

  it('keeps the live scoreboard working even when Gemini is unavailable', async () => {
    await matchRepository.ensureDemoMatch();
    await matchRepository.updateMatchState('demo', { status: MatchStatus.LIVE });

    const ball = await simulatorService.simulateNextBall('demo');
    assert.ok(ball.sequenceNumber >= 1);
    assert.ok(ball.commentary.length > 0);
  });
});
