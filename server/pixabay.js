import { createMediaCache } from "./mediaCache.js";
import { discoverEnvironmentKeys } from "./envKeys.js";
import { hasSharedRedis, redisCommand } from "./sharedRedis.js";

const API = "https://pixabay.com/api/";
const RATE_KEY = "galaxa:pixabay:rate:v1";
function production(env) { return env.NODE_ENV === "production" || env.VERCEL === "1"; }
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
  const cache = createMediaCache({ env, redis, now });
  const rate = { remaining: null, resetAt: 0, cooldownUntil: 0, inFlight: false };
  const quarantined = new Map();
  async function fetchApi(type, parameters, signal) {
    const keys = discoverPixabayKeys(env).slice(0, 1);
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
      return data;
    }
    throw lastError || new Error("PIXABAY_NOT_CONFIGURED");
  }
  async function queryApi(type, parameters, signal) {
    const identity = { provider: "pixabay", query: parameters.id || parameters.q,
      type: parameters.id ? "asset:" + type : type, page: Number(parameters.page || 1) - 1,
      limit: Number(parameters.per_page || 1) };
    const result = await cache.getOrLoad(identity, async () => {
      const data = await fetchApi(type, parameters, signal);
      const mapped = data.hits.map((hit) => item(hit, type));
      const complete = mapped.every((entry) => entry && entry.sourceUrl && entry.previewUrl);
      return { items: mapped.filter(Boolean), complete, partial: !complete };
    });
    return result;
  }
  async function searchPixabay(q, { type = "all", page = 0, limit = 20, signal } = {}) {
    const types = type === "all" ? ["image", "video"] : [type];
    const results = [];
    let allCached = true;
    let incomplete = 0;
    // The first request establishes the shared rate window before another is sent.
    for (const kind of types) {
      try {
        const size = Math.max(3, limit), offset = page * limit;
        const firstPage = Math.floor(offset / size), start = offset % size;
        const load = (n) => queryApi(kind, { q: q.slice(0, 100), page: String(n + 1), per_page: String(size) }, signal);
        const data = await load(firstPage);
        if (data.partial) incomplete++;
        allCached &&= Boolean(data.cached);
        const hits = [...data.items];
        if (start + limit > size) {
          const next = await load(firstPage + 1);
          if (next.partial) incomplete++;
          allCached &&= Boolean(next.cached);
          hits.push(...next.items);
        }
        results.push({ status: "fulfilled", value: hits.slice(start, start + limit) });
      } catch {
        results.push({ status: "rejected" });
      }
    }
    if (results.every((result) => result.status === "rejected")) throw new Error("Pixabay unavailable");
    const items = results.flatMap((result) => result.status === "fulfilled" ? result.value : []);
    Object.defineProperty(items, "failures", { value: incomplete + results.filter((result) => result.status === "rejected").length });
    Object.defineProperty(items, "cached", { value: allCached && results.every((result) => result.status === "fulfilled") });
    return items;
  }
  async function getPixabayAsset(id, signal) {
    const match = /^pixabay:(image|video):(\d+)$/.exec(id);
    if (!match) return null;
    const data = await queryApi(match[1], { id: match[2] }, signal);
    return data.items[0] || null;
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
