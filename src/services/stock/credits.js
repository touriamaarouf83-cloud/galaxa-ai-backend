export function buildYouTubeCredits(timelineItems = []) {
  const seen = new Set();
  const lines = [];

  for (const entry of timelineItems) {
    const media = entry?.media || entry;

    if (!media?.id || seen.has(media.id)) {
      continue;
    }

    seen.add(media.id);

    lines.push(
      media.attributionText ||
      `${media.title || "Untitled"} — ` +
      `${media.creator || "Creator not identified"} ` +
      `(${media.source || "Unknown source"}). ` +
      `${media.license || "License unverified"}.`
    );
  }

  return lines.join("\n");
}
