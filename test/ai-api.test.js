import test from "node:test";
import assert from "node:assert/strict";
import worker from "../server/worker.js";
import { handleAI } from "../server/ai/aiHandler.js";

function quotaBinding() {
  const disabled = new Map();
  const calls = [];
  return {
    calls,
    AI_QUOTA: {
      idFromName: (name) => name,
      get: () => ({
        fetch: async (url, init) => {
          const path = new URL(url).pathname.slice(1);
          const body = JSON.parse(init.body);
          calls.push({ path, body });
          if (path === "reserve") {
            const key = body.keys.find(({ index }) => !disabled.has(index));
            return key ? Response.json({ keyIndex: key.index }) : Response.json({ error: "credentials_unavailable" }, { status: 503 });
          }
          if (path === "quarantine") disabled.set(body.keyIndex, true);
          return Response.json({ ok: true });
        }
      })
    }
  };
}

function envWithQuota(extra = {}) {
  return {
    ...quotaBinding(),
    GALAXA_API_SECRET: "service-secret",
    ALLOWED_ORIGINS: "https://app.example.test",
    ...extra
  };
}

test("AI health and provider status expose no credential material", async () => {
  const env = envWithQuota({ GROQ_API_KEY: "do-not-expose" });
  const health = await worker.fetch(new Request("https://worker.test/api/ai/health"), env);
  assert.equal(health.status, 200);
  const providers = await worker.fetch(new Request("https://worker.test/api/ai/providers"), env);
  assert.equal(providers.status, 200);
  assert.equal(providers.headers.get("access-control-allow-origin"), null);
  assert.equal(JSON.stringify(await providers.json()).includes("do-not-expose"), false);
});

test("AI rejects unapproved origins, missing credentials, and missing quota bindings", async () => {
  const origin = await handleAI(new Request("https://worker.test/api/ai/health", {
    headers: { origin: "https://malicious.example" }
  }), envWithQuota());
  assert.equal(origin.status, 403);

  const unauthorized = await handleAI(new Request("https://worker.test/api/ai/generate", {
    method: "POST", body: JSON.stringify({ prompt: "hello" })
  }), envWithQuota());
  assert.equal(unauthorized.status, 401);

  const missingBinding = await handleAI(new Request("https://worker.test/api/ai/generate", {
    method: "POST",
    headers: { authorization: "Bearer service-secret" },
    body: JSON.stringify({ provider: "groq", prompt: "hello" })
  }), { GALAXA_API_SECRET: "service-secret", GROQ_API_KEY: "key", GROQ_MODEL: "model" });
  assert.equal(missingBinding.status, 503);
});

test("AI rejects invalid quota configuration without calling a provider", async (t) => {
  const env = envWithQuota({
    GALAXA_API_SECRET: "service-secret", GROQ_API_KEY: "key",
    GROQ_MODEL: "model", GROQ_DAILY_TOKEN_LIMIT: "not-a-number"
  });
  let upstreamCalls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    upstreamCalls++;
    return Response.json({});
  });
  const response = await handleAI(new Request("https://worker.test/api/ai/generate", {
    method: "POST",
    headers: { authorization: "Bearer service-secret" },
    body: JSON.stringify({ provider: "groq", prompt: "hello" })
  }), env);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error.code, "quota_configuration_invalid");
  assert.equal(upstreamCalls, 0);
});

test("AI generation normalizes provider output and applies CORS", async (t) => {
  const env = envWithQuota({ GROQ_API_KEY: "private-key", GROQ_MODEL: "test-model" });
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(String(url), "https://api.groq.com/openai/v1/chat/completions");
    assert.match(init.headers.authorization, /^Bearer private-key$/);
    return Response.json({ model: "real-model", choices: [{ message: { content: "hello" } }], usage: { prompt_tokens: 3 } });
  });
  const response = await handleAI(new Request("https://worker.test/api/ai/chat", {
    method: "POST",
    headers: {
      authorization: "Bearer service-secret",
      origin: "https://app.example.test",
      "content-type": "application/json"
    },
    body: JSON.stringify({ provider: "groq", model: "test-model", prompt: "say hello" })
  }), env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), "https://app.example.test");
  assert.deepEqual(await response.json(), {
    text: "hello", provider: "groq", model: "real-model", usage: { prompt_tokens: 3 }
  });
});

test("AI 429 response rotates to independent keys and reports shared cooldown", async (t) => {
  const env = envWithQuota({
    GROQ_API_KEY: "one", GROQ_API_KEY1: "two", GROQ_MODEL: "model",
    KILO_API_KEY: "another", KILO_MODEL: "other"
  });
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    return new Response("{}", { status: 429, headers: { "retry-after": "45" } });
  });
  const response = await handleAI(new Request("https://worker.test/api/ai/chat", {
    method: "POST",
    headers: { authorization: "Bearer service-secret" },
    body: JSON.stringify({ provider: "groq", prompt: "hello" })
  }), env);
  assert.equal(response.status, 429);
  assert.equal(calls, 2);
  assert.equal(env.calls.filter(({ path }) => path === "cooldown").length, 2);
});

