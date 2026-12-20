// Vercel rewrites public media paths to the single Node function. Local callers
// can also pass the original path directly.
export function resolveMediaUrl(requestUrl) {
  const url = new URL(requestUrl, "http://localhost");
  if (url.pathname === "/api/media") {
    const route = url.searchParams.get("galaxaRoute");
    const provider = url.searchParams.get("galaxaProvider");
    url.pathname = "/api/media/" + (route || "");
    if (route === "providers" && provider) url.pathname += "/" + encodeURIComponent(provider);
    url.searchParams.delete("galaxaRoute");
    url.searchParams.delete("galaxaProvider");
  }
  return url.pathname + url.search;
}
