import Redis from 'ioredis';
import { env } from '../config/env';

const CHANNEL_LIVE_EVENTS = 'krikbuzz:live:events';

export type RedisLiveEvent =
  | { kind: 'ball'; matchId: string; payload: unknown }
  | { kind: 'chat'; matchId: string; payload: unknown }
  | { kind: 'leaderboard'; matchId: string; payload: unknown };

/**
 * Optional Redis Pub/Sub bus for horizontal multi-instance scaling.
 * When REDIS_URL is unset, all operations are safe no-ops.
 */
export class RedisBusService {
  private pub: Redis | null = null;
  private sub: Redis | null = null;
  private instanceId = `${process.pid}-${Date.now()}`;

  isEnabled(): boolean {
    return Boolean(env.redisUrl.trim());
  }

  async init(onEvent: (event: RedisLiveEvent) => void): Promise<boolean> {
    if (!this.isEnabled()) return false;
    if (this.pub && this.sub) return true;

    this.pub = new Redis(env.redisUrl, { lazyConnect: true, maxRetriesPerRequest: 2 });
    this.sub = new Redis(env.redisUrl, { lazyConnect: true, maxRetriesPerRequest: 2 });

    await Promise.all([this.pub.connect(), this.sub.connect()]);
    await this.sub.subscribe(CHANNEL_LIVE_EVENTS);

    this.sub.on('message', (_channel, raw) => {
      try {
        const parsed = JSON.parse(raw) as { origin?: string; event?: RedisLiveEvent };
        if (!parsed.event || parsed.origin === this.instanceId) return;
        onEvent(parsed.event);
      } catch {
        // Ignore malformed messages
      }
    });

    console.log('[redis] Pub/Sub bus connected');
    return true;
  }

  async publish(event: RedisLiveEvent): Promise<void> {
    if (!this.pub) return;
    try {
      await this.pub.publish(
        CHANNEL_LIVE_EVENTS,
        JSON.stringify({ origin: this.instanceId, event }),
      );
    } catch {
      // Never break live broadcast if Redis hiccups
    }
  }

  /**
   * Acquires a short-lived distributed lock so only one replica runs the simulator.
   * Always returns true when Redis is disabled (single-instance mode).
   */
  async acquireSimulatorLock(matchId: string, ttlMs = 15_000): Promise<boolean> {
    if (!this.pub) return true;
    try {
      const result = await this.pub.set(
        `krikbuzz:simlock:${matchId}`,
        this.instanceId,
        'PX',
        ttlMs,
        'NX',
      );
      return result === 'OK';
    } catch {
      return false;
    }
  }

  async close(): Promise<void> {
    await Promise.allSettled([this.pub?.quit(), this.sub?.quit()]);
    this.pub = null;
    this.sub = null;
  }
}

export const redisBus = new RedisBusService();
