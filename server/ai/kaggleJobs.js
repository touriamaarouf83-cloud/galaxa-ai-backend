export const KAGGLE_JOB_STATES = ["queued", "preparing", "starting", "running", "collecting", "succeeded", "failed", "cancelled"];

export function validateKaggleConfig(env) {
  return Boolean(env.KAGGLE_USERNAME?.trim() && env.KAGGLE_KEY?.trim());
}

export function createKaggleJobRecord(input, jobId = crypto.randomUUID()) {
  return {
    id: jobId,
    state: "queued",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    prompt: String(input?.prompt || "").slice(0, 4000),
    requestId: typeof input?.requestId === "string" ? input.requestId : jobId,
    output: null,
    error: null
  };
}

export function transitionKaggleJob(job, state, details = {}) {
  if (!KAGGLE_JOB_STATES.includes(state)) throw new Error("invalid_job_state");
  return { ...job, ...details, state, updatedAt: new Date().toISOString() };
}

export async function submitKaggleKernel(env, input, signal) {
  if (!validateKaggleConfig(env)) throw new Error("kaggle_not_configured");
  const base = String(env.KAGGLE_API_BASE || "https://www.kaggle.com/api/v1").replace(/\/+$/, "");
  const slug = String(env.KAGGLE_KERNEL_SLUG || "").trim();
  const kernel = slug || "galaxa-video-generation";
  const credentials = btoa(`${env.KAGGLE_USERNAME.trim()}:${env.KAGGLE_KEY.trim()}`);
  const timeout = AbortSignal.timeout(Math.min(60000, Number(env.KAGGLE_SUBMIT_TIMEOUT_MS || 45000)));
  const upstreamSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const response = await fetch(`${base}/kernels/push`, {
    method: "POST",
    signal: upstreamSignal,
    headers: {
      authorization: `Basic ${credentials}`,
      "content-type": "application/json",
      accept: "application/json"
    },
    body: JSON.stringify({
      id: `${env.KAGGLE_USERNAME.trim()}/${kernel}`,
      title: "Galaxa video generation",
      codeFile: "kernel.ipynb",
      isPrivate: true,
      enableGpu: env.KAGGLE_ENABLE_GPU !== "false",
      enableInternet: true,
      prompt: String(input?.prompt || "").slice(0, 4000),
      requestId: String(input?.requestId || crypto.randomUUID())
    })
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    const error = new Error("kaggle_submission_failed");
    error.status = response.status;
    error.detail = detail.slice(0, 500);
    throw error;
  }
  const data = await response.json().catch(() => ({}));
  return { kernel: `${env.KAGGLE_USERNAME.trim()}/${kernel}`, upstream: data };
}

export async function pollKaggleKernel(env, kernel, signal) {
  if (!validateKaggleConfig(env)) throw new Error("kaggle_not_configured");
  const base = String(env.KAGGLE_API_BASE || "https://www.kaggle.com/api/v1").replace(/\/+$/, "");
  const credentials = btoa(`${env.KAGGLE_USERNAME.trim()}:${env.KAGGLE_KEY.trim()}`);
  const timeout = AbortSignal.timeout(Math.min(60000, Number(env.KAGGLE_POLL_TIMEOUT_MS || 45000)));
  const upstreamSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const response = await fetch(`${base}/kernels/status/${kernel.split("/").map(encodeURIComponent).join("/")}`, {
    headers: { authorization: `Basic ${credentials}`, accept: "application/json" },
    signal: upstreamSignal
  });
  if (!response.ok) throw new Error("kaggle_status_failed");
  return response.json();
}
