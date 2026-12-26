import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { BallEventType, PredictionBucket } from '@prisma/client';
import { matchRepository } from '../repositories/match.repository';
import {
  predictionRepository,
  resetMemoryPredictions,
} from '../repositories/prediction.repository';
import {
  bucketForRuns,
  calculatePredictionPoints,
  getNextOpenOver,
  predictionService,
} from '../services/prediction.service';

describe('Prediction rules, locking & idempotent scoring', () => {
  beforeEach(() => {
    resetMemoryPredictions();
  });

  it('awards 10 points for exact bucket, 3 for adjacent, and 0 otherwise', () => {
    assert.equal(bucketForRuns(0), PredictionBucket.ZERO_TO_FIVE);
    assert.equal(bucketForRuns(5), PredictionBucket.ZERO_TO_FIVE);
    assert.equal(bucketForRuns(6), PredictionBucket.SIX_TO_TEN);
    assert.equal(bucketForRuns(10), PredictionBucket.SIX_TO_TEN);
    assert.equal(bucketForRuns(11), PredictionBucket.ELEVEN_PLUS);

    assert.equal(calculatePredictionPoints(PredictionBucket.ZERO_TO_FIVE, 4), 10);
    assert.equal(calculatePredictionPoints(PredictionBucket.ZERO_TO_FIVE, 6), 3); // adjacent
    assert.equal(calculatePredictionPoints(PredictionBucket.ZERO_TO_FIVE, 12), 0); // NOT adjacent
    assert.equal(calculatePredictionPoints(PredictionBucket.SIX_TO_TEN, 8), 10);
    assert.equal(calculatePredictionPoints(PredictionBucket.SIX_TO_TEN, 11), 3); // adjacent
    assert.equal(calculatePredictionPoints(PredictionBucket.SIX_TO_TEN, 3), 3); // adjacent
    assert.equal(calculatePredictionPoints(PredictionBucket.ELEVEN_PLUS, 14), 10);
    assert.equal(calculatePredictionPoints(PredictionBucket.ELEVEN_PLUS, 2), 0); // NOT adjacent
  });

  it('computes the exact next unlocked over', () => {
    assert.equal(getNextOpenOver(0, false), 1);
    assert.equal(getNextOpenOver(0, true), 2); // wide bowled in over 1 locks over 1
    assert.equal(getNextOpenOver(1, true), 2);
    assert.equal(getNextOpenOver(6, false), 2);
    assert.equal(getNextOpenOver(6, true), 3);
  });

  it('rejects duplicate predictions for the same fan and over (P2002)', async () => {
    await predictionRepository.create({
      userId: 'u1',
      userName: 'Fan One',
      matchId: 'demo',
      inningsId: 'inn1',
      targetOver: 2,
      predictedBucket: PredictionBucket.SIX_TO_TEN,
    });

    await assert.rejects(
      () =>
        predictionRepository.create({
          userId: 'u1',
          userName: 'Fan One',
          matchId: 'demo',
          inningsId: 'inn1',
          targetOver: 2,
          predictedBucket: PredictionBucket.ELEVEN_PLUS,
        }),
      (err: Error & { code?: string }) => err.code === 'P2002',
    );
  });

  it('scores completed over including extras and prevents duplicate scoring', async () => {
    const matchId = 'pred-test-match';
    const inn = await matchRepository.getOrCreateInnings(matchId, 1, 'IND', 'AUS');

    await predictionRepository.create({
      userId: 'winner',
      userName: 'Winner',
      matchId,
      inningsId: inn.id,
      targetOver: 1,
      predictedBucket: PredictionBucket.SIX_TO_TEN,
    });

    await predictionRepository.create({
      userId: 'loser',
      userName: 'Loser',
      matchId,
      inningsId: inn.id,
      targetOver: 1,
      predictedBucket: PredictionBucket.ZERO_TO_FIVE,
    });

    // Record 1 wide (1 extra) + 6 legal balls totaling 5 runs => 6 total runs ("6-10")
    await matchRepository.recordBall({
      matchId,
      inningsId: inn.id,
      cycle: 1,
      sequenceNumber: 1,
      overNumber: 1,
      ballNumber: 0,
      runs: 0,
      extras: 1,
      wicket: false,
      eventType: BallEventType.WIDE,
      commentary: 'Wide',
    });
    for (let i = 1; i <= 6; i += 1) {
      await matchRepository.recordBall({
        matchId,
        inningsId: inn.id,
        cycle: 1,
        sequenceNumber: i + 1,
        overNumber: 1,
        ballNumber: i,
        runs: i === 1 ? 4 : i === 2 ? 1 : 0,
        extras: 0,
        wicket: false,
        eventType: BallEventType.NORMAL,
        commentary: 'ball',
      });
    }

    const first = await predictionService.scoreCompletedOver(matchId, inn.id, 1);
    assert.equal(first, 2);

    // Second scoring attempt must score 0 (idempotent, no double points)
    const second = await predictionService.scoreCompletedOver(matchId, inn.id, 1);
    assert.equal(second, 0);

    const lb = await predictionService.getLeaderboard(matchId);
    assert.equal(lb[0].name, 'Winner');
    assert.equal(lb[0].points, 10);
    assert.equal(lb[1].name, 'Loser');
    assert.equal(lb[1].points, 3); // "0-5" is adjacent to actual "6-10" (6 runs)
  });
});
