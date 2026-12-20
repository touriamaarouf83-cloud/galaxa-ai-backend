import React, { useRef, useState } from "react";
import { GALAXA_STOCK_MIME } from "../../stock/dragDrop";

export default function StockMediaCard({ item, onSelect, t }) {
  const videoRef = useRef(null);
  const [audioOpen, setAudioOpen] = useState(false);
  function handleDragStart(event) {
    event.dataTransfer.setData(GALAXA_STOCK_MIME, JSON.stringify(item));
    event.dataTransfer.effectAllowed = "copy";
  }
  function stopVideo() {
    const video = videoRef.current;
    if (video) { video.pause(); video.currentTime = 0; }
  }
  return (
    <article className="stock-card" draggable={item.assetFamily !== "3d" && Boolean(item.downloadUrl)} onDragStart={handleDragStart}
      onMouseEnter={() => videoRef.current?.play().catch(() => {})} onMouseLeave={stopVideo}>
      <div className="stock-card-media">
        {item.type === "video" && item.previewUrl ? (
          <video ref={videoRef} src={item.previewUrl} poster={item.thumbnailUrl} muted loop playsInline preload="none" />
        ) : item.thumbnailUrl ? <img src={item.thumbnailUrl} alt="" loading="lazy" /> : null}
        <span className="stock-card-type">{t[item.type] || item.type}</span>
      </div>
      <div className="stock-card-info">
        <h3 title={item.title} dir="auto">{item.title}</h3>
        <p dir="auto">{item.source} · {item.license}</p>
        {item.needsReview && <small className="stock-review-warning">{t.review}</small>}
        {item.type === "audio" && item.previewUrl && (audioOpen
          ? <audio controls autoPlay src={item.previewUrl} preload="none" />
          : <button type="button" onClick={() => setAudioOpen(true)}>{t.preview}</button>)}
        {item.source === "Poly Haven" && <small>Powered by Poly Haven</small>}
        {(item.assetFamily === "3d" || !item.downloadUrl || item.source === "Pixabay") && item.sourceUrl && <a href={item.sourceUrl} target="_blank" rel="noreferrer">{t.source}</a>}
        {onSelect && item.assetFamily !== "3d" && item.downloadUrl && <button type="button" onClick={() => onSelect(item)}>{t.add}</button>}
      </div>
    </article>
  );
}
