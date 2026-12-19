import React, { useState } from "react";

export default function ClipInspector({ clip, onUpdate }) {
  const [start, setStart] = useState(String(clip.start));
  const [duration, setDuration] = useState(String(clip.duration));
  const [offset, setOffset] = useState(String(clip.offset));
  const [text, setText] = useState(clip.text || "");
  return <form className="studio-inspector" onSubmit={(event) => {
    event.preventDefault();
    onUpdate({ type: "update", id: clip.id, start: Number(start), duration: Number(duration), offset: Number(offset), text });
  }}>
    <label>البداية (ث) <input type="number" min="0" step="0.1" required value={start} onChange={(e) => setStart(e.target.value)} /></label>
    <label>المدة (ث) <input type="number" min="0.1" step="any" required value={duration} onChange={(e) => setDuration(e.target.value)} /></label>
    <label>إزاحة المصدر (ث) <input type="number" min="0" step="any" required value={offset} onChange={(e) => setOffset(e.target.value)} /></label>
    {clip.text != null && <label>النص <input required value={text} onChange={(e) => setText(e.target.value)} /></label>}
    <button>تطبيق التعديل</button>
  </form>;
}