test("AI quarantines invalid credentials but retries transient 5xx with bounded backoff", async (t) => {
  const env = envWithQuota({ GROQ_API_KEY: "first", GROQ_API_KEY1: "second", GROQ_MODEL: "model" });
  const authorizations = [];
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    authorizations.push(init.headers.authorization);
    if (authorizations.length === 1) return new Response("{}", { status: 401 });
    if (authorizations.length === 2) return new Response("{}", { status: 503 });
    return Response.json({ choices: [{ message: { content: "ok" } }] });
  });
  const response = await handleAI(new Request("https://worker.test/api/ai/generate", {
    method: "POST",
    headers: { authorization: "Bearer service-secret" },
    body: JSON.stringify({ provider: "groq", prompt: "hello" })
  }), env);
  assert.equal(response.status, 200);
  assert.deepEqual(authorizations, ["Bearer first", "Bearer second", "Bearer second"]);
  assert.equal(env.calls.filter(({ path }) => path === "quarantine").length, 1);
});

test("AI safely rejects provider access-denied responses and invalid input", async (t) => {
  const env = envWithQuota({ GROQ_API_KEY: "key", GROQ_MODEL: "model" });
  t.mock.method(globalThis, "fetch", async () => new Response("{}", { status: 403 }));
  const denied = await handleAI(new Request("https://worker.test/api/ai/chat", {
    method: "POST",
    headers: { authorization: "Bearer service-secret" },
    body: JSON.stringify({ provider: "groq", prompt: "hello" })
  }), env);
  assert.equal(denied.status, 502);
  const invalid = await handleAI(new Request("https://worker.test/api/ai/chat", {
    method: "POST",
    headers: { authorization: "Bearer service-secret" },
    body: JSON.stringify({ provider: "unknown", prompt: "hello" })
  }), env);
  assert.equal(invalid.status, 400);
});

test("AI stream is an SSE response and cancellation releases its reservation", async (t) => {
  const env = envWithQuota({ GROQ_API_KEY: "key", GROQ_MODEL: "model" });
  let released = 0;
  const originalGet = env.AI_QUOTA.get;
  env.AI_QUOTA.get = (...args) => {
    const stub = originalGet(...args);
    const originalFetch = stub.fetch;
    stub.fetch = async (url, init) => {
      if (new URL(url).pathname === "/release") released++;
      return originalFetch(url, init);
    };
    return stub;
  };
  t.mock.method(globalThis, "fetch", async () => new Response(new ReadableStream({
    start(controller) { controller.enqueue(new TextEncoder().encode("data: first\n\n")); },
    cancel() {}
  }), { headers: { "content-type": "text/event-stream" } }));
  const response = await handleAI(new Request("https://worker.test/api/ai/stream", {
    method: "POST",
    headers: { authorization: "Bearer service-secret", "content-type": "application/json" },
    body: JSON.stringify({ provider: "groq", prompt: "hello" })
  }), env);
  assert.match(response.headers.get("content-type"), /text\/event-stream/);
  const reader = response.body.getReader();
  await reader.read();
  await reader.cancel();
  assert.equal(released, 1);
});

test("Worker retains the existing media routes during the staged migration", async () => {
  const response = await worker.fetch(new Request("https://worker.test/api/media/providers"), {});
  assert.equal(response.status, 200);
  assert.ok((await response.json()).data.providers);
});

test("TTS returns real provider audio or a precise configuration error", async (t) => {
  const env = envWithQuota({
    ELEVENLABS_API_KEY: "secret",
    ELEVENLABS_VOICE_ID: "voice-123"
  });
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.match(String(url), /^https:\/\/api\.elevenlabs\.io\/v1\/text-to-speech\/voice-123/);
    assert.equal(init.headers["xi-api-key"], "secret");
    return new Response(new Uint8Array(64).fill(1), {
      status: 200,
      headers: { "content-type": "audio/mpeg" }
    });
  });
  const ok = await handleAI(new Request("https://worker.test/api/tts/synthesize", {
    method: "POST",
    headers: { authorization: "Bearer service-secret", "content-type": "application/json" },
    body: JSON.stringify({ text: "مرحبا", voice: "ar-SA-ZariyahNeural" })
  }), env);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("content-type"), "audio/mpeg");
  assert.equal((await ok.arrayBuffer()).byteLength, 64);

  const missing = await handleAI(new Request("https://worker.test/api/tts/synthesize", {
    method: "POST",
    headers: { authorization: "Bearer service-secret", "content-type": "application/json" },
    body: JSON.stringify({ text: "hello", voice: "en-US-AriaNeural" })
  }), envWithQuota());
  assert.equal(missing.status, 503);
  assert.equal((await missing.json()).error.code, "tts_provider_not_configured");
});
