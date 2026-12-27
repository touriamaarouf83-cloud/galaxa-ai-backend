import { createHash, randomUUID } from "node:crypto";
import { discoverEnvironmentKeys } from "./envKeys.js";
import { hasSharedRedis, redisCommand } from "./sharedRedis.js";

const API = "https://pixabay.com/api/";
const CACHE_TTL_SECONDS = 86400;
const CACHE_TTL_MS = CACHE_TTL_SECONDS * 1000;
const RATE_KEY = "galaxa:pixabay:rate:v1";

function digest(value) { return createHash("sha256").update(value).digest("hex"); }
function production(env) { return env.NODE_ENV === "production" || env.VERCEL === "1"; }
const delay = (ms, signal) => new Promise((resolve, reject) => {
  const finish = () => {
    signal?.removeEventListener("abort", abort);
    resolve();
  };
  const timer = setTimeout(finish, ms);
  const abort = () => {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
    reject(signal.reason || new Error("PIXABAY_SEARCH_CANCELLED"));
  };
  if (!signal) return;
  if (signal.aborted) abort();
  else signal.addEventListener("abort", abort, { once: true });
});

export function discoverPixabayKeys(env) {
  return discoverEnvironmentKeys(env, "PIXABAY_API_KEY", 20);
}

export function parsePixabayRateLimitHeaders(headers, now = Date.now()) {
  const get = (name) => headers?.get?.(name) ?? headers?.[name] ?? headers?.[name.toLowerCase()] ?? null;
  const integer = (value) => value != null && /^\d+$/.test(String(value)) ? Number(value) : null;
  const limit = integer(get("x-ratelimit-limit"));
  const remaining = integer(get("x-ratelimit-remaining"));
  const rawReset = get("x-ratelimit-reset");
  let resetAt = null;
  if (rawReset != null) {
    const numeric = Number(rawReset);
    if (Number.isFinite(numeric) && numeric > 0)
      resetAt = numeric > 1e12 ? numeric : numeric > 1e9 ? numeric * 1000 : now + numeric * 1000;
    else {
      const parsed = Date.parse(String(rawReset));
      if (Number.isFinite(parsed)) resetAt = parsed;
    }
  }
  const retryAfter = get("retry-after");
  if (retryAfter != null) {
    const seconds = Number(retryAfter);
    const date = Date.parse(String(retryAfter));
    if (Number.isFinite(seconds) && seconds >= 0) resetAt = now + seconds * 1000;
    else if (Number.isFinite(date)) resetAt = Math.max(now, date);
  }
  return { limit, remaining, resetAt };
}

async function readCache(env, key, memory, now, redis = redisCommand) {
  if (hasSharedRedis(env)) {
    const cached = await redis(env, "GET", key);
    return cached ? JSON.parse(cached) : null;
  }
  if (production(env)) throw new Error("PIXABAY_SHARED_CACHE_REQUIRED");
  const cached = memory.get(key);
  if (!cached || cached.expires <= now) { memory.delete(key); return null; }
  return cached.value;
}

async function writeCache(env, key, value, memory, now, redis = redisCommand) {
  if (hasSharedRedis(env)) {
    await redis(env, "SET", key, JSON.stringify(value), "EX", CACHE_TTL_SECONDS);
    return;
  }
  if (production(env)) throw new Error("PIXABAY_SHARED_CACHE_REQUIRED");
  if (memory.size >= 256) memory.delete(memory.keys().next().value);
  memory.set(key, { value, expires: now + CACHE_TTL_MS });
}

async function reservePixabayQuota(env, now, redis = redisCommand, rate = {}) {
  if (hasSharedRedis(env)) {
    const script = [
      "local now = tonumber(ARGV[1])",
      "local resetAt = tonumber(redis.call('HGET', KEYS[1], 'resetAt') or '0')",
      "local cooldown = tonumber(redis.call('HGET', KEYS[1], 'cooldownUntil') or '0')",
      "if cooldown > now then return 0 end",
      "if resetAt > 0 and resetAt <= now then redis.call('HDEL', KEYS[1], 'remaining', 'resetAt', 'limit'); resetAt = 0 end",
      "local remaining = redis.call('HGET', KEYS[1], 'remaining')",
      "if remaining then",
      "  if tonumber(remaining) <= 0 then return 0 end",
      "  redis.call('HINCRBY', KEYS[1], 'remaining', -1)",
      "else",
      "  if redis.call('HGET', KEYS[1], 'inFlight') == '1' then return 0 end",
      "  redis.call('HSET', KEYS[1], 'inFlight', '1')",
      "end",
      "redis.call('EXPIRE', KEYS[1], 86400)",
      "return 1"
    ].join("\n");
    return Number(await redis(env, "EVAL", script, 1, RATE_KEY, now)) === 1;
  }
  if (production(env)) throw new Error("PIXABAY_SHARED_QUOTA_REQUIRED");
  if (rate.cooldownUntil > now) return false;
  if (rate.resetAt && rate.resetAt <= now) {
    rate.remaining = null;
    rate.resetAt = 0;
  }
  if (rate.remaining != null) {
    if (rate.remaining <= 0) return false;
    rate.remaining--;
    return true;
  }
  if (rate.inFlight) return false;
  rate.inFlight = true;
  return true;
}

