import bcrypt from 'bcryptjs';
import { BallEventType, MatchStatus, PrismaClient, UserRole } from '@prisma/client';

const prisma = new PrismaClient();

async function main(): Promise<void> {
  console.log('Seeding Krikbuzz Live PostgreSQL database...');

  const adminPasswordHash = await bcrypt.hash(
    process.env.SEED_ADMIN_PASSWORD || 'KrikAdminDemo#2026',
    10,
  );
  const fanPasswordHash = await bcrypt.hash(
    process.env.SEED_FAN_PASSWORD || 'KrikFanDemo#2026',
    10,
  );

  // Sample users (idempotent upserts)
  const admin = await prisma.user.upsert({
    where: { email: 'admin@krikbuzz.live' },
    update: {},
    create: {
      name: 'Match Admin',
      email: 'admin@krikbuzz.live',
      passwordHash: adminPasswordHash,
      role: UserRole.ADMIN,
    },
  });

  const fan = await prisma.user.upsert({
    where: { email: 'fan@krikbuzz.live' },
    update: {},
    create: {
      name: 'Demo Cricket Fan',
      email: 'fan@krikbuzz.live',
      passwordHash: fanPasswordHash,
      role: UserRole.FAN,
    },
  });

  // Sample live match (fixed id "demo" for predictable lookup)
  const demoMatch = await prisma.match.upsert({
    where: { id: 'demo' },
    update: { status: MatchStatus.LIVE },
    create: {
      id: 'demo',
      title: 'IND vs AUS - 3rd T20I',
      teamA: 'IND',
      teamB: 'AUS',
      status: MatchStatus.LIVE,
      currentInnings: 1,
    },
  });

  // Sample upcoming match
  await prisma.match.upsert({
    where: { id: 'nz-pak-t20' },
    update: {},
    create: {
      id: 'nz-pak-t20',
      title: 'NZ vs PAK - Tri-Nation T20',
      teamA: 'NZ',
      teamB: 'PAK',
      status: MatchStatus.UPCOMING,
      currentInnings: 1,
    },
  });

  // Sample completed match
  await prisma.match.upsert({
    where: { id: 'ind-eng-t20' },
    update: {},
    create: {
      id: 'ind-eng-t20',
      title: 'IND vs ENG - Final T20I',
      teamA: 'IND',
      teamB: 'ENG',
      status: MatchStatus.COMPLETED,
      currentInnings: 2,
    },
  });

  // Sample innings for demo match
  const innings1 = await prisma.innings.upsert({
    where: {
      matchId_cycle_inningsNumber: {
        matchId: demoMatch.id,
        cycle: 1,
        inningsNumber: 1,
      },
    },
    update: {},
    create: {
      matchId: demoMatch.id,
      cycle: 1,
      inningsNumber: 1,
      battingTeam: 'IND',
      bowlingTeam: 'AUS',
      runs: 11,
      wickets: 0,
      legalBalls: 2,
    },
  });

  // Sample balls for demo match
  const ball1 = await prisma.ball.upsert({
    where: {
      matchId_sequenceNumber: {
        matchId: demoMatch.id,
        sequenceNumber: 1,
      },
    },
    update: {},
    create: {
      matchId: demoMatch.id,
      inningsId: innings1.id,
      sequenceNumber: 1,
      overNumber: 1,
      ballNumber: 1,
      runs: 4,
      extras: 0,
      wicket: false,
      eventType: BallEventType.NORMAL,
      commentary: 'FOUR! Crisp cover drive to open the innings!',
    },
  });

  await prisma.ball.upsert({
    where: {
      matchId_sequenceNumber: {
        matchId: demoMatch.id,
        sequenceNumber: 2,
      },
    },
    update: {},
    create: {
      matchId: demoMatch.id,
      inningsId: innings1.id,
      sequenceNumber: 2,
      overNumber: 1,
      ballNumber: 2,
      runs: 6,
      extras: 0,
      wicket: false,
      eventType: BallEventType.NORMAL,
      commentary: 'SIX! Launched straight down the ground!',
    },
  });

  await prisma.ball.upsert({
    where: {
      matchId_sequenceNumber: {
        matchId: demoMatch.id,
        sequenceNumber: 3,
      },
    },
    update: {},
    create: {
      matchId: demoMatch.id,
      inningsId: innings1.id,
      sequenceNumber: 3,
      overNumber: 1,
      ballNumber: 2,
      runs: 0,
      extras: 1,
      wicket: false,
      eventType: BallEventType.WIDE,
      commentary: 'Wide ball outside off stump, extra run added.',
    },
  });

  // Sample AI commentary linked to ball1
  await prisma.aICommentary.upsert({
    where: { ballId: ball1.id },
    update: {},
    create: {
      matchId: demoMatch.id,
      ballId: ball1.id,
      commentary: 'Pure timing! Classic front-foot drive races across the Wankhede outfield.',
    },
  });

  console.log(`Seed complete: admin=${admin.email}, fan=${fan.email}, match=${demoMatch.id}`);
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
