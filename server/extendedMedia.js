import { hasSharedRedis, redisCommand } from "./sharedRedis.js";
import { createMediaCache } from "./mediaCache.js";
import { ccLicense } from "../src/services/stock/providerUtils.js";
import { mapWithConcurrency } from "../src/services/stock/mapWithConcurrency.js";

const cooldowns = new Map();
const indexCache = createMediaCache();
const safeUrl = value => {
  try { const u = new URL(value); return u.protocol === "https:" ? u.href : ""; } catch { return ""; }
};
async function json(provider, url, signal, headers = {}) {
  const env = process.env, key = "galaxa:media:cooldown:" + provider;
  let until = cooldowns.get(provider) || 0;
  if (hasSharedRedis(env)) {
    try { until = Math.max(until, Number(await redisCommand(env, "GET", key)) || 0); } catch {}
  }
  if (until > Date.now()) throw new Error("Provider cooling down");
  const response = await fetch(url, { signal, headers: { "User-Agent": "GalaxaStudio/1.0", ...headers } });
  if (response.status === 429 || response.status === 403 && response.headers?.get("x-ratelimit-remaining") === "0") {
    const retry = response.headers?.get("retry-after");
    const reset = Number(response.headers?.get("x-ratelimit-reset")) * 1000;
    const seconds = retry == null ? NaN : Number(retry);
    const date = retry ? Date.parse(retry) : NaN;
    until = Math.min(Date.now() + 86400000, Math.max(Date.now() + 1000,
      Number.isFinite(seconds) ? Date.now() + seconds * 1000 : Number.isFinite(date) ? date : reset || Date.now() + 60000));
    cooldowns.set(provider, until);
    if (hasSharedRedis(env)) {
      try { await redisCommand(env, "SET", key, String(until), "EX", Math.max(1, Math.ceil((until - Date.now()) / 1000))); } catch {}
    }
  }
  if (!response.ok) throw new Error("Media upstream unavailable");
  return response.json();
}
const endpoint = (base, params) => base + "?" + new URLSearchParams(params);
const partial = (mapped) => {
  const items = mapped.filter(Boolean);
  Object.defineProperty(items, "failures", { value: mapped.length - items.length });
  return items;
};
const credit = (title, creator, source, license) => [title, creator, source, license].filter(Boolean).join(" — ");
export const pexelsAvailable = () => Boolean(process.env.PEXELS_API_KEY?.trim());

export const civitaiAvailable = () => true;

function civitaiItem(row) {
  const id = row?.id;
  const meta = row?.meta && typeof row.meta === "object" ? row.meta : {};
  const sourceUrl = id ? `https://civitai.com/images/${encodeURIComponent(String(id))}` : "";
  const previewUrl = safeUrl(row?.url);
  if (!id || !previewUrl || row?.type !== "video") return null;
  const creator = row?.username || row?.user?.username || "";
  const model = meta?.model || meta?.checkpoint || "";
  return {
    id: `civitai:${id}`, title: meta?.prompt ? String(meta.prompt).slice(0, 160) : `Civitai video ${id}`,
    description: typeof meta?.prompt === "string" ? meta.prompt : "",
    type: "video", source: "Civitai", sourceUrl, creator,
    license: "Unverified", licenseUrl: "https://civitai.com/content/civitai-api",
    thumbnailUrl: safeUrl(row.thumbnailUrl || row.url),
    previewUrl, downloadUrl: "",
    width: positive(row.width), height: positive(row.height), duration: null,
    format: "mp4", commercialUse: null, needsReview: true,
    providerMetadata: { model, nsfw: row.nsfw, nsfwLevel: row.nsfwLevel },
    attributionText: credit(`Civitai video ${id}`, creator, sourceUrl, "Civitai rights unverified")
  };
}

export async function searchCivitai(q, { page = 0, limit = 20, cursor, signal } = {}) {
  const params = {
    type: "video",
    browsingLevel: "1",
    nsfw: "false",
    limit: String(Math.min(100, Math.max(1, limit))),
    sort: "Newest"
  };
  if (q?.trim()) params.query = q.trim();
  if (cursor) params.cursor = cursor;
  else if (page > 0) params.page = String(page + 1);
  const headers = { Accept: "application/json" };
  if (process.env.CIVITAI_API_KEY?.trim()) headers.Authorization = `Bearer ${process.env.CIVITAI_API_KEY.trim()}`;
  const data = await json("civitai", endpoint("https://civitai.com/api/v1/images", params), signal, headers);
  if (!Array.isArray(data.items)) throw new Error("Invalid Civitai response");
  const items = partial(data.items.filter((row) => String(row?.nsfwLevel || "").toLowerCase() !== "x").map(civitaiItem));
  if (data.metadata?.nextCursor) Object.defineProperty(items, "nextCursor", { value: data.metadata.nextCursor });
  return items;
}

