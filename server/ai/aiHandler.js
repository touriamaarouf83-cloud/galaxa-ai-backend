import { configuredProviderCounts } from "./keyRegistry.js";
import { getCachedAI, saveCachedAI } from "./aiCache.js";
import { allowedOrigin, authorized, requestId } from "./security.js";
import { PROVIDERS, providerStatus, routeAI } from "./providerRouter.js";
import { validateModelRequest } from "./modelCatalog.js";
import { requestOperation, completionStream } from "./requestIdempotency.js";
import { validateVisionInput, normalizeVisionResult } from "./vision.js";
import { validateTtsInput, TTS_VOICES } from "./tts.js";
import { fetchWithTimeout } from "./providers/shared.js";

const LIMIT = 256_000;
const jsonError = (code, status, headers = {}) => Response.json(
  { error: { code } },
  { status, headers: { "cache-control": "no-store", ...headers } }
);
const corsHeaders = (origin, id) => ({
  ...(origin ? { "access-control-allow-origin": origin, vary: "Origin" } : {}),
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type, authorization, x-request-id",
  "access-control-expose-headers": "x-request-id",
  "x-request-id": id
});

function validateInput(value, streamPath) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  if (!validateModelRequest(value)) return null;
  if (value.provider != null && !PROVIDERS.includes(value.provider)) return null;
  if (value.model != null && (typeof value.model !== "string" || !value.model.trim() || value.model.length > 160)) return null;
  if (value.model && !value.provider) return null;
  const hasPrompt = typeof value.prompt === "string" && value.prompt.trim().length > 0 && value.prompt.length <= 200_000;
  const messagesValid = Array.isArray(value.messages) && value.messages.length > 0 && value.messages.length <= 100 &&
    value.messages.every((message) => message && ["system", "user", "assistant"].includes(message.role) &&
      typeof message.content === "string" && message.content.length <= 200_000);
  if (!hasPrompt && !messagesValid) return null;
  if (value.temperature !== undefined && (!Number.isFinite(value.temperature) || value.temperature < 0 || value.temperature > 2)) return null;
  if (value.max_tokens !== undefined && (!Number.isInteger(value.max_tokens) || value.max_tokens < 1 || value.max_tokens > 8192)) return null;
  if (value.cache !== undefined && typeof value.cache !== "boolean") return null;
  if (value.cacheScope !== undefined && value.cacheScope !== "public") return null;
  if (value.stream !== undefined && typeof value.stream !== "boolean") return null;
  return { ...value, stream: streamPath || value.stream === true || value.options?.stream === true };
}

