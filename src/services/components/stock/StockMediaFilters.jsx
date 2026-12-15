import React from "react";

const quickSearches = [
  "Nature",
  "Technology",
  "Space",
  "Business",
  "Abstract",
  "Sound Effects"
];

export default function StockMediaFilters({
  type,
  setType,
  orientation,
  setOrientation,
  query,
  setQuery,
  onSearch
}) {
  return (
    <div className="stock-filters">
      <form
        className="stock-search"
        onSubmit={(event) => {
          event.preventDefault();
          onSearch(query);
        }}
      >
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search footage, photography, sound..."
        />

        <button type="submit">
          Search
        </button>
      </form>

      <div className="stock-filter-row">
        <div className="stock-filter-group">
          {["all", "image", "video", "audio"].map((item) => (
            <button
              key={item}
              type="button"
              className={type === item ? "active" : ""}
              onClick={() => setType(item)}
            >
              {item === "all"
                ? "All media"
                : item.charAt(0).toUpperCase() + item.slice(1)}
            </button>
          ))}
        </div>

        <select
          value={orientation}
          onChange={(event) => setOrientation(event.target.value)}
        >
          <option value="all">All orientations</option>
          <option value="landscape">Landscape 16:9</option>
          <option value="portrait">Portrait 9:16</option>
        </select>
      </div>

      <div className="stock-quick-searches">
        {quickSearches.map((item) => (
          <button
            type="button"
            key={item}
            onClick={() => {
              setQuery(item);
              onSearch(item);
            }}
          >
            {item}
          </button>
        ))}
      </div>
    </div>
  );
}
