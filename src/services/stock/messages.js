const messages = {
  ar: {
    brand: "غالاكسا ستوديو", library: "مكتبة الوسائط", description: "ابحث عن وسائط لمشروعك الإبداعي.",
    language: "اللغة", search: "بحث", placeholder: "ابحث عن صور أو فيديو أو صوت",
    all: "كل الوسائط", image: "صور", video: "فيديو", audio: "صوت",
    orientation: "الاتجاه", any: "كل الاتجاهات", landscape: "أفقي", portrait: "عمودي",
    license: "الترخيص", allLicenses: "كل التراخيص", reviewLicense: "بحاجة إلى مراجعة",
    quick: ["طبيعة", "تقنية", "فضاء", "أعمال", "تجريدي", "مؤثرات صوتية"],
    "3d": "أصول ثلاثية الأبعاد", sfx: "مؤثرات صوتية", source: "عرض صفحة المصدر",
    translationUnavailable: "لم تتوفر ترجمة لهذا البحث. استُخدم النص الأصلي.",
    providers: { wikimedia: "ويكيميديا كومنز", archive: "أرشيف الإنترنت", nasa: "ناسا", polyhaven: "Poly Haven", pixabay: "Pixabay", freesound: "Freesound",
      pexels: "Pexels", openverse: "Openverse", ambientcg: "ambientCG", sketchfab: "Sketchfab", smithsonian: "Smithsonian", nasa3d: "NASA 3D" },
    states: { idle: "لم يُبحث بعد", loading: "جارٍ البحث", success: "اكتمل البحث", error: "تعذر البحث", partial: "نتائج جزئية", skipped: "غير مناسب للنوع" },
    results: "نتيجة", loading: "جارٍ البحث عن الوسائط…", empty: "لم نجد نتائج مطابقة. جرّب عبارة أخرى أو غيّر المرشحات.",
    initial: "أدخل عبارة بحث للبدء.", more: "تحميل المزيد", add: "إضافة إلى الخط الزمني",
    review: "راجع حقوق الاستخدام قبل النشر", preview: "معاينة الصوت", failed: "تعذر البحث في جميع المصادر."
  },
  en: {
    brand: "Galaxa Studio", library: "Media Library", description: "Find media for your creative project.",
    language: "Language", search: "Search", placeholder: "Search images, video or audio",
    all: "All media", image: "Images", video: "Video", audio: "Audio",
    orientation: "Orientation", any: "All orientations", landscape: "Landscape", portrait: "Portrait",
    license: "License", allLicenses: "All licenses", reviewLicense: "Needs review",
    quick: ["Nature", "Technology", "Space", "Business", "Abstract", "Sound effects"],
    "3d": "3D assets", sfx: "Sound effects", source: "View source page",
    translationUnavailable: "Translation is unavailable. The original query was used.",
    providers: { wikimedia: "Wikimedia Commons", archive: "Internet Archive", nasa: "NASA", polyhaven: "Poly Haven", pixabay: "Pixabay", freesound: "Freesound",
      pexels: "Pexels", openverse: "Openverse", ambientcg: "ambientCG", sketchfab: "Sketchfab", smithsonian: "Smithsonian", nasa3d: "NASA 3D" },
    states: { idle: "Not searched", loading: "Searching", success: "Search complete", error: "Search failed", partial: "Partial results", skipped: "Not applicable" },
    results: "results", loading: "Searching for media…", empty: "No matching results. Try another query or change the filters.",
    initial: "Enter a search to begin.", more: "Load more", add: "Add to timeline",
    review: "Review usage rights before publishing", preview: "Preview audio", failed: "All sources failed."
  }
};
export function stockMessages(language) {
  return messages[language] || messages.ar;
}
