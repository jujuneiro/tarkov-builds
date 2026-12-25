const API_BASE = 'https://json.tarkov.dev';
const CACHE_TTL = 5 * 60 * 1000;
const cache = new Map();

const populated = value => value && typeof value === 'object' &&
  !Array.isArray(value) && Object.keys(value).length > 0;
function validate({ items, traders }) {
  if (!populated(items) || !populated(traders) ||
      !Object.values(traders).some(t => t?.normalizedName && Array.isArray(t.levels)) ||
      !Object.values(items).some(i => i?.lastLowPrice > 0 || i?.buyFromTrader?.length)) {
    throw new Error('Неполные данные экономики');
  }
}
async function fetchJson(url, signal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  return response.json();
}

async function readMarket(mode) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const [items, traders] = await Promise.all(['items','traders'].map(
      key => fetchJson(API_BASE + '/' + mode + '/' + key, controller.signal)));
    const data = { items: items?.data?.items, traders: traders?.data };
    validate(data);
    return { ...data, loadedAt: Date.now(), mode, offline: false };
  } catch {
    controller.abort();
    const name = mode === 'pve' ? 'pve' : 'pvp';
    const local = await fetchJson((import.meta.env?.BASE_URL ?? '/') + 'data/market-' + name + '.json',
      AbortSignal.timeout(8000));
    validate(local);
    if (local.mode !== mode || !Number.isFinite(Date.parse(local.modified))) {
      throw new Error('Некорректная локальная копия цен');
    }
    return { ...local, loadedAt: Date.parse(local.modified), offline: true };
  } finally {
    clearTimeout(timeout);
  }
}

export function loadEconomyData(mode) {
  const key = mode === 'pve' ? 'pve' : 'regular';
  const saved = cache.get(key);
  if (saved && Date.now() - saved.timestamp < CACHE_TTL) return saved.request;
  const request = readMarket(key).catch(error => {
    if (cache.get(key)?.request === request) cache.delete(key);
    throw error;
  });
  cache.set(key, { request, timestamp: Date.now() });
  return request;
}
export function clearEconomyCache(mode) {
  if (mode) cache.delete(mode === 'pve' ? 'pve' : 'regular');
  else cache.clear();
}
