export function normalizeResponse(provider, data, requestedModel) {
  if (provider === "gemini") {
    return {
      text: data?.candidates?.flatMap((candidate) => candidate.content?.parts || [])
        .filter((part) => !part.thought).map((part) => part.text || "").join("") || "",
      provider,
      model: requestedModel,
      usage: data?.usageMetadata || null
    };
  }
  const choice = data?.choices?.[0];
  return {
    text: typeof choice?.message?.content === "string" ? choice.message.content : "",
    provider,
    model: data?.model || requestedModel,
    usage: data?.usage || null
  };
}