export async function getCivitaiAsset(id, signal) {
  const match = /^civitai:(.+)$/.exec(id);
  if (!match) return null;
  const data = await json("civitai", `https://civitai.com/api/v1/images/${encodeURIComponent(match[1])}`, signal);
  return civitaiItem(data);
}
function pexelsItem(row, type) {
  if (!row?.id || !safeUrl(row.url)) return null;
  const video = row.video_files?.filter(f => f.file_type === "video/mp4" && safeUrl(f.link))
    .sort((a,b) => (b.width || 0) - (a.width || 0))[0];
  const creator = row.photographer || row.user?.name || "";
  const title = row.alt || row.name || ("Pexels " + type + " " + row.id);
  return { id: "pexels:" + type + ":" + row.id, title, description: row.alt || "",
    type, source: "Pexels", sourceUrl: safeUrl(row.url), creator,
    license: "Pexels License", licenseUrl: "https://www.pexels.com/license/",
    thumbnailUrl: safeUrl(type === "image" ? row.src?.medium : row.image),
    previewUrl: safeUrl(type === "image" ? row.src?.large : video?.link),
    downloadUrl: safeUrl(type === "image" ? row.src?.original : video?.link),
    width: type === "image" ? row.width : video?.width, height: type === "image" ? row.height : video?.height,
    duration: row.duration, format: type === "video" ? "mp4" : null,
    commercialUse: null, needsReview: true, attributionText: credit(title, creator, row.url, "Pexels License") };
}
async function pexelsGet(url, signal) {
  if (!pexelsAvailable()) throw new Error("Pexels unavailable");
  return json("pexels", url, signal, { Authorization: process.env.PEXELS_API_KEY.trim() });
}
export async function searchPexels(q, { type = "all", page = 0, limit = 20, signal } = {}) {
  const types = type === "all" ? ["image", "video"] : [type];
  const batches = await Promise.allSettled(types.map(async t => {
    const data = await pexelsGet(endpoint("https://api.pexels.com/v1/" + (t === "video" ? "videos/search" : "search"),
      { query: q, page: page + 1, per_page: limit }), signal);
    const rows = t === "video" ? data.videos : data.photos;
    if (!Array.isArray(rows)) throw new Error("Invalid Pexels response");
    return partial(rows.map(row => pexelsItem(row, t)));
  }));
  if (batches.every(b => b.status === "rejected")) throw new Error("Pexels unavailable");
  const items = batches.flatMap(b => b.status === "fulfilled" ? b.value : []);
  Object.defineProperty(items, "failures", { value: batches.reduce((n,b) => n + (b.status === "rejected" ? 1 : b.value.failures), 0) });
  return items;
}
export async function getPexelsAsset(id, signal) {
  const m = /^pexels:(image|video):([0-9]+)$/.exec(id);
  if (!m) return null;
  const data = await pexelsGet("https://api.pexels.com/v1/" + (m[1] === "image" ? "photos/" : "videos/videos/") + m[2], signal);
  return pexelsItem(data, m[1]);
}

