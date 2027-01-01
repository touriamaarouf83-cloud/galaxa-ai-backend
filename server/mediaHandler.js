import { MEDIA_TYPES, PROVIDERS, ProviderUnavailableError, mediaEngine, providerConfiguration } from "./mediaEngine.js";

function integer(value, fallback, min, max) {
  if (value == null) return fallback;
  if (!/^\d+$/.test(value)) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= min && n <= max ? n : null;
}
const error = (status, code, message) => ({ status, body: { error: { code, message } } });

export async function mediaResponse(method, requestUrl, { engine = mediaEngine, signal } = {}) {
  const url = new URL(requestUrl, "http://localhost");
  const path = url.pathname.replace(/\/$/, "");
  if (method !== "GET") return error(405, "method_not_allowed", "Use GET.");
  if (path === "/api/health" || path === "/api/media/health")
    return { status: 200, body: { data: { status: "ok", service: "galaxa-media" } } };
  if (path === "/api/media/providers")
    return { status: 200, body: { data: { providers: providerConfiguration() } } };
  if (path === "/api/media/asset") {
    const provider = url.searchParams.get("provider"), id = url.searchParams.get("id")?.trim();
    if (!PROVIDERS.includes(provider) || !id || id.length > 500)
      return error(400, "invalid_request", "A known provider and asset id are required.");
    try {
      const item = await engine.asset(provider, id, signal);
      return item ? { status: 200, body: { data: item } } : error(404, "not_found", "Asset not found.");
    } catch (cause) {
      if (cause instanceof ProviderUnavailableError) return error(503, "provider_unavailable", "Provider is not configured.");
      return error(502, "provider_error", "Asset metadata is unavailable.");
    }
  }
  let provider;
  let type = url.searchParams.get("type") || "all";
  if (path === "/api/media/images") type = "image";
  else if (path === "/api/media/videos") type = "video";
  else if (path === "/api/media/audio") type = url.searchParams.get("type") === "sfx" ? "sfx" : "audio";
  else if (path === "/api/media/3d") type = "3d";
  else if (path.startsWith("/api/media/providers/")) provider = path.slice("/api/media/providers/".length);
  else if (path !== "/api/media/search") return error(404, "not_found", "Endpoint not found.");
  const q = url.searchParams.get("q")?.trim();
  const page = integer(url.searchParams.get("page"), 0, 0, 100);
  const limit = integer(url.searchParams.get("limit"), 20, 1, 40);
  const kind = url.searchParams.get("kind") || undefined;
  const license = url.searchParams.get("license") || undefined;
  const cursor = url.searchParams.get("cursor")?.trim() || undefined;
  if (!q || q.length > 160 || page == null || limit == null || !MEDIA_TYPES.includes(type) ||
      (provider != null && !PROVIDERS.includes(provider)) ||
      (license && !["cc0", "by", "other"].includes(license)) ||
      (kind && (!["hdri", "texture", "material", "model", "scene"].includes(kind) || !["all", "3d"].includes(type))))
    return error(400, "invalid_request", "Check q, type, provider, page, limit and kind.");
  try {
    const data = await engine.search({ q, type, page, limit, provider, kind, license, cursor, signal });
    if (provider && data.providers[provider]?.status === "error")
      return error(502, "provider_error", "Media provider is unavailable.");
    if (provider && data.providers[provider]?.status === "unavailable")
      return error(503, "provider_unavailable", "Provider is not configured.");
    return { status: 200, body: { data } };
  } catch { return error(502, "search_error", "Media search is unavailable."); }
}
export async function handleMedia(req, res, { requestUrl = req.url } = {}) {
  const controller = new AbortController();
  const cancel = () => { if (!res.writableEnded) controller.abort(); };
  res.on("close", cancel);
  try {
    const result = await mediaResponse(req.method, requestUrl, { signal: controller.signal });
    if (res.destroyed) return;
    res.statusCode = result.status;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify(result.body));
  } finally { res.off("close", cancel); }
}
