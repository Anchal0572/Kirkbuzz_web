import { BallEventType } from '@prisma/client';

export interface SimOutcome {
  runs: number;
  extras: number;
  wicket: boolean;
  eventType: BallEventType;
  commentary: string;
}

export interface BallLike {
  runs: number;
  extras: number;
  wicket: boolean;
  eventType: BallEventType;
}

export interface ComputedScorecard {
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
}

// Deterministic rotating outcome cycle covering every required cricket event:
// dots, singles, doubles, threes, fours, sixes, wides, no-balls, byes, leg-byes, wickets.
const DETERMINISTIC_SEQUENCE: SimOutcome[] = [
  { runs: 0, extras: 0, wicket: false, eventType: BallEventType.NORMAL, commentary: 'Dot ball! Solid defence right under the eyes.' },
  { runs: 1, extras: 0, wicket: false, eventType: BallEventType.NORMAL, commentary: 'Single pushed into the cover gap.' },
  { runs: 4, extras: 0, wicket: false, eventType: BallEventType.NORMAL, commentary: 'FOUR! Crisp drive pierces extra cover!' },
  { runs: 0, extras: 1, wicket: false, eventType: BallEventType.WIDE, commentary: 'Wide ball! Drifts down the leg side, 1 extra.' },
  { runs: 2, extras: 0, wicket: false, eventType: BallEventType.NORMAL, commentary: 'Good running! Two runs taken through mid-wicket.' },
  { runs: 6, extras: 0, wicket: false, eventType: BallEventType.NORMAL, commentary: 'SIX! Clean swing launches it over long-on!' },
  { runs: 0, extras: 1, wicket: false, eventType: BallEventType.BYE, commentary: 'Bye! Sneaks past the keeper for a single.' },
  { runs: 1, extras: 1, wicket: false, eventType: BallEventType.NO_BALL, commentary: 'No-ball! Overstepped the line, extra run + 1 scored.' },
  { runs: 3, extras: 0, wicket: false, eventType: BallEventType.NORMAL, commentary: 'Three runs! Timed into the deep, great chase at the fence.' },
  { runs: 0, extras: 1, wicket: false, eventType: BallEventType.LEG_BYE, commentary: 'Leg-bye! Clips the pad and rolls fine for 1.' },
  { runs: 0, extras: 0, wicket: true, eventType: BallEventType.WICKET, commentary: 'WICKET! Clean bowled! Timber shattered!' },
  { runs: 1, extras: 0, wicket: false, eventType: BallEventType.NORMAL, commentary: 'Rotated strike with a calm tuck to square leg.' },
];

export function isLegalDelivery(eventType: BallEventType): boolean {
  return eventType !== BallEventType.WIDE && eventType !== BallEventType.NO_BALL;
}

export function getDeterministicOutcome(sequenceNumber: number): SimOutcome {
  const index = Math.abs(sequenceNumber - 1) % DETERMINISTIC_SEQUENCE.length;
  return DETERMINISTIC_SEQUENCE[index];
}

export function computeNextOverAndBall(
  currentLegalBalls: number,
  isLegal: boolean,
): { overNumber: number; ballNumber: number } {
  if (isLegal) {
    const nextLegal = currentLegalBalls + 1;
    return {
      overNumber: Math.floor((nextLegal - 1) / 6) + 1,
      ballNumber: ((nextLegal - 1) % 6) + 1,
    };
  }

  return {
    overNumber: Math.floor(currentLegalBalls / 6) + 1,
    ballNumber: currentLegalBalls % 6,
  };
}

export function computeScorecardFromBalls(balls: BallLike[]): ComputedScorecard {
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;

  for (const ball of balls) {
    runs += (ball.runs || 0) + (ball.extras || 0);
    if (ball.wicket) wickets += 1;
    if (isLegalDelivery(ball.eventType)) legalBalls += 1;
  }

  const completedOvers = Math.floor(legalBalls / 6);
  const ballsInOver = legalBalls % 6;
  const runRate =
    legalBalls === 0 ? 0 : Number((runs / (legalBalls / 6)).toFixed(2));

  return {
    runs,
    wickets,
    legalBalls,
    overs: `${completedOvers}.${ballsInOver}`,
    runRate,
  };
}

export function shouldEndInnings(params: {
  inningsNumber: number;
  legalBalls: number;
  wickets: number;
  runs: number;
  target: number | null;
}): boolean {
  if (params.legalBalls >= 120 || params.wickets >= 10) return true;
  if (params.inningsNumber === 2 && params.target !== null && params.runs >= params.target) {
    return true;
  }
  return false;
}
