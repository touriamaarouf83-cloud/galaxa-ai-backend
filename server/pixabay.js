const API = "https://pixabay.com/api/";
const cache = new Map();
export const pixabayAvailable = () => Boolean(process.env.PIXABAY_API_KEY);

function item(hit, type) {
  if (!hit?.id || !hit.pageURL) return null;
  const video = hit.videos?.large?.url ? hit.videos.large : hit.videos?.medium;
  if (type === "video" && !video?.url) return null;
  const title = hit.tags || `Pixabay ${hit.id}`;
  return { id: `pixabay:${type}:${hit.id}`, title, type, source: "Pixabay", sourceUrl: hit.pageURL,
    creator: hit.user || "", license: "Pixabay Content License", licenseUrl: "https://pixabay.com/service/license-summary/",
    thumbnailUrl: type === "video" ? video.thumbnail : hit.previewURL || "",
    previewUrl: type === "video" ? video.url : hit.webformatURL || "",
    downloadUrl: type === "video" ? video.url : "",
    width: type === "video" ? video.width : hit.imageWidth, height: type === "video" ? video.height : hit.imageHeight,
    duration: type === "video" ? hit.duration : null, needsReview: true, commercialUse: null,
    attributionText: [title, hit.user, "Pixabay", hit.pageURL].filter(Boolean).join(" — ") };
}
async function queryApi(type, parameters, signal) {
  const key = process.env.PIXABAY_API_KEY;
  if (!key) throw new Error("Pixabay unavailable");
  const cacheKey = JSON.stringify([type, parameters]);
  const hit = cache.get(cacheKey);
  if (hit && hit.expires > Date.now()) return hit.data;
  const params = new URLSearchParams({ key, ...parameters });
  const response = await fetch(API + (type === "video" ? "videos/" : "") + "?" + params, { signal });
  if (!response.ok) throw new Error("Pixabay unavailable");
  const data = await response.json();
  if (!Array.isArray(data.hits)) throw new Error("Invalid Pixabay response");
  if (cache.size >= 256) cache.delete(cache.keys().next().value);
  cache.set(cacheKey, { data, expires: Date.now() + 86400000 });
  return data;
}
export async function searchPixabay(q, { type = "all", page = 0, limit = 20, signal } = {}) {
  const types = type === "all" ? ["image", "video"] : [type];
  const results = await Promise.allSettled(types.map(async (kind) => {
    const size = Math.max(3, limit), offset = page * limit;
    const firstPage = Math.floor(offset / size), start = offset % size;
    const load = (n) => queryApi(kind, { q: q.slice(0, 100), page: String(n + 1), per_page: String(size) }, signal);
    const data = await load(firstPage);
    const hits = [...data.hits];
    if (start + limit > size) hits.push(...(await load(firstPage + 1)).hits);
    return hits.slice(start, start + limit).map((hit) => item(hit, kind)).filter(Boolean);
  }));
  if (results.every((result) => result.status === "rejected")) throw new Error("Pixabay unavailable");
  const items = results.flatMap((result) => result.status === "fulfilled" ? result.value : []);
  Object.defineProperty(items, "failures", { value: results.filter((result) => result.status === "rejected").length });
  return items;
}
export async function getPixabayAsset(id, signal) {
  const match = /^pixabay:(image|video):(\d+)$/.exec(id);
  if (!match) return null;
  const data = await queryApi(match[1], { id: match[2] }, signal);
  return item(data.hits[0], match[1]);
}
