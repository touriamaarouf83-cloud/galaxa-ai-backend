import { writeFile } from "node:fs/promises";

const params = new URLSearchParams({
  action: "query",
  generator: "search",
  gsrsearch: "nature landscape ocean forest",
  gsrnamespace: "6",
  gsrlimit: "50",
  prop: "imageinfo",
  iiprop: "url|size|extmetadata",
  iiurlwidth: "640",
  format: "json"
});

const response = await fetch(
  "https://commons.wikimedia.org/w/api.php?" + params
);

if (!response.ok) {
  throw new Error(`Wikimedia HTTP ${response.status}`);
}

const data = await response.json();

const items = Object.values(data.query?.pages || {})
  .map((page) => {
    const image = page.imageinfo?.[0];

    if (!image) return null;

    const metadata = image.extmetadata || {};

    const license = metadata.LicenseShortName?.value || "";
    const licenseUrl = metadata.LicenseUrl?.value || "";

    const licenseText = `${license} ${licenseUrl}`.toLowerCase();

    const allowed =
      /cc0|public.?domain|creativecommons\.org\/publicdomain/.test(
        licenseText
      ) ||
      (
        /creativecommons\.org\/licenses\/by\//.test(licenseUrl) &&
        !/by-sa/i.test(licenseUrl)
      );

    if (
      !allowed ||
      !image.thumburl ||
      !image.url
    ) {
      return null;
    }

    const title = (page.title || "Image").replace(/^File:/, "");

    const creator = (
      metadata.Artist?.value || "Unknown"
    ).replace(/<[^>]*>/g, " ");

    return {
      id: `commons:${page.pageid}`,
      title,
      type: "image",
      source: "Wikimedia Commons",
      creator,
      license,
      licenseUrl,
      thumbnailUrl: image.thumburl,
      previewUrl: image.thumburl,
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
  .filter(Boolean)
  .slice(0, 50);

if (items.length < 50) {
  throw new Error(
    `Only ${items.length} eligible assets; catalog not updated.`
  );
}

const catalog = {
  version: 2,
  generatedAt: new Date().toISOString(),
  items
};

await writeFile(
  "src/data/stock-fallback.json",
  JSON.stringify(catalog, null, 2) + "\n"
);

console.log(`Generated ${items.length} fallback assets.`);
