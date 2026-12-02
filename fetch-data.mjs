import { mkdir, writeFile } from 'node:fs/promises';
import { loadWeaponsLive, loadModsLive } from './src/api.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function retry(name, fn, tries = 6, delay = 20000) {
  for (let i = 1; i <= tries; i++) {
    try {
      return await fn();
    } catch (e) {
      const msg = String(e.message).replace(/\s+/g, ' ').slice(0, 120);
      console.log(`${name}: попытка ${i}/${tries} не удалась: ${msg}`);
      if (!msg.includes('unavailable') || i === tries) throw e;
      await sleep(delay);
    }
  }
}

async function fromGraphQL() {
  const weapons = await retry('Оружие', loadWeaponsLive);
  const mods = await retry('Модули', loadModsLive);
  return { weapons, mods };
}

// Переводы названий для запасной выгрузки: сначала русские, потом английские
async function loadNames() {
  for (const lang of ['ru', 'en']) {
    try {
      const r = await fetch(`https://json.tarkov.dev/regular/items_${lang}`);
      if (!r.ok) {
        console.log(`items_${lang}: HTTP ${r.status}`);
        continue;
      }
      const t = await r.json();
      const d = t.data ?? t;
      console.log(`Переводы: items_${lang}, примеры ключей:`, Object.keys(d).slice(0, 3));
      return d;
    } catch (e) {
      console.log(`items_${lang}:`, e.message);
    }
  }
  return {};
}

function makeNamer(d) {
  return (i, field) => {
    const key = i[field];
    if (typeof d[key] === 'string') return d[key];
    const o = d[i.id];
    if (o && typeof o[field] === 'string') return o[field];
    return key;
  };
}

// Запасной вариант: большая JSON-выгрузка
async function fromJson() {
  const res = await fetch('https://json.tarkov.dev/regular/items');
  if (!res.ok) throw new Error('JSON: HTTP ' + res.status);
  const raw = await res.json();
  const src = raw.data?.items ?? raw.items ?? raw;
  const list = Array.isArray(src) ? src : Object.values(src);

  const namer = makeNamer(await loadNames());

  const ids = (a) =>
    (a || []).map((x) => ({ id: typeof x === 'string' ? x : x.id }));

  const norm = (i) => ({
    id: i.id,
    name: namer(i, 'name'),
    shortName: namer(i, 'shortName'),
    iconLink: i.iconLink || '',
    iconLinkFallback: i.iconLinkFallback || '',
    gridImageLink: i.gridImageLink || '',
    gridImageLinkFallback: i.gridImageLinkFallback || '',
    baseImageLink: i.baseImageLink || '',
    inspectImageLink: i.inspectImageLink || '',
    image512pxLink: i.image512pxLink || '',
    image8xLink: i.image8xLink || '',
    imageLink: i.imageLink || '',
    imageLinkFallback: i.imageLinkFallback || '',
    weight: i.weight,
    conflictingItems: ids(i.conflictingItems),
    properties: {
      ...(i.properties || {}),
      slots: (i.properties?.slots || []).map((s) => ({
        id: s.id,
        name: s.name,
        nameId: s.nameId,
        filters: { allowedItems: ids(s.filters?.allowedItems) },
      })),
    },
  });

  const has = (i, t) => (i.types || []).includes(t);

  const weapons = list.filter((i) => has(i, 'gun')).map(norm);
  const mods = list.filter((i) => has(i, 'mods')).map(norm);

  const p = weapons[0]?.properties;
  if (!p || p.recoilVertical === undefined || p.defaultErgonomics === undefined) {
    console.log('Поля предмета:', Object.keys(list[0] || {}));
    console.log('Поля свойств оружия:', p ? Object.keys(p) : 'оружие не найдено');
    throw new Error('Структура JSON отличается от ожидаемой');
  }
  if (/ Name$/.test(weapons[0].name || '')) {
    console.log('Внимание: названия не переведены, остались ключи вида:', weapons[0].name);
  }
  return { weapons, mods };
}

// Загрузка стандартных оружейных пресетов
async function loadPresets() {
  const res = await fetch('https://json.tarkov.dev/regular/items');
  if (!res.ok) throw new Error('Не удалось загрузить пресеты: HTTP ' + res.status);

  const raw = await res.json();
  const src = raw.data?.items ?? raw.items ?? raw;
  const list = Array.isArray(src) ? src : Object.values(src);

  return list
    .filter((item) =>
      (item.types || []).includes('preset') &&
      item.properties?.baseItem &&
      item.properties?.default === true
    )
    .map((item) => ({
      id: item.id,
      baseItem: item.properties.baseItem,
      iconLink: item.iconLink || '',
      iconLinkFallback: item.iconLinkFallback || '',
      gridImageLink: item.gridImageLink || '',
      gridImageLinkFallback: item.gridImageLinkFallback || '',
      baseImageLink: item.baseImageLink || '',
      inspectImageLink: item.inspectImageLink || '',
      image512pxLink: item.image512pxLink || '',
      image8xLink: item.image8xLink || '',
      imageLink: item.imageLink || '',
      imageLinkFallback: item.imageLinkFallback || '',
    }));
}
let data;
try {
  if (process.argv.includes('--json')) throw new Error('пропуск основного API');
  data = await fromGraphQL();
  console.log('Данные получены из основного API');
} catch (e) {
  console.log('Основной API не сработал, пробую запасную выгрузку JSON...');
  data = await fromJson();
  console.log('Данные получены из запасной JSON-выгрузки');
}

const presets = await loadPresets();

await mkdir('public/data', { recursive: true });
await writeFile('public/data/weapons.json', JSON.stringify(data.weapons));
await writeFile('public/data/mods.json', JSON.stringify(data.mods));
await writeFile('public/data/presets.json', JSON.stringify(presets));
console.log('Стандартные пресеты:', presets.length);
console.log('Оружие:', data.weapons.length);
console.log('Модули:', data.mods.length);
const hasImage = (item) => Boolean(
  item.iconLink || item.iconLinkFallback || item.gridImageLink ||
  item.gridImageLinkFallback || item.image512pxLink || item.inspectImageLink ||
  item.baseImageLink || item.image8xLink || item.imageLink || item.imageLinkFallback
);
const weaponImages = data.weapons.filter(hasImage).length;
const modImages = data.mods.filter(hasImage).length;
console.log(`Изображения оружия: ${weaponImages}/${data.weapons.length}`);
console.log(`Изображения модулей: ${modImages}/${data.mods.length}`);
console.log('Пример:', data.weapons[0]?.name, '|', data.weapons[0]?.shortName);
if (weaponImages === 0 || modImages === 0) {
  console.warn('ВНИМАНИЕ: API не вернул ссылки на изображения. Проверьте источник данных и повторите выгрузку.');
}
