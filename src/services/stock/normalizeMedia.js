import { licenseCategory } from "./licenseCategory.js";

function positive(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}
export function normalizeMedia(item) {
  if (!item || typeof item !== "object" || !item.id || !["image", "video", "audio", "3d"].includes(item.type)) return null;
  const width = positive(item.width), height = positive(item.height);
  return {
    id: String(item.id), title: String(item.title || "Untitled"), type: item.type,
    provider: item.provider || null, source: String(item.source || ""), sourceUrl: String(item.sourceUrl || ""),
    assetFamily: item.type === "3d" ? "3d" : "media", assetKind: item.assetKind || null,
    description: String(item.description || ""), authRequired: item.authRequired === true,
    creator: String(item.creator || ""), license: String(item.license || "Unverified"),
    licenseUrl: String(item.licenseUrl || ""), thumbnailUrl: String(item.thumbnailUrl || ""),
    previewUrl: String(item.previewUrl || ""), downloadUrl: String(item.downloadUrl || ""),
    width, height, duration: positive(item.duration), format: item.format || null,
    aspectRatio: width && height ? width / height : null, attributionText: String(item.attributionText || ""),
    providerMetadata: item.providerMetadata && typeof item.providerMetadata === "object" ? item.providerMetadata : {},
    commercialUse: typeof item.commercialUse === "boolean" ? item.commercialUse : null,
    needsReview: item.needsReview !== false || !item.license
  };
}
export function rankMedia(items) {
  const pixels = (item) => (item.width || 0) * (item.height || 0);
  const licenseRank = (item) => item.needsReview ? 0
    : ({ cc0: 3, pd: 3, by: 2, review: 0 })[licenseCategory(item)]
      || (item.licenseUrl && item.license !== "Unverified" ? 1 : 0);
  return [...items].sort((a, b) => {
    const tier = (item) => pixels(item) >= 8294400 ? 3 : pixels(item) >= 2073600 ? 2 : pixels(item) >= 921600 ? 1 : 0;
    return tier(b) - tier(a) || licenseRank(b) - licenseRank(a) || pixels(b) - pixels(a);
  });
}

export function deduplicateMedia(items) {
  const ids = new Set(), urls = new Set();
  return rankMedia(items).filter((item) => {
    const url = item.downloadUrl || item.sourceUrl;
    if (ids.has(item.id) || (url && urls.has(url))) return false;
    ids.add(item.id);
    if (url) urls.add(url);
    return true;
  });
}
