import { rankMedia } from "./normalizeMedia.js";

export async function searchStockProvider(providerId, query, options = {}) {
  const params = new URLSearchParams({ q: query, page: String(options.page ?? 0),
    limit: String(options.limit ?? 40), type: options.type || "all" });
  if (options.kind) params.set("kind", options.kind);
  if (options.license) params.set("license", options.license);
  const configuredBase = import.meta.env?.VITE_MEDIA_API_BASE_URL;
  const localBase = import.meta.env?.DEV ? "/api/media" : "https://galaxa-ai-backend.vercel.app/api/media";
  const baseUrl = (options.baseUrl || configuredBase || localBase).replace(/\/$/, "");
  const response = await (options.request || fetch)(baseUrl + "/providers/" + encodeURIComponent(providerId) + "?" + params,
    { signal: options.signal });
  if (response.status === 503) return { items: [], providers: { [providerId]: { status: "skipped" } } };
  if (!response.ok) throw new Error("Media search HTTP " + response.status);
  const payload = await response.json();
  if (!Array.isArray(payload.data?.items)) throw new Error("Invalid media response");
  return { items: payload.data.items, query: payload.data.query, providers: payload.data.providers };
}
export function searchStockMedia(query, options = {}) {
  return Promise.allSettled(["wikimedia", "archive", "nasa", "polyhaven", "pixabay", "freesound",
    "pexels", "openverse", "ambientcg", "sketchfab", "smithsonian", "nasa3d"].map(async (provider) => ({
    provider, ...(await searchStockProvider(provider, query, options))
  })));
}
export const rankStockResults = rankMedia;
