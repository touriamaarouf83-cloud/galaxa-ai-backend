export async function getJson(url, signal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error("Upstream HTTP " + response.status);
  return response.json();
}
export function ccLicense(value) {
  const urls = (Array.isArray(value) ? value : [value]).filter((item) => typeof item === "string");
  for (const url of urls) {
    const normalized = url.toLowerCase().replace(/^http:/, "https:");
    if (/^https:\/\/creativecommons\.org\/publicdomain\/zero\/1\.0\/?$/.test(normalized))
      return { license: "CC0", licenseUrl: url, commercialUse: true, needsReview: false };
    if (/^https:\/\/creativecommons\.org\/publicdomain\/mark\/1\.0\/?$/.test(normalized))
      return { license: "Public Domain", licenseUrl: url, commercialUse: null, needsReview: true };
    if (/^https:\/\/creativecommons\.org\/licenses\/by\/[1-4]\.0\/?$/.test(normalized))
      return { license: "CC BY", licenseUrl: url, commercialUse: true, needsReview: false };
    const other = normalized.match(/^https:\/\/creativecommons\.org\/licenses\/(by-sa|by-nc|by-nd|by-nc-sa|by-nc-nd)\/([1-4]\.0)\/?$/);
    if (other) return { license: "CC " + other[1].toUpperCase() + " " + other[2],
      licenseUrl: url, commercialUse: null, needsReview: true };
  }
  return { license: "Unverified", licenseUrl: urls[0] || "", commercialUse: null, needsReview: true };
}
export function durationSeconds(value) {
  if (typeof value === "number") return value > 0 && Number.isFinite(value) ? value : null;
  if (typeof value !== "string" || !/^\d+(\.\d+)?(:\d+(\.\d+)?){0,2}$/.test(value)) return null;
  const seconds = value.split(":").reduce((total, part) => total * 60 + Number(part), 0);
  return seconds > 0 ? seconds : null;
}