export async function handleAI(request, env) {
  const origin = allowedOrigin(request, env);
  const id = requestId(request);
  const headers = corsHeaders(origin || null, id);
  if (origin === false) return jsonError("origin_not_allowed", 403, { "x-request-id": id });
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  const url = new URL(request.url);
  if (url.pathname === "/api/ai/health" && request.method === "GET")
    return Response.json({ status: "ok", service: "galaxa-ai" }, { headers });
  if (url.pathname === "/api/ai/providers" && request.method === "GET")
    return Response.json({ providers: providerStatus(env), configuredKeys: configuredProviderCounts(env) }, { headers });
  const streamPath = url.pathname === "/api/ai/stream";
  if (url.pathname === "/api/tts/voices" && request.method === "GET")
    return Response.json({ data: { voices: TTS_VOICES } }, { headers });
  if (url.pathname === "/api/tts/synthesize" && request.method === "POST") {
    if (!authorized(request, env)) return jsonError("unauthorized", 401, { "x-request-id": id });
    let parsedTts;
    try { parsedTts = JSON.parse(await request.text()); } catch { parsedTts = null; }
    const tts = validateTtsInput(parsedTts);
    if (!tts) return jsonError("invalid_request", 400, { "x-request-id": id });
    if (!env.ELEVENLABS_API_KEY?.trim()) return jsonError("tts_provider_not_configured", 503, { "x-request-id": id });
    const voiceId = env.ELEVENLABS_VOICE_ID?.trim();
    if (!voiceId) return jsonError("tts_voice_not_configured", 503, { "x-request-id": id });
    try {
      const controller = new AbortController();
      const upstream = await fetchWithTimeout(
        `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`,
        {
          method: "POST",
          signal: controller.signal,
          headers: {
            "accept": "audio/mpeg",
            "content-type": "application/json",
            "xi-api-key": env.ELEVENLABS_API_KEY.trim()
          },
          body: JSON.stringify({
            text: tts.text,
            voice_settings: {
              stability: 0.5,
              similarity_boost: 0.75,
              style: 0,
              speed: Math.max(0.7, Math.min(1.2, 1 + tts.rate / 100)),
              use_speaker_boost: true
            }
          })
        },
        Number(env.TTS_TIMEOUT_MS || 45000)
      );
      if (!upstream.ok) {
        const status = upstream.status === 401 || upstream.status === 403 ? 502 :
          upstream.status === 429 ? 429 : upstream.status >= 500 ? 502 : 400;
        return jsonError(upstream.status === 429 ? "provider_rate_limited" : "tts_provider_failed", status, { "x-request-id": id });
      }
      const audio = await upstream.arrayBuffer();
      if (audio.byteLength < 32) return jsonError("tts_empty_response", 502, { "x-request-id": id });
      return new Response(audio, {
        status: 200,
        headers: { ...headers, "content-type": upstream.headers.get("content-type") || "audio/mpeg", "cache-control": "no-store" }
      });
    } catch (error) {
      if (error?.name === "AbortError" || error?.name === "TimeoutError")
        return jsonError("tts_provider_timeout", 504, { "x-request-id": id });
      return jsonError("tts_provider_failed", 502, { "x-request-id": id });
    }
  }
  if (url.pathname === "/api/vision/analyze" && request.method === "POST") {
    if (!authorized(request, env)) return jsonError("unauthorized", 401, { "x-request-id": id });
    let visionInput;
    try { visionInput = JSON.parse(await request.text()); } catch { visionInput = null; }
    const input = validateVisionInput(visionInput);
    if (!input) return jsonError("invalid_request", 400, { "x-request-id": id });
    const routed = await routeAI(input, env, request.signal);
    if (routed.error) return jsonError(routed.error, routed.status, { "x-request-id": id });
    let parsed;
    try { parsed = JSON.parse(routed.result.text); } catch { return jsonError("invalid_provider_json", 502, { "x-request-id": id }); }
    const normalized = normalizeVisionResult(parsed, routed.result.provider, routed.result.model);
    if (!normalized) return jsonError("empty_provider_response", 502, { "x-request-id": id });
    normalized.usage = routed.result.usage || {};
    return Response.json({ data: normalized }, { headers });
  }
  if (url.pathname === "/api/stt/transcribe" && request.method === "POST") {
    if (!authorized(request, env)) return jsonError("unauthorized", 401, { "x-request-id": id });
    return jsonError("stt_fallback_not_configured", 501, { "x-request-id": id });
  }
  if (!["/api/ai/generate", "/api/ai/chat", "/api/ai/stream"].includes(url.pathname) || request.method !== "POST")
    return jsonError("not_found", 404, { "x-request-id": id });
  if (!authorized(request, env)) return jsonError("unauthorized", 401, { "x-request-id": id });
  const length = Number(request.headers.get("content-length") || 0);
  if (length > LIMIT) return jsonError("payload_too_large", 413, { "x-request-id": id });
  let raw;
  try {
    raw = await request.arrayBuffer();
    if (raw.byteLength > LIMIT) return jsonError("payload_too_large", 413, { "x-request-id": id });
  } catch { return jsonError("invalid_request", 400, { "x-request-id": id }); }
  let parsed;
  try { parsed = JSON.parse(new TextDecoder().decode(raw)); }
  catch { return jsonError("invalid_request", 400, { "x-request-id": id }); }
  const input = validateInput(parsed, streamPath);
  if (!input) return jsonError("invalid_request", 400, { "x-request-id": id });

  const suppliedId = request.headers.get("x-request-id");
  const useLease = suppliedId === id;
  const owner = crypto.randomUUID();
  let claimed = false;
  const finish = async success => {
    if (claimed) {
      await requestOperation(env, id, success ? "complete" : "abandon", owner);
      claimed = false;
    }
  };
  let cache;
  try {
    if (useLease) {
      claimed = await requestOperation(env, id, "claim", owner);
      if (!claimed) return jsonError("duplicate_request", 409, { "x-request-id": id });
    }
    cache = await getCachedAI(env, input);
    if (cache?.value) {
      await finish(true);
      return Response.json(cache.value, { headers: { ...headers, "cache-control": "no-store", "x-ai-cache": "hit" } });
    }
    const routed = await routeAI(input, env, request.signal);
    if (routed.error) {
      await finish(false);
      return jsonError(routed.error, routed.status, { "x-request-id": id });
    }
    if (input.stream) {
      if (!routed.stream) {
        await finish(false);
        return jsonError("stream_unavailable", 502, { "x-request-id": id });
      }
      return new Response(claimed ? completionStream(routed.stream, finish) : routed.stream, { headers: {
        ...headers, "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache, no-transform", connection: "keep-alive",
        "x-ai-provider": routed.provider, "x-ai-model": routed.model
      } });
    }
    await saveCachedAI(env, cache, routed.result);
    await finish(true);
    return Response.json(routed.result, { headers: { ...headers, "cache-control": "no-store", "x-ai-cache": "miss" } });
  } catch (error) {
    await finish(false).catch(() => {});
    if (error?.message === "AI_QUOTA_BINDING_MISSING") return jsonError("quota_storage_unavailable", 503, { "x-request-id": id });
    return jsonError("service_unavailable", 503, { "x-request-id": id });
  }
}
