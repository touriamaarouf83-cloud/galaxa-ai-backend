// Request IDs are optional. The trusted relay supplies a stable ID for retries.
async function stubFor(env, id) {
  if (!env.AI_QUOTA) throw new Error("AI_QUOTA_BINDING_MISSING");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(id));
  const hash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
  return env.AI_QUOTA.get(env.AI_QUOTA.idFromName("ai-request-v1:" + hash));
}
export async function requestOperation(env, id, operation, owner) {
  const stub = await stubFor(env, id);
  const response = await stub.fetch("https://quota/" + operation, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ owner })
  });
  if (response.status === 409 && operation === "claim") return false;
  if (!response.ok) throw new Error("idempotency_storage_unavailable");
  return true;
}
export function completionStream(stream, finish) {
  const reader = stream.getReader();
  let ended = false;
  return new ReadableStream({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          await finish(true);
          ended = true;
          controller.close();
        } else controller.enqueue(value);
      } catch (error) {
        if (!ended) { ended = true; await finish(false).catch(() => {}); }
        controller.error(error);
      }
    },
    async cancel(reason) {
      try { await reader.cancel(reason); }
      finally { if (!ended) { ended = true; await finish(false); } }
    }
  });
}
