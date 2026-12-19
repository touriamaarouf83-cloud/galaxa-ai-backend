import React from "react";
import { TRACKS, projectDuration } from "./model.js";
import { readGalaxaStockDrop } from "../services/stock/dragDrop.js";
import { PROJECT_ASSET_MIME } from "./media.js";

const CLIP_MIME = "application/x-galaxa-timeline-clip";
const SCALE = 40;
export default function Timeline({ project, selectedId, playhead, onSeek, onSelect, onMove, onDropAsset, onProjectAsset }) {
  const seconds = Math.max(20, Math.ceil(projectDuration(project)) + 2);
  const width = seconds * SCALE;
  function position(event) {
    return Math.max(0, Math.round((event.clientX - event.currentTarget.getBoundingClientRect().left) / SCALE * 10) / 10);
  }
  function drop(event, trackId) {
    event.preventDefault();
    const start = position(event);
    const clipId = event.dataTransfer.getData(CLIP_MIME);
    if (clipId) onMove(clipId, trackId, start);
    else if (event.dataTransfer.getData(PROJECT_ASSET_MIME)) {
      onProjectAsset(event.dataTransfer.getData(PROJECT_ASSET_MIME), trackId, start);
    } else {
      const asset = readGalaxaStockDrop(event);
      if (asset) onDropAsset(asset, trackId, start);
    }
  }
  return <div className="studio-timeline-scroll" dir="ltr">
    <div className="studio-timeline" style={{ width: width + 110 }}>
      <div className="studio-time-row">
        <div className="studio-track-label" dir="rtl">الوقت</div>
        <div className="studio-ruler" style={{ width }} onClick={(event) => onSeek(Math.min(seconds, position(event)))}>
          {Array.from({ length: Math.floor(seconds / 2) + 1 }, (_, i) => <span key={i} style={{ left: i * 2 * SCALE }}>{i * 2}s</span>)}
        </div>
      </div>
      {TRACKS.map((track) => <div className="studio-time-row" key={track.id}>
        <div className="studio-track-label" dir="rtl">{track.label}</div>
        <div className="studio-track-lane" style={{ width }} onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => drop(event, track.id)} onClick={(event) => onSeek(position(event))}>
          {project.clips.filter((clip) => clip.trackId === track.id).map((clip) => {
            const asset = project.assets.find((item) => item.id === clip.assetId);
            return <button type="button" draggable key={clip.id} dir="auto"
              className={"studio-clip " + track.type + (selectedId === clip.id ? " selected" : "")}
              style={{ left: clip.start * SCALE, width: Math.max(4, clip.duration * SCALE) }}
              onDragStart={(event) => { event.dataTransfer.setData(CLIP_MIME, clip.id); event.dataTransfer.effectAllowed = "move"; }}
              onClick={(event) => { event.stopPropagation(); onSelect(clip.id); onSeek(clip.start); }}>
              {clip.text ?? asset?.title ?? clip.id}
            </button>;
          })}
        </div>
      </div>)}
      <div className="studio-playhead" style={{ left: 110 + playhead * SCALE }} />
    </div>
  </div>;
}
