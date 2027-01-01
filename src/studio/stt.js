export function detectWebGpu() {
  return typeof navigator !== "undefined" && Boolean(navigator.gpu);
}

export function chooseWhisperModel({ webGpu = detectWebGpu(), memoryOk = true } = {}) {
  return webGpu ? "onnx-community/whisper-small" : memoryOk ? "onnx-community/whisper-base" : "onnx-community/whisper-tiny";
}

export async function decodeAudioFile(file) {
  if (!file || typeof file.arrayBuffer !== "function") throw new Error("Audio file is required");
  if (file.size > 500 * 1024 * 1024) throw new Error("STT file exceeds 500 MB");
  const context = new AudioContext();
  try {
    const buffer = await context.decodeAudioData(await file.arrayBuffer());
    const frames = buffer.length;
    const mono = new Float32Array(frames);
    for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
      const samples = buffer.getChannelData(channel);
      for (let index = 0; index < frames; index += 1) mono[index] += samples[index] / buffer.numberOfChannels;
    }
    const ratio = 16000 / buffer.sampleRate;
    const length = Math.max(1, Math.round(mono.length * ratio));
    const resampled = new Float32Array(length);
    for (let index = 0; index < length; index += 1) {
      const source = Math.min(mono.length - 1, index / ratio);
      const low = Math.floor(source), high = Math.min(mono.length - 1, low + 1);
      resampled[index] = mono[low] + (mono[high] - mono[low]) * (source - low);
    }
    return resampled;
  } finally { await context.close(); }
}

export function segmentsToSrt(segments) {
  const stamp = (seconds) => {
    const ms = Math.max(0, Math.round(seconds * 1000));
    const hours = Math.floor(ms / 3600000), minutes = Math.floor(ms % 3600000 / 60000);
    const secs = Math.floor(ms % 60000 / 1000), millis = ms % 1000;
    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")},${String(millis).padStart(3, "0")}`;
  };
  return segments.map((segment, index) => `${index + 1}\n${stamp(segment.start)} --> ${stamp(segment.end)}\n${segment.text.trim()}\n`).join("\n");
}

export function segmentsToVtt(segments) {
  const stamp = (seconds) => {
    const ms = Math.max(0, Math.round(seconds * 1000));
    return `${String(Math.floor(ms / 3600000)).padStart(2, "0")}:${String(Math.floor(ms % 3600000 / 60000)).padStart(2, "0")}:${String(Math.floor(ms % 60000 / 1000)).padStart(2, "0")}.${String(ms % 1000).padStart(3, "0")}`;
  };
  return "WEBVTT\n\n" + segments.map((segment) => `${stamp(segment.start)} --> ${stamp(segment.end)}\n${segment.text.trim()}\n`).join("\n");
}
