import { rankMedia } from "./normalizeMedia.js";
export { deduplicateMedia } from "./normalizeMedia.js";

export async function searchStockProvider(providerId, query, options = {}) {
  const params = new URLSearchParams({ q: query, page: String(options.page ?? 0),
    limit: String(options.limit ?? 40), type: options.type || "all" });
  const baseUrl = (options.baseUrl || "/api/media").replace(/\/$/, "");
  const response = await (options.request || fetch)(baseUrl + "/providers/" + encodeURIComponent(providerId) + "?" + params,
    { signal: options.signal });
  if (!response.ok) throw new Error("Media search HTTP " + response.status);
  const payload = await response.json();
  if (!Array.isArray(payload.data?.items)) throw new Error("Invalid media response");
  return { items: payload.data.items, query: payload.data.query, providers: payload.data.providers };
}
export function searchStockMedia(query, options = {}) {
  return Promise.allSettled(["wikimedia", "archive", "nasa", "polyhaven", "pixabay", "freesound"].map(async (provider) => ({
    provider, ...(await searchStockProvider(provider, query, options))
  })));
}
export const rankStockResults = rankMedia;
