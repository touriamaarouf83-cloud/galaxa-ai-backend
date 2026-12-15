const words = {
  "طبيعة": "nature",
  "مناظر طبيعية": "landscape nature",
  "غابة": "forest",
  "بحر": "ocean sea",
  "جبال": "mountains",
  "سيارة": "car",
  "سيارات": "cars",
  "تكنولوجيا": "technology",
  "تقنية": "technology",
  "فضاء": "space",
  "كواكب": "planets",
  "أعمال": "business",
  "مدينة": "city",
  "عمارة": "architecture",
  "طعام": "food",
  "رياضة": "sports",
  "موسيقى": "music",
  "مؤثرات صوتية": "sound effects",
  "تجريدي": "abstract"
};

export async function translateSearchQuery(input) {
  const original = String(input || "").trim();

  const key = original
    .toLowerCase()
    .replace(/[ًٌٍَُِّْـ]/g, "");

  if (words[key]) {
    return {
      original,
      translated: words[key],
      query: words[key]
    };
  }

  try {
    if (
      /\p{Script=Arabic}/u.test(original) &&
      globalThis.Translator?.create
    ) {
      const availability = await Translator.availability({
        sourceLanguage: "ar",
        targetLanguage: "en"
      });

      if (availability !== "unavailable") {
        const translator = await Translator.create({
          sourceLanguage: "ar",
          targetLanguage: "en"
        });

        const translated = await translator.translate(original);

        translator.destroy?.();

        if (translated?.trim()) {
          return {
            original,
            translated: translated.trim(),
            query: translated.trim()
          };
        }
      }
    }
  } catch {
    // Fall back to the original search query.
  }

  return {
    original,
    translated: original,
    query: original
  };
}
