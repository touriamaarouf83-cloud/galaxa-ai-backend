export async function searchPolyHaven(query, { page = 0, limit = 40, signal } = {}) {
  const params = new URLSearchParams({ q: query, page: String(page), limit: String(limit) });
  const response = await fetch("/api/poly-haven?" + params, { signal });
  if (!response.ok) throw new Error("Poly Haven search unavailable");
  return (await response.json()).items || [];
}
