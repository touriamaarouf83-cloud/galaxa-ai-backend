import { searchWikimedia, getWikimediaAsset } from "../src/services/stock/wikimedia.js";
import { searchNASA, getNASAAsset } from "../src/services/stock/nasa.js";
import { searchArchive, getArchiveAsset } from "../src/services/stock/archive.js";
import { normalizeMedia, deduplicateMedia } from "../src/services/stock/normalizeMedia.js";
export { deduplicateMedia } from "../src/services/stock/normalizeMedia.js";
import { translateSearchQuery } from "../src/services/stock/translateQuery.js";
import { searchPolyHaven, getPolyHavenAsset } from "./polyHaven.js";
import { searchPixabay, getPixabayAsset, pixabayAvailable } from "./pixabay.js";
import { searchFreesound, getFreesoundAsset, freesoundAvailable } from "./freesound.js";
import { createMediaCache } from "./mediaCache.js";
import { searchPexels, getPexelsAsset, pexelsAvailable, searchOpenverse, getOpenverseAsset,
  searchAmbient, getAmbientAsset,   searchSketchfab, getSketchfabAsset, searchSmithsonian,
  getSmithsonianAsset, searchNasa3d, getNasa3dAsset,
  searchCivitai, getCivitaiAsset, civitaiAvailable } from "./extendedMedia.js";
import { licenseCategory } from "../src/services/stock/licenseCategory.js";
import { mapWithConcurrency } from "../src/services/stock/mapWithConcurrency.js";

const capabilities = {
  wikimedia: ["image", "video", "audio", "sfx"],
  nasa: ["image", "video"],
  archive: ["image", "video", "audio", "sfx"],
  polyhaven: ["3d"],
  pixabay: ["image", "video"],
  freesound: ["audio", "sfx"], pexels: ["image", "video"], openverse: ["image", "audio", "sfx"],
  ambientcg: ["3d"], sketchfab: ["3d"], smithsonian: ["3d"], nasa3d: ["3d"],
  civitai: ["video"]
};
const adapters = {
  wikimedia: { search: searchWikimedia, get: getWikimediaAsset },
  nasa: { search: (q, o) => searchNASA(q, { ...o, page: o.page + 1 }), get: getNASAAsset },
  archive: { search: searchArchive, get: getArchiveAsset },
  polyhaven: { search: (q, o) => searchPolyHaven(q, o.page, o.limit, o.signal, o.kind), get: getPolyHavenAsset },
  pixabay: { search: searchPixabay, get: getPixabayAsset, available: pixabayAvailable, sourceCached: true },
  freesound: { search: searchFreesound, get: getFreesoundAsset, available: freesoundAvailable },
  pexels: { search: searchPexels, get: getPexelsAsset, available: pexelsAvailable },
  openverse: { search: searchOpenverse, get: getOpenverseAsset },
  ambientcg: { search: searchAmbient, get: getAmbientAsset },
  sketchfab: { search: searchSketchfab, get: getSketchfabAsset },
  smithsonian: { search: searchSmithsonian, get: getSmithsonianAsset },
  nasa3d: { search: searchNasa3d, get: getNasa3dAsset },
  civitai: { search: searchCivitai, get: getCivitaiAsset, available: civitaiAvailable }
};
export const PROVIDERS = Object.keys(adapters);
export const MEDIA_TYPES = ["all", "image", "video", "audio", "sfx", "3d"];
export class ProviderUnavailableError extends Error {}
export function providerConfiguration() {
  return Object.fromEntries(PROVIDERS.map((name) => [name, {
    status: adapters[name].available && !adapters[name].available() ? "unavailable" : "configured",
    types: capabilities[name]
  }]));
}
function setting(value, fallback, min, max) {
  const number = Number(value);
  return Number.isInteger(number) && number >= min && number <= max ? number : fallback;
}

