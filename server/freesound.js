import { ccLicense } from "../src/services/stock/providerUtils.js";
import { discoverEnvironmentKeys } from "./envKeys.js";
import { hasSharedRedis, reserveFreesoundQuota, setFreesoundCooldown } from "./sharedRedis.js";
const API = "https://freesound.org/apiv2/";
const production = (env) => env.NODE_ENV === "production" || env.VERCEL === "1";

export function discoverFreesoundKey(env) {
  return discoverEnvironmentKeys(env, "FREESOUND_API_KEY", 0)[0] || null;
}
export function freesoundAvailable(env = process.env) {
  return Boolean(discoverFreesoundKey(env)) &&
    (!production(env) || (env.FREESOUND_COMMERCIAL_USE_APPROVED === "true" && hasSharedRedis(env)));
}

function item(sound) {
  if (!sound?.id || !sound.url) return null;
  const rights = ccLicense(sound.license);
  const creator = sound.username || "";
  return { id: `freesound:${sound.id}`, title: sound.name || `Sound ${sound.id}`, type: "audio", source: "Freesound",
    sourceUrl: sound.url, creator, ...rights,
    ...(creator ? {} : { commercialUse: null, needsReview: true }),
    thumbnailUrl: "", previewUrl: sound.previews?.["preview-hq-mp3"] || sound.previews?.["preview-lq-mp3"] || "",
    downloadUrl: "", duration: sound.duration, format: sound.type || null,
    attributionText: [sound.name, creator, "Freesound", rights.license, sound.url].filter(Boolean).join(" — ") };
}
async function get(path, signal) {
  const env = process.env;
  const key = discoverFreesoundKey(env);
  if (!key || (production(env) && !freesoundAvailable(env))) throw new Error("Freesound unavailable");
  if (!await reserveFreesoundQuota(env)) throw new Error("Freesound rate limit reached");
  const response = await fetch(API + path, { signal, headers: { Authorization: "Token " + env[key.name].trim() } });
  if (response.status === 429) {
    const retryAfter = response.headers.get("retry-after");
    const seconds = Number(retryAfter);
    const date = Date.parse(retryAfter || "");
    await setFreesoundCooldown(env, Number.isFinite(seconds) && seconds >= 0
      ? Date.now() + seconds * 1000
      : Number.isFinite(date) ? date : Date.now() + 60000);
    throw new Error("Freesound rate limit reached");
  }
  if (!response.ok) throw new Error("Freesound unavailable");
  return response.json();
}
const fields = "id,name,url,username,license,previews,duration,type";
export async function searchFreesound(q, { page = 0, limit = 20, signal } = {}) {
  const params = new URLSearchParams({ query: q, page: String(page + 1), page_size: String(limit), fields });
  const data = await get("search/?" + params, signal);
  if (!Array.isArray(data.results)) throw new Error("Invalid Freesound response");
  const mapped = data.results.map(item);
  const items = mapped.filter(Boolean);
  Object.defineProperty(items, "failures", { value: mapped.filter((entry) => !entry).length });
  return items;
}
export async function getFreesoundAsset(id, signal) {
  const match = /^freesound:(\d+)$/.exec(id);
  if (!match) return null;
  const params = new URLSearchParams({ fields });
  return item(await get("sounds/" + match[1] + "/?" + params, signal));
}
