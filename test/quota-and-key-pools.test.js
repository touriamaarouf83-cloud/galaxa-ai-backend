import test from "node:test";
import assert from "node:assert/strict";
import { discoverEnvironmentKeys } from "../server/envKeys.js";
import { discoverPixabayKeys, parsePixabayRateLimitHeaders, createPixabayClient } from "../server/pixabay.js";
import { discoverFreesoundKey, freesoundAvailable } from "../server/freesound.js";
import { discoverKeys } from "../server/ai/keyRegistry.js";
import { AIQuota } from "../server/ai/quotaDurableObject.js";

test("environment key discovery sorts numeric suffixes and never returns values", () => {
  const env = { PIXABAY_API_KEY: "base", PIXABAY_API_KEY2: "two", PIXABAY_API_KEY10: "ten",
    PIXABAY_API_KEY20: "twenty", PIXABAY_API_KEY3: " " };
  const keys = discoverPixabayKeys(env);
  assert.deepEqual(keys.map(({ name }) => name), [
    "PIXABAY_API_KEY", "PIXABAY_API_KEY2", "PIXABAY_API_KEY10", "PIXABAY_API_KEY20"
  ]);
  assert.equal(keys.some((key) => "value" in key), false);
  assert.deepEqual(discoverEnvironmentKeys({ K: "x", K1: "", K20: "z" }, "K", 20).map((key) => key.index), [0, 20]);
  const allPixabay = Object.fromEntries(Array.from({ length: 21 }, (_, index) =>
    [index === 0 ? "PIXABAY_API_KEY" : `PIXABAY_API_KEY${index}`, `fixture-${index}`]));
  assert.deepEqual(discoverPixabayKeys(allPixabay).map(({ index }) => index),
    Array.from({ length: 21 }, (_, index) => index));
});

test("Freesound uses only its authorized base key and requires production approval", () => {
  const env = { NODE_ENV: "production", FREESOUND_API_KEY: "approved-only",
    FREESOUND_API_KEY1: "must-not-use", FREESOUND_COMMERCIAL_USE_APPROVED: "false" };
  assert.equal(discoverFreesoundKey(env).name, "FREESOUND_API_KEY");
  assert.equal(freesoundAvailable(env), false);
  assert.equal(discoverFreesoundKey({ FREESOUND_API_KEY1: "suffix-only" }), null);
});

test("AI key discovery groups Gemini keys by known project and keeps unmapped keys independent", () => {
  const env = {
    GEMINI_API_KEY: "a", GEMINI_API_KEY1: "b", GEMINI_API_KEY2: "c",
    GEMINI_PROJECT_ID: "project-a", GEMINI_PROJECT_ID1: "project-a"
  };
  const keys = discoverKeys(env, "gemini");
  assert.equal(keys.length, 3);
  assert.equal(keys[0].quotaGroup, keys[1].quotaGroup);
  assert.notEqual(keys[1].quotaGroup, keys[2].quotaGroup);
  const fullyMapped = discoverKeys({
    GEMINI_API_KEY: "a", GEMINI_API_KEY1: "b",
    GEMINI_PROJECT_ID: "project-a", GEMINI_PROJECT_ID1: "project-b"
  }, "gemini");
  assert.notEqual(fullyMapped[0].quotaGroup, fullyMapped[1].quotaGroup);
  assert.deepEqual(discoverKeys({ GEMINI_API_KEY4: "x" }, "gemini").map((key) => key.index), [4]);
  assert.deepEqual(discoverKeys({ GROQ_API_KEY4: "x" }, "groq").map((key) => key.index), [4]);
  assert.deepEqual(discoverKeys({ KILO_API_KEY5: "x" }, "kilo").map((key) => key.index), [5]);
  assert.equal(discoverKeys(Object.fromEntries(Array.from({ length: 5 }, (_, index) =>
    [index ? `GEMINI_API_KEY${index}` : "GEMINI_API_KEY", "fixture"])), "gemini").length, 5);
  assert.equal(discoverKeys(Object.fromEntries(Array.from({ length: 5 }, (_, index) =>
    [index ? `GROQ_API_KEY${index}` : "GROQ_API_KEY", "fixture"])), "groq").length, 5);
  assert.equal(discoverKeys(Object.fromEntries(Array.from({ length: 6 }, (_, index) =>
    [index ? `KILO_API_KEY${index}` : "KILO_API_KEY", "fixture"])), "kilo").length, 6);
  assert.equal(discoverKeys({ GROQ_API_KEY: " ", KILO_API_KEY: "" }, "groq").length, 0);
});