function openverseItem(row, type) {
  if (!row?.id || !safeUrl(row.foreign_landing_url)) return null;
  const rights = ccLicense(row.license_url);
  const title = row.title || "Openverse " + type;
  const creator = row.creator || "";
  const review = rights.needsReview || !creator && rights.license === "CC BY";
  return { id: "openverse:" + type + ":" + row.id, title, type, source: "Openverse",
    sourceUrl: safeUrl(row.foreign_landing_url), creator, ...rights,
    license: rights.license === "Unverified" ? String(row.license || "Unverified") : rights.license,
    commercialUse: review ? null : rights.commercialUse, needsReview: Boolean(review),
    thumbnailUrl: safeUrl(row.thumbnail), previewUrl: safeUrl(row.url),
    downloadUrl: rights.commercialUse === true && !review ? safeUrl(row.url) : "",
    width: row.width, height: row.height, duration: row.duration ? Number(row.duration) / 1000 : null,
    format: row.filetype || null, attributionText: row.attribution || credit(title, creator, row.foreign_landing_url, rights.license) };
}
export async function searchOpenverse(q, { type = "all", page = 0, limit = 20, signal, license } = {}) {
  const types = type === "all" ? ["image", "audio"] : [type];
  const batches = await Promise.allSettled(types.map(async t => {
    const params = { q, page: page + 1, page_size: limit, mature: "false" };
    if (license === "cc0" || license === "by") params.license = license;
    const data = await json("openverse", endpoint("https://api.openverse.org/v1/" + t + "s/", params), signal);
    if (!Array.isArray(data.results)) throw new Error("Invalid Openverse response");
    return partial(data.results.map(row => openverseItem(row, t)));
  }));
  if (batches.every(b => b.status === "rejected")) throw new Error("Openverse unavailable");
  const items = batches.flatMap(b => b.status === "fulfilled" ? b.value : []);
  Object.defineProperty(items, "failures", { value: batches.reduce((n,b) => n + (b.status === "rejected" ? 1 : b.value.failures), 0) });
  return items;
}
export async function getOpenverseAsset(id, signal) {
  const m = /^openverse:(image|audio):([a-f0-9-]{36})$/.exec(id);
  if (!m) return null;
  return openverseItem(await json("openverse", "https://api.openverse.org/v1/" + m[1] + "s/" + m[2] + "/", signal), m[1]);
}

const ambientBase = "https://ambientcg.com/api/v3/assets";
function ambientItem(row) {
  const kinds = { material: "material", hdri: "hdri", "3d-model": "model", terrain: "scene" };
  const kind = kinds[row?.type];
  if (!row?.id || !kind || !safeUrl(row.url)) return null;
  const thumbnailUrl = safeUrl(row.thumbnails?.["512-WEBP"] || row.thumbnails?.["256-WEBP"]);
  const downloadUrl = safeUrl(row.downloads?.find(d => /^1K-JPG$/i.test(d.attributes))?.url || "");
  return { id: "ambientcg:" + row.id, title: row.title || row.id, description: row.shortDescription || "",
    type: "3d", assetKind: kind, source: "ambientCG", sourceUrl: safeUrl(row.url), creator: "ambientCG",
    license: "CC0", licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
    thumbnailUrl, previewUrl: thumbnailUrl, downloadUrl, format: downloadUrl ? "zip" : null,
    commercialUse: true, needsReview: false, attributionText: credit(row.title || row.id, "ambientCG", row.url, "CC0") };
}
export async function searchAmbient(q, { page = 0, limit = 20, kind, signal } = {}) {
  const types = { material: "material", texture: "material", hdri: "hdri", model: "3d-model", scene: "terrain" };
  const params = { q, limit, offset: page * limit, include: "type,title,url,thumbnails,downloads,shortDescription" };
  if (kind && types[kind]) params.type = types[kind];
  else params.type = "material,hdri,3d-model,terrain";
  const data = await json("ambientcg", endpoint(ambientBase, params), signal);
  if (!Array.isArray(data.assets)) throw new Error("Invalid ambientCG response");
  return partial(data.assets.map(ambientItem));
}
export async function getAmbientAsset(id, signal) {
  const m = /^ambientcg:([A-Za-z0-9]+)$/.exec(id);
  if (!m) return null;
  const data = await json("ambientcg", endpoint(ambientBase, { id: m[1], limit: 1,
    include: "type,title,url,thumbnails,downloads,shortDescription" }), signal);
  return ambientItem(data.assets?.[0]);
}

function sketchfabItem(row) {
  if (!row?.uid || !safeUrl(row.viewerUrl)) return null;
  const label = row.license?.label || "Unverified";
  const licenseUrl = safeUrl(row.license?.url || "");
  const rights = ccLicense(licenseUrl);
  const creator = row.user?.displayName || row.user?.username || "";
  const thumb = [...(row.thumbnails?.images || [])].sort((a,b) => b.width - a.width)[0]?.url;
  return { id: "sketchfab:" + row.uid, title: row.name || row.uid, description: row.description || "",
    type: "3d", assetKind: "model", source: "Sketchfab", sourceUrl: safeUrl(row.viewerUrl), creator,
    license: rights.license === "Unverified" ? label : rights.license, licenseUrl,
    commercialUse: rights.commercialUse, needsReview: rights.needsReview || !creator,
    thumbnailUrl: safeUrl(thumb), previewUrl: "", downloadUrl: "", authRequired: true,
    attributionText: credit(row.name, creator, row.viewerUrl, label) };
}
export async function searchSketchfab(q, { page = 0, limit = 20, signal } = {}) {
  const params = { type: "models", q, count: limit };
  if (page) params.cursor = String(page * limit);
  const data = await json("sketchfab", endpoint("https://api.sketchfab.com/v3/search", params), signal);
  if (!Array.isArray(data.results)) throw new Error("Invalid Sketchfab response");
  return partial(data.results.map(sketchfabItem));
}
export async function getSketchfabAsset(id, signal) {
  const m = /^sketchfab:([a-f0-9]{32})$/.exec(id);
  return m ? sketchfabItem(await json("sketchfab", "https://api.sketchfab.com/v3/models/" + m[1], signal)) : null;
}

