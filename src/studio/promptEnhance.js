const LIGHT = ["cinematic", "natural lighting", "high detail", "sharp focus"];
const NEGATIVE = "avoid text, avoid watermark, avoid logo";

export function localPromptEnhance(prompt) {
  if (typeof prompt !== "string" || !prompt.trim()) throw new Error("Prompt is required");
  const clean = prompt.trim();
  return `${clean}, ${LIGHT.join(", ")}, ${NEGATIVE}`.slice(0, 2000);
}
