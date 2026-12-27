export async function fetchWithTimeout(url, init, timeoutMs = 45000) {
  const controller = new AbortController();
  const parent = init.signal;
  const abort = () => controller.abort(parent?.reason);
  if (parent?.aborted) abort();
  else parent?.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(() => controller.abort(new Error("upstream_timeout")), timeoutMs);
  try { return await fetch(url, { ...init, signal: controller.signal }); }
  finally {
    clearTimeout(timer);
    parent?.removeEventListener("abort", abort);
  }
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
