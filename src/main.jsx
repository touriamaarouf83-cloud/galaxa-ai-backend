import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import StockMediaBrowser from "./services/components/stock/StockMediaBrowser";
import { buildYouTubeCredits } from "./services/stock/credits";

function App() {
  const [language, setLanguage] = useState("ar");
  const [clips, setClips] = useState([]);
  const [showCredits, setShowCredits] = useState(false);
  const ar = language === "ar";
  return (
    <main style={{ minHeight: "100vh", padding: 24, background: "#0b0c11", color: "#f6f5fa" }}
      dir={ar ? "rtl" : "ltr"} lang={language}>
      <StockMediaBrowser onLanguageChange={setLanguage}
        onSelectMedia={(media) => setClips((previous) => [...previous, { media }])} />
      <section className="galaxa-stock" style={{ marginTop: 20 }}>
        <h2>{ar ? "وسائط الخط الزمني التجريبي" : "Demo timeline media"}</h2>
        {clips.length === 0 && <p>{ar ? "لم تُضف وسائط بعد." : "No media added yet."}</p>}
        <ol>
          {clips.map(({ media }, index) => <li key={index}>
            <bdi>{media.title}</bdi>{" "}
            <button type="button" onClick={() => setClips((previous) => previous.filter((_, i) => i !== index))}>
              {ar ? "إزالة" : "Remove"}
            </button>
          </li>)}
        </ol>
        {clips.length > 0 && <button type="button" onClick={() => setShowCredits(!showCredits)}>
          {ar ? "عرض نسب المصادر" : "Show credits"}
        </button>}
        {showCredits && clips.length > 0 && <pre dir="auto" style={{ whiteSpace: "pre-wrap" }}>{buildYouTubeCredits(clips)}</pre>}
      </section>
    </main>
  );
}

createRoot(document.getElementById("root")).render(<App />);
