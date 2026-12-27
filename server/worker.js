import { handleAI } from "./ai/aiHandler.js";
import { mediaResponse } from "./mediaHandler.js";
import { polyHavenResponse } from "./polyHaven.js";

export { AIQuota } from "./ai/quotaDurableObject.js";

// Keep the legacy media routes until the Vercel production migration is verified.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/ai/")) return handleAI(request, env);
    const result = url.pathname === "/api/poly-haven"
      ? await polyHavenResponse(request.method, request.url)
      : await mediaResponse(request.method, request.url, { signal: request.signal });
    return Response.json(result.body, { status: result.status });
  }
};
