import test from "node:test";
import assert from "node:assert/strict";
import { createMediaCache, mediaCacheKey, mediaCacheTtl, normalizeCacheQuery } from "../server/mediaCache.js";
import { createMediaEngine, PROVIDERS, providerConfiguration } from "../server/mediaEngine.js";
import { freesoundAvailable, discoverFreesoundKey } from "../server/freesound.js";
import { mediaResponse } from "../server/mediaHandler.js";

const identity = { provider: "nasa", query: "forest", type: "image", page: 0, limit: 20 };
const item = { id: "nasa:1", type: "image", title: "Forest", license: "Unverified", needsReview: true };
const value = () => ({ items: [item], complete: true, partial: false });
const env = { NODE_ENV: "production", UPSTASH_REDIS_REST_URL: "https://redis.test", UPSTASH_REDIS_REST_TOKEN: "fixture" };
function store() {
  const data = new Map(), calls = [];
  const redis = async (_env, command, ...args) => {
    calls.push([command, ...args]);
    if (command === "GET") return data.get(args[0]) ?? null;
    if (command === "SET") {
      if (args[2] === "NX" && data.has(args[0])) return null;
      data.set(args[0], args[1]); return "OK";
    }
    if (command === "EVAL") {
      const [, , key, owner] = args;
      if (data.get(key) === owner) { data.delete(key); return 1; }
      return 0;
    }
    throw Error("Unexpected command");
  };
  return { redis, data, calls };
}
const quiet = () => {};

test("identity normalizes Unicode and whitespace and separates every dimension", () => {
  assert.equal(normalizeCacheQuery("  Ｆorest   SKY "), "forest sky");
  const key = mediaCacheKey(identity);
  assert.equal(key, mediaCacheKey({ ...identity, query: " FOREST " }));
  assert.ok(!key.includes("forest"));
  for (const change of [{ provider: "archive" }, { query: "ocean" }, { type: "video" },
    { page: 1 }, { limit: 1 }, { kind: "texture" }, { version: "v3" }, { license: "cc0" }])
    assert.notEqual(key, mediaCacheKey({ ...identity, ...change }));
});

test("TTL bounds enforce Pixabay 24 hours even with a lower global setting", () => {
  assert.equal(mediaCacheTtl("pixabay", "1"), 86400);
  assert.equal(mediaCacheTtl("freesound"), 600);
  assert.equal(mediaCacheTtl("nasa", "10"), 10);
  assert.equal(mediaCacheTtl("polyhaven", "999999"), 3600);
});

test("shared hits and concurrent callers across instances coalesce", async () => {
  const db = store();
  const a = createMediaCache({ env, redis: db.redis, log: quiet });
  const b = createMediaCache({ env, redis: db.redis, log: quiet, sleep: () => new Promise(r => setTimeout(r, 5)) });
  let count = 0;
  const load = async () => { count++; await new Promise(r => setTimeout(r, 15)); return value(); };
  const results = await Promise.all([a.getOrLoad(identity, load), b.getOrLoad(identity, load), a.getOrLoad(identity, load)]);
  assert.equal(count, 1);
  assert.equal(results[1].cached, true);
  assert.equal((await b.getOrLoad(identity, load)).cached, true);
  assert.ok(db.calls.some(([cmd]) => cmd === "EVAL"));
  assert.ok(![...db.data.keys()].some(key => key.endsWith(":lock")));
});

test("partial, malformed and signed responses are never stored", async () => {
  const db = store(), cache = createMediaCache({ env, redis: db.redis, log: quiet });
  for (const response of [{ ...value(), complete: false, partial: true },
    { ...value(), items: [{}] },
    { ...value(), items: [{ ...item, previewUrl: "https://example.test/a?X-Amz-Signature=secret" }] }]) {
    await cache.getOrLoad(identity, async () => response);
    assert.equal(db.data.size, 0);
  }
  await assert.rejects(cache.getOrLoad(identity, async () => { throw Error("upstream"); }));
  assert.equal(db.data.size, 0);
});

