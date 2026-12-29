import { ccLicense } from "./providerUtils.js";
const API = "https://commons.wikimedia.org/w/api.php";
async function getJson(url, signal) {
  const response = await fetch(url, {
    signal,
    headers: { "User-Agent": "GalaxaStudio/1.0 (https://github.com/touriamaarouf83-cloud/galaxa-ai-backend; media search)" }
  });
  if (!response.ok) throw new Error("Wikimedia HTTP " + response.status);
  return response.json();
}
function toItem(page) {
  const image = page?.imageinfo?.[0];
  if (!image?.url || !page.pageid) return null;
  const metadata = image.extmetadata || {};
  const rights = ccLicense(metadata.LicenseUrl?.value);
  const mime = image.mime || "";
  const type = mime.startsWith("video/") ? "video" : mime.startsWith("audio/") ? "audio" : mime.startsWith("image/") ? "image" : null;
  if (!type) return null;
  const title = (page.title || "File").replace(/^File:/, "");
  const creator = String(metadata.Artist?.value || "").replace(/<[^>]*>/g, " ").trim();
  const sourceUrl = image.descriptionurl || "";
  return {
    id: "commons:" + page.pageid, title, type, source: "Wikimedia Commons", sourceUrl, creator, ...rights,
    ...(rights.license === "CC BY" && !creator ? { commercialUse: null, needsReview: true } : {}),
    thumbnailUrl: image.thumburl || (type === "image" ? image.url : ""),
    previewUrl: type === "image" ? image.thumburl || image.url : image.url, downloadUrl: image.url,
    format: mime.split("/")[1] || null,
    width: image.width, height: image.height,
    attributionText: [title, creator, rights.license, sourceUrl].filter(Boolean).join(" — ")
  };
}
function params(extra) {
  return new URLSearchParams({ action: "query", prop: "imageinfo", iiprop: "url|size|mime|extmetadata",
    iiurlwidth: "640", format: "json", origin: "*", ...extra });
}
export async function getWikimediaAsset(id, signal) {
  const pageid = id.replace(/^commons:/, "");
  if (!/^\d+$/.test(pageid)) return null;
  const data = await getJson(API + "?" + params({ pageids: pageid }), signal);
  return toItem(data.query?.pages?.[pageid]);
}
function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(signal.reason); return; }
    const cancel = () => { clearTimeout(timer); reject(signal.reason); };
    const timer = setTimeout(() => { signal?.removeEventListener("abort", cancel); resolve(); }, ms);
    signal?.addEventListener("abort", cancel, { once: true });
  });
}
export async function searchWikimedia(query, { page = 0, limit = 40, signal, type = "all" } = {}) {
  const size = Math.min(limit, 50);
  const url = API + "?" + params({
    generator: "search", gsrsearch: query, gsrnamespace: "6", gsrlimit: String(size), gsroffset: String(page * size)
  });
  let data;
  for (let attempt = 0; attempt < 3; attempt++) {
    data = await getJson(url, signal);
    if (data.error?.code !== "cirrussearch-too-busy-error" || attempt === 2) break;
    await delay(1000 * (attempt + 1), signal);
  }
  if (data.error) throw new Error("Wikimedia search: " + (data.error.code || "upstream error"));
  if (!data.query?.pages && !Object.hasOwn(data, "batchcomplete"))
    throw new Error("Invalid Wikimedia search response");
  const mapped = Object.values(data.query?.pages || {}).map(toItem);
  const items = mapped.filter((item) => item && (type === "all" || item.type === type));
  Object.defineProperty(items, "failures", { value: mapped.filter((item) => !item).length });
  return items;
}
