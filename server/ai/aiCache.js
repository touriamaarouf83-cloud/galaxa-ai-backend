async function digest(value) {
  const bytes = new TextEncoder().encode(value);
  const result = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(result), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function isCacheable(input) {
  return input.cache === true && input.cacheScope === "public" && !input.stream &&
    (input.options?.temperature ?? input.temperature) === 0;
}

export async function getCachedAI(env, input) {
  if (!env.AI_CACHE || !isCacheable(input)) return null;
  const key = `ai-v1:${await digest(JSON.stringify({
    provider: input.provider || "",
    model: input.model || "",
    prompt: input.prompt || "",
    messages: input.messages || [],
    temperature: input.temperature ?? 0,
    max_tokens: input.max_tokens || 0,
    task: input.task || "", modelTier: input.modelTier || "", options: input.options || {}
  }))}`;
  const value = await env.AI_CACHE.get(key, "json");
  return value ? { key, value } : { key, value: null };
}

export async function saveCachedAI(env, cache, value) {
  if (cache?.key && env.AI_CACHE)
    await env.AI_CACHE.put(cache.key, JSON.stringify(value), { expirationTtl: 300 });
}
