import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import health from "../api/health.js";
import media from "../api/media.js";
import { resolveMediaUrl } from "../server/mediaRouting.js";
import polyHaven from "../api/poly-haven.js";

test("Node function entry points respond with JSON at their API paths", async (t) => {
  const server = createServer((req, res) => {
    const path = new URL(req.url, "http://localhost").pathname;
    const handler = path === "/api/health" ? health
      : path.startsWith("/api/media/") ? media
      : path === "/api/poly-haven" ? polyHaven : null;
    if (!handler) { res.statusCode = 404; res.end(); return; }
    void handler(req, res);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const base = `http://127.0.0.1:${server.address().port}`;
  for (const [path, status, field] of [
    ["/api/health", 200, "data"],
    ["/api/media/health", 200, "data"],
    ["/api/media/search", 400, "error"],
    ["/api/media/audio", 400, "error"],
    ["/api/media/3d", 400, "error"],
    ["/api/media/providers/unknown?q=test", 400, "error"],
    ["/api/media/asset", 400, "error"],
    ["/api/poly-haven", 400, "error"]
  ]) {
    const response = await fetch(base + path);
    assert.equal(response.status, status, path);
    assert.ok((await response.json())[field], path);
  }
});

test("Vercel rewrite parameters preserve media paths and search parameters", () => {
  assert.equal(resolveMediaUrl("/api/media?galaxaRoute=audio&q=rain&limit=2"), "/api/media/audio?q=rain&limit=2");
  assert.equal(resolveMediaUrl("/api/media?galaxaRoute=providers&galaxaProvider=nasa&q=moon"), "/api/media/providers/nasa?q=moon");
  assert.equal(resolveMediaUrl("/api/media/search?q=forest"), "/api/media/search?q=forest");
});
