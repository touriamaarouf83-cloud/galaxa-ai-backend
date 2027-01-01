const STATES = new Set(["queued", "preparing", "starting", "running", "collecting", "succeeded", "failed", "cancelled"]);

export class KaggleVideoJob {
  constructor(state) { this.state = state; }
  async fetch(request) {
    const url = new URL(request.url);
    const id = url.pathname.split("/").filter(Boolean).at(-1);
    if (request.method === "POST" && url.pathname === "/jobs") {
      const body = await request.json().catch(() => null);
      if (!body || typeof body.prompt !== "string" || !body.prompt.trim())
        return Response.json({ error: { code: "invalid_request" } }, { status: 400 });
      const jobId = crypto.randomUUID();
      const now = new Date().toISOString();
      if (typeof body.requestId === "string" && body.requestId.trim()) {
        const existing = await this.state.storage.get(`request:${body.requestId.trim()}`);
        if (existing) return Response.json({ data: existing }, {
          status: 200,
          headers: { "x-idempotent": "true" }
        });
      }
      const job = { id: jobId, requestId: body.requestId || jobId, state: "queued",
        prompt: body.prompt.trim().slice(0, 4000), execution: body.kaggle || null,
        createdAt: now, updatedAt: now, output: null, error: null };
      await this.state.storage.put(`job:${jobId}`, job);
      if (typeof body.requestId === "string" && body.requestId.trim())
        await this.state.storage.put(`request:${body.requestId.trim()}`, job);
      return Response.json({ data: job }, { status: 202 });
    }
    if (!id) return Response.json({ error: { code: "not_found" } }, { status: 404 });
    const job = await this.state.storage.get(`job:${id}`);
    if (!job) return Response.json({ error: { code: "not_found" } }, { status: 404 });
    if (request.method === "GET") return Response.json({ data: job });
    if (request.method === "DELETE") {
      if (["succeeded", "failed", "cancelled"].includes(job.state))
        return Response.json({ data: job });
      const cancelled = { ...job, state: "cancelled", updatedAt: new Date().toISOString() };
      await this.state.storage.put(`job:${id}`, cancelled);
      return Response.json({ data: cancelled });
    }
    if (request.method === "PATCH") {
      const body = await request.json().catch(() => null);
      if (!body || !STATES.has(body.state)) return Response.json({ error: { code: "invalid_request" } }, { status: 400 });
      const updated = {
        ...job,
        state: body.state,
        error: typeof body.error === "string" ? body.error.slice(0, 1000) : null,
        output: body.output && typeof body.output === "object" ? body.output : job.output,
        id: job.id,
        updatedAt: new Date().toISOString()
      };
      await this.state.storage.put(`job:${id}`, updated);
      return Response.json({ data: updated });
    }
    return Response.json({ error: { code: "method_not_allowed" } }, { status: 405 });
  }
}
