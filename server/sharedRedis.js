export function hasSharedRedis(env) {
  return Boolean(env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN);
}

export async function redisCommand(env, ...command) {
  if (!hasSharedRedis(env)) throw new Error("SHARED_REDIS_REQUIRED");
  const base = String(env.UPSTASH_REDIS_REST_URL).replace(/\/+$/, "");
  const response = await fetch(`${base}/pipeline`, {
    method: "POST",
    signal: AbortSignal.timeout(2000),
    headers: {
      authorization: `Bearer ${env.UPSTASH_REDIS_REST_TOKEN}`,
      "content-type": "application/json"
    },
    body: JSON.stringify([command])
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !Array.isArray(body) || body[0]?.error)
    throw new Error("SHARED_REDIS_UNAVAILABLE");
  return body[0]?.result;
}

export async function reserveFreesoundQuota(env, now = Date.now()) {
  if (hasSharedRedis(env)) {
    const cooldownKey = "galaxa:freesound:cooldown-until";
    const cooldown = Number(await redisCommand(env, "GET", cooldownKey) || 0);
    if (cooldown > now) return false;
    const minuteKey = "galaxa:freesound:requests:minute";
    const day = new Date(now).toISOString().slice(0, 10);
    const dayKey = `galaxa:freesound:requests:day:${day}`;
    const script = [
      "local minute = tonumber(redis.call('GET', KEYS[1]) or '0')",
      "local daily = tonumber(redis.call('GET', KEYS[2]) or '0')",
      "if minute >= 60 or daily >= 2000 then return 0 end",
      "redis.call('INCR', KEYS[1]); redis.call('EXPIRE', KEYS[1], 60)",
      "redis.call('INCR', KEYS[2]); redis.call('EXPIRE', KEYS[2], ARGV[1])",
      "return 1"
    ].join("\n");
    const secondsToUtcReset = Math.max(1, Math.ceil((Date.parse(`${day}T00:00:00.000Z`) + 86400000 - now) / 1000));
    return Number(await redisCommand(env, "EVAL", script, 2, minuteKey, dayKey, secondsToUtcReset)) === 1;
  }
  if (env.NODE_ENV === "production" || env.VERCEL === "1") throw new Error("SHARED_REDIS_REQUIRED");
  const minuteWindow = Math.floor(now / 60000);
  const dayWindow = new Date(now).toISOString().slice(0, 10);
  const entry = localFreesoundUsage;
  if (entry.cooldownUntil > now) return false;
  if (entry.minuteWindow !== minuteWindow) { entry.minuteWindow = minuteWindow; entry.minuteCount = 0; }
  if (entry.dayWindow !== dayWindow) { entry.dayWindow = dayWindow; entry.dayCount = 0; }
  if (entry.minuteCount >= 60 || entry.dayCount >= 2000) return false;
  entry.minuteCount++;
  entry.dayCount++;
  return true;
}

export async function setFreesoundCooldown(env, retryAt, now = Date.now()) {
  const until = Math.max(now + 1000, Number(retryAt) || now + 60000);
  if (hasSharedRedis(env)) {
    await redisCommand(env, "SET", "galaxa:freesound:cooldown-until", String(until),
      "EX", Math.max(1, Math.ceil((until - now) / 1000)));
  } else {
    localFreesoundUsage.cooldownUntil = until;
  }
}

const localFreesoundUsage = { minuteWindow: -1, minuteCount: 0, dayWindow: "", dayCount: 0, cooldownUntil: 0 };
