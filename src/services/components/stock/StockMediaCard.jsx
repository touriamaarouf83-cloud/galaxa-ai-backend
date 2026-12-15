import React, { useRef } from "react";
import { GALAXA_STOCK_MIME } from "../../services/stock/dragDrop";

export default function StockMediaCard({
  item,
  onSelect
}) {
  const videoRef = useRef(null);

  function handleDragStart(event) {
    event.dataTransfer.setData(
      GALAXA_STOCK_MIME,
      JSON.stringify(item)
    );

    event.dataTransfer.effectAllowed = "copy";
  }

  function handleMouseEnter() {
    const video = videoRef.current;

    if (video) {
      video.play().catch(() => {});
    }
  }

  function handleMouseLeave() {
    const video = videoRef.current;

    if (video) {
      video.pause();
      video.currentTime = 0;
    }
  }

  return (
    <article
      className="stock-card"
      draggable
      onDragStart={handleDragStart}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <div className="stock-card-media">
        {item.type === "video" && item.previewUrl ? (
          <video
            ref={videoRef}
            src={item.previewUrl}
            poster={item.thumbnailUrl}
            muted
            loop
            playsInline
            preload="none"
          />
        ) : (
          <img
            src={item.thumbnailUrl}
            alt={item.title}
            loading="lazy"
          />
        )}

        <span className="stock-card-type">
          {item.type}
        </span>
      </div>

      <div className="stock-card-info">
        <h3 title={item.title}>
          {item.title}
        </h3>

        <p>
          {item.source} · {item.license}
        </p>

        {item.needsReview && (
          <small className="stock-review-warning">
            Check usage rights before publishing
          </small>
        )}

        <button
          type="button"
          onClick={() => onSelect?.(item)}
        >
          Add to timeline
        </button>
      </div>
    </article>
  );
}
