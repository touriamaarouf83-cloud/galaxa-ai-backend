import { fetchWithTimeout } from "./shared.js";

export function callGroq(key, input, env, signal) {
  const model = input.profile?.model || input.model || env.GROQ_MODEL;
  if (!model) throw new Error("GROQ_MODEL_REQUIRED");
  return fetchWithTimeout("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    signal,
    headers: { "content-type": "application/json", authorization: `Bearer ${key.value}` },
    body: JSON.stringify({
      model,
      messages: input.messages || [{ role: "user", content: String(input.prompt || "") }],
      ...chatOptions(input, "groq")
    })
  });
}

export function chatOptions(input, provider) {
  const p = input.profile || input;
  const limit = p.maxOutputTokens ?? input.max_tokens;
  return {
    ...(p.temperature !== undefined ? { temperature: p.temperature } : {}),
    ...(p.topP !== undefined ? { top_p: p.topP } : {}),
    ...(p.topK !== undefined ? { top_k: p.topK } : {}),
    ...(limit !== undefined ? { [provider === "groq" ? "max_completion_tokens" : "max_tokens"]: limit } : {}),
    ...(p.thinkingLevel ? { reasoning_effort: p.thinkingLevel } : {}),
    ...(p.responseFormat === "json" ? { response_format: { type: "json_object" } } : {}),
    ...(input.stream ? { stream: true, ...(provider !== "zai" ? { stream_options: { include_usage: true } } : {}) } : {})
  };
}
