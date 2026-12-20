import test from "node:test";
import assert from "node:assert/strict";
import { searchWikimedia } from "../src/services/stock/wikimedia.js";
import { searchNASA } from "../src/services/stock/nasa.js";
import { searchArchive } from "../src/services/stock/archive.js";
import { searchPolyHaven } from "../server/polyHaven.js";
import { searchPixabay } from "../server/pixabay.js";
import { searchFreesound } from "../server/freesound.js";
import { createMediaEngine } from "../server/mediaEngine.js";

const json = (data) => ({ ok: true, json: async () => data });
function setKey(t, name) {
  const previous = process.env[name];
  process.env[name] = "fixture-key";
  t.after(() => { if (previous == null) delete process.env[name]; else process.env[name] = previous; });
}

test("Wikimedia maps file metadata", async (t) => {
  t.mock.method(globalThis, "fetch", async (_url, options) => {
    assert.match(options.headers["User-Agent"], /^GalaxaStudio\//);
    return json({ query: { pages: { 1: {
    pageid: 1, title: "File:Moon", imageinfo: [{ url: "https://example.test/moon.jpg", mime: "image/jpeg",
      descriptionurl: "https://example.test/source", extmetadata: { Artist: { value: "Artist" },
        LicenseUrl: { value: "https://creativecommons.org/publicdomain/zero/1.0/" } } }]
  } } } });
  });
  const [item] = await searchWikimedia("moon");
  assert.equal(item.license, "CC0");
  assert.equal(item.creator, "Artist");
});
test("NASA resolves image manifests", async (t) => {
  t.mock.method(globalThis, "fetch", async (url) => json(String(url).includes("/search?")
    ? { collection: { items: [{ href: "https://example.test/manifest", data: [{ nasa_id: "1", media_type: "image" }] }] } }
    : ["https://example.test/moon.jpg"]));
  const [item] = await searchNASA("moon");
  assert.equal(item.type, "image");
  assert.equal(item.needsReview, true);
});
test("Archive resolves audio files and metadata", async (t) => {
  t.mock.method(globalThis, "fetch", async (url) => json(String(url).includes("advancedsearch")
    ? { response: { docs: [{ identifier: "rain", title: "Rain" }] } }
    : { metadata: { creator: "Recorder" }, files: [{ name: "rain.wav", length: "12" }] }));
  const [item] = await searchArchive("rain", { type: "audio" });
  assert.equal(item.type, "audio");
  assert.equal(item.duration, 12);
});
test("Poly Haven identifies 3D asset kinds", async (t) => {
  t.mock.method(globalThis, "fetch", async (url) => json(String(url).includes("/search?")
    ? { data: { results: [{ slug: "wood" }] } }
    : { data: { wood: { name: "Wood", type: 1, thumbnail_url: "https://example.test/wood.jpg" } } }));
  const [item] = await searchPolyHaven("wood");
  assert.equal(item.assetKind, "texture");
  assert.equal(item.license, "CC0");
});
test("Pixabay maps video renditions", async (t) => {
  setKey(t, "PIXABAY_API_KEY");
  t.mock.method(globalThis, "fetch", async () => json({ hits: [{ id: 1, pageURL: "https://example.test/source",
    videos: { large: { url: "https://example.test/video.mp4", width: 1920, height: 1080 } } }] }));
  const [item] = await searchPixabay("moon", { type: "video" });
  assert.equal(item.type, "video");
  assert.equal(item.commercialUse, null);
});
test("Freesound maps previews without claiming an original download", async (t) => {
  setKey(t, "FREESOUND_API_KEY");
  t.mock.method(globalThis, "fetch", async () => json({ results: [{ id: 1, url: "https://freesound.org/s/1/",
    username: "Recorder", license: "https://creativecommons.org/licenses/by/4.0/",
    previews: { "preview-hq-mp3": "https://example.test/preview.mp3" } }] }));
  const [item] = await searchFreesound("rain");
  assert.equal(item.license, "CC BY");
  assert.equal(item.downloadUrl, "");
});
test("provider timeout and failure are isolated", async () => {
  const engine = createMediaEngine({ timeout: 15, providers: {
    nasa: { search: () => new Promise(() => {}) }, archive: { search: async () => [] }
  } });
  const result = await engine.search({ q: "moon" });
  assert.equal(result.providers.nasa.status, "error");
  assert.equal(result.providers.archive.status, "ok");
});
