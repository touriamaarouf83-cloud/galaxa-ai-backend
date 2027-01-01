import { writeFile, readFile } from "node:fs/promises";

const API = "https://commons.wikimedia.org/w/api.php";
const OUT = "src/data/stock-fallback.json";
const SEARCH = "nature landscape ocean forest";
const PAGE_SIZE = 50;
const TARGET = 50;
const MAX_PAGES = 6;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchPage(offset) {
  const params = new URLSearchParams({
    action: "query",
    generator: "search",
    gsrsearch: SEARCH,
    gsrnamespace: "6",
    gsrlimit: String(PAGE_SIZE),
    gsroffset: String(offset),
    prop: "imageinfo",
    iiprop: "url|size|extmetadata",
    iiurlwidth: "640",
    format: "json"
  });

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch(`${API}?${params}`, {
        headers: { "User-Agent": "galaxa-stock-fallback/2.1 (github actions)" }
      });

      if (response.status === 429 || response.status >= 500) {
        await sleep(1500 * attempt);
        continue;
      }

      if (!response.ok) throw new Error(`Wikimedia HTTP ${response.status}`);
      return await response.json();
    } catch (error) {
      if (attempt === 3) throw error;
      await sleep(1500 * attempt);
    }
  }

  return null;
}

function toItem(page) {
  const image = page.imageinfo?.[0];
  if (!image) return null;

  const metadata = image.extmetadata || {};
  const license = metadata.LicenseShortName?.value || "";
  const licenseUrl = metadata.LicenseUrl?.value || "";
  const licenseText = `${license} ${licenseUrl}`.toLowerCase();

  const allowed =
    /cc0|public.?domain|creativecommons\.org\/publicdomain/.test(licenseText) ||
    (/creativecommons\.org\/licenses\/by\//.test(licenseUrl) && !/by-sa/i.test(licenseUrl));

  if (!allowed || !image.thumburl || !image.url) return null;

  const title = (page.title || "Image").replace(/^File:/, "");
  const name = title.toLowerCase();
  if (/\.(pdf|svg|tif|tiff|eps|djvu)$/i.test(name) || !/\.(jpe?g|png|webp|gif)$/i.test(image.url)) return null;
  const creator = (metadata.Artist?.value || "Unknown").replace(/<[^>]*>/g, " ").trim();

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
    attributionText: `${title} — ${creator}. ${license}. ${image.descriptionurl || ""}`,
    commercialUse: true,
    needsReview: false
  };
}

async function readExisting() {
  try {
    return JSON.parse(await readFile(OUT, "utf8"));
  } catch {
    return null;
  }
}

const collected = new Map();
let pagesFetched = 0;

for (let index = 0; index < MAX_PAGES; index += 1) {
  const data = await fetchPage(index * PAGE_SIZE);
  pagesFetched += 1;

  if (!data) break;

  const pages = Object.values(data.query?.pages || {});
  if (!pages.length) break;

  for (const page of pages) {
    const item = toItem(page);
    if (item && !collected.has(item.id)) collected.set(item.id, item);
  }

  if (collected.size >= TARGET) break;

  await sleep(600);
}

const items = [...collected.values()].slice(0, TARGET);
const existing = await readExisting();
const existingCount = existing?.items?.length || 0;

if (items.length === 0) {
  console.log("No eligible assets returned. Keeping the existing catalog untouched.");
  process.exit(0);
}

if (existingCount > 0 && items.length < existingCount) {
  console.log(`New catalog (${items.length}) would shrink the existing one (${existingCount}). Keeping existing.`);
  process.exit(0);
}

if (items.length < TARGET) {
  console.warn(`Only ${items.length} eligible assets after ${pagesFetched} pages. Writing partial catalog.`);
}

const catalog = {
  version: 2,
  generatedAt: new Date().toISOString(),
  items,
  notice: items.length < TARGET ? `Partial catalog: ${items.length} eligible assets.` : "Full catalog."
};

await writeFile(OUT, JSON.stringify(catalog, null, 2) + "\n");
console.log(`Generated ${items.length} fallback assets from ${pagesFetched} pages.`);
