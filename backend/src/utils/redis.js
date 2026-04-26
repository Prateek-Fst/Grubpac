// Optional Redis client. If REDIS_URL is unset, all calls become no-ops so
// that the rest of the app keeps working without Redis installed.
import Redis from 'ioredis';
import { config } from './config.js';

let client = null;
let warned = false;

if (config.redis.url) {
  try {
    client = new Redis(config.redis.url, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
    });
    client.on('error', (err) => {
      if (!warned) {
        console.warn('[redis] connection error – caching disabled:', err.message);
        warned = true;
      }
    });
    client.connect().catch(() => {
      /* will be reported on the error handler above */
    });
  } catch (err) {
    console.warn('[redis] failed to construct client – caching disabled:', err.message);
    client = null;
  }
}

export const redisEnabled = () => client !== null;

export async function cacheGet(key) {
  if (!client || client.status !== 'ready') return null;
  try {
    const raw = await client.get(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function cacheSet(key, value, ttlSeconds = config.redis.liveCacheTtl) {
  if (!client || client.status !== 'ready') return;
  try {
    await client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
  } catch {
    /* swallow – cache is best-effort */
  }
}

export async function cacheDel(prefix) {
  if (!client || client.status !== 'ready') return;
  try {
    // Use SCAN to invalidate all keys matching `${prefix}*`.
    const stream = client.scanStream({ match: `${prefix}*`, count: 100 });
    const keys = [];
    for await (const batch of stream) keys.push(...batch);
    if (keys.length) await client.del(keys);
  } catch {
    /* best-effort */
  }
}
