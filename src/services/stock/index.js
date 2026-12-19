import { searchWikimedia } from "./wikimedia.js";
import { searchArchive } from "./archive.js";
import { searchNASA } from "./nasa.js";
import { searchPolyHaven } from "./polyHaven.js";
import { getCached, setCached } from "./stockCache.js";
import { normalizeMedia, rankMedia } from "./normalizeMedia.js";

const providers = { wikimedia: searchWikimedia, archive: searchArchive, nasa: searchNASA, polyhaven: searchPolyHaven };

export async function searchStockProvider(providerId, query, options = {}) {
  const provider = providers[providerId];
  if (!provider) throw new Error("Unknown provider: " + providerId);
  if (options.signal?.aborted) throw options.signal.reason;
  const key = JSON.stringify([providerId, query, options.page ?? 0, options.limit ?? 40]);
  const cached = getCached(key);
  if (cached) return { items: cached, cached: true };

  const controller = new AbortController();
  const cancel = () => controller.abort(options.signal?.reason);
  options.signal?.addEventListener("abort", cancel, { once: true });
  const timer = setTimeout(() => controller.abort(new Error("Search timed out")), 12000);
  try {
    const results = await provider(query, { ...options, signal: controller.signal });
    const items = results.map(normalizeMedia).filter((item) => item.id && (item.downloadUrl || (item.assetFamily === "3d" && item.sourceUrl)));
    setCached(key, items);
    return { items, cached: false };
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", cancel);
  }
}

export function searchStockMedia(query, options = {}) {
  return Promise.allSettled(Object.keys(providers).map(async (provider) => ({
    provider, ...(await searchStockProvider(provider, query, options))
  })));
}

export const rankStockResults = rankMedia;
