const memoryCache = new Map();

const PREFIX = "galaxa-stock-v2:";
const DEFAULT_TTL = 600000; // 10 minutes

export function getCached(key) {
  const now = Date.now();
  const memoryItem = memoryCache.get(key);

  if (memoryItem && memoryItem.exp > now) {
    return memoryItem.value;
  }

  if (memoryItem) {
    memoryCache.delete(key);
  }

  try {
    const storedItem = JSON.parse(
      sessionStorage.getItem(PREFIX + key) || "null"
    );

    if (storedItem && storedItem.exp > now) {
      memoryCache.set(key, storedItem);
      return storedItem.value;
    }

    if (storedItem) {
      sessionStorage.removeItem(PREFIX + key);
    }
  } catch {
    // Storage may be unavailable in private browsing.
  }

  return null;
}

export function setCached(key, value, ttl = DEFAULT_TTL) {
  const item = {
    value,
    exp: Date.now() + ttl
  };

  memoryCache.set(key, item);

  try {
    sessionStorage.setItem(PREFIX + key, JSON.stringify(item));
  } catch {
    // Continue with in-memory caching.
  }
}
