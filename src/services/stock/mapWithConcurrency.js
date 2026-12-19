export async function mapWithConcurrency(items, concurrency, mapper) {
  const results = new Array(items.length);
  let failures = 0;
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next++;
      try { results[index] = await mapper(items[index], index); }
      catch { failures++; results[index] = null; }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  if (failures && failures === items.length) throw new Error("All item requests failed");
  const output = results.filter((item) => item != null);
  Object.defineProperty(output, "failures", { value: failures });
  return output;
}
