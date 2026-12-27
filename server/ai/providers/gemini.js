import { fetchWithTimeout } from "./shared.js";

export function geminiRequest(input) {
  const source = Array.isArray(input.messages)
    ? input.messages
    : [{ role: "user", content: String(input.prompt || "") }];
  const system = source.filter((message) => message.role === "system").map((message) => String(message.content || "")).join("\n");
  const contents = source.filter((message) => message.role !== "system").map((message) => ({
    role: message.role === "assistant" ? "model" : "user",
    parts: [{ text: String(message.content || "") }]
  }));
  return {
    ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
    contents,
    generationConfig: {
      ...(input.temperature !== undefined ? { temperature: input.temperature } : {}),
      ...(input.max_tokens !== undefined ? { maxOutputTokens: input.max_tokens } : {})
    }
  };
}

export function callGemini(key, input, env, signal) {
  const model = input.model || env.GEMINI_MODEL;
  if (!model) throw new Error("GEMINI_MODEL_REQUIRED");
  const action = input.stream ? "streamGenerateContent?alt=sse" : "generateContent";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:${action}`;
  return fetchWithTimeout(url, {
    method: "POST",
    signal,
    headers: { "content-type": "application/json", "x-goog-api-key": key.value },
    body: JSON.stringify(geminiRequest(input))
  });
}
