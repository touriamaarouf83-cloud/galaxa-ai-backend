import test from "node:test";
import assert from "node:assert/strict";
import worker from "../server/worker.js";

test("Worker serves the media API without serving the Vite frontend", async () => {
  for (const [path, status] of [["/api/health", 200], ["/api/media/providers", 200],
    ["/api/media/search", 400], ["/api/poly-haven", 400], ["/", 404]]) {
    const response = await worker.fetch(new Request("https://example.test" + path));
    assert.equal(response.status, status, path);
    assert.match(response.headers.get("content-type"), /application\/json/);
    assert.ok(await response.json());
  }
});

test("Worker preserves provider search responses", async (t) => {
  t.mock.method(globalThis, "fetch", async () => ({ ok: true, json: async () => ({
    query: { pages: { 1: { pageid: 1, title: "File:Moon", imageinfo: [{ mime: "image/jpeg",
      url: "https://example.test/moon.jpg", descriptionurl: "https://example.test/source" }] } } }
  }) }));
  const response = await worker.fetch(new Request("https://example.test/api/media/providers/wikimedia?q=moon"));
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.data.items[0].provider, "wikimedia");
});
