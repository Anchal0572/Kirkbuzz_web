import * as webpushNamespace from 'web-push';
import type { PushSubscription } from 'web-push';
import { env } from '../config/env';

const webpush =
  (webpushNamespace as unknown as { default?: typeof webpushNamespace }).default ??
  webpushNamespace;

const subscriptions = new Map<string, PushSubscription>();
let configured = false;

function ensureConfigured(): boolean {
  if (configured) return true;
  if (!env.vapidPublicKey || !env.vapidPrivateKey) {
    return false;
  }
  try {
    webpush.setVapidDetails(env.vapidSubject, env.vapidPublicKey, env.vapidPrivateKey);
    configured = true;
    return true;
  } catch {
    return false;
  }
}

export class PushService {
  isEnabled(): boolean {
    return Boolean(env.vapidPublicKey && env.vapidPrivateKey);
  }

  getPublicKey(): string | null {
    return this.isEnabled() ? env.vapidPublicKey : null;
  }

  subscribe(sub: PushSubscription): number {
    if (!sub?.endpoint) {
      throw new Error('Invalid push subscription');
    }
    subscriptions.set(sub.endpoint, sub);
    return subscriptions.size;
  }

  getSubscriptionCount(): number {
    return subscriptions.size;
  }

  /**
   * Sends wicket push notifications asynchronously without blocking the live feed.
   */
  async sendWicketAlert(payload: {
    matchId: string;
    title: string;
    body: string;
  }): Promise<void> {
    if (subscriptions.size === 0 || !ensureConfigured()) return;

    const json = JSON.stringify({
      title: payload.title,
      body: payload.body,
      url: `/match/${payload.matchId}`,
    });

    await Promise.allSettled(
      Array.from(subscriptions.entries()).map(async ([endpoint, sub]) => {
        try {
          await webpush.sendNotification(sub, json);
        } catch (err) {
          const status = (err as { statusCode?: number })?.statusCode;
          if (status === 404 || status === 410) {
            subscriptions.delete(endpoint);
          }
        }
      }),
    );
  }
}

export const pushService = new PushService();
