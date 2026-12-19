const phrases = {
  "مناظر طبيعية": "landscape nature",
  "مؤثرات صوتية": "sound effects",
  "المؤثرات الصوتية": "sound effects",
  "فيديو": "video",
  "صور": "images",
  "صوت": "sound",
  "طبيعة": "nature",
  "غابة": "forest",
  "غابات": "forests",
  "بحر": "ocean",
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
  "تجريدي": "abstract",
  "شروق الشمس": "sunrise",
  "غروب الشمس": "sunset",
  "مطر": "rain",
  "بحر هادئ": "calm ocean"
};

function normalizeArabic(value) {
  return value.replace(/[\u064B-\u065F\u0670ـ]/g, "")
    .replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي");
}

const dictionary = Object.entries(phrases)
  .map(([key, value]) => [normalizeArabic(key), value])
  .sort(([a], [b]) => b.length - a.length);

// Keep unknown words and the original query so searches always remain usable.
export async function translateSearchQuery(input) {
  const original = String(input ?? "").trim();
  if (!/\p{Script=Arabic}/u.test(original)) {
    return { original, translated: original, query: original };
  }
  let query = normalizeArabic(original);
  for (const [phrase, translation] of dictionary) {
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${phrase}(?![\\p{L}\\p{N}])`, "gu");
    query = query.replace(pattern, translation);
  }
  return { original, translated: query, query };
}
