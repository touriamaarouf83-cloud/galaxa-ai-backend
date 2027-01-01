export function cropRect(sourceWidth, sourceHeight, ratio, mode = "center", focal = { x: 0.5, y: 0.5 }) {
  if (![sourceWidth, sourceHeight].every((n) => Number.isFinite(n) && n > 0)) throw new Error("Invalid source dimensions");
  if (!Number.isFinite(ratio) || ratio <= 0) throw new Error("Invalid crop ratio");
  let width = sourceWidth, height = sourceWidth / ratio;
  if (height > sourceHeight) { height = sourceHeight; width = sourceHeight * ratio; }
  width = Math.min(sourceWidth, width);
  height = Math.min(sourceHeight, height);
  let x = (sourceWidth - width) / 2, y = (sourceHeight - height) / 2;
  if (mode === "top") y = 0;
  if (mode === "bottom") y = sourceHeight - height;
  if (mode === "focal") {
    x = (sourceWidth - width) * Math.max(0, Math.min(1, focal.x));
    y = (sourceHeight - height) * Math.max(0, Math.min(1, focal.y));
  }
  return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) };
}

export function fitOutputSize(sourceWidth, sourceHeight, width, height) {
  if (![sourceWidth, sourceHeight, width, height].every((n) => Number.isFinite(n) && n > 0)) throw new Error("Invalid dimensions");
  const targetRatio = width / height;
  const sourceRatio = sourceWidth / sourceHeight;
  let outputWidth = width;
  let outputHeight = height;
  if (Math.abs(targetRatio - sourceRatio) > 0.0001) {
    if (sourceRatio > targetRatio) {
      outputHeight = Math.round(outputWidth / targetRatio);
    } else {
      outputWidth = Math.round(outputHeight * targetRatio);
    }
  }
  return { width: Math.max(1, Math.round(outputWidth)), height: Math.max(1, Math.round(outputHeight)) };
}

export async function exportCroppedImage(blob, { ratio, mode = "center", focal, width, height, format = "image/png", quality = 0.92 } = {}) {
  if (!blob || typeof blob !== "object") throw new Error("Image blob is required");
  if (!["image/jpeg", "image/png", "image/webp"].includes(format)) throw new Error("Unsupported output format");
  const url = URL.createObjectURL(blob);
  try {
    const image = await new Promise((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("Image decode failed"));
      element.src = url;
    });
    const targetRatio = ratio || (width && height ? width / height : image.naturalWidth / image.naturalHeight);
    const crop = cropRect(image.naturalWidth, image.naturalHeight, targetRatio, mode, focal);
    const output = fitOutputSize(crop.width, crop.height,
      width || crop.width, height || Math.round((width || crop.width) / targetRatio));
    const canvas = document.createElement("canvas");
    canvas.width = output.width;
    canvas.height = output.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas unavailable");
    context.drawImage(image, crop.x, crop.y, crop.width, crop.height, 0, 0, output.width, output.height);
    return await new Promise((resolve, reject) => canvas.toBlob((result) =>
      result ? resolve(result) : reject(new Error("Export failed")), format, quality));
  } finally { URL.revokeObjectURL(url); }
}
