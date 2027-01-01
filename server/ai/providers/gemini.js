import { fetchWithTimeout } from "./shared.js";

export function geminiRequest(input) {
  const profile = input.profile || input;
  const source = Array.isArray(input.messages)
    ? input.messages
    : [{ role: "user", content: String(input.prompt || "") }];
  const system = source.filter((message) => message.role === "system").map((message) => String(message.content || "")).join("\n");
  const contents = source.filter((message) => message.role !== "system").map((message) => {
    const parts = [{ text: String(message.content || "") }];
    if (message.role === "user" && Array.isArray(message.images)) {
      for (const image of message.images) {
        if (!image || typeof image.mimeType !== "string" || typeof image.data !== "string") continue;
        parts.push({ inlineData: { mimeType: image.mimeType, data: image.data } });
      }
    }
    return { role: message.role === "assistant" ? "model" : "user", parts };
  });
  return {
    ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
    contents,
    generationConfig: {
      ...(profile.temperature !== undefined ? { temperature: profile.temperature } : {}),
      ...(profile.maxOutputTokens !== undefined ? { maxOutputTokens: profile.maxOutputTokens } :
        input.max_tokens !== undefined ? { maxOutputTokens: input.max_tokens } : {}),
      ...(profile.thinkingLevel ? { thinkingConfig: { thinkingLevel: profile.thinkingLevel.toUpperCase() } } : {}),
      ...(profile.responseFormat === "json" ? { responseMimeType: "application/json" } : {})
    }
  };
}

export function callGemini(key, input, env, signal) {
  const model = input.profile?.model || input.model || env.GEMINI_MODEL;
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
