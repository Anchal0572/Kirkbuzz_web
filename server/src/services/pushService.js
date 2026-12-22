import { createRequire } from 'node:module';
import { env } from '../config/env.js';

const require = createRequire(import.meta.url);
const webpush = require('web-push');

let vapidKeys = null;
const subscriptions = new Map(); // endpoint -> subscription

function ensureVapidConfigured() {
  if (vapidKeys) return vapidKeys;

  if (env.vapidPublicKey && env.vapidPrivateKey) {
    vapidKeys = {
      publicKey: env.vapidPublicKey,
      privateKey: env.vapidPrivateKey,
    };
  } else {
    vapidKeys = webpush.generateVAPIDKeys();
  }

  webpush.setVapidDetails(
    env.vapidSubject,
    vapidKeys.publicKey,
    vapidKeys.privateKey
  );
  return vapidKeys;
}

export function getVapidPublicKey() {
  return ensureVapidConfigured().publicKey;
}

export function saveSubscription(sub) {
  if (!sub || !sub.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) {
    return false;
  }
  subscriptions.set(sub.endpoint, sub);
  return true;
}

export function getSubscriptionCount() {
  return subscriptions.size;
}

export function resetPushSubscriptions() {
  subscriptions.clear();
}

export async function sendWicketNotification(ball, sendFn = webpush.sendNotification) {
  if (!ball?.isWicket || subscriptions.size === 0) return 0;

  ensureVapidConfigured();
  const payload = JSON.stringify({
    title: `WICKET! ${ball.batsman} is out!`,
    body: ball.commentary || `${ball.bowler} strikes!`,
    seq: ball.seq,
    matchId: ball.matchId,
  });

  let sent = 0;
  for (const [endpoint, sub] of subscriptions.entries()) {
    try {
      await sendFn(sub, payload);
      sent += 1;
    } catch (err) {
      if (err?.statusCode === 404 || err?.statusCode === 410) {
        subscriptions.delete(endpoint);
      }
    }
  }
  return sent;
}