test("Pixabay parses provider rate headers and honors Retry-After", () => {
  const now = 1_800_000_000_000;
  assert.deepEqual(parsePixabayRateLimitHeaders(new Headers({
    "X-RateLimit-Limit": "100", "X-RateLimit-Remaining": "4",
    "X-RateLimit-Reset": String((now + 60000) / 1000)
  }), now), { limit: 100, remaining: 4, resetAt: now + 60000 });
  assert.equal(parsePixabayRateLimitHeaders(new Headers({ "retry-after": "12" }), now).resetAt, now + 12000);
});

test("Pixabay cache is retained for at least 24 hours", async () => {
  let now = 1_800_000_000_000;
  let calls = 0;
  const client = createPixabayClient({
    env: { NODE_ENV: "test", PIXABAY_API_KEY: "fixture" },
    now: () => now,
    fetcher: async () => {
      calls++;
      return Response.json({ hits: [{ id: calls, pageURL: "https://example.test/source", tags: "forest",
        webformatURL: "https://example.test/forest.jpg" }] });
    }
  });
  await client.searchPixabay("forest", { type: "image" });
  now += 23 * 60 * 60 * 1000;
  await client.searchPixabay("forest", { type: "image" });
  assert.equal(calls, 1);
  now += 60 * 60 * 1000 + 1;
  await client.searchPixabay("forest", { type: "image" });
  assert.equal(calls, 2);
});

test("Pixabay 429 honors Retry-After without rotating to another key", async () => {
  let calls = 0;
  const client = createPixabayClient({
    env: { NODE_ENV: "test", PIXABAY_API_KEY: "one", PIXABAY_API_KEY1: "two" },
    fetcher: async () => {
      calls++;
      return new Response("{}", { status: 429, headers: { "retry-after": "30" } });
    }
  });
  await assert.rejects(client.searchPixabay("forest", { type: "image" }), /Pixabay unavailable/);
  assert.equal(calls, 1);
});

function fakeStorageState(initial = {}) {
  const data = new Map(Object.entries(initial));
  let queue = Promise.resolve();
  return {
    storage: {
      get: async (key) => data.get(key),
      put: async (key, value) => data.set(key, structuredClone(value))
    },
    blockConcurrencyWhile(callback) {
      const result = queue.then(callback);
      queue = result.catch(() => {});
      return result;
    }
  };
}

test("Durable Object quota reservations are atomic and reset at UTC day boundaries", async () => {
  const state = fakeStorageState();
  const quota = new AIQuota(state);
  const reserve = () => quota.fetch(new Request("https://quota/reserve", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      keys: [{ index: 0 }, { index: 1 }], reservationId: crypto.randomUUID(),
      dailyRequestLimit: 1, reservedTokens: 10, dailyTokenLimit: 10
    })
  }));
  const concurrent = await Promise.all([reserve(), reserve()]);
  assert.deepEqual(concurrent.map((response) => response.status).sort(), [200, 429]);
  const status = await quota.fetch(new Request("https://quota/status", {
    method: "POST", body: "{}"
  }));
  assert.equal((await status.json()).requests, 1);

  await state.storage.put("quota", { day: "2000-01-01", requests: 99, tokens: 99, reservations: {} });
  const reset = await quota.fetch(new Request("https://quota/status", { method: "POST", body: "{}" }));
  const data = await reset.json();
  assert.equal(data.requests, 0);
  assert.equal(data.tokens, 0);

  await state.storage.put("quota", {
    day: "2000-01-01", requests: 99, tokens: 99, reservations: {},
    cooldownUntil: Date.now() + 60000, disabledKeys: {}
  });
  const cooldown = await quota.fetch(new Request("https://quota/status", { method: "POST", body: "{}" }));
  assert.ok((await cooldown.json()).cooldownUntil > Date.now());
});