function smithsonianItem(row) {
  const model = row?.url || row?.content?.model_url;
  const file = safeUrl(row?.content?.uri);
  if (!/^3d_package:[a-f0-9-]+$/i.test(model || "") || !file.startsWith("https://3d-api.si.edu/")) return null;
  const sourceUrl = "https://3d-api.si.edu/content/document/" + model + "/document.json";
  return { id: "smithsonian:" + model, title: row.title || model, type: "3d", assetKind: "model",
    source: "Smithsonian", sourceUrl, creator: "Smithsonian Institution", license: "CC0",
    licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/", commercialUse: true, needsReview: false,
    downloadUrl: file, format: "glb", attributionText: credit(row.title, "Smithsonian Institution", sourceUrl, "CC0") };
}
async function smithsonian(params, signal) {
  const data = await json("smithsonian", endpoint("https://3d-api.si.edu/api/v1.0/content/file/search",
    { ...params, file_type: "glb" }), signal);
  if (!Array.isArray(data.rows)) throw new Error("Invalid Smithsonian response");
  return data.rows;
}
export async function searchSmithsonian(q, { page = 0, limit = 20, signal } = {}) {
  return partial((await smithsonian({ q, start: page * limit, rows: limit }, signal)).map(smithsonianItem));
}
export async function getSmithsonianAsset(id, signal) {
  const m = /^smithsonian:(3d_package:[a-f0-9-]+)$/i.exec(id);
  return m ? smithsonianItem((await smithsonian({ model_url: m[1], rows: 1 }, signal))[0]) : null;
}

const nasaRepo = "https://api.github.com/repos/nasa/NASA-3D-Resources/contents/3D%20Models";
function nasaIndexItem(row) {
  if (row?.type !== "dir" || !safeUrl(row.html_url) || !row.name) return null;
  return { id: "nasa3d:" + row.name, title: row.name, type: "3d", assetKind: "model",
    source: "NASA 3D Resources", sourceUrl: safeUrl(row.html_url), creator: "NASA",
    license: "NASA usage policy — review credits", licenseUrl: "https://www.nasa.gov/nasa-brand-center/images-and-media/",
    commercialUse: null, needsReview: true, attributionText: credit(row.name, "NASA", row.html_url, "Review item credits") };
}
async function nasaIndex(signal) {
  const result = await indexCache.getOrLoad({ provider: "nasa3d", query: "repository-index", type: "index", page: 0, limit: 500 }, async () => {
    const data = await json("nasa3d", nasaRepo, signal);
    if (!Array.isArray(data)) throw new Error("Invalid NASA repository response");
    return { items: data.map(nasaIndexItem).filter(Boolean), complete: true, partial: false };
  });
  return result.items;
}
export async function searchNasa3d(q, { page = 0, limit = 20, signal } = {}) {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  return (await nasaIndex(signal)).filter(row => terms.every(t => row.title.toLowerCase().includes(t)))
    .slice(page * limit, (page + 1) * limit);
}
export async function getNasa3dAsset(id, signal) {
  const name = id.replace(/^nasa3d:/, "");
  const entry = (await nasaIndex(signal)).find(row => row.id === "nasa3d:" + name);
  if (!entry) return null;
  const files = await json("nasa3d", nasaRepo + "/" + encodeURIComponent(name), signal);
  if (!Array.isArray(files)) return null;
  const mesh = files.find(f => /\.(glb|gltf|stl|obj)$/i.test(f.name) && safeUrl(f.download_url));
  const image = files.find(f => /\.(png|jpe?g|webp)$/i.test(f.name) && safeUrl(f.download_url));
  return mesh ? { ...entry, downloadUrl: safeUrl(mesh.download_url), format: mesh.name.split(".").at(-1),
    thumbnailUrl: safeUrl(image?.download_url), previewUrl: safeUrl(image?.download_url) } : entry;
}
