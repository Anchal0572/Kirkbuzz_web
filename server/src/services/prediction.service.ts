import { PredictionBucket } from '@prisma/client';
import { matchRepository } from '../repositories/match.repository';
import { predictionRepository } from '../repositories/prediction.repository';

export type BucketLabel = '0-5' | '6-10' | '11+';

export function parseBucket(input: unknown): PredictionBucket | null {
  if (input === '0-5' || input === PredictionBucket.ZERO_TO_FIVE) {
    return PredictionBucket.ZERO_TO_FIVE;
  }
  if (input === '6-10' || input === PredictionBucket.SIX_TO_TEN) {
    return PredictionBucket.SIX_TO_TEN;
  }
  if (input === '11+' || input === PredictionBucket.ELEVEN_PLUS) {
    return PredictionBucket.ELEVEN_PLUS;
  }
  return null;
}

export function formatBucketLabel(bucket: PredictionBucket): BucketLabel {
  if (bucket === PredictionBucket.ZERO_TO_FIVE) return '0-5';
  if (bucket === PredictionBucket.SIX_TO_TEN) return '6-10';
  return '11+';
}

export function bucketForRuns(runs: number): PredictionBucket {
  if (runs <= 5) return PredictionBucket.ZERO_TO_FIVE;
  if (runs <= 10) return PredictionBucket.SIX_TO_TEN;
  return PredictionBucket.ELEVEN_PLUS;
}

const BUCKET_ORDER: PredictionBucket[] = [
  PredictionBucket.ZERO_TO_FIVE,
  PredictionBucket.SIX_TO_TEN,
  PredictionBucket.ELEVEN_PLUS,
];

/**
 * Official scoring rule:
 * 10 points for exact bucket match,
 *  3 points for adjacent bucket ("0-5" <-> "6-10", "6-10" <-> "11+"),
 *  0 points otherwise ("0-5" and "11+" are NOT adjacent).
 */
export function calculatePredictionPoints(
  predicted: PredictionBucket,
  actualRuns: number,
): number {
  const actual = bucketForRuns(actualRuns);
  if (predicted === actual) return 10;
  const diff = Math.abs(BUCKET_ORDER.indexOf(predicted) - BUCKET_ORDER.indexOf(actual));
  return diff === 1 ? 3 : 0;
}

export function getNextOpenOver(currentLegalBalls: number, hasAnyBallInCurrentOver: boolean): number {
  if (currentLegalBalls === 0 && !hasAnyBallInCurrentOver) return 1;
  return Math.floor(currentLegalBalls / 6) + (hasAnyBallInCurrentOver || currentLegalBalls % 6 > 0 ? 2 : 1);
}

export class PredictionService {
  async scoreCompletedOver(
    matchId: string,
    inningsId: string,
    targetOver: number,
  ): Promise<number> {
    const pending = await predictionRepository.findUnscoredForOver(matchId, inningsId, targetOver);
    if (pending.length === 0) return 0;

    const allBalls = await matchRepository.getBallsSince(matchId, 0);
    const overBalls = allBalls.filter(
      (b) => b.inningsId === inningsId && b.overNumber === targetOver,
    );
    const actualRuns = overBalls.reduce((sum, b) => sum + b.runs + b.extras, 0);

    let scoredCount = 0;
    for (const pred of pending) {
      const points = calculatePredictionPoints(pred.predictedBucket, actualRuns);
      const updated = await predictionRepository.scorePrediction(pred.id, actualRuns, points);
      if (updated) scoredCount += 1;
    }

    return scoredCount;
  }

  async getLeaderboard(matchId: string) {
    return predictionRepository.getLeaderboard(matchId);
  }
}

export const predictionService = new PredictionService();
