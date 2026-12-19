export const PROJECT_ASSET_MIME = "application/x-galaxa-project-asset";

export function mediaType(file) {
  const family = file.type.split("/")[0];
  return ["image", "video", "audio"].includes(family) ? family : null;
}
export function readDuration(file, type) {
  if (type === "image") return Promise.resolve(5);
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const element = document.createElement(type);
    let timer;
    let finished = false;
    function finish(duration) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      element.removeAttribute("src");
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(duration) && duration > 0 ? duration : 5);
    }
    element.preload = "metadata";
    element.onloadedmetadata = () => finish(element.duration);
    element.onerror = () => finish(5);
    timer = setTimeout(() => finish(5), 5000);
    element.src = url;
  });
}
