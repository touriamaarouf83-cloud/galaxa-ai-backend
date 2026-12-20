import test from "node:test";
import assert from "node:assert/strict";
import { searchPixabay, getPixabayAsset } from "../server/pixabay.js";
import { searchFreesound, getFreesoundAsset } from "../server/freesound.js";
import { createMediaEngine, providerConfiguration } from "../server/mediaEngine.js";
import { mediaResponse } from "../server/mediaHandler.js";
import { createNovaService, normalizeNovaReply } from "../server/novaService.js";
import { rankMedia, deduplicateMedia } from "../src/services/stock/normalizeMedia.js";
import { STOCK_PRESETS } from "../src/services/stock/presets.js";

function environment(t, values) {
  for (const [name, value] of Object.entries(values)) {
    const previous = process.env[name];
    if (value == null) delete process.env[name]; else process.env[name] = value;
    t.after(() => { if (previous == null) delete process.env[name]; else process.env[name] = previous; });
  }
}
const json = (data) => ({ ok: true, json: async () => data });

test("optional providers report unavailable without interrupting public search", async (t) => {
  environment(t, { PIXABAY_API_KEY: null, FREESOUND_API_KEY: null });
  assert.equal(providerConfiguration().pixabay.status, "unavailable");
  assert.equal((await mediaResponse("GET", "/api/media/providers")).status, 200);
  assert.equal((await mediaResponse("GET", "/api/media/asset?provider=freesound&id=freesound:1")).status, 503);
  const engine = createMediaEngine({ providers: { nasa: { search: async () => [] },
    freesound: { available: () => false, search: async () => { throw new Error(); } } } });
  const result = await engine.search({ q: "rain" });
  assert.equal(result.providers.nasa.status, "ok");
  assert.equal(result.providers.freesound.status, "unavailable");
});

test("Pixabay maps previews, source attribution and small-page offsets", async (t) => {
  environment(t, { PIXABAY_API_KEY: "test-key" });
  t.mock.method(globalThis, "fetch", async (url) => {
    const params = new URL(url).searchParams;
    const page = Number(params.get("page") || 1);
    return json({ hits: Array.from({ length: 3 }, (_, i) => ({ id: (page - 1) * 3 + i + 1,
      pageURL: "https://example.test/source", user: "Artist", webformatURL: "https://example.test/preview" })) });
  });
  const items = await searchPixabay("forest", { type: "image", page: 2, limit: 2 });
  assert.deepEqual(items.map((item) => item.id), ["pixabay:image:5", "pixabay:image:6"]);
  assert.equal(items[0].downloadUrl, "");
  assert.equal(items[0].commercialUse, null);
  assert.equal((await getPixabayAsset("pixabay:image:1")).creator, "Artist");
});

test("Freesound keeps previews separate from original downloads and retains license", async (t) => {
  environment(t, { FREESOUND_API_KEY: "test-key" });
  const sound = { id: 12, name: "Rain", url: "https://freesound.org/s/12/", username: "Recorder",
    license: "https://creativecommons.org/licenses/by/4.0/", previews: { "preview-hq-mp3": "https://example.test/rain.mp3" } };
  t.mock.method(globalThis, "fetch", async (url) => json(String(url).includes("search/") ? { results: [sound] } : sound));
  const [item] = await searchFreesound("rain");
  assert.equal(item.license, "CC BY");
  assert.equal(item.downloadUrl, "");
  assert.match(item.attributionText, /Recorder/);
  assert.equal((await getFreesoundAsset("freesound:12")).id, item.id);
});

test("NOVA handles missing configuration, fallback and invalid model calls", async () => {
  assert.equal((await createNovaService({ env: {} })({ message: "split" })).status, "unavailable");
  let requests = 0;
  const ask = createNovaService({ env: { GROQ_API_KEY: "test", GOOGLE_AI_API_KEY: "test" }, request: async () => {
    if (++requests === 1) throw new Error("offline");
    return json({ candidates: [{ content: { parts: [{ text: '{"message":"OK","call":{"name":"aspect","value":"9:16"}}' }] } }] });
  } });
  const reply = await ask({ message: "portrait", context: {} });
  assert.equal(reply.provider, "google");
  assert.deepEqual(reply.call, { name: "aspect", value: "9:16" });
  assert.equal(normalizeNovaReply('{"call":{"name":"unknown"}}').call, null);
  assert.equal((await ask({ message: "" })).status, "invalid-request");
});

test("ranking respects review flags and shared dedup retains the best item", () => {
  const items = [{ id: "review", license: "CC0", needsReview: true, downloadUrl: "same" },
    { id: "verified", license: "CC BY", licenseUrl: "https://creativecommons.org/licenses/by/4.0/", needsReview: false, downloadUrl: "same" }];
  assert.equal(rankMedia(items)[0].id, "verified");
  assert.equal(deduplicateMedia(items).length, 1);
  assert.equal(STOCK_PRESETS.length, 6);
});

test("image, video and audio routes choose the corresponding media type", async () => {
  const engine = { search: async ({ type }) => ({ type }) };
  for (const [route, type] of [["images", "image"], ["videos", "video"], ["audio", "audio"], ["3d", "3d"]]) {
    const result = await mediaResponse("GET", `/api/media/${route}?q=test`, { engine });
    assert.equal(result.body.data.type, type);
  }
});
