import test from "node:test";
import assert from "node:assert/strict";
import { translateSearchQuery } from "../src/services/stock/translateQuery.js";
import { normalizeMedia, rankMedia } from "../src/services/stock/normalizeMedia.js";
import { searchNASA } from "../src/services/stock/nasa.js";
import { searchPolyHaven } from "../server/polyHaven.js";
import { licenseCategory } from "../src/services/stock/licenseCategory.js";
import { mapWithConcurrency } from "../src/services/stock/mapWithConcurrency.js";

test("license filters keep uncertain items separate", () => {
  assert.equal(licenseCategory({ license: "CC0" }), "cc0");
  assert.equal(licenseCategory({ licenseUrl: "https://creativecommons.org/licenses/by/4.0/" }), "by");
  assert.equal(licenseCategory({ licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/" }), "review");
  assert.equal(licenseCategory({ license: "CC0", needsReview: true }), "review");
});

test("one failed item does not discard other results", async () => {
  const items = await mapWithConcurrency([1, 2, 3], 2, async (value) => {
    if (value === 2) throw new Error("unavailable");
    return value;
  });
  assert.deepEqual(items, [1, 3]);
});

test("Arabic search preserves the original and maps phrases within mixed queries", async () => {
  const result = await translateSearchQuery("مؤثرات صوتية rain");
  assert.equal(result.original, "مؤثرات صوتية rain");
  assert.equal(result.query, "sound effects rain");
  assert.equal((await translateSearchQuery("غَابَة جميلة")).query, "forest جميلة");
  assert.equal((await translateSearchQuery("unknown words")).query, "unknown words");
});

test("3D family and unknown licensing remain explicit", () => {
  const asset = normalizeMedia({ id: "polyhaven:chair", type: "3d", assetFamily: "3d" });
  assert.equal(asset.type, "3d");
  assert.equal(asset.assetFamily, "3d");
  assert.equal(asset.license, "Unverified");
  assert.equal(asset.commercialUse, null);
  assert.equal(asset.needsReview, true);
});

test("ranking favors clear licenses and higher resolution", () => {
  const low = { id: "low", license: "Unverified" };
  const high = { id: "high", license: "CC0", width: 3840, height: 2160 };
  assert.equal(rankMedia([low, high])[0].id, "high");
});

test("NASA resolves collection manifests", async (t) => {
  t.mock.method(globalThis, "fetch", async (url) => ({
    ok: true,
    json: async () => String(url).includes("/search?")
      ? { collection: { items: [{ href: "https://example.test/manifest", data: [{ nasa_id: "123", title: "Moon", media_type: "image" }], links: [{ rel: "preview", href: "https://example.test/thumb.jpg" }] }] } }
      : { collection: { items: [{ href: "https://example.test/full.jpg" }] } }
  }));
  const items = await searchNASA("moon");
  assert.equal(items[0].downloadUrl, "https://example.test/full.jpg");
  assert.equal(items[0].needsReview, true);
});

test("Poly Haven results remain separate from timeline media", async (t) => {
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.match(options.headers["User-Agent"], /GalaxaStudio/);
    return { ok: true, json: async () => String(url).includes("/search?")
      ? { data: { results: [{ slug: "chair" }] } }
      : { data: { chair: { name: "Chair", authors: { Artist: "All" }, thumbnail_url: "https://example.test/chair.webp" } } } };
  });
  const items = await searchPolyHaven("chair");
  assert.equal(items[0].assetFamily, "3d");
  assert.equal(items[0].license, "CC0");
  assert.equal(items[0].id, "polyhaven:chair");
});
