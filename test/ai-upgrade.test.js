import test from "node:test";
import assert from "node:assert/strict";
import { discoverKeys } from "../server/ai/keyRegistry.js";
import { resolveModelProfile, validateModelRequest } from "../server/ai/modelCatalog.js";
import { AIQuota } from "../server/ai/quotaDurableObject.js";
import { geminiRequest } from "../server/ai/providers/gemini.js";
import { chatOptions } from "../server/ai/providers/groq.js";
import { handleAI } from "../server/ai/aiHandler.js";

function state() {
  const data = new Map();
  let queue = Promise.resolve();
  return { blockConcurrencyWhile: fn => { const next = queue.then(fn); queue = next.catch(() => {}); return next; }, storage: {
    get: async k => data.get(k), put: async (k,v) => data.set(k,v),
    delete: async k => data.delete(k), setAlarm: async () => {}, deleteAlarm: async () => {}
  }};
}
function binding() {
  const objects = new Map(), calls = [];
  return { calls, AI_QUOTA: { idFromName: x => x, get: id => {
    if (!objects.has(id)) objects.set(id, new AIQuota(state()));
    return { fetch: async (url, init) => {
      calls.push({ id, path: new URL(url).pathname });
      return objects.get(id).fetch(new Request(url, init));
    }};
  }}};
}
const env = () => ({ ...binding(), GALAXA_API_SECRET: "test", GROQ_API_KEY: "one", GROQ_API_KEY2: "two",
  GROQ_QUOTA_GROUP: "shared", ZAI_API_KEY: "z" });
