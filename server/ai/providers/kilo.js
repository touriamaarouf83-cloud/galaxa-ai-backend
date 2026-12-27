import { fetchWithTimeout } from "./shared.js";

export function callKilo(key, input, env, signal) {
  const model = input.model || env.KILO_MODEL;
  if (!model) throw new Error("KILO_MODEL_REQUIRED");
  return fetchWithTimeout("https://ai-gateway.kilo.ai/api/v1/chat/completions", {
    method: "POST",
    signal,
    headers: { "content-type": "application/json", authorization: `Bearer ${key.value}` },
    body: JSON.stringify({
      model,
      messages: input.messages || [{ role: "user", content: String(input.prompt || "") }],
      ...(input.temperature !== undefined ? { temperature: input.temperature } : {}),
      ...(input.max_tokens !== undefined ? { max_tokens: input.max_tokens } : {}),
      ...(input.stream ? { stream: true } : {})
    })
  });
}
