import { createRequire } from 'node:module';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { PushSubscription } from '../models/PushSubscription.js';

const require = createRequire(import.meta.url);
const webpush = require('web-push');

let vapidKeys = null;
const memorySubscriptions = new Map(); // endpoint -> subscription

function isDbConnected() {
  return mongoose.connection.readyState === 1;
}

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

export function resetPushSubscriptions() {
  memorySubscriptions.clear();
}

export function getSubscriptionCount() {
  return memorySubscriptions.size;
}

export async function saveSubscription(sub) {
  if (!sub || !sub.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) {
    return false;
  }

  if (isDbConnected()) {
    await PushSubscription.findOneAndUpdate(
      { endpoint: sub.endpoint },
      { $set: { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } } },
      { upsert: true, new: true }
    );
    return true;
  }

  memorySubscriptions.set(sub.endpoint, sub);
  return true;
}

async function listSubscriptions() {
  if (isDbConnected()) {
    return PushSubscription.find().lean();
  }
  return Array.from(memorySubscriptions.values());
}

async function deleteSubscription(endpoint) {
  if (isDbConnected()) {
    await PushSubscription.deleteOne({ endpoint });
    return;
  }
  memorySubscriptions.delete(endpoint);
}

export async function sendWicketNotification(ball, sendFn = webpush.sendNotification) {
  if (!ball?.isWicket) return 0;

  const subs = await listSubscriptions();
  if (subs.length === 0) return 0;

  ensureVapidConfigured();
  const payload = JSON.stringify({
    title: `WICKET! ${ball.batsman} is out!`,
    body: ball.commentary || `${ball.bowler} strikes!`,
    seq: ball.seq,
    matchId: ball.matchId,
  });

  let sent = 0;
  for (const sub of subs) {
    try {
      await sendFn(sub, payload);
      sent += 1;
    } catch (err) {
      if (err?.statusCode === 404 || err?.statusCode === 410) {
        await deleteSubscription(sub.endpoint);
      }
    }
  }
  return sent;
}
