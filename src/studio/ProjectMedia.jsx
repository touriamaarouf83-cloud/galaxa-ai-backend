import React from "react";
import { PROJECT_ASSET_MIME } from "./media.js";

export default function ProjectMedia({ assets, onAdd }) {
  if (!assets.length) return null;
  return <section className="studio-panel">
    <h2>وسائط المشروع</h2>
    <div className="studio-media-bin">
      {assets.map((asset) => <div className="studio-bin-item" key={asset.id} draggable
        onDragStart={(event) => {
          event.dataTransfer.setData(PROJECT_ASSET_MIME, asset.id);
          event.dataTransfer.effectAllowed = "copy";
        }}>
        <span dir="auto">{asset.title}</span>
        <button onClick={() => onAdd(asset)}>إضافة إلى الخط الزمني</button>
      </div>)}
    </div>
  </section>;
}
