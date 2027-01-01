let transcriber = null;
let cancelled = false;

async function loadModel(requestedModel) {
  const { pipeline, env } = await import("@huggingface/transformers");
  env.allowLocalModels = true;
  env.allowRemoteModels = true;
  const wantsWebGpu = requestedModel === "auto" && Boolean(globalThis.navigator?.gpu);
  const candidates = wantsWebGpu
    ? ["onnx-community/whisper-small", "onnx-community/whisper-base"]
    : [requestedModel !== "auto" ? requestedModel : "onnx-community/whisper-base"];
  let lastError = null;
  for (const model of candidates) {
    try {
      transcriber = await pipeline("automatic-speech-recognition", model, {
        device: wantsWebGpu && model === "onnx-community/whisper-small" ? "webgpu" : "wasm",
        dtype: wantsWebGpu && model === "onnx-community/whisper-small" ? "q4" : "q8",
        progress_callback: (progress) => {
          if (progress && typeof progress.progress === "number")
            self.postMessage({ type: "progress", progress: progress.progress });
        }
      });
      return { model, device: wantsWebGpu && model === "onnx-community/whisper-small" ? "webgpu" : "wasm" };
    } catch (error) {
      lastError = error;
      transcriber = null;
      if (cancelled) throw error;
    }
  }
  throw lastError || new Error("Whisper model initialization failed");
}

self.onmessage = async (event) => {
  const { id, type, data } = event.data || {};
  try {
    if (type === "load") {
      cancelled = false;
      const loaded = await loadModel(data.model);
      self.postMessage({ id, type: "loaded", data: loaded });
      return;
    }
    if (type === "cancel") {
      cancelled = true;
      transcriber = null;
      self.postMessage({ id, type: "cancelled" });
      return;
    }
    if (type === "dispose") {
      if (typeof transcriber?.dispose === "function") await transcriber.dispose();
      transcriber = null;
      self.postMessage({ id, type: "disposed" });
      return;
    }
    if (type === "transcribe") {
      if (!transcriber) throw new Error("Model not loaded");
      const result = await transcriber(data.audio, {
        chunk_length_s: 30,
        stride_length_s: 5,
        return_timestamps: true,
        language: data.language
      });
      const segments = Array.isArray(result.chunks) ? result.chunks.map((chunk) => ({
        text: String(chunk.text || "").trim(),
        start: Number(chunk.timestamp?.[0] || 0),
        end: Number(chunk.timestamp?.[1] || 0)
      })).filter((segment) => segment.text && segment.end >= segment.start) : [];
      self.postMessage({ id, type: "result", segments });
    }
  } catch (error) {
    self.postMessage({ id, type: "error", error: error instanceof Error ? error.message : "Whisper failed" });
  }
};
