export function normalizeMedia(item) {
  const width = Number(item.width) || null;
  const height = Number(item.height) || null;

  return {
    id: String(item.id || ""),
    title: String(item.title || "Untitled"),

    type: ["image", "video", "audio"].includes(item.type)
      ? item.type
      : "image",

    source: item.source || "",
    creator: item.creator || "Creator not identified",

    license: item.license || "Unverified",
    licenseUrl: item.licenseUrl || "",

    thumbnailUrl: item.thumbnailUrl || "",
    previewUrl: item.previewUrl || "",
    downloadUrl: item.downloadUrl || "",

    width,
    height,

    aspectRatio:
      width && height
        ? width / height
        : null,

    attributionText: item.attributionText || "",

    commercialUse: item.commercialUse === true,
    needsReview: item.needsReview === true
  };
}

export function rankMedia(items) {
  const licenseScore = (item) => {
    const license = item.license + " " + item.licenseUrl;

    if (/cc0|public.?domain/i.test(license)) {
      return 400;
    }

    if (
  String(item.licenseUrl || "")
    .toLowerCase()
    .includes("creativecommons.org/licenses/by/")
) {
  return 300;
}

    return 0;
  };

  const resolutionScore = (item) => {
    const pixels = (item.width || 0) * (item.height || 0);

    if (pixels >= 8294400) return 300;
    if (pixels >= 2073600) return 200;
    if (pixels >= 921600) return 100;

    return 0;
  };

  return [...items].sort((a, b) => {
    const scoreA = licenseScore(a) + resolutionScore(a);
    const scoreB = licenseScore(b) + resolutionScore(b);

    return scoreB - scoreA;
  });
}