async function recordPixabayRate(env, quota, now, redis = redisCommand, status = 200, rate = {}) {
  const cooldownUntil = status === 429 ? Math.max(now + 60000, quota.resetAt || 0) : 0;
  if (hasSharedRedis(env)) {
    const script = [
      "local reset = tonumber(ARGV[1])",
      "local remaining = ARGV[2]",
      "local limit = ARGV[3]",
      "local cooldown = tonumber(ARGV[4])",
      "if remaining ~= '' then",
      "  local currentReset = tonumber(redis.call('HGET', KEYS[1], 'resetAt') or '0')",
      "  local currentRemaining = redis.call('HGET', KEYS[1], 'remaining')",
      "  if reset == 0 or currentReset == 0 or reset ~= currentReset then",
      "    redis.call('HSET', KEYS[1], 'remaining', remaining)",
      "  elseif currentRemaining and tonumber(currentRemaining) < tonumber(remaining) then",
      "    redis.call('HSET', KEYS[1], 'remaining', currentRemaining)",
      "  else redis.call('HSET', KEYS[1], 'remaining', remaining) end",
      "end",
      "if reset > 0 then redis.call('HSET', KEYS[1], 'resetAt', reset) end",
      "if limit ~= '' then redis.call('HSET', KEYS[1], 'limit', limit) end",
      "if cooldown > 0 then redis.call('HSET', KEYS[1], 'cooldownUntil', cooldown, 'remaining', 0) end",
      "redis.call('HDEL', KEYS[1], 'inFlight')",
      "redis.call('EXPIRE', KEYS[1], 86400)",
      "return 1"
    ].join("\n");
    await redis(env, "EVAL", script, 1, RATE_KEY, quota.resetAt || 0, quota.remaining ?? "", quota.limit ?? "", cooldownUntil);
    return;
  }
  rate.inFlight = false;
  if (quota.limit != null) rate.limit = quota.limit;
  if (quota.remaining != null) {
    rate.remaining = rate.resetAt && quota.resetAt === rate.resetAt && rate.remaining != null
      ? Math.min(rate.remaining, quota.remaining)
      : quota.remaining;
  }
  if (quota.resetAt != null) rate.resetAt = quota.resetAt;
  if (cooldownUntil) {
    rate.cooldownUntil = cooldownUntil;
    rate.remaining = 0;
  }
}

async function isQuarantined(env, index, redis = redisCommand, now = Date.now(), quarantined = new Map()) {
  if (hasSharedRedis(env)) return Boolean(await redis(env, "GET", `galaxa:pixabay:key-disabled:${index}`));
  if (production(env)) return index !== 0;
  const until = quarantined.get(index) || 0;
  if (until <= now) { quarantined.delete(index); return false; }
  return true;
}

async function quarantine(env, index, redis = redisCommand, now = Date.now(), quarantined = new Map()) {
  if (hasSharedRedis(env)) {
    await redis(env, "SET", `galaxa:pixabay:key-disabled:${index}`, "1", "EX", 3600);
    return;
  }
  quarantined.set(index, now + 3600000);
}

function item(hit, type) {
  if (!hit?.id || !hit.pageURL) return null;
  const video = hit.videos?.large?.url ? hit.videos.large : hit.videos?.medium;
  if (type === "video" && !video?.url) return null;
  const title = hit.tags || `Pixabay ${hit.id}`;
  return {
    id: `pixabay:${type}:${hit.id}`, title, type, source: "Pixabay", sourceUrl: hit.pageURL,
    creator: hit.user || "", license: "Pixabay Content License",
    licenseUrl: "https://pixabay.com/service/license-summary/",
    thumbnailUrl: type === "video" ? video.thumbnail : hit.previewURL || "",
    previewUrl: type === "video" ? video.url : hit.webformatURL || "",
    downloadUrl: "", width: type === "video" ? video.width : hit.imageWidth,
    height: type === "video" ? video.height : hit.imageHeight,
    duration: type === "video" ? hit.duration : null, needsReview: true, commercialUse: null,
    attributionText: [title, hit.user, "Pixabay", hit.pageURL].filter(Boolean).join(" — ")
  };
}

