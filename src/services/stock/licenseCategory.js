export function licenseCategory(item) {
  if (item.needsReview) return "review";
  const url = String(item.licenseUrl || "").toLowerCase();
  const label = String(item.license || "").trim().toLowerCase();
  if (url.includes("creativecommons.org/publicdomain/zero/") || /^cc0(?:\b|$)/.test(label)) return "cc0";
  if (url.includes("creativecommons.org/publicdomain/mark/") || label === "public domain") return "pd";
  if (/creativecommons\.org\/licenses\/by\//.test(url)) return "by";
  return "review";
}
