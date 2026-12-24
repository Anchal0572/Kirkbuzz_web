import { EventEmitter } from 'node:events';

const CHANNEL_PREFIX = 'krikbuzz:event:';
const SIMULATOR_LOCK_KEY = 'krikbuzz:lock:demo-simulator';

/**
 * Simple pub/sub event bus with optional Redis adapter (for REDIS_URL multi-instance WS)
 * and distributed simulator leader lock.
 * Without an adapter / REDIS_URL, works strictly in-process like a normal EventEmitter.
 */
export function createEventBus({ adapter = null, instanceId = 'local' } = {}) {
  const local = new EventEmitter();
  let unsubscribeFn = null;

  if (adapter?.subscribe) {
    unsubscribeFn = adapter.subscribe(CHANNEL_PREFIX, (eventName, payload, originId) => {
      if (originId === instanceId) return; // already emitted locally
      local.emit(eventName, payload);
    });
  }

  return {
    instanceId,
    on(eventName, listener) {
      local.on(eventName, listener);
    },
    off(eventName, listener) {
      local.off(eventName, listener);
    },
    publish(eventName, payload) {
      // Emit to local subscribers immediately
      local.emit(eventName, payload);
      // Also broadcast to other instances when Redis pub/sub adapter is attached
      if (adapter?.publish) {
        adapter.publish(CHANNEL_PREFIX, eventName, payload, instanceId);
      }
    },
    async tryAcquireSimulatorLock(ttlMs = 10_000) {
      if (!adapter?.tryAcquireLock) {
        // Single-instance mode without REDIS_URL always holds the lock locally.
        return true;
      }
      return adapter.tryAcquireLock(SIMULATOR_LOCK_KEY, instanceId, ttlMs);
    },
    close() {
      if (typeof unsubscribeFn === 'function') unsubscribeFn();
      local.removeAllListeners();
    },
  };
}

/**
 * Lightweight in-memory Redis-compatible pub/sub + SET NX PX lock broker
 * used for 2-instance automated tests (mirrors real Redis pub/sub semantics).
 */
export function createInMemoryPubSubBroker() {
  const subscribers = new Set();
  const locks = new Map(); // key -> { owner, expiresAt }

  return {
    createAdapter() {
      return {
        subscribe(_prefix, handler) {
          subscribers.add(handler);
          return () => subscribers.delete(handler);
        },
        publish(_prefix, eventName, payload, originId) {
          for (const handler of subscribers) {
            handler(eventName, payload, originId);
          }
        },
        async tryAcquireLock(key, owner, ttlMs) {
          const now = Date.now();
          const current = locks.get(key);
          if (!current || current.expiresAt <= now || current.owner === owner) {
            locks.set(key, { owner, expiresAt: now + ttlMs });
            return true;
          }
          return false;
        },
      };
    },
  };
}
