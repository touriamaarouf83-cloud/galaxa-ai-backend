let transcriber = null;

async function loadModel(model) {
  const { pipeline, env } = await import("@huggingface/transformers");
  env.allowLocalModels = true;
  transcriber = await pipeline("automatic-speech-recognition", model, {
    device: globalThis.navigator?.gpu ? "webgpu" : "wasm",
    dtype: globalThis.navigator?.gpu ? "q4" : "q8"
  });
  return transcriber;
}

self.onmessage = async (event) => {
  const { id, type, data } = event.data || {};
  try {
    if (type === "load") {
      await loadModel(data.model);
      self.postMessage({ id, type: "loaded" });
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
