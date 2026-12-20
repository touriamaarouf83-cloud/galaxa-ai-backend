import React, { useEffect, useMemo, useRef, useState } from "react";
import StockMediaCard from "./StockMediaCard";
import StockMediaFilters from "./StockMediaFilters";
import { searchStockProvider, deduplicateMedia } from "../../stock";
import { stockMessages } from "../../stock/messages";
import { licenseCategory } from "../../stock/licenseCategory";
import "./StockMediaBrowser.css";

const PROVIDERS = ["wikimedia", "archive", "nasa", "polyhaven", "pixabay", "freesound"];

function matchesOrientation(item, orientation) {
  if (orientation === "all") return true;
  if (!item.width || !item.height) return false;
  const ratio = item.width / item.height;
  return orientation === "landscape" ? ratio >= 1.5 : ratio <= 0.75;
}

export default function StockMediaBrowser({ onSelectMedia, onLanguageChange, pageSize = 40, initialLanguage = "ar", apiBaseUrl, request }) {
  const [language, setLanguage] = useState(initialLanguage === "en" ? "en" : "ar");
  const t = stockMessages(language);
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [items, setItems] = useState([]);
  const [type, setType] = useState("all");
  const [orientation, setOrientation] = useState("all");
  const [license, setLicense] = useState("all");
  const [status, setStatus] = useState({});
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(0);
  const [translation, setTranslation] = useState(null);
  const current = useRef(null);
  useEffect(() => () => current.current?.abort(), []);

  async function search(value, nextPage = 0, mediaType = type) {
    const original = String(value ?? "").trim();
    if (!original) return;
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    setLoading(true);
    setQuery(original);
    if (nextPage === 0) { setItems([]); setTranslation(null); }
    setStatus(Object.fromEntries(PROVIDERS.map((id) => [id, "loading"])));
    try {
      await Promise.allSettled(PROVIDERS.map(async (provider) => {
        try {
          const result = await searchStockProvider(provider, original, {
            page: nextPage, type: mediaType, limit: pageSize, signal: controller.signal, baseUrl: apiBaseUrl, request
          });
          if (controller.signal.aborted) return;
          setTranslation(result.query);
          setItems((previous) => deduplicateMedia([...previous, ...result.items]));
          const status = result.providers?.[provider]?.status;
          setStatus((previous) => ({ ...previous, [provider]: ["partial", "skipped", "unavailable"].includes(status) ? status : "success" }));
        } catch {
          if (!controller.signal.aborted) setStatus((previous) => ({ ...previous, [provider]: "error" }));
        }
      }));
      if (!controller.signal.aborted) setPage(nextPage);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  const visible = useMemo(() => items.filter((item) =>
    (type === "all" || item.type === (type === "sfx" ? "audio" : type)) && matchesOrientation(item, orientation) &&
    (license === "all" || licenseCategory(item) === license)
  ), [items, type, orientation, license]);
  const failed = query && PROVIDERS.every((id) => status[id] === "error");

  return (
    <section className="galaxa-stock" lang={language} dir={language === "ar" ? "rtl" : "ltr"}>
      <header className="stock-header">
        <div><small>{t.brand}</small><h2>{t.library}</h2><p>{t.description}</p></div>
        <label className="stock-language">{t.language}
          <select value={language} onChange={(event) => {
            setLanguage(event.target.value);
            onLanguageChange?.(event.target.value);
          }}>
            <option value="ar">العربية</option><option value="en">English</option>
          </select>
        </label>
      </header>
      <StockMediaFilters type={type} setType={(value) => {
        setType(value);
        if (query) void search(query, 0, value);
      }} orientation={orientation}
        license={license} setLicense={setLicense}
        setOrientation={setOrientation} query={input} setQuery={setInput}
        language={language} onPreset={(preset) => {
          setInput(preset.query);
          setType(preset.type);
          void search(preset.query, 0, preset.type);
        }}
        onSearch={(value) => search(value)} t={t} />
      {query && <div className="stock-provider-status" aria-live="polite">
        {PROVIDERS.map((id) => <span key={id} className={"status-" + status[id]}>
          {t.providers[id]} · {t.states[status[id] || "idle"]}
        </span>)}
      </div>}
      {query && <div className="stock-results-count"><bdi>{query}</bdi> · {visible.length} {t.results}</div>}
      {translation?.status === "untranslated" && <p>{t.translationUnavailable}</p>}
      {translation?.status === "failed" && <p>{t.translationUnavailable}</p>}
      {visible.length > 0 ? <div className="stock-grid">
        {visible.map((item) => <StockMediaCard key={item.id} item={item} onSelect={onSelectMedia} t={t} />)}
      </div> : <div className="stock-empty" role="status">
        {loading ? t.loading : failed ? t.failed : query ? t.empty : t.initial}
      </div>}
      {query && !failed && <footer className="stock-footer">
        <button type="button" disabled={loading} onClick={() => search(query, page + 1)}>
          {loading ? t.loading : t.more}
        </button>
      </footer>}
    </section>
  );
}
