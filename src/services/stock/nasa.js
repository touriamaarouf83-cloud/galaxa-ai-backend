import { mapWithConcurrency } from "./mapWithConcurrency.js";
import { getJson } from "./providerUtils.js";
const API = "https://images-api.nasa.gov";
async function resolveItem(entry, signal) {
  const metadata = entry.data?.[0] || {};
  if (!entry.href) return null;
  const manifest = await getJson(entry.href, signal);
  const files = (Array.isArray(manifest) ? manifest : (manifest.collection?.items || []).map((item) => item.href))
    .filter((url) => typeof url === "string").map((url) => url.replace("http://images-assets.nasa.gov/", "https://images-assets.nasa.gov/"));
  const type = metadata.media_type === "video" ? "video" : metadata.media_type === "image" ? "image"
    : files.some((url) => /\.mp4(?:\?|$)/i.test(url)) ? "video"
    : files.some((url) => /\.(jpg|jpeg|png|webp)(?:\?|$)/i.test(url)) ? "image" : null;
  if (!type) return null;
  const file = files.find((url) => type === "video" ? /\.mp4(?:\?|$)/i.test(url) : /\.(jpg|jpeg|png|webp)(?:\?|$)/i.test(url));
  if (!file) return null;
  const thumbnail = entry.links?.find((link) => link.rel === "preview")?.href ||
    files.find((url) => /~(thum|smal|med)e?d?\./i.test(url)) || (type === "image" ? file : "");
  const title = metadata.title || metadata.nasa_id || "NASA media";
  const creator = metadata.photographer || metadata.center || "";
  const sourceUrl = metadata.nasa_id ? "https://images.nasa.gov/details/" + encodeURIComponent(metadata.nasa_id) : "";
  return {
    id: "nasa:" + (metadata.nasa_id || entry.href), title, type, source: "NASA", sourceUrl, creator,
    license: "NASA usage policy — review item credits",
    licenseUrl: "https://www.nasa.gov/nasa-brand-center/images-and-media/",
    thumbnailUrl: thumbnail, previewUrl: type === "video" ? file : thumbnail || file, downloadUrl: file,
    commercialUse: null, needsReview: true,
    attributionText: [title, creator, "Review NASA item-specific credits and restrictions", sourceUrl].filter(Boolean).join(" — ")
  };
}
export async function getNASAAsset(id, signal) {
  const nasaId = id.replace(/^nasa:/, "");
  const location = await getJson(API + "/metadata/" + encodeURIComponent(nasaId), signal);
  if (!location.location) return null;
  const metadata = await getJson(location.location, signal);
  return resolveItem({ data: [{ ...metadata, nasa_id: nasaId }], href: API + "/asset/" + encodeURIComponent(nasaId) }, signal);
}
export async function searchNASA(query, { page = 1, limit = 40, signal, type = "all" } = {}) {
  const params = new URLSearchParams({ q: query, page: String(page), page_size: String(Math.min(limit, 40)),
    media_type: ["image", "video"].includes(type) ? type : "image,video" });
  const data = await getJson(API + "/search?" + params, signal);
  if (!Array.isArray(data.collection?.items)) throw new Error("Invalid NASA search response");
  return mapWithConcurrency(data.collection.items, 4, (entry) => resolveItem(entry, signal));
}
