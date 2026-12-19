const API = "https://archive.org/advancedsearch.php";

function isAllowedLicense(url) {
  const value = (url || "").toLowerCase();

  if (/by-nc|by-nd|by-sa/.test(value)) {
    return false;
  }

  return (
    /publicdomain|licenses\/by\//.test(value) ||
    /zero/.test(value)
  );
}

async function getMetadata(identifier, signal) {
  const response = await fetch(
    `https://archive.org/metadata/${encodeURIComponent(identifier)}`,
    { signal }
  );

  if (!response.ok) {
    throw new Error(`Archive metadata HTTP ${response.status}`);
  }

  return response.json();
}

export async function searchArchive(
  query,
  { page = 0, limit = 40, signal } = {}
) {
  const params = new URLSearchParams({
    q:
      `(${query}) AND ` +
      `(licenseurl:*creativecommons.org* OR licenseurl:*publicdomain*) ` +
      `NOT licenseurl:*by-nc* ` +
      `NOT licenseurl:*by-nd* ` +
      `NOT licenseurl:*by-sa*`,
    rows: String(Math.min(limit, 12)),
    page: String(page + 1),
    output: "json"
  });

  for (const field of [
    "identifier",
    "title",
    "creator",
    "licenseurl",
    "mediatype"
  ]) {
    params.append("fl[]", field);
  }

  const response = await fetch(`${API}?${params}`, { signal });

  if (!response.ok) {
    throw new Error(`Archive HTTP ${response.status}`);
  }

  const data = await response.json();

  // Limit metadata requests to avoid overwhelming the browser.
  const documents = data.response?.docs || [];

  const results = await mapWithConcurrency(documents, 4, async (document) => {
      if (!isAllowedLicense(document.licenseurl)) {
        return null;
      }

      const metadata = await getMetadata(
        document.identifier,
        signal
      );

      const files = metadata.files || [];

      const file = files.find((item) =>
        !item.private && /\.(mp4|webm|mov|jpg|jpeg|png|webp|mp3|wav|ogg)$/i.test(
          item.name || ""
        )
      );

      if (!file) return null;

      const filename = file.name;

      const encodedFilename = filename
        .split("/")
        .map(encodeURIComponent)
        .join("/");

      const mediaUrl =
        `https://archive.org/download/` +
        `${encodeURIComponent(document.identifier)}/` +
        encodedFilename;

      const type = /\.(mp4|webm|mov)$/i.test(filename)
        ? "video"
        : /\.(mp3|wav|ogg)$/i.test(filename)
          ? "audio"
          : "image";

      const creator = Array.isArray(document.creator)
        ? document.creator.join(", ")
        : document.creator || "Unknown";

      const license = /publicdomain/i.test(document.licenseurl)
        ? "Public Domain"
        : /zero/i.test(document.licenseurl)
          ? "CC0"
          : "CC BY";

      const title = document.title || document.identifier;

      return {
        id: `archive:${document.identifier}:${filename}`,
        title,
        type,
        source: "Internet Archive",
        creator,
        license,
        licenseUrl: document.licenseurl,
        thumbnailUrl:
          `https://archive.org/services/img/` +
          encodeURIComponent(document.identifier),
        previewUrl: mediaUrl,
        downloadUrl: mediaUrl,
        width: Number(file.width) || null,
        height: Number(file.height) || null,
        attributionText:
          `${title} — ${creator}. ${license}. ` +
          `https://archive.org/details/${document.identifier}`,
        commercialUse: true,
        needsReview: false
      };
    });

  return results.filter(Boolean);
}

import { mapWithConcurrency } from "./mapWithConcurrency.js";

