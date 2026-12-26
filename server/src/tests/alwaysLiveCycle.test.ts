import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { BallEventType, MatchStatus } from '@prisma/client';
import { matchRepository, resetMemoryMatches } from '../repositories/match.repository';
import { computeMatchFacts } from '../services/askMatch.service';
import { getInningsSummaries } from '../services/inningsSummary.service';
import { simulatorService } from '../services/simulator.service';

const WICKET_BALL = {
  runs: 0,
  extras: 0,
  wicket: true,
  eventType: BallEventType.WICKET,
  commentary: 'Wicket!',
};

const SIX_BALL = {
  runs: 6,
  extras: 0,
  wicket: false,
  eventType: BallEventType.NORMAL,
  commentary: 'Huge six!',
};

async function playOneCompleteCycle(matchId: string) {
  // Innings 1: score 6 runs (1 legal ball) then lose 10 wickets (all out in 11 balls)
  await simulatorService.simulateNextBall(matchId, SIX_BALL);
  for (let i = 0; i < 10; i += 1) {
    await simulatorService.simulateNextBall(matchId, WICKET_BALL);
  }
  // Innings 2: two sixes chase down target 7 (2 legal balls)
  await simulatorService.simulateNextBall(matchId, SIX_BALL);
  await simulatorService.simulateNextBall(matchId, SIX_BALL);
}

describe('Always-live demo match cycle lifecycle & integrity', () => {
  beforeEach(() => {
    simulatorService.stopAll();
    resetMemoryMatches();
  });

  it('runs 3 complete demo cycles without stopping, preserving history and monotonic seq', async () => {
    await matchRepository.ensureDemoMatch();

    for (let cycle = 1; cycle <= 3; cycle += 1) {
      await playOneCompleteCycle('demo');
      const matchAfter = await matchRepository.findById('demo');
      assert.equal(matchAfter?.status, MatchStatus.LIVE, `cycle ${cycle} must stay LIVE`);
      assert.equal(matchAfter?.currentCycle, cycle + 1, `should advance to cycle ${cycle + 1}`);
      assert.equal(matchAfter?.currentInnings, 1, 'should reset to innings 1 for next cycle');
    }

    // Verify historical balls are ALL preserved with zero gaps or duplicates
    const allBalls = await matchRepository.getBallsSince('demo', 0);
    assert.equal(allBalls.length, 3 * 13); // 13 balls per cycle x 3 cycles = 39

    for (let i = 0; i < allBalls.length; i += 1) {
      assert.equal(allBalls[i].sequenceNumber, i + 1, 'seq must be strictly contiguous 1..N');
    }

    // Verify cycle 1, 2, 3 innings are all preserved with unique (cycle, inningsNumber)
    const matchFinal = await matchRepository.findById('demo');
    const seenKeys = new Set<string>();
    for (const inn of matchFinal?.innings ?? []) {
      const key = `${inn.cycle}:${inn.inningsNumber}`;
      assert.ok(!seenKeys.has(key), `duplicate innings key ${key}`);
      seenKeys.add(key);
    }

    // Cycle 1, 2, 3 completed innings 1 & 2 must exist
    for (let c = 1; c <= 3; c += 1) {
      const inn1 = matchFinal?.innings.find((i) => i.cycle === c && i.inningsNumber === 1);
      const inn2 = matchFinal?.innings.find((i) => i.cycle === c && i.inningsNumber === 2);
      assert.ok(inn1 && inn2, `missing innings for cycle ${c}`);
      assert.equal(inn1.runs, 6);
      assert.equal(inn1.wickets, 10);
      assert.equal(inn2.runs, 12);
    }

    // Next ball starts cleanly in cycle 4, innings 1, with seq=40
    const nextBall = await simulatorService.simulateNextBall('demo', SIX_BALL);
    assert.equal(nextBall.cycle, 4);
    assert.equal(nextBall.sequenceNumber, 40);
    assert.equal(nextBall.overNumber, 1);
    assert.equal(nextBall.ballNumber, 1);

    // Ask-the-match facts must only reflect Cycle 4 (6 runs, NOT 3*18 + 6)
    const facts = await computeMatchFacts('demo');
    assert.equal(facts?.score, 6);
    assert.equal(facts?.wickets, 0);

    // G2: Completed innings must have grounded 3-highlight summaries
    const summaries = getInningsSummaries('demo');
    assert.ok(summaries.length >= 2);
    assert.equal(summaries[0].highlights.length, 3);
  });

  it('prevents duplicate cycle creation under concurrent advanceMatchCycle calls', async () => {
    await matchRepository.ensureDemoMatch();

    const results = await Promise.all([
      matchRepository.advanceMatchCycle('demo', 1),
      matchRepository.advanceMatchCycle('demo', 1),
      matchRepository.advanceMatchCycle('demo', 1),
      matchRepository.advanceMatchCycle('demo', 1),
    ]);

    for (const r of results) {
      assert.equal(r.currentCycle, 2);
    }
    const final = await matchRepository.findById('demo');
    assert.equal(final?.currentCycle, 2);
  });

  it('allocates contiguous unique sequence numbers under concurrent simulateNextBall calls', async () => {
    await matchRepository.ensureDemoMatch();

    const balls = await Promise.all(
      Array.from({ length: 10 }, () => simulatorService.simulateNextBall('demo')),
    );
    const seqs = balls.map((b) => b.sequenceNumber).sort((a, b) => a - b);
    assert.deepEqual(seqs, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('recovers persistently enabled simulator on restart and continues seq', async () => {
    await matchRepository.ensureDemoMatch();
    await simulatorService.simulateNextBall('demo', SIX_BALL);
    await simulatorService.simulateNextBall('demo', SIX_BALL);

    // Simulate process restart: stop all in-memory timers
    simulatorService.stopAll();
    assert.equal(simulatorService.isRunning('demo'), false);

    const resumed = await simulatorService.recoverEnabledSimulators(60_000);
    assert.ok(resumed.includes('demo'));
    assert.equal(simulatorService.isRunning('demo'), true);

    const next = await simulatorService.simulateNextBall('demo', SIX_BALL);
    assert.equal(next.sequenceNumber, 3);
    simulatorService.stopAll();
  });

  it('prevents duplicate sequence numbers at repository level (P2002)', async () => {
    await matchRepository.ensureDemoMatch();
    const inn = await matchRepository.getOrCreateInnings('demo', 1, 'IND', 'AUS', 1);
    await matchRepository.recordBall({
      matchId: 'demo',
      inningsId: inn.id,
      cycle: 1,
      sequenceNumber: 1,
      overNumber: 1,
      ballNumber: 1,
      runs: 1,
      extras: 0,
      wicket: false,
      eventType: BallEventType.NORMAL,
      commentary: 'Single',
    });

    await assert.rejects(
      () =>
        matchRepository.recordBall({
          matchId: 'demo',
          inningsId: inn.id,
          cycle: 1,
          sequenceNumber: 1,
          overNumber: 1,
          ballNumber: 2,
          runs: 0,
          extras: 0,
          wicket: false,
          eventType: BallEventType.NORMAL,
          commentary: 'Duplicate seq',
        }),
      /Duplicate sequenceNumber/,
    );
  });
});