export function createMediaEngine({ providers = adapters, translate = translateSearchQuery,
  cache = createMediaCache(),
  timeout = setting(process.env.MEDIA_SEARCH_TIMEOUT_MS, 12000, 1000, 30000) } = {}) {
  async function runWithDeadline(fn, signal) {
    if (signal?.aborted) throw signal.reason || new Error("Search cancelled");
    const controller = new AbortController();
    const cancel = () => controller.abort(signal?.reason);
    if (signal?.aborted) cancel();
    else signal?.addEventListener("abort", cancel, { once: true });
    const timer = setTimeout(() => controller.abort(new Error("Search timeout")), timeout);
    let onAbort;
    const aborted = new Promise((_, reject) => {
      onAbort = () => reject(controller.signal.reason || new Error("Search cancelled"));
      if (controller.signal.aborted) onAbort();
      else controller.signal.addEventListener("abort", onAbort, { once: true });
    });
    try {
      return await Promise.race([fn(controller.signal), aborted]);
    } finally {
      clearTimeout(timer);
      controller.signal.removeEventListener("abort", onAbort);
      signal?.removeEventListener("abort", cancel);
    }
  }
  async function translateQuery(original, signal) {
    if (!/\p{Script=Arabic}/u.test(original)) return { original, translated: original, status: "not-needed" };
    try {
      const result = await runWithDeadline((deadline) => translate(original, { signal: deadline }), signal);
      const translated = typeof result === "string" ? result.trim() : result?.query?.trim();
      if (!translated || translated === original) return { original, translated: original, status: "untranslated" };
      return { original, translated, status: "mapped" };
    } catch {
      return { original, translated: original, status: "failed" };
    }
  }
  async function search({ q, type = "all", page = 0, limit = 20, provider, kind, license, cursor, signal }) {
    const query = await translateQuery(q, signal);
    const selected = provider ? [provider] : Object.keys(providers);
    const results = await mapWithConcurrency(selected, 4, async (name) => {
      if (type !== "all" && !capabilities[name]?.includes(type)) return { name, status: "skipped", items: [] };
      if (providers[name].available && !providers[name].available()) return { name, status: "unavailable", items: [] };
      const effectiveQuery = name === "wikimedia" ? query.original : query.translated;
      const term = type === "sfx" ? effectiveQuery + " sound effects" : effectiveQuery;
      const mediaType = type === "sfx" ? "audio" : type;
      try {
        const result = await runWithDeadline((deadline) => {
          const load = async () => {
          const raw = await providers[name].search(term, { type: mediaType, page, limit, kind, license, cursor, signal: deadline });
          if (!Array.isArray(raw)) throw new Error("Invalid provider response");
          const normalized = raw.map((item) => normalizeMedia(item && { ...item, provider: name }));
          const complete = !raw.failures && normalized.every(Boolean);
          const items = normalized.filter((item) => item && (mediaType === "all" || item.type === mediaType) &&
            (!kind || item.assetKind === kind || kind === "texture" && item.assetKind === "material") &&
            (!license || (license === "other" ? !["cc0", "by"].includes(licenseCategory(item)) : licenseCategory(item) === license)));
          return { items, complete, partial: Boolean(raw.failures),
            ...(raw.nextCursor ? { nextCursor: raw.nextCursor } : {}),
            ...(raw.cached ? { cached: true } : {}) };
          };
          // Pixabay caches each actual upstream request, including split image/video pages.
          return providers[name].sourceCached ? load() : cache.getOrLoad({ provider: name, query: term,
            type: mediaType, page, limit, kind, license, cursor }, load);
        }, signal);
        return { name, status: result.partial ? "partial" : "ok", items: result.items,
          ...(result.cached ? { cached: true } : {}),
          ...(result.nextCursor ? { nextCursor: result.nextCursor } : {}) };
      } catch {
        return { name, status: "error", items: [] };
      }
    });
    return {
      query, items: deduplicateMedia(results.flatMap((result) => result.items)),
      providers: Object.fromEntries(results.map(({ name, status, items, cached, nextCursor }) =>
        [name, { status, count: items.length, ...(cached ? { cached: true } : {}),
          ...(nextCursor ? { nextCursor } : {}) }])),
      pagination: { page, limit,
        ...(provider && results[0]?.nextCursor ? { nextCursor: results[0].nextCursor } : {}) }
    };
  }
  async function asset(provider, id, signal) {
    if (providers[provider].available && !providers[provider].available()) throw new ProviderUnavailableError();
    const raw = await runWithDeadline((deadline) => providers[provider].get(id, deadline), signal);
    return normalizeMedia(raw && { ...raw, provider });
  }
  return { search, asset };
}
export const mediaEngine = createMediaEngine();
