import { createHash, randomUUID } from "node:crypto";
import { hasSharedRedis, redisCommand } from "./sharedRedis.js";

const VERSION = "v2";
const TTL = { pixabay: 86400, freesound: 600, wikimedia: 1800, nasa: 1800, archive: 900, polyhaven: 3600 };
const production = (env) => env.NODE_ENV === "production" || env.VERCEL === "1";
export const normalizeCacheQuery = (q) => String(q).normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();

export function mediaCacheKey({ provider, query, type, page, limit, kind, license, cursor, version = VERSION }) {
  const identity = JSON.stringify([version, provider, normalizeCacheQuery(query), type, page, limit, kind || null, license || null, cursor || null]);
  return `galaxa:media:${version}:${createHash("sha256").update(identity).digest("hex")}`;
}

export function mediaCacheTtl(provider, configured) {
  const n = Number(configured);
  const override = Number.isInteger(n) && n >= 1 && n <= 86400 ? n : null;
  if (provider === "pixabay") return 86400;
  return Math.min(override || TTL[provider] || 600, TTL[provider] || 600);
}

// Signed or expiring URLs cannot safely be retained without an expiry contract.
function containsTemporaryUrl(items) {
  return items.some((item) => [item.thumbnailUrl, item.previewUrl, item.downloadUrl].some((value) => {
    if (!value) return false;
    try {
      const url = new URL(value);
      return [...url.searchParams.keys()].some((key) => /^(x-amz-|x-goog-|signature$|sig$|expires$|token$|policy$|key-pair-id$)/i.test(key));
    } catch { return true; }
  }));
}

export function createMediaCache({ env = process.env, redis = redisCommand, log = (event) => console.info(JSON.stringify({ service: "media-cache", event })),
  now = Date.now, waitMs = 1200, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) } = {}) {
  const pending = new Map();
  const local = new Map(); // Development only. Production persistence is Redis.
  const emit = (event) => { try { log(event); } catch {} };
  const shared = () => hasSharedRedis(env);
  const strict = (provider) => production(env) && ["pixabay", "freesound"].includes(provider);
  function valid(value) {
    return value && Array.isArray(value.items) && value.items.every((item) => item && typeof item.id === "string" && ["image", "video", "audio", "3d"].includes(item.type));
  }
  async function read(key) {
    if (!shared()) {
      if (production(env)) return null;
      const entry = local.get(key);
      if (!entry || entry.expires <= now()) { local.delete(key); return null; }
      return entry.value;
    }
    const raw = await redis(env, "GET", key);
    if (raw == null) return null;
    try {
      const value = JSON.parse(raw);
      if (valid(value)) return value;
    } catch {}
    emit("corrupt");
    return null;
  }
  async function write(key, value, ttl) {
    if (shared()) await redis(env, "SET", key, JSON.stringify(value), "EX", ttl);
    else if (!production(env)) {
      if (local.size >= 256) local.delete(local.keys().next().value);
      local.set(key, { value, expires: now() + ttl * 1000 });
    } else return;
    emit("write");
  }
  async function getOrLoad(identity, load) {
    const key = mediaCacheKey(identity);
    const required = strict(identity.provider);
    if (required && !shared()) throw new Error("Shared Redis required");
    if (pending.has(key)) { emit("coalesced"); return pending.get(key); }
    const task = (async () => {
      let owner, locked = false;
      try {
        const hit = await read(key);
        if (hit) { emit("hit"); return { ...hit, cached: true }; }
        emit("miss");
        if (shared()) {
          owner = randomUUID();
          locked = await redis(env, "SET", key + ":lock", owner, "NX", "EX", 40) === "OK";
          if (!locked) {
            emit("lock_contention");
            for (let elapsed = 0; elapsed < waitMs; elapsed += 100) {
              await sleep(100);
              const value = await read(key);
              if (value) { emit("coalesced"); return { ...value, cached: true }; }
            }
            if (required) throw new Error("Search in progress");
          } else {
            // Another owner may have filled the cache between our GET and SET NX.
            const value = await read(key);
            if (value) {
              try {
                await redis(env, "EVAL", "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0", 1, key + ":lock", owner);
              } catch { emit("redis_failure"); }
              locked = false;
              emit("coalesced");
              return { ...value, cached: true };
            }
          }
        }
      } catch (error) {
        emit("redis_failure");
        if (required) {
          if (locked) {
            try { await redis(env, "EVAL", "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0", 1, key + ":lock", owner); } catch {}
          }
          throw new Error("Shared Redis unavailable");
        }
      }
      try {
        const value = await load();
        if (valid(value) && value.complete && !containsTemporaryUrl(value.items)) {
          const { complete, ...stored } = value;
          try { await write(key, stored, mediaCacheTtl(identity.provider, env.MEDIA_CACHE_TTL_SECONDS)); }
          catch { emit("redis_failure"); if (required) throw new Error("Shared Redis unavailable"); }
        }
        return value;
      } finally {
        if (locked) {
          try { await redis(env, "EVAL", "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0", 1, key + ":lock", owner); }
          catch { emit("redis_failure"); }
        }
      }
    })();
    pending.set(key, task);
    try { return await task; } finally { pending.delete(key); }
  }
  return { getOrLoad };
}
