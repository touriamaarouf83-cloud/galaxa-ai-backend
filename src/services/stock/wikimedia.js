const API = "https://commons.wikimedia.org/w/api.php";

export async function searchWikimedia(
  query,
  { page = 0, limit = 40, signal } = {}
) {
  const params = new URLSearchParams({
    action: "query",
    generator: "search",
    gsrsearch: query,
    gsrnamespace: "6",
    gsrlimit: String(Math.min(limit, 50)),
    gsroffset: String(page * limit),
    prop: "imageinfo",
    iiprop: "url|size|mime|extmetadata",
    iiurlwidth: "640",
    format: "json",
    origin: "*"
  });

  const response = await fetch(`${API}?${params}`, { signal });

  if (!response.ok) {
    throw new Error(`Wikimedia HTTP ${response.status}`);
  }

  const data = await response.json();
  const pages = Object.values(data.query?.pages || {});

  return pages
    .map((pageItem) => {
      const image = pageItem.imageinfo?.[0];

      if (!image) return null;

      const metadata = image.extmetadata || {};
      const license = metadata.LicenseShortName?.value || "";
      const licenseUrl = metadata.LicenseUrl?.value || "";

      const licenseText = `${license} ${licenseUrl}`.toLowerCase();

      const isAllowed =
        /cc0|public.?domain|creativecommons\.org\/publicdomain/.test(
          licenseText
        ) ||
        (
          /creativecommons\.org\/licenses\/by\//.test(licenseUrl) &&
          !/by-sa/i.test(licenseUrl)
        );

      if (!isAllowed) return null;

      const mime = image.mime || "";

      const type = mime.startsWith("video/")
        ? "video"
        : mime.startsWith("audio/")
          ? "audio"
          : "image";

      const title = (pageItem.title || "File").replace(/^File:/, "");

      const creator = (
        metadata.Artist?.value || "Unknown"
      ).replace(/<[^>]*>/g, " ");

      return {
        id: `commons:${pageItem.pageid}`,
        title,
        type,
        source: "Wikimedia Commons",
        creator,
        license: license || "Public Domain",
        licenseUrl,
        thumbnailUrl: image.thumburl || image.url,
        previewUrl: image.thumburl || image.url,
        downloadUrl: image.url,
        width: image.width,
        height: image.height,
        attributionText:
          `${title} — ${creator}. ${license}. ` +
          `${image.descriptionurl || ""}`,
        commercialUse: true,
        needsReview: false
      };
    })
    .filter(Boolean);
}

