import { validateBuild } from './buildValidator.js';

export const libraryKey = (userId, mode) => 'tl-builds-v1:' + (userId || 'guest') + ':' + mode;
const prefix = '#build=';
const limit = 24000;

export function getLibrary(key) {
  try {
    const rows = JSON.parse(localStorage.getItem(key) ?? '[]');
    if (Array.isArray(rows) && rows.every(row => typeof row?.id === 'string' &&
      typeof row.name === 'string' && row.build && typeof row.build.weaponId === 'string')) {
      return rows;
    }
  } catch { /* Оставляем данные как есть при повреждении или блокировке хранилища. */ }
  return null;
}

export function checkSnapshot(snapshot, weapons, modsById) {
  const weapon = weapons.find(w => w.id === snapshot?.weaponId);
  const parts = snapshot?.installed;
  if (!weapon || typeof parts !== 'object' || !parts || Array.isArray(parts)) return null;
  const entries = Object.entries(parts);
  if (entries.length > 160 || entries.some(([key, id]) =>
    !key.startsWith('/') || key.length > 512 || typeof id !== 'string' || !modsById.has(id))) return null;
  if (!validateBuild(weapon, parts, modsById).compatible) return null;
  return { weaponId: weapon.id, installed: { ...parts } };
}

export function shareUrl(location, { weaponId, installed }) {
  const content = new TextEncoder().encode(JSON.stringify([1, weaponId, installed]));
  if (content.length > limit * 0.75) throw new Error('Сборка слишком велика для ссылки.');
  const url = new URL(location);
  url.search = '';
  url.hash = prefix + btoa(String.fromCharCode(...content)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  return url.href;
}

export function readBuildHash(hash, weapons, modsById) {
  if (!hash.startsWith(prefix)) return undefined;
  const payload = hash.slice(prefix.length);
  if (payload.length > limit || !/^[a-zA-Z0-9_-]+$/.test(payload)) return null;
  try {
    const bytes = Uint8Array.from(atob(payload.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
    const [version, weaponId, installed] = JSON.parse(new TextDecoder().decode(bytes));
    return version === 1 ? checkSnapshot({ weaponId, installed }, weapons, modsById) : null;
  } catch {
    return null;
  }
}
