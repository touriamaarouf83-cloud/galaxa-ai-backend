import React from "react";
import { STOCK_PRESETS } from "../../stock/presets.js";

export default function StockMediaFilters({ type, setType, orientation, setOrientation, license, setLicense, query, setQuery, onSearch, onPreset, language, t }) {
  return (
    <div className="stock-filters">
      <form className="stock-search" onSubmit={(event) => { event.preventDefault(); onSearch(query); }}>
        <input value={query} dir="auto" onChange={(event) => setQuery(event.target.value)}
          placeholder={t.placeholder} aria-label={t.placeholder} />
        <button type="submit" disabled={!query.trim()}>{t.search}</button>
      </form>
      <div className="stock-filter-row">
        <div className="stock-filter-group">
          {["all", "image", "video", "audio", "sfx", "3d"].map((item) => (
            <button key={item} type="button" aria-pressed={type === item}
              className={type === item ? "active" : ""} onClick={() => setType(item)}>{t[item]}</button>
          ))}
        </div>
        <select aria-label={t.orientation} value={orientation} onChange={(event) => setOrientation(event.target.value)}>
          <option value="all">{t.any}</option>
          <option value="landscape">{t.landscape}</option>
          <option value="portrait">{t.portrait}</option>
        </select>
        <select aria-label={t.license} value={license} onChange={(event) => setLicense(event.target.value)}>
          <option value="all">{t.allLicenses}</option>
          <option value="cc0">CC0</option>
          <option value="pd">Public Domain</option>
          <option value="by">CC BY</option>
          <option value="review">{t.reviewLicense}</option>
        </select>
      </div>
      <div className="stock-quick-searches">
        {STOCK_PRESETS.map((preset) => (
          <button type="button" key={preset.id} onClick={() => onPreset(preset)}>{preset[language] || preset.en}</button>
        ))}
      </div>
    </div>
  );
}