const request = (body, id) => new Request("https://worker.test/api/ai/generate", {
  method: "POST", headers: { authorization: "Bearer test", ...(id ? { "x-request-id": id } : {}) }, body: JSON.stringify(body)
});
test("all numbered keys are discovered and independent accounts rotate atomically", async () => {
  const keys = discoverKeys({ GROQ_API_KEY: "a", GROQ_API_KEY2: "b", GROQ_API_KEY21: "c", GROQ_API_KEY01: "bad" }, "groq");
  assert.deepEqual(keys.map(k => k.index), [0,2,21]);
  assert.equal(new Set(keys.map(k => k.quotaGroup)).size, 3);
  const q = new AIQuota(state());
  const post = (op, body) => q.fetch(new Request("https://quota/" + op, { method: "POST", body: JSON.stringify(body) }));
  const reserve = () => post("reserve", { keys, reservationId: crypto.randomUUID(), reservedTokens: 10, dailyRequestLimit: 4 });
  assert.deepEqual(await Promise.all(Array.from({length: 4}, async () => (await (await reserve()).json()).keyIndex)), [0,2,21,0]);
  assert.equal((await reserve()).status, 429);
});
test("quarantine and cooldown apply across models in a shared group", async () => {
  const e = env();
  const { reserveKey, quarantineKey, reportCooldown, releaseReservation } = await import("../server/ai/quotaManager.js");
  const keys = discoverKeys(e,"groq");
  const first = await reserveKey(e,"groq",keys,"a");
  await quarantineKey(e,"groq",first.key,"a");
  await releaseReservation(e,"groq",first.key.quotaGroup,"a",first.reservationId);
  const second = await reserveKey(e,"groq",keys,"b");
  assert.notEqual(second.key.index, first.key.index);
  await reportCooldown(e,"groq",second.key.quotaGroup,"b",Date.now()+60000);
  await assert.rejects(reserveKey(e,"groq",keys,"a"), e => e.status === 429);
  assert.equal(new Set(e.calls.map(c => c.id)).size,1);
});
test("task profiles validate options and translate capabilities", () => {
  assert.equal(validateModelRequest({task:"youtube_script", modelTier:"quality",options:{temperature:.75,maxOutputTokens:6000,thinkingLevel:"medium",stream:true}}),true);
  for (const x of [{task:"unknown"},{options:{temperature:2}},{options:{maxOutputTokens:-1}},{options:{apiKey:"x"}},{modelTier:"unlimited"}])
    assert.equal(validateModelRequest(x),false);
  const g = resolveModelProfile("gemini",{task:"research",options:{responseFormat:"json"}},{});
  const p = geminiRequest({prompt:"x",profile:g}).generationConfig;
  assert.equal(p.responseMimeType,"application/json");
  assert.equal(p.thinkingConfig.thinkingLevel,"HIGH");
  assert.equal(p.temperature,undefined);
  const groq = resolveModelProfile("groq",{task:"youtube_script"},{});
  assert.equal(chatOptions({profile:groq},"groq").max_completion_tokens,6000);
  assert.equal(chatOptions({profile:groq},"groq").max_tokens,undefined);
  const z = resolveModelProfile("zai",{task:"deep_analysis"},{});
  assert.equal(z.temperature,1); assert.equal(z.topP,.95); assert.equal(z.thinkingLevel,"max");
  assert.equal(chatOptions({profile:z},"zai").reasoning_effort,"max");
  assert.throws(() => resolveModelProfile("groq",{model:"unapproved"},{}));
  assert.throws(() => resolveModelProfile("groq",{task:"json_extraction"},{GROQ_MODEL:"custom"}));
  assert.equal(resolveModelProfile("groq",{task:"youtube_titles"},{GROQ_MODEL_FAST:"custom"}).model,"custom");
});
test("network and server failures fall back, malformed requests do not rotate", async t => {
  const e = env(); let calls = [];
  t.mock.method(globalThis,"fetch",async (url, init) => {
    calls.push(String(url));
    if (String(url).includes("groq")) throw new Error("network");
    return Response.json({choices:[{message:{content:'{"ok":true}'}}],usage:{prompt_tokens:2,completion_tokens:3}});
  });
  const r = await handleAI(request({provider:"groq",task:"json_extraction",prompt:"extract"}),e);
  assert.equal(r.status,200); assert.equal((await r.json()).provider,"zai");
  assert.equal(calls.length,4);
  assert.ok(e.calls.some(c => c.path === "/usage"));
});
test("400 does not rotate and account restrictions do not quarantine", async t => {
  const e=env(); let calls=0;
  t.mock.method(globalThis,"fetch",async () => { calls++; return Response.json({error:"bad parameters"},{status:400}); });
  assert.equal((await handleAI(request({provider:"groq",prompt:"x"}),e)).status,502);
  assert.equal(calls,1);
  assert.equal(e.calls.filter(c=>c.path==="/quarantine").length,0);
});
test("request IDs reject duplicates and failed requests can retry", async t => {
  const e=env(); let calls=0;
  t.mock.method(globalThis,"fetch",async () => {
    calls++; return calls===1 ? Response.json({error:"bad"},{status:400}) : Response.json({choices:[{message:{content:"ok"}}]});
  });
  const body={provider:"groq",prompt:"x"};
  assert.equal((await handleAI(request(body,"stable-id"),e)).status,502);
  assert.equal((await handleAI(request(body,"stable-id"),e)).status,200);
  assert.equal((await handleAI(request(body,"stable-id"),e)).status,409);
  assert.equal(calls,2);
});
test("stream completion records usage and truncated streams abandon the request", async t => {
  const e=env(); let complete=false;
  t.mock.method(globalThis,"fetch",async () => new Response(
    'data: {"choices":[{"delta":{"content":"hello"}}]}\n\n' +
    (complete ? 'data: {"choices":[{"finish_reason":"stop"}],"usage":{"prompt_tokens":2,"completion_tokens":1}}\n\ndata: [DONE]\n\n' : ''),
    {headers:{"content-type":"text/event-stream"}}));
  const body={provider:"groq",prompt:"x",stream:true};
  const failed=await handleAI(request(body,"stream-id"),e);
  await assert.rejects(failed.text());
  assert.ok(e.calls.some(c=>c.path==="/abandon"));
  complete=true;
  const ok=await handleAI(request(body,"stream-id"),e);
  assert.match(await ok.text(),/hello/);
  assert.ok(e.calls.some(c=>c.path==="/usage"));
  assert.ok(e.calls.some(c=>c.path==="/complete"));
  assert.equal((await handleAI(request(body,"stream-id"),e)).status,409);
});
