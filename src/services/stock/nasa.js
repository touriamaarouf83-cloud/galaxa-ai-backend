async function getAssetFiles(manifestUrl, signal) {
  const response = await fetch(manifestUrl, { signal });

  if (!response.ok) {
    throw new Error(
      `NASA asset manifest HTTP ${response.status}`
    );
  }

  const data = await response.json();
  return Array.isArray(data) ? data : (data.collection?.items || []).map((item) => item.href).filter(Boolean);
}

export async function searchNASA(
  query,
  { page = 1, limit = 40, signal } = {}
) {
  const params = new URLSearchParams({
    q: query,
    page: String(page),
    page_size: String(Math.min(limit, 40)),
    media_type: "image,video"
  });

  const response = await fetch(
    `https://images-api.nasa.gov/search?${params}`,
    { signal }
  );

  if (!response.ok) {
    throw new Error(`NASA HTTP ${response.status}`);
  }

  const data = await response.json();
  const entries = data.collection?.items || [];

  return mapWithConcurrency(entries, 4, async (entry) => {
      const metadata = entry.data?.[0] || {};

      const thumbnail =
        entry.links?.find((link) => link.rel === "preview")?.href || "";

      const type =
        metadata.media_type === "video"
          ? "video"
          : "image";

      let fileUrl = "";

      try {
        const files = await getAssetFiles(entry.href, signal);

        if (type === "video") {
          fileUrl =
            files.find((url) => /\.mp4($|\?)/i.test(url)) || "";
        } else {
          fileUrl =
            files.find((url) => /\.(jpg|jpeg|png|webp)($|\?)/i.test(url)) ||
            "";
        }
      } catch {
        // Do not invent a media URL if the asset cannot be resolved.
      }

      const title = metadata.title || "NASA media";
      const creator =
        metadata.photographer || metadata.center || "NASA";

      return {
        id: `nasa:${metadata.nasa_id || entry.href}`,
        title,
        type,
        source: "NASA",
        creator,
        license: "NASA usage policy — review item credits",
        licenseUrl:
          "https://www.nasa.gov/nasa-brand-center/images-and-media/",
        thumbnailUrl: thumbnail,
        previewUrl: type === "video"
          ? fileUrl
          : fileUrl || thumbnail,
        downloadUrl: fileUrl,
        width: null,
        height: null,
        attributionText:
          `${title} — ${creator}. Review NASA item-specific ` +
          `credits and restrictions. ${entry.href}`,
        commercialUse: null,
        needsReview: true
      };
    }).then((items) =>
    items.filter((item) => item.thumbnailUrl && item.downloadUrl)
  );
}

import { mapWithConcurrency } from "./mapWithConcurrency.js";

