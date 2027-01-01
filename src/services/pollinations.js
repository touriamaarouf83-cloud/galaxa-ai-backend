export const POLLINATIONS_CLASSIC_BASE = "https://image.pollinations.ai/prompt";
export const CROP_HEADROOM_PX = 48;

export function pollinationsUrl(prompt, { width = 1280, height = 720, seed, timeoutMs = 120000 } = {}) {
  if (typeof prompt !== "string" || !prompt.trim()) throw new Error("Prompt is required");
  const dims = { "16:9": [1280, 720], "9:16": [720, 1280], "1:1": [1024, 1024] };
  if (!width || !height) throw new Error("Invalid dimensions");
  const url = new URL(`${POLLINATIONS_CLASSIC_BASE}/${encodeURIComponent(prompt.trim())}`);
  url.searchParams.set("width", String(width));
  url.searchParams.set("height", String(height));
  url.searchParams.set("nologo", "true");
  if (seed !== undefined) url.searchParams.set("seed", String(seed));
  return { url: url.toString(), requestedWidth: width, requestedHeight: height, cropHeadroomPx: CROP_HEADROOM_PX, timeoutMs };
}

export async function generatePollinations(prompt, options = {}) {
  if (typeof AbortController === "undefined") throw new Error("Cancellation is unavailable");
  const request = pollinationsUrl(prompt, options);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort("pollinations_timeout"), request.timeoutMs);
  let externalSignal;
  if (options.signal) {
    externalSignal = () => controller.abort(options.signal.reason);
    if (options.signal.aborted) externalSignal();
    else options.signal.addEventListener("abort", externalSignal, { once: true });
  }
  try {
    const response = await fetch(request.url, { signal: controller.signal, mode: "cors" });
    if (!response.ok) {
      const retry = response.headers.get("retry-after");
      const error = new Error(response.status === 429 ? "pollinations_rate_limit" : "pollinations_request_failed");
      error.status = response.status;
      if (retry) error.retryAfter = retry;
      throw error;
    }
    return { blob: await response.blob(), requestedWidth: request.requestedWidth, requestedHeight: request.requestedHeight };
  } finally {
    clearTimeout(timeout);
    if (options.signal) options.signal.removeEventListener("abort", externalSignal);
  }
}
