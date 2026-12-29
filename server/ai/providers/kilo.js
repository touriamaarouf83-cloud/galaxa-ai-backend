import { fetchWithTimeout } from "./shared.js";
import { chatOptions } from "./groq.js";

export function callKilo(key, input, env, signal) {
  const model = input.profile?.model || input.model || env.KILO_MODEL;
  if (!model) throw new Error("KILO_MODEL_REQUIRED");
  return fetchWithTimeout("https://ai-gateway.kilo.ai/api/v1/chat/completions", {
    method: "POST",
    signal,
    headers: { "content-type": "application/json", authorization: `Bearer ${key.value}` },
    body: JSON.stringify({
      model,
      messages: input.messages || [{ role: "user", content: String(input.prompt || "") }],
      ...chatOptions(input, "kilo")
    })
  });
}
