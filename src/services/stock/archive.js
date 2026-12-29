import { mapWithConcurrency } from "./mapWithConcurrency.js";
import { ccLicense, durationSeconds, getJson } from "./providerUtils.js";

const extensions = { image: /\.(jpe?g|png|webp)$/i, video: /\.(mp4|webm|mov)$/i, audio: /\.(mp3|wav|ogg|flac)$/i };
function fileType(name) {
  return Object.keys(extensions).find((type) => extensions[type].test(name || "")) || null;
}
function available(file) {
  return file && file.private !== true && file.private !== "true" && fileType(file.name);
}
function toItem(document, file) {
  const type = fileType(file.name);
  const rights = ccLicense(file.licenseurl || document.licenseurl);
  const creator = Array.isArray(document.creator) ? document.creator.join(", ") : document.creator || "";
  const title = document.title || document.identifier;
  const sourceUrl = "https://archive.org/details/" + encodeURIComponent(document.identifier);
  const filename = file.name.split("/").map(encodeURIComponent).join("/");
  const url = "https://archive.org/download/" + encodeURIComponent(document.identifier) + "/" + filename;
  return {
    id: "archive:" + document.identifier + ":" + file.name, title, type, source: "Internet Archive", sourceUrl,
    creator, ...rights, ...(rights.license === "CC BY" && !creator ? { commercialUse: null, needsReview: true } : {}),
    thumbnailUrl: type === "image" ? url : "https://archive.org/services/img/" + encodeURIComponent(document.identifier),
    previewUrl: url, downloadUrl: url, width: Number(file.width) || null, height: Number(file.height) || null,
    duration: durationSeconds(file.length), format: file.format || null,
    attributionText: [title, creator, rights.license, sourceUrl].filter(Boolean).join(" — ")
  };
}
export async function getArchiveAsset(id, signal) {
  const raw = id.replace(/^archive:/, "");
  const separator = raw.indexOf(":");
  if (separator < 1) return null;
  const identifier = raw.slice(0, separator), filename = raw.slice(separator + 1);
  const data = await getJson("https://archive.org/metadata/" + encodeURIComponent(identifier), signal);
  const file = (Array.isArray(data.files) ? data.files : []).find((entry) => entry.name === filename && available(entry));
  return file && data.metadata ? toItem({ ...data.metadata, identifier }, file) : null;
}
export async function searchArchive(query, { page = 0, limit = 40, signal, type = "all" } = {}) {
  const rows = Math.min(limit, 12);
  const params = new URLSearchParams({
    q: "(" + query + ")" + (type === "audio" || type === "video" || type === "image" ? " AND mediatype:" + type : ""),
    rows: String(rows), page: String(page + 1), output: "json"
  });
  for (const field of ["identifier", "title", "creator", "licenseurl", "mediatype"]) params.append("fl[]", field);
  const data = await getJson("https://archive.org/advancedsearch.php?" + params, signal);
  if (!Array.isArray(data.response?.docs)) throw new Error("Invalid Archive search response");
  return mapWithConcurrency(data.response.docs, 4, async (document) => {
    if (!document.identifier) return null;
    const metadata = await getJson("https://archive.org/metadata/" + encodeURIComponent(document.identifier), signal);
    const file = (Array.isArray(metadata.files) ? metadata.files : []).find((entry) =>
      available(entry) && (type === "all" || fileType(entry.name) === type));
    return file ? toItem({ ...metadata.metadata, ...document }, file) : null;
  });
}
