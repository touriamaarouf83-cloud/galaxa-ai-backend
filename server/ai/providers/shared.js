export async function fetchWithTimeout(url, init, timeoutMs = 45000) {
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
  return fetch(url, { ...init, signal });
}

export function parseRetryAt(response, now = Date.now()) {
  const retryAfter = response.headers.get("retry-after");
  if (retryAfter) {
    const seconds = Number(retryAfter);
    const date = Date.parse(retryAfter);
    if (Number.isFinite(seconds) && seconds >= 0) return now + seconds * 1000;
    if (Number.isFinite(date)) return Math.max(now, date);
  }
  for (const name of ["x-ratelimit-reset", "x-ratelimit-reset-requests", "x-ratelimit-reset-tokens"]) {
    const raw = response.headers.get(name);
    if (!raw) continue;
    const duration = /^(\d+(?:\.\d+)?)(ms|s|m|h)?$/i.exec(raw.trim());
    if (duration) {
      const multiplier = { ms: 1, s: 1000, m: 60000, h: 3600000 }[(duration[2] || "s").toLowerCase()];
      return now + Number(duration[1]) * multiplier;
    }
    const timestamp = Date.parse(raw);
    if (Number.isFinite(timestamp)) return Math.max(now, timestamp);
  }
  return now + 60000;
}
