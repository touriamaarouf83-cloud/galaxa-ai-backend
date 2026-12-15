import { searchWikimedia } from "./wikimedia";
import { searchArchive } from "./archive";
import { searchNASA } from "./nasa";

import { getCached, setCached } from "./stockCache";
import { normalizeMedia, rankMedia } from "./normalizeMedia";

const providers = {
  wikimedia: searchWikimedia,
  archive: searchArchive,
  nasa: searchNASA
};

export async function searchStockProvider(
  providerId,
  query,
  options = {}
) {
  const key = [
    providerId,
    query,
    options.page || 0,
    options.limit || 40
  ].join(":");

  const cached = getCached(key);

  if (cached) {
    return {
      items: cached,
      cached: true
    };
  }

  const provider = providers[providerId];

  if (!provider) {
    throw new Error(`Unknown provider: ${providerId}`);
  }

  let results;

  if (providerId === "archive") {
    const controller = new AbortController();

    const timer = setTimeout(() => {
      controller.abort();
    }, 3500);

    try {
      results = await provider(query, {
        ...options,
        signal: controller.signal
      });
    } finally {
      clearTimeout(timer);
    }
  } else {
    results = await provider(query, options);
  }

  const items = results
    .map(normalizeMedia)
    .filter((item) =>
      item.id &&
      item.thumbnailUrl &&
      item.downloadUrl
    );

  setCached(key, items);

  return {
    items,
    cached: false
  };
}

export function searchStockMedia(query, options = {}) {
  return Promise.allSettled(
    Object.keys(providers).map(async (provider) => ({
      provider,
      ...(await searchStockProvider(provider, query, options))
    }))
  );
}

export const rankStockResults = rankMedia;
