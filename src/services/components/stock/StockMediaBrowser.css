import { useMemo, useRef, useState } from "react";

import StockMediaCard from "./StockMediaCard";
import StockMediaFilters from "./StockMediaFilters";

import {
  searchStockProvider,
  rankStockResults
} from "../../services/stock";

import { translateSearchQuery } from "../../services/stock/translateQuery";

import fallback from "../../data/stock-fallback.json";

import "./StockMediaBrowser.css";

const PAGE_SIZE = 40;

function matchesOrientation(item, orientation) {
  if (orientation === "all") return true;

  if (!item.width || !item.height) return false;

  const ratio = item.width / item.height;

  if (orientation === "landscape") {
    return ratio >= 1.5;
  }

  if (orientation === "portrait") {
    return ratio <= 0.75;
  }

  return true;
}

export default function StockMediaBrowser({
  onSelectMedia,
  pageSize = PAGE_SIZE
}) {
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");

  const [items, setItems] = useState([]);

  const [type, setType] = useState("all");
  const [orientation, setOrientation] = useState("all");

  const [status, setStatus] = useState({
    wikimedia: "idle",
    archive: "idle",
    nasa: "idle"
  });

  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(0);
  const [offline, setOffline] = useState(false);

  const searchRun = useRef(0);

  async function search(searchText, nextPage = 0) {
    const searchValue = String(searchText || "").trim();

    if (!searchValue) return;

    const runId = ++searchRun.current;

    setLoading(true);
    setQuery(searchValue);
    setOffline(false);

    if (nextPage === 0) {
      setItems([]);

      setStatus({
        wikimedia: "loading",
        archive: "loading",
        nasa: "loading"
      });
    }

    try {
      const translated = await translateSearchQuery(searchValue);

      if (runId !== searchRun.current) return;

      const providers = ["wikimedia", "archive", "nasa"];

      await Promise.allSettled(
        providers.map(async (provider) => {
          try {
            const result = await searchStockProvider(
              provider,
              translated.query,
              {
                page: provider === "nasa"
                  ? nextPage + 1
                  : nextPage,
                limit: pageSize
              }
            );

            if (runId !== searchRun.current) return;

            setItems((previous) => {
              const combined = [
                ...previous,
                ...result.items
              ];

              const unique = [
                ...new Map(
                  combined.map((item) => [item.id, item])
                ).values()
              ];

              return rankStockResults(unique);
            });

            setStatus((previous) => ({
              ...previous,
              [provider]: "success"
            }));
          } catch (error) {
            if (runId !== searchRun.current) return;

            console.warn(`${provider} search failed:`, error);

            setStatus((previous) => ({
              ...previous,
              [provider]: "error"
            }));
          }
        })
      );

      if (runId !== searchRun.current) return;

      setPage(nextPage);

      setItems((previous) => {
        if (previous.length > 0) {
          return previous;
        }

        if (nextPage === 0 && fallback.items?.length) {
          setOffline(true);
          return fallback.items;
        }

        return previous;
      });
    } finally {
      if (runId === searchRun.current) {
        setLoading(false);
      }
    }
  }

  const visibleItems = useMemo(() => {
    return items.filter((item) => {
      const matchesType =
        type === "all" || item.type === type;

      const matchesOrientationFilter =
        matchesOrientation(item, orientation);

      return matchesType && matchesOrientationFilter;
    });
  }, [items, type, orientation]);

  function handleSearch(value = input) {
    setInput(value);
    search(value, 0);
  }

  return (
    <section className="galaxa-stock">
      <header className="stock-header">
        <div>
          <small>GALAXA CREATOR ASSETS</small>
          <h2>Stock Library</h2>
          <p>Find your next cinematic shot.</p>
        </div>

        <span className="stock-live-label">
          3 LIVE SOURCES
        </span>
      </header>

      <StockMediaFilters
        type={type}
        setType={setType}
        orientation={orientation}
        setOrientation={setOrientation}
        query={input}
        setQuery={setInput}
        onSearch={handleSearch}
      />

      <div className="stock-provider-status">
        {Object.entries(status).map(([provider, state]) => (
          <span
            key={provider}
            className={`status-${state}`}
          >
            {provider} · {state}
          </span>
        ))}
      </div>

      <div className="stock-results-count">
        {visibleItems.length} assets

        {query && (
          <> for “{query}”</>
        )}

        {offline && (
          <> · Offline fallback</>
        )}
      </div>

      {visibleItems.length > 0 ? (
        <div className="stock-grid">
          {visibleItems.map((item) => (
            <StockMediaCard
              key={item.id}
              item={item}
              onSelect={onSelectMedia}
            />
          ))}
        </div>
      ) : (
        <div className="stock-empty">
          {loading
            ? "Searching stock providers..."
            : "Search or choose a category to explore."}
        </div>
      )}

      {query && (
        <footer className="stock-footer">
          <button
            type="button"
            disabled={loading}
            onClick={() => search(query, page + 1)}
          >
            {loading ? "Loading..." : "Load more"}
          </button>
        </footer>
      )}
    </section>
  );
}
