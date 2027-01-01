import { handleAI } from "./ai/aiHandler.js";
import { mediaResponse } from "./mediaHandler.js";
import { polyHavenResponse } from "./polyHaven.js";
import { authorized } from "./ai/security.js";
import { submitKaggleKernel, pollKaggleKernel } from "./ai/kaggleJobs.js";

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
        const body = await request.clone().json().catch(() => null);
        if (!body || typeof body.prompt !== "string" || !body.prompt.trim())
          return Response.json({ error: { code: "invalid_request" } }, { status: 400 });
        try {
          const reserved = await stub.fetch("https://jobs/jobs", new Request("https://jobs/jobs", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body)
          }));
          if (reserved.headers.get("x-idempotent") === "true")
            return reserved;
          const reservedPayload = await reserved.json();
          const submitted = await submitKaggleKernel(env, body, request.signal);
          const jobId = reservedPayload.data.id;
          const patch = await stub.fetch(`https://jobs/${jobId}`, new Request(`https://jobs/${jobId}`, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ state: "starting", output: null, execution: submitted })
          }));
          return patch;
        } catch (error) {
          if (error?.message === "kaggle_not_configured")
            return Response.json({ error: { code: "kaggle_not_configured" } }, { status: 503 });
          return Response.json({ error: { code: "kaggle_submission_failed", detail: error?.detail || null } },
            { status: error?.status === 429 ? 429 : 502 });
        }
      }
      const id = url.pathname.split("/").at(-1);
      const stub = env.KAGGLE_JOBS.get(env.KAGGLE_JOBS.idFromName("galaxa-kaggle-jobs"));
      if (request.method === "GET" && env.KAGGLE_USERNAME?.trim() && env.KAGGLE_KEY?.trim()) {
        const current = await stub.fetch(`https://jobs/${id}`, new Request(`https://jobs/${id}`, { method: "GET" }));
        if (current.ok) {
          const payload = await current.json();
          const job = payload.data;
          if (job?.execution?.kernel && !["succeeded", "failed", "cancelled"].includes(job.state)) {
            try {
              const status = await pollKaggleKernel(env, job.execution.kernel, request.signal);
              const raw = String(status.status || status.runStatus || status.statusDescription || "").toLower();
              const state = /complete|success|succeeded/.test(raw) ? "succeeded" :
                /fail|error/.test(raw) ? "failed" :
                /run|start/.test(raw) ? "running" : "queued";
              if (state !== job.state) {
                return stub.fetch(`https://jobs/${id}`, new Request(`https://jobs/${id}`, {
                  method: "PATCH",
                  headers: { "content-type": "application/json" },
                  body: JSON.stringify({
                    state,
                    error: state === "failed" ? String(status.error || "Kaggle execution failed").slice(0, 1000) : null,
                    output: state === "succeeded" ? (status.outputUrl ? { url: status.outputUrl, type: "video" } : null) : null
                  })
                }));
              }
            } catch { /* Return the persisted job if polling is temporarily unavailable. */ }
          }
        }
      }
      return stub.fetch(`https://jobs/${id}`, request);
    }
    const result = url.pathname === "/api/poly-haven"
      ? await polyHavenResponse(request.method, request.url)
      : await mediaResponse(request.method, request.url, { signal: request.signal });
    return Response.json(result.body, { status: result.status });
  }
};
