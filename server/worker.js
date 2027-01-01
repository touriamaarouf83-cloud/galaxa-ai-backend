import { handleAI } from "./ai/aiHandler.js";
import { mediaResponse } from "./mediaHandler.js";
import { polyHavenResponse } from "./polyHaven.js";
import { authorized } from "./ai/security.js";

export { AIQuota } from "./ai/quotaDurableObject.js";
export { KaggleVideoJob } from "./kaggleJobDurableObject.js";

// Keep the legacy media routes until the Vercel production migration is verified.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/ai/")) return handleAI(request, env);
    if (url.pathname === "/api/vision/analyze" || url.pathname === "/api/tts/voices" ||
        url.pathname === "/api/tts/synthesize" || url.pathname === "/api/stt/transcribe")
      return handleAI(request, env);
    if (url.pathname === "/api/video/jobs" || /^\/api\/video\/jobs\/[^/]+$/.test(url.pathname)) {
      if (!authorized(request, env)) return Response.json({ error: { code: "unauthorized" } }, { status: 401 });
      if (!env.KAGGLE_JOBS) return Response.json({ error: { code: "job_storage_unavailable" } }, { status: 503 });
      if (request.method === "POST" && (!env.KAGGLE_USERNAME?.trim() || !env.KAGGLE_KEY?.trim()))
        return Response.json({ error: { code: "kaggle_not_configured" } }, { status: 503 });
      if (request.method === "POST") {
        const stub = env.KAGGLE_JOBS.get(env.KAGGLE_JOBS.idFromName("galaxa-kaggle-jobs"));
        return stub.fetch("https://jobs/jobs", request);
      }
      const id = url.pathname.split("/").at(-1);
      const stub = env.KAGGLE_JOBS.get(env.KAGGLE_JOBS.idFromName("galaxa-kaggle-jobs"));
      return stub.fetch(`https://jobs/${id}`, request);
    }
    const result = url.pathname === "/api/poly-haven"
      ? await polyHavenResponse(request.method, request.url)
      : await mediaResponse(request.method, request.url, { signal: request.signal });
    return Response.json(result.body, { status: result.status });
  }
};
