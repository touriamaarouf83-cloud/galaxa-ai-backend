const MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

export function validateVisionInput(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  if (!Array.isArray(input.image) && typeof input.image !== "object") return null;
  const image = input.image;
  if (typeof image.mimeType !== "string" || !MIME_TYPES.has(image.mimeType.toLowerCase())) return null;
  if (typeof image.data !== "string" || !image.data || image.data.length > MAX_IMAGE_BYTES * 4 / 3) return null;
  if (typeof input.prompt === "string" && input.prompt.length > 20000) return null;
  return {
    messages: [{
      role: "user",
      content: String(input.prompt || "Describe this image accurately. Return valid JSON."),
      images: [{ mimeType: image.mimeType.toLowerCase(), data: image.data }]
    }],
    task: "vision",
    provider: input.provider || "gemini",
    model: input.model,
    options: { responseFormat: "json", maxOutputTokens: 3000 }
  };
}

export function normalizeVisionResult(value, provider, model) {
  if (!value || typeof value !== "object") return null;
  const textFields = ["description", "caption", "visibleText", "suggestedPrompt"];
  if (!textFields.some((key) => typeof value[key] === "string" && value[key].trim())) return null;
  const arrays = ["detectedObjects", "tags"];
  for (const key of arrays) {
    if (value[key] !== undefined && (!Array.isArray(value[key]) || value[key].some((item) => typeof item !== "string")))
      return null;
  }
  return {
    description: typeof value.description === "string" ? value.description : "",
    caption: typeof value.caption === "string" ? value.caption : "",
    detectedObjects: Array.isArray(value.detectedObjects) ? value.detectedObjects : [],
    visibleText: typeof value.visibleText === "string" ? value.visibleText : "",
    tags: Array.isArray(value.tags) ? value.tags : [],
    suggestedPrompt: typeof value.suggestedPrompt === "string" ? value.suggestedPrompt : "",
    provider,
    model,
    usage: value.usage || {}
  };
}
