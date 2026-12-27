import { fetchWithTimeout } from "./shared.js";

export function callGroq(key, input, env, signal) {
  const model = input.model || env.GROQ_MODEL;
  if (!model) throw new Error("GROQ_MODEL_REQUIRED");
  return fetchWithTimeout("https://api.groq.com/openai/v1/chat/completions", {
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
