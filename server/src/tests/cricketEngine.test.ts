import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BallEventType } from '@prisma/client';
import {
  computeNextOverAndBall,
  computeScorecardFromBalls,
  getDeterministicOutcome,
  isLegalDelivery,
  shouldEndInnings,
} from '../services/cricketEngine';
import { simulatorService } from '../services/simulator.service';

describe('cricketEngine rules', () => {
  it('marks WIDE and NO_BALL as illegal and all others as legal', () => {
    assert.equal(isLegalDelivery(BallEventType.WIDE), false);
    assert.equal(isLegalDelivery(BallEventType.NO_BALL), false);
    assert.equal(isLegalDelivery(BallEventType.NORMAL), true);
    assert.equal(isLegalDelivery(BallEventType.BYE), true);
    assert.equal(isLegalDelivery(BallEventType.LEG_BYE), true);
    assert.equal(isLegalDelivery(BallEventType.WICKET), true);
  });

  it('produces all required outcomes deterministically across 12 balls', () => {
    const events = Array.from({ length: 12 }, (_, i) => getDeterministicOutcome(i + 1));
    assert.ok(events.some((e) => e.eventType === BallEventType.NORMAL && e.runs === 0));
    assert.ok(events.some((e) => e.eventType === BallEventType.NORMAL && e.runs === 1));
    assert.ok(events.some((e) => e.eventType === BallEventType.NORMAL && e.runs === 2));
    assert.ok(events.some((e) => e.eventType === BallEventType.NORMAL && e.runs === 3));
    assert.ok(events.some((e) => e.eventType === BallEventType.NORMAL && e.runs === 4));
    assert.ok(events.some((e) => e.eventType === BallEventType.NORMAL && e.runs === 6));
    assert.ok(events.some((e) => e.eventType === BallEventType.WIDE));
    assert.ok(events.some((e) => e.eventType === BallEventType.NO_BALL));
    assert.ok(events.some((e) => e.eventType === BallEventType.BYE));
    assert.ok(events.some((e) => e.eventType === BallEventType.LEG_BYE));
    assert.ok(events.some((e) => e.eventType === BallEventType.WICKET && e.wicket));
  });

  it('computes 6 legal balls = 1.0 over, 7 = 1.1, and ignores wides/no-balls for overs', () => {
    const balls = [
      { runs: 1, extras: 0, wicket: false, eventType: BallEventType.NORMAL },
      { runs: 0, extras: 1, wicket: false, eventType: BallEventType.WIDE },
      { runs: 4, extras: 0, wicket: false, eventType: BallEventType.NORMAL },
      { runs: 1, extras: 1, wicket: false, eventType: BallEventType.NO_BALL },
      { runs: 0, extras: 1, wicket: false, eventType: BallEventType.BYE },
      { runs: 0, extras: 1, wicket: false, eventType: BallEventType.LEG_BYE },
      { runs: 0, extras: 0, wicket: true, eventType: BallEventType.WICKET },
      { runs: 2, extras: 0, wicket: false, eventType: BallEventType.NORMAL },
    ];
    const card = computeScorecardFromBalls(balls);
    assert.equal(card.legalBalls, 6);
    assert.equal(card.overs, '1.0');
    assert.equal(card.runs, 12); // 1+1+4+2+1+1+0+2
    assert.equal(card.wickets, 1);
    assert.equal(card.runRate, 12);

    const next = computeNextOverAndBall(6, true);
    assert.deepEqual(next, { overNumber: 2, ballNumber: 1 });
  });

  it('handles zero legal balls safely (runRate = 0)', () => {
    const card = computeScorecardFromBalls([]);
    assert.deepEqual(card, { runs: 0, wickets: 0, legalBalls: 0, overs: '0.0', runRate: 0 });
  });

  it('ends innings on 120 legal balls, 10 wickets, or chase target reached', () => {
    assert.equal(shouldEndInnings({ inningsNumber: 1, legalBalls: 120, wickets: 3, runs: 150, target: null }), true);
    assert.equal(shouldEndInnings({ inningsNumber: 1, legalBalls: 40, wickets: 10, runs: 80, target: null }), true);
    assert.equal(shouldEndInnings({ inningsNumber: 2, legalBalls: 10, wickets: 1, runs: 51, target: 50 }), true);
    assert.equal(shouldEndInnings({ inningsNumber: 2, legalBalls: 10, wickets: 1, runs: 49, target: 50 }), false);
  });

  it('prevents duplicate simulator loops idempotently', () => {
    assert.equal(simulatorService.start('unit-match', 60_000), true);
    assert.equal(simulatorService.start('unit-match', 60_000), false);
    assert.equal(simulatorService.stop('unit-match'), true);
    assert.equal(simulatorService.stop('unit-match'), false);
  });
});
