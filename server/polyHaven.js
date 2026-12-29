const API = "https://api.polyhaven.com";
const headers = { "User-Agent": "GalaxaStudio/1.0 (https://github.com/touriamaarouf83-cloud/galaxa-ai-backend; creative media search)" };
let catalog;
let catalogExpires = 0;

async function getJson(url, signal) {
  const response = await fetch(url, { headers, signal });
  if (!response.ok) throw new Error("Poly Haven HTTP " + response.status);
  return response.json();
}

async function getCatalog(signal) {
  if (catalog && catalogExpires > Date.now()) return catalog;
  const response = await getJson(API + "/v2/assets", signal);
  if (!response.data || typeof response.data !== "object") throw new Error("Invalid Poly Haven catalog");
  catalog = response.data || {};
  catalogExpires = Date.now() + 3600000;
  return catalog;
}

export async function searchPolyHaven(query, page = 0, limit = 40, signal, kind) {
  const params = new URLSearchParams({ q: query.trim().slice(0, 100) });
  if (kind) params.set("t", { hdri: "hdris", texture: "textures", model: "models" }[kind]);
  const [response, assets] = await Promise.all([
    getJson(API + "/v2/search?" + params, signal), getCatalog(signal)
  ]);
  if (!Array.isArray(response.data?.results)) throw new Error("Invalid Poly Haven search response");
  const hits = response.data.results;
  return hits.filter(({ slug }) => !kind || ["hdri", "texture", "model"][assets[slug]?.type] === kind)
    .slice(page * limit, (page + 1) * limit).flatMap(({ slug }) => {
    const asset = assets[slug];
    if (!asset || !asset.thumbnail_url) return [];
    return [toItem(slug, asset)];
  });
}

function toItem(slug, asset) {
    const creator = Object.keys(asset.authors || {}).join(", ");
    const sourceUrl = "https://polyhaven.com/a/" + encodeURIComponent(slug);
    return {
      id: "polyhaven:" + slug, title: asset.name || slug, type: "3d", assetFamily: "3d",
      assetKind: ["hdri", "texture", "model"][asset.type] || null,
      source: "Poly Haven", creator, license: "CC0",
      licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
      thumbnailUrl: asset.thumbnail_url, previewUrl: asset.thumbnail_url, sourceUrl,
      attributionText: (asset.name || slug) + " — " + (creator || "Poly Haven") + ". CC0. " + sourceUrl,
      commercialUse: true, needsReview: false
    };
}

export async function getPolyHavenAsset(id, signal) {
  const slug = id.replace(/^polyhaven:/, "");
  const response = await getJson(API + "/v2/info/" + encodeURIComponent(slug), signal);
  return response.data?.thumbnail_url ? toItem(slug, response.data) : null;
}

export async function polyHavenResponse(method, requestUrl) {
  const url = new URL(requestUrl, "http://localhost");
  const query = (url.searchParams.get("q") || "").trim().slice(0, 100);
  const page = Math.max(0, Math.min(9, Number.parseInt(url.searchParams.get("page"), 10) || 0));
  const limit = Math.max(1, Math.min(40, Number.parseInt(url.searchParams.get("limit"), 10) || 40));
  if (method !== "GET" || !query) {
    return { status: 400, body: { error: "A search query is required" } };
  }
  try {
    const { mediaEngine } = await import("./mediaEngine.js");
    const result = await mediaEngine.search({ q: query, page, limit, type: "3d", provider: "polyhaven", signal: AbortSignal.timeout(10000) });
    if (result.providers.polyhaven.status !== "ok") throw new Error("Unavailable");
    return { status: 200, body: { items: result.items } };
  } catch {
    return { status: 502, body: { error: "Poly Haven search unavailable" } };
  }
}

export async function handlePolyHaven(req, res) {
  const result = await polyHavenResponse(req.method, req.url);
  res.statusCode = result.status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(result.body));
}
