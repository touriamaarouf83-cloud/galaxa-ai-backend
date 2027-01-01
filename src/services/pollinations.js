export const POLLINATIONS_CLASSIC_BASE = "https://image.pollinations.ai/prompt";
export const CROP_HEADROOM_PX = 48;

export function pollinationsUrl(prompt, { width = 1280, height = 720, seed, timeoutMs = 120000 } = {}) {
  if (typeof prompt !== "string" || !prompt.trim()) throw new Error("Prompt is required");
  if (![width, height].every((value) => Number.isInteger(value) && value >= 64 && value <= 2048))
    throw new Error("Invalid dimensions");
  if (Math.abs(width / height - 1) > 0.02 && Math.abs(width / height - 16 / 9) > 0.02 &&
      Math.abs(width / height - 9 / 16) > 0.02)
    throw new Error("Unsupported aspect ratio");
  const url = new URL(`${POLLINATIONS_CLASSIC_BASE}/${encodeURIComponent(prompt.trim())}`);
  url.searchParams.set("width", String(width));
  url.searchParams.set("height", String(height));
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
    const blob = await response.blob();
    if (!/^image\/(?:png|jpeg|webp|gif)$/.test(blob.type)) {
      throw new Error("pollinations_invalid_image");
    }
    if (typeof createImageBitmap === "function") {
      const bitmap = await createImageBitmap(blob);
      if (bitmap.width < 1 || bitmap.height < 1) {
        bitmap.close();
        throw new Error("pollinations_invalid_image");
      }
      bitmap.close();
    } else if (typeof Image !== "undefined") {
      const url = URL.createObjectURL(blob);
      await new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve();
        image.onerror = () => reject(new Error("pollinations_invalid_image"));
        image.src = url;
      }).finally(() => URL.revokeObjectURL(url));
    }
    return { blob, requestedWidth: request.requestedWidth, requestedHeight: request.requestedHeight };
  } finally {
    clearTimeout(timeout);
    if (options.signal) options.signal.removeEventListener("abort", externalSignal);
  }
}
