import { fetchWithTimeout } from "./shared.js";
import { chatOptions } from "./groq.js";

export function callZai(key, input, env, signal) {
  const base = String(env.ZAI_BASE_URL || "https://api.z.ai/api/paas/v4").replace(/\/+$/, "");
  if (!["https://api.z.ai/api/paas/v4", "https://api.z.ai/api/coding/paas/v4"].includes(base))
    throw new Error("ZAI_BASE_URL_INVALID");
  const profile = input.profile || {};
  const options = chatOptions(input, "zai");
  if (profile.thinkingLevel) options.thinking = { type: "enabled", clear_thinking: true };
  return fetchWithTimeout(base + "/chat/completions", {
    method: "POST", signal,
    headers: { "content-type": "application/json", authorization: `Bearer ${key.value}` },
    body: JSON.stringify({ model: profile.model || input.model || env.ZAI_MODEL,
      messages: input.messages || [{ role: "user", content: String(input.prompt || "") }], ...options })
  });
}