test("Redis outages fail open for ordinary providers and closed for protected providers", async () => {
  const cache = createMediaCache({ env, redis: async () => { throw Error("offline"); }, log: quiet });
  assert.deepEqual((await cache.getOrLoad(identity, async () => value())).items, [item]);
  for (const provider of ["pixabay", "freesound"])
    await assert.rejects(cache.getOrLoad({ ...identity, provider }, async () => value()), /Redis/);
  const absent = createMediaCache({ env: { NODE_ENV: "production" }, log: quiet });
  await assert.rejects(absent.getOrLoad({ ...identity, provider: "pixabay" }, async () => value()), /Redis/);
});

test("corrupt entries are replaced and write failures do not break ordinary search", async () => {
  const db = store();
  db.data.set(mediaCacheKey(identity), "{invalid");
  const cache = createMediaCache({ env, redis: db.redis, log: quiet });
  assert.deepEqual((await cache.getOrLoad(identity, async () => value())).items, [item]);
  const broken = createMediaCache({ env, log: quiet, redis: async (_env, cmd, ...args) => {
    if (cmd === "SET" && args[2] !== "NX") throw Error("write failed");
    return db.redis(_env, cmd, ...args);
  } });
  assert.equal((await broken.getOrLoad({ ...identity, query: "other" }, async () => value())).items.length, 1);
});

test("lock waits are bounded and protected providers never bypass a held lock", async () => {
  let waits = 0, loads = 0;
  const redis = async (_env, command) => command === "GET" ? null : null;
  const cache = createMediaCache({ env, redis, log: quiet, waitMs: 200, sleep: async () => { waits++; } });
  const load = async () => { loads++; return value(); };
  await cache.getOrLoad(identity, load);
  assert.equal(waits, 2);
  assert.equal(loads, 1);
  await assert.rejects(cache.getOrLoad({ ...identity, provider: "pixabay" }, load));
  assert.equal(waits, 4);
  assert.equal(loads, 1);
});

test("lock release failure cannot discard a successful response", async () => {
  const db = store();
  const cache = createMediaCache({ env, log: quiet, redis: async (e, command, ...args) => {
    if (command === "EVAL") throw Error("release failed");
    return db.redis(e, command, ...args);
  } });
  assert.deepEqual((await cache.getOrLoad(identity, async () => value())).items, [item]);
  assert.equal((await cache.getOrLoad(identity, async () => { throw Error("unexpected"); })).cached, true);
});

test("all providers route through the engine and failures remain isolated", async () => {
  assert.deepEqual([...PROVIDERS].sort(), ["ambientcg", "archive", "civitai", "freesound", "nasa", "nasa3d", "openverse", "pexels", "pixabay", "polyhaven", "sketchfab", "smithsonian", "wikimedia"]);
  assert.deepEqual(Object.keys(providerConfiguration()).sort(), [...PROVIDERS].sort());
  const calls = [];
  const providers = Object.fromEntries(PROVIDERS.map(name => [name, { search: async () => {
    calls.push(name);
    if (name === "nasa") throw Error("secret upstream detail");
    return [{ ...item, id: name }];
  } }]));
  const engine = createMediaEngine({ providers, cache: createMediaCache({ env: {}, log: quiet }) });
  const response = await mediaResponse("GET", "/api/media/search?q=forest", { engine });
  assert.equal(response.status, 200);
  assert.equal(calls.length, PROVIDERS.length);
  assert.equal(response.body.data.providers.nasa.status, "error");
  assert.equal(response.body.data.items.length, PROVIDERS.length - 1);
  assert.ok(!JSON.stringify(response).includes("secret upstream detail"));
});

test("Freesound ignores suffixes and requires approval and Redis in production", () => {
  const base = { ...env, FREESOUND_API_KEY: "fixture", FREESOUND_API_KEY1: "ignored" };
  assert.equal(discoverFreesoundKey({ FREESOUND_API_KEY1: "ignored" }), null);
  assert.equal(freesoundAvailable(base), false);
  assert.equal(freesoundAvailable({ ...base, FREESOUND_COMMERCIAL_USE_APPROVED: "true" }), true);
  assert.equal(freesoundAvailable({ ...base, UPSTASH_REDIS_REST_TOKEN: "", FREESOUND_COMMERCIAL_USE_APPROVED: "true" }), false);
});
