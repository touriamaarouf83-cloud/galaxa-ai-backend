import { ccLicense } from "../src/services/stock/providerUtils.js";
const API = "https://freesound.org/apiv2/";
export const freesoundAvailable = () => Boolean(process.env.FREESOUND_API_KEY);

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
  const key = process.env.FREESOUND_API_KEY;
  if (!key) throw new Error("Freesound unavailable");
  const response = await fetch(API + path, { signal, headers: { Authorization: "Token " + key } });
  if (!response.ok) throw new Error("Freesound unavailable");
  return response.json();
}
const fields = "id,name,url,username,license,previews,duration,type";
export async function searchFreesound(q, { page = 0, limit = 20, signal } = {}) {
  const params = new URLSearchParams({ query: q, page: String(page + 1), page_size: String(limit), fields });
  const data = await get("search/?" + params, signal);
  if (!Array.isArray(data.results)) throw new Error("Invalid Freesound response");
  return data.results.map(item).filter(Boolean);
}
export async function getFreesoundAsset(id, signal) {
  const match = /^freesound:(\d+)$/.exec(id);
  if (!match) return null;
  const params = new URLSearchParams({ fields });
  return item(await get("sounds/" + match[1] + "/?" + params, signal));
}