export function createPixabayClient({ env = process.env, fetcher = (...args) => fetch(...args), redis = redisCommand, now = Date.now } = {}) {
  const memory = new Map();
  const inFlight = new Map();
  const rate = { remaining: null, resetAt: 0, cooldownUntil: 0, inFlight: false };
  const quarantined = new Map();
  async function fetchApi(type, parameters, signal, cacheKey) {
    const keys = discoverPixabayKeys(env);
    if (!keys.length) throw new Error("PIXABAY_NOT_CONFIGURED");
    let lastError;
    for (const candidate of keys) {
      if (await isQuarantined(env, candidate.index, redis, now(), quarantined)) continue;
      if (!await reservePixabayQuota(env, now(), redis, rate)) throw new Error("PIXABAY_RATE_LIMITED");
      const params = new URLSearchParams({ key: env[candidate.name].trim(), ...parameters });
      let response;
      try {
        response = await fetcher(API + (type === "video" ? "videos/" : "") + "?" + params, { signal });
      } catch (error) {
        await recordPixabayRate(env, {}, now(), redis, 200, rate);
        throw error;
      }
      const quota = parsePixabayRateLimitHeaders(response.headers, now());
      await recordPixabayRate(env, quota, now(), redis, response.status, rate);
      if (response.status === 401) {
        await quarantine(env, candidate.index, redis, now(), quarantined);
        lastError = new Error("PIXABAY_CREDENTIAL_REJECTED");
        continue;
      }
      if (response.status === 403) throw new Error("PIXABAY_ACCESS_FORBIDDEN");
      if (response.status === 429) throw new Error("PIXABAY_RATE_LIMITED");
      if (!response.ok) throw new Error("PIXABAY_UPSTREAM_ERROR");
      const data = await response.json();
      if (!Array.isArray(data.hits)) throw new Error("PIXABAY_INVALID_RESPONSE");
      await writeCache(env, cacheKey, data, memory, now(), redis);
      return data;
    }
    throw lastError || new Error("PIXABAY_NOT_CONFIGURED");
  }
  async function queryApi(type, parameters, signal) {
    const cacheKey = `galaxa:pixabay:cache:${digest(JSON.stringify([type, parameters]))}`;
    const cached = await readCache(env, cacheKey, memory, now(), redis);
    if (cached) return cached;
    if (inFlight.has(cacheKey)) return inFlight.get(cacheKey);
    const pending = (async () => {
      if (!hasSharedRedis(env)) return fetchApi(type, parameters, signal, cacheKey);
      const lockKey = `${cacheKey}:lock`;
      const owner = randomUUID();
      const locked = await redis(env, "SET", lockKey, owner, "NX", "EX", 30);
      if (locked !== "OK") {
        for (let attempt = 0; attempt < 100; attempt++) {
          await delay(100, signal);
          const result = await readCache(env, cacheKey, memory, now(), redis);
          if (result) return result;
        }
        throw new Error("PIXABAY_SEARCH_IN_PROGRESS");
      }
      try { return await fetchApi(type, parameters, signal, cacheKey); }
      finally {
        await redis(env, "EVAL",
          "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0",
          1, lockKey, owner);
      }
    })();
    inFlight.set(cacheKey, pending);
    try { return await pending; }
    finally { inFlight.delete(cacheKey); }
  }
  async function searchPixabay(q, { type = "all", page = 0, limit = 20, signal } = {}) {
    const types = type === "all" ? ["image", "video"] : [type];
    const results = await Promise.allSettled(types.map(async (kind) => {
      const size = Math.max(3, limit), offset = page * limit;
      const firstPage = Math.floor(offset / size), start = offset % size;
      const load = (n) => queryApi(kind, { q: q.slice(0, 100), page: String(n + 1), per_page: String(size) }, signal);
      const data = await load(firstPage);
      const hits = [...data.hits];
      if (start + limit > size) hits.push(...(await load(firstPage + 1)).hits);
      return hits.slice(start, start + limit).map((hit) => item(hit, kind)).filter(Boolean);
    }));
    if (results.every((result) => result.status === "rejected")) throw new Error("Pixabay unavailable");
    const items = results.flatMap((result) => result.status === "fulfilled" ? result.value : []);
    Object.defineProperty(items, "failures", { value: results.filter((result) => result.status === "rejected").length });
    return items;
  }
  async function getPixabayAsset(id, signal) {
    const match = /^pixabay:(image|video):(\d+)$/.exec(id);
    if (!match) return null;
    const data = await queryApi(match[1], { id: match[2] }, signal);
    return item(data.hits[0], match[1]);
  }
  return { searchPixabay, getPixabayAsset };
}

const defaultClient = createPixabayClient();
export const pixabayAvailable = () => {
  const env = process.env;
  return discoverPixabayKeys(env).length > 0 &&
    (!production(env) || hasSharedRedis(env));
};
export const searchPixabay = (...args) => defaultClient.searchPixabay(...args);
export const getPixabayAsset = (...args) => defaultClient.getPixabayAsset(...args);
