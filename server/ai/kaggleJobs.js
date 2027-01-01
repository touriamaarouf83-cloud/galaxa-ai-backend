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
