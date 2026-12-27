import { discoverKeys } from "./keyRegistry.js";
import { reserveKey, releaseReservation, reportCooldown, reportUsage, quarantineKey } from "./quotaManager.js";
import { normalizeResponse } from "./normalizeResponse.js";
import { callGemini } from "./providers/gemini.js";
import { callGroq } from "./providers/groq.js";
import { callKilo } from "./providers/kilo.js";
import { parseRetryAt } from "./providers/shared.js";

const PROVIDERS = ["gemini", "groq", "kilo"];
const adapters = { gemini: callGemini, groq: callGroq, kilo: callKilo };
const wait = (ms, signal) => new Promise((resolve, reject) => {
  const finish = () => {
    signal?.removeEventListener("abort", abort);
    resolve();
  };
  const timer = setTimeout(finish, ms);
  const abort = () => {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
    reject(signal.reason || new Error("request_cancelled"));
  };
  if (!signal) return;
  if (signal?.aborted) abort();
  else signal?.addEventListener("abort", abort, { once: true });
});

function trackStream(stream, env, provider, key, model, reservationId) {
  if (!stream) return null;
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  let usage = null;
  let finalized = false;
  let reading = false;
  let cancelled = false;
  const consume = (text) => {
    pending += text;
    const lines = pending.split(/\r?\n/);
    pending = lines.pop() || "";
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      try {
        const event = JSON.parse(payload);
        usage = event.usageMetadata || event.usage || usage;
      } catch { /* Ignore non-JSON SSE events while passing bytes through. */ }
    }
  };
  const finish = async () => {
    if (finalized) return;
    finalized = true;
    if (usage) await reportUsage(env, provider, key, model, reservationId, usage);
    else await releaseReservation(env, provider, key.quotaGroup, model, reservationId);
  };
  return new ReadableStream({
    pull(controller) {
      if (reading || cancelled || finalized) return;
      reading = true;
      void reader.read().then(async ({ done, value }) => {
        reading = false;
        if (cancelled) return;
        if (done) {
          consume(decoder.decode());
          await finish();
          controller.close();
        } else {
          consume(decoder.decode(value, { stream: true }));
          controller.enqueue(value);
        }
      }).catch(async (error) => {
        reading = false;
        await finish();
        if (!cancelled) controller.error(error);
      });
    },
    async cancel(reason) {
      cancelled = true;
      try { await reader.cancel(reason); }
      finally { await finish(); }
    }
  });
}

export { PROVIDERS };

export function providerStatus(env) {
  return Object.fromEntries(PROVIDERS.map((provider) => [provider, {
    configuredKeys: discoverKeys(env, provider).length,
    quotaScope: provider === "gemini" ? "project-and-model" : "account-and-model"
  }]));
}

export async function routeAI(input, env, signal) {
  const preferred = input.provider;
  const order = preferred ? [preferred, ...PROVIDERS.filter((provider) => provider !== preferred)] : PROVIDERS;
  const mayFallback = !input.model;
  let lastFailure = "no_provider_available";

  for (const provider of order) {
    if (!mayFallback && preferred && provider !== preferred) break;
    const keys = discoverKeys(env, provider);
    if (!keys.length) continue;
    const model = input.model || env[`${provider.toUpperCase()}_MODEL`];
    if (!model) { lastFailure = "provider_model_not_configured"; continue; }
    const groups = [...new Set(keys.map((key) => key.quotaGroup))].map((group) =>
      keys.filter((key) => key.quotaGroup === group));
    let providerRateLimited = false;

    for (const groupKeys of groups) {
      let authFailures = 0;
      let transientRetries = 0;
      while (authFailures < groupKeys.length && transientRetries <= 2) {
        let reservation;
        try {
          reservation = await reserveKey(env, provider, groupKeys, model, input);
          const response = await adapters[provider](reservation.key, input, env, signal);
          if (response.status === 401 || response.status === 403) {
            await quarantineKey(env, provider, reservation.key, model);
            await releaseReservation(env, provider, reservation.key.quotaGroup, model, reservation.reservationId);
            authFailures++;
            continue;
          }
          if (response.status === 429) {
            await reportCooldown(env, provider, reservation.key.quotaGroup, model, parseRetryAt(response));
            await releaseReservation(env, provider, reservation.key.quotaGroup, model, reservation.reservationId);
            providerRateLimited = true;
            lastFailure = "provider_rate_limited";
            break;
          }
          if (response.status >= 500) {
            await releaseReservation(env, provider, reservation.key.quotaGroup, model, reservation.reservationId);
            lastFailure = "provider_unavailable";
            transientRetries++;
            if (transientRetries <= 2) await wait(200 * (2 ** (transientRetries - 1)), signal);
            continue;
          }
          if (!response.ok) {
            await releaseReservation(env, provider, reservation.key.quotaGroup, model, reservation.reservationId);
            return { error: "provider_request_rejected", status: 502 };
          }
          if (input.stream) {
            return {
              stream: trackStream(response.body, env, provider, reservation.key, model, reservation.reservationId),
              provider,
              model
            };
          }
          const raw = await response.text();
          if (new TextEncoder().encode(raw).byteLength > 1_000_000) {
            await releaseReservation(env, provider, reservation.key.quotaGroup, model, reservation.reservationId);
            return { error: "provider_response_too_large", status: 502 };
          }
          let data;
          try { data = JSON.parse(raw); }
          catch {
            await releaseReservation(env, provider, reservation.key.quotaGroup, model, reservation.reservationId);
            return { error: "invalid_provider_response", status: 502 };
          }
          const normalized = normalizeResponse(provider, data, model);
          await reportUsage(env, provider, reservation.key, model, reservation.reservationId, normalized.usage || {});
          return { result: normalized };
        } catch (error) {
          if (reservation)
            await releaseReservation(env, provider, reservation.key.quotaGroup, model, reservation.reservationId);
          if (error?.status === 429) {
            providerRateLimited = true;
            lastFailure = "provider_quota_exhausted";
            break;
          }
          if (error?.message === "AI_QUOTA_BINDING_MISSING")
            return { error: "quota_storage_unavailable", status: 503 };
          if (error?.message === "INVALID_QUOTA_CONFIGURATION")
            return { error: "quota_configuration_invalid", status: 503 };
          if (error?.message === "credentials_unavailable") {
            authFailures = groupKeys.length;
            lastFailure = "provider_authentication_failed";
            break;
          }
          if (signal?.aborted) return { error: "request_cancelled", status: 499 };
          lastFailure = "provider_unavailable";
          transientRetries++;
          if (transientRetries <= 2) await wait(200 * (2 ** (transientRetries - 1)), signal);
        }
      }
    }
    if (providerRateLimited) return { error: lastFailure, status: 429 };
    if (!mayFallback && preferred) break;
  }
  return { error: lastFailure, status: lastFailure === "provider_quota_exhausted" ? 429 : 502 };
}
