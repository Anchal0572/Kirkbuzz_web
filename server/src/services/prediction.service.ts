import { PredictionBucket } from '@prisma/client';
import { predictionRepository } from '../repositories/prediction.repository';

export function bucketForRuns(runs: number): PredictionBucket {
  if (runs <= 5) return PredictionBucket.ZERO_TO_FIVE;
  if (runs <= 10) return PredictionBucket.SIX_TO_TEN;
  return PredictionBucket.ELEVEN_PLUS;
}

export function calculatePredictionPoints(
  predicted: PredictionBucket,
  actualRuns: number,
): number {
  const actual = bucketForRuns(actualRuns);
  if (predicted === actual) return 10;

  const isAdjacent =
    (predicted === PredictionBucket.ZERO_TO_FIVE && actual === PredictionBucket.SIX_TO_TEN) ||
    (predicted === PredictionBucket.SIX_TO_TEN && predicted !== actual) ||
    (predicted === PredictionBucket.ELEVEN_PLUS && actual === PredictionBucket.SIX_TO_TEN);

  return isAdjacent ? 3 : 0;
}

export class PredictionService {
  async scoreCompletedOver(matchId: string, inningsId: string, targetOver: number, actualRuns: number) {
    const pending = await predictionRepository.findUnscoredForOver(matchId, inningsId, targetOver);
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
