export async function exportCanvasWebm(canvas, { mimeType = "video/webm", frameRate = 30, durationMs } = {}) {
  if (!canvas || typeof canvas.captureStream !== "function") throw new Error("WebM capture is not supported");
  const stream = canvas.captureStream(frameRate);
  const supported = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((type) =>
    typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(type));
  if (!supported) throw new Error("WebM recording is not supported");
  const recorder = new MediaRecorder(stream, { mimeType: supported });
  const chunks = [];
  const stopped = new Promise((resolve, reject) => {
    recorder.ondataavailable = (event) => event.data?.size && chunks.push(event.data);
    recorder.onstop = () => resolve(new Blob(chunks, { type: supported }));
    recorder.onerror = () => reject(new Error("WebM export failed"));
  });
  recorder.start();
  if (durationMs) await new Promise((resolve) => setTimeout(resolve, durationMs));
  recorder.stop();
  stream.getTracks().forEach((track) => track.stop());
  return stopped;
}
