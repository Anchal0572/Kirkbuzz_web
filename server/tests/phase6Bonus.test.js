import { describe, expect, it } from 'vitest';
import {
  createEventBus,
  createInMemoryPubSubBroker,
} from '../src/services/eventBus.js';
import {
  getSubscriptionCount,
  resetPushSubscriptions,
  saveSubscription,
  sendWicketNotification,
} from '../src/services/pushService.js';

describe('Phase 6 (Bonus): 2-Instance Pub/Sub, Simulator Lock & Push Subscriptions', () => {
  it('shares ball, chat, and leaderboard events across 2 instances via pub/sub adapter', () => {
    const broker = createInMemoryPubSubBroker();
    const instanceA = createEventBus({
      adapter: broker.createAdapter(),
      instanceId: 'node-A',
    });
    const instanceB = createEventBus({
      adapter: broker.createAdapter(),
      instanceId: 'node-B',
    });

    const receivedOnB = { ball: [], chat: [], leaderboard: [] };
    instanceB.on('ball', (b) => receivedOnB.ball.push(b));
    instanceB.on('chat', (c) => receivedOnB.chat.push(c));
    instanceB.on('leaderboard', (l) => receivedOnB.leaderboard.push(l));

    // Instance A publishes ball, chat, leaderboard
    instanceA.publish('ball', { matchId: 'demo', seq: 101, runs: 6 });
    instanceA.publish('chat', { matchId: 'demo', id: 'm1', text: 'SIX!' });
    instanceA.publish('leaderboard', {
      matchId: 'demo',
      leaderboard: [{ userId: 'u1', points: 10 }],
    });

    expect(receivedOnB.ball).toEqual([{ matchId: 'demo', seq: 101, runs: 6 }]);
    expect(receivedOnB.chat).toEqual([{ matchId: 'demo', id: 'm1', text: 'SIX!' }]);
    expect(receivedOnB.leaderboard).toEqual([
      { matchId: 'demo', leaderboard: [{ userId: 'u1', points: 10 }] },
    ]);

    instanceA.close();
    instanceB.close();
  });

  it('ensures only one of two instances acquires the simulator leader lock', async () => {
    const broker = createInMemoryPubSubBroker();
    const instanceA = createEventBus({
      adapter: broker.createAdapter(),
      instanceId: 'node-A',
    });
    const instanceB = createEventBus({
      adapter: broker.createAdapter(),
      instanceId: 'node-B',
    });

    const lockA = await instanceA.tryAcquireSimulatorLock(10_000);
    const lockB = await instanceB.tryAcquireSimulatorLock(10_000);

    expect(lockA).toBe(true);
    expect(lockB).toBe(false);

    // Same instance can renew its own lock
    expect(await instanceA.tryAcquireSimulatorLock(10_000)).toBe(true);

    instanceA.close();
    instanceB.close();
  });

  it('works locally without REDIS_URL (always acquires lock & emits locally)', async () => {
    const bus = createEventBus({ adapter: null, instanceId: 'solo' });
    const received = [];
    bus.on('ball', (b) => received.push(b));
    bus.publish('ball', { seq: 1 });

    expect(await bus.tryAcquireSimulatorLock()).toBe(true);
    expect(received).toEqual([{ seq: 1 }]);
    bus.close();
  });

  it('persists and cleans up expired Web Push subscriptions asynchronously', async () => {
    resetPushSubscriptions();
    const saved = await saveSubscription({
      endpoint: 'https://fcm.googleapis.com/fcm/send/bonus-sub',
      keys: { p256dh: 'key1', auth: 'auth1' },
    });
    expect(saved).toBe(true);
    expect(getSubscriptionCount()).toBe(1);

    await sendWicketNotification(
      { matchId: 'demo', seq: 5, isWicket: true, batsman: 'Kohli', bowler: 'Starc' },
      async () => {
        const err = new Error('Gone');
        err.statusCode = 410;
        throw err;
      }
    );
    expect(getSubscriptionCount()).toBe(0);
  });
});
