async function hash(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function configuredLimit(value) {
  if (value == null || value === "") return 0;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0) throw new Error("INVALID_QUOTA_CONFIGURATION");
  return parsed;
}

async function quotaStub(env, provider, quotaGroup, model) {
  if (!env.AI_QUOTA) throw new Error("AI_QUOTA_BINDING_MISSING");
  const shard = await hash(`${provider}\0${quotaGroup}`);
  const id = env.AI_QUOTA.idFromName(`ai-quota-v2:${shard}`);
  return env.AI_QUOTA.get(id);
}

async function post(env, provider, quotaGroup, model, path, body) {
  const stub = await quotaStub(env, provider, quotaGroup, model);
  const response = await stub.fetch(`https://quota/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(result.error || "QUOTA_RESERVATION_FAILED");
    error.status = response.status;
    error.retryAt = result.retryAt || 0;
    throw error;
  }
  return result;
}

export async function reserveKey(env, provider, keys, model, input = {}) {
  if (!keys.length) throw new Error(`${provider.toUpperCase()}_NOT_CONFIGURED`);
  const quotaGroup = keys[0].quotaGroup;
  const reservationId = crypto.randomUUID();
  const result = await post(env, provider, quotaGroup, model, "reserve", {
    keys: keys.map(({ name, index }) => ({ name, index })),
    reservationId,
    reservedTokens: Number(input.maxOutputTokens || input.max_tokens || 0) + Number(input.inputBytes || 0),
    dailyRequestLimit: configuredLimit(env[`${provider.toUpperCase()}_DAILY_REQUEST_LIMIT`]),
    dailyTokenLimit: configuredLimit(env[`${provider.toUpperCase()}_DAILY_TOKEN_LIMIT`])
  });
  const key = keys.find((candidate) => candidate.index === result.keyIndex);
  if (!key) throw new Error("QUOTA_KEY_NOT_FOUND");
  return { key, reservationId };
}

export async function reportUsage(env, provider, key, model, reservationId, usage = {}) {
  return post(env, provider, key.quotaGroup, model, "usage", {
    reservationId,
    inputTokens: Number(usage.promptTokenCount ?? usage.prompt_tokens ?? usage.input_tokens ?? 0),
    outputTokens: Number(usage.candidatesTokenCount ?? usage.completion_tokens ?? usage.output_tokens ?? 0)
  });
}

export async function releaseReservation(env, provider, quotaGroup, model, reservationId) {
  return post(env, provider, quotaGroup, model, "release", { reservationId });
}

export async function reportCooldown(env, provider, quotaGroup, model, retryAt) {
  return post(env, provider, quotaGroup, model, "cooldown", { retryAt });
}

export async function quarantineKey(env, provider, key, model, durationMs = 3600000) {
  return post(env, provider, key.quotaGroup, model, "quarantine", {
    keyIndex: key.index,
    durationMs
  });
}

export async function quotaStatus(env, provider, quotaGroup, model) {
  return post(env, provider, quotaGroup, model, "status", {});
}
