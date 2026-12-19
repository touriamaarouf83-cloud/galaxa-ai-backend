import test from "node:test";
import assert from "node:assert/strict";
import { createMediaEngine, deduplicateMedia } from "../server/mediaEngine.js";
import { mediaResponse } from "../server/mediaHandler.js";
import { normalizeMedia, rankMedia } from "../src/services/stock/normalizeMedia.js";
import { ccLicense, durationSeconds } from "../src/services/stock/providerUtils.js";
import { searchArchive } from "../src/services/stock/archive.js";
import { searchWikimedia } from "../src/services/stock/wikimedia.js";

const asset = (id, extra = {}) => ({ id, type: "image", title: id, license: "CC0", needsReview: false,
  downloadUrl: "https://example.test/" + id, ...extra });

test("normalization rejects malformed records and ranks resolution before license", () => {
  assert.equal(normalizeMedia(null), null);
  assert.equal(normalizeMedia({ id: "x", type: "unknown" }), null);
  assert.equal(normalizeMedia(asset("x", { width: -1, duration: "bad" })).width, null);
  const high = normalizeMedia(asset("high", { width: 3840, height: 2160, license: "Unverified", needsReview: true }));
  const low = normalizeMedia(asset("low", { width: 640, height: 480 }));
  assert.equal(rankMedia([low, high])[0].id, "high");
  assert.equal(ccLicense("https://creativecommons.org/licenses/by-nc/4.0/").commercialUse, null);
  assert.equal(durationSeconds("01:12.5"), 72.5);
});

test("search isolates failures, preserves original queries, deduplicates and caches", async () => {
  let calls = 0;
  const engine = createMediaEngine({ providers: {
    wikimedia: { search: async () => { calls++; return [asset("a"), asset("b", { downloadUrl: "https://example.test/a" })]; } },
    nasa: { search: async () => { throw new Error("offline"); } },
    archive: { search: async () => [] }
  }, translate: async () => { throw new Error("unavailable"); } });
  const first = await engine.search({ q: "غابة" });
  assert.equal(first.query.original, "غابة");
  assert.equal(first.query.status, "failed");
  assert.equal(first.items.length, 1);
  assert.equal(first.providers.nasa.status, "error");
  assert.equal(first.providers.archive.status, "ok");
  const second = await engine.search({ q: "غابة" });
  assert.equal(second.providers.wikimedia.cached, true);
  assert.equal(calls, 1);
});

test("a provider that ignores cancellation still times out", async () => {
  const engine = createMediaEngine({ providers: { nasa: { search: () => new Promise(() => {}) } }, timeout: 15 });
  const result = await engine.search({ q: "moon" });
  assert.equal(result.providers.nasa.status, "error");
  assert.deepEqual(result.items, []);
});

test("API validates requests and returns consistent responses", async () => {
  assert.equal((await mediaResponse("GET", "/api/health")).body.data.status, "ok");
  assert.equal((await mediaResponse("POST", "/api/media/search")).status, 405);
  for (const path of ["/api/media/search", "/api/media/search?q=x&page=-1", "/api/media/search?q=x&limit=99",
    "/api/media/providers/nope?q=x", "/api/media/asset?provider=nasa", "/api/media/search?q=x&type=bad"])
    assert.equal((await mediaResponse("GET", path)).status, 400, path);
  assert.equal((await mediaResponse("GET", "/api/nope")).status, 404);
  const engine = { search: async () => ({ items: [], providers: { nasa: { status: "error" } } }), asset: async () => null };
  assert.equal((await mediaResponse("GET", "/api/media/providers/nasa?q=moon", { engine })).status, 502);
  assert.equal((await mediaResponse("GET", "/api/media/asset?provider=nasa&id=nasa:x", { engine })).status, 404);
  assert.equal((await mediaResponse("GET", "/api/media/search?q=x", { engine })).status, 200);
});

test("malformed upstream responses do not masquerade as empty search results", async (t) => {
  t.mock.method(globalThis, "fetch", async () => ({ ok: true, json: async () => ({ unexpected: true }) }));
  await assert.rejects(searchArchive("rain"), /Invalid Archive/);
  await assert.rejects(searchWikimedia("rain"), /Invalid Wikimedia/);
});

test("deduplication retains the higher-ranked version", () => {
  const result = deduplicateMedia([asset("low", { downloadUrl: "same" }), asset("high", { downloadUrl: "same", width: 3840, height: 2160 })]);
  assert.equal(result.length, 1);
  assert.equal(result[0].id, "high");
});
