import React, { useEffect, useRef } from "react";

function TimedMedia({ asset, time, playing, audioOnly }) {
  const ref = useRef(null);
  useEffect(() => {
    const media = ref.current;
    if (!media) return;
    const target = Math.max(0, Math.min(time, Number.isFinite(media.duration) ? media.duration : time));
    if (Math.abs(media.currentTime - target) > (playing ? 0.18 : 0.02)) {
      try { media.currentTime = target; } catch { /* Metadata has not loaded yet. */ }
    }
    if (playing) {
      if (media.paused) void media.play().catch(() => {});
    } else media.pause();
  }, [time, playing]);
  return audioOnly
    ? <audio ref={ref} src={asset} preload="metadata" />
    : <video ref={ref} src={asset} playsInline preload="metadata" />;
}
export default function Preview({ project, urls, playhead, playing }) {
  const active = project.clips.filter((clip) => playhead >= clip.start && playhead < clip.start + clip.duration);
  return <div className="studio-preview-wrap">
    <div className="studio-preview" style={{ aspectRatio: project.aspect.replace(":", " / "),
      width: "min(100%, " + (53 * Number(project.aspect.split(":")[0]) / Number(project.aspect.split(":")[1])) + "vh)" }}>
      {!active.length && <span className="studio-preview-empty">معاينة المشروع</span>}
      {active.map((clip) => {
        if (clip.text != null) return <div className="studio-preview-text" key={clip.id}>{clip.text}</div>;
        const asset = project.assets.find((item) => item.id === clip.assetId);
        const url = asset?.storage === "local" ? urls[asset.id] : asset?.url;
        if (!url) return null;
        const time = clip.offset + playhead - clip.start;
        return <div className={"studio-preview-layer layer-" + clip.trackId} key={clip.id}>
          {asset.type === "image" ? <img src={url} alt="" />
            : <TimedMedia asset={url} time={time} playing={playing} audioOnly={asset.type === "audio"} />}
        </div>;
      })}
    </div>
  </div>;
}
