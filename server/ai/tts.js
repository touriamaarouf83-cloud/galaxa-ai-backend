const ARABIC_VOICES = new Set([
  "ar-MA-JamalNeural", "ar-MA-MounaNeural", "ar-SA-HamedNeural", "ar-SA-ZariyahNeural",
  "ar-EG-SalmaNeural", "ar-EG-ShakirNeural", "ar-AE-FatimaNeural", "ar-AE-HamdanNeural"
]);
const ENGLISH_VOICES = new Set([
  "en-US-AriaNeural", "en-US-GuyNeural", "en-US-JennyNeural", "en-GB-SoniaNeural", "en-GB-RyanNeural"
]);

export const TTS_VOICES = {
  ar: [...ARABIC_VOICES],
  en: [...ENGLISH_VOICES]
};

export function validateTtsInput(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  if (typeof input.text !== "string" || !input.text.trim() || input.text.length > 10000) return null;
  const voice = typeof input.voice === "string" ? input.voice : "ar-SA-ZariyahNeural";
  if (!ARABIC_VOICES.has(voice) && !ENGLISH_VOICES.has(voice)) return null;
  const rate = typeof input.rate === "number" && input.rate >= -50 && input.rate <= 50 ? input.rate : 0;
  const pitch = typeof input.pitch === "number" && input.pitch >= -50 && input.pitch <= 50 ? input.pitch : 0;
  const volume = typeof input.volume === "number" && input.volume >= 0 && input.volume <= 100 ? input.volume : 100;
  return { text: input.text.trim(), voice, rate, pitch, volume };
}
