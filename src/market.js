const API_BASE = 'https://json.tarkov.dev';
const CACHE_TTL = 5 * 60 * 1000;

const cache = new Map();

async function fetchJson(url) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    throw new Error(`Tarkov.dev: HTTP ${response.status}`);
  }

  return response.json();
}

export async function loadEconomyData(mode) {
  const apiMode = mode === 'pve' ? 'pve' : 'regular';
  const cached = cache.get(apiMode);

  if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
    return cached.data;
  }

  const [itemsResponse, tradersResponse] = await Promise.all([
    fetchJson(`${API_BASE}/${apiMode}/items`),
    fetchJson(`${API_BASE}/${apiMode}/traders`),
  ]);

  const items = itemsResponse?.data?.items;
  const traders = tradersResponse?.data;

  if (!items || !traders) {
    throw new Error('Tarkov.dev вернул неполные данные экономики');
  }

  const data = {
    items,
    traders,
    loadedAt: Date.now(),
    mode: apiMode,
  };

  cache.set(apiMode, {
    data,
    timestamp: Date.now(),
  });

  return data;
}

export function clearEconomyCache(mode) {
  if (mode) {
    cache.delete(mode === 'pve' ? 'pve' : 'regular');
  } else {
    cache.clear();
  }
}
