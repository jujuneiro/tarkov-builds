import { planningFields, objectiveItems } from './quest-data.mjs';
const fs = await import('node:fs/promises');
async function getJson(url) { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} ${url}`); return r.json(); }
const body = x => x?.data ?? x ?? {};
const list = (x, key) => { const v = body(x)?.[key] ?? body(x); return Array.isArray(v) ? v : Object.values(v ?? {}); };
const dict = x => body(x);
const localize = (v, d) => typeof v === 'string' ? (d[v] ?? v) : v;
const index = (xs, d) => new Map(xs.map(x => [x.id, localize(x.name ?? x.shortName ?? x.id, d)]));
for (const mode of ['regular', 'pve']) {
  console.log(`Загрузка ${mode}...`);
  const [base, ru, tb, traderRu, mb, mr, itemBase, itemRu] = await Promise.all([
    getJson(`https://json.tarkov.dev/${mode}/tasks`), getJson(`https://json.tarkov.dev/${mode}/tasks_ru`),
    getJson(`https://json.tarkov.dev/${mode}/traders`), getJson(`https://json.tarkov.dev/${mode}/traders_ru`),
    getJson(`https://json.tarkov.dev/${mode}/maps`), getJson(`https://json.tarkov.dev/${mode}/maps_ru`),
    getJson(`https://json.tarkov.dev/${mode}/items`), getJson(`https://json.tarkov.dev/${mode}/items_ru`)
  ]);
  const d = dict(ru), traders = index(list(tb, 'traders'), dict(traderRu)), maps = index(list(mb, 'maps'), dict(mr));
  const itemNames = index(list(itemBase, 'items'), dict(itemRu));
  for (const item of Object.values(body(base).questItems ?? {})) itemNames.set(item.id, d[item.name]);
  const raw = list(base, 'tasks'), names = new Map(raw.map(q => [q.id, localize(q.name, d)]));
  const tasks = raw.map(q => {
    const objectives = (q.objectives ?? []).map(o => ({
      id: o.id, description: localize(o.description, d), type: o.type ?? '', optional: !!o.optional,
      maps: (o.maps ?? []).map(m => typeof m === 'string' ? maps.get(m) ?? m : maps.get(m.id) ?? localize(m.name, d) ?? m.id),
      items: objectiveItems(o, itemNames, localize(o.description, d))
    }));
    const rewards = r => ({
      items: (r?.items ?? []).map(i => ({ name: itemNames.get(i.item) ?? i.item, count: i.count ?? 1 })),
      traderStanding: (r?.traderStanding ?? []).map(i => ({ trader: traders.get(i.trader) ?? 'Торговец', standing: i.standing })),
      traderUnlock: (r?.traderUnlock ?? []).length, offerUnlock: (r?.offerUnlock ?? []).length,
      craftUnlock: (r?.craftUnlock ?? []).length, achievement: (r?.achievement ?? []).length,
      skillLevelReward: (r?.skillLevelReward ?? []).length
    });
    return {
      id: q.id, name: localize(q.name, d), trader: traders.get(q.trader) ?? 'Неизвестный торговец',
      map: maps.get(q.map) ?? (q.map ? 'Локация не указана' : 'Любая локация'), level: q.minPlayerLevel ?? 1,
      experience: q.experience ?? 0, kappa: !!q.kappaRequired, lightkeeper: !!q.lightkeeperRequired,
      wikiLink: q.wikiLink ?? '', objectives,
      planning: planningFields(q, body(tb)),
      requirements: (q.taskRequirements ?? []).map(r => names.get(r.task ?? r.id ?? r) ?? String(r.task ?? r.id ?? r)),
      startRewards: rewards(q.startRewards), finishRewards: rewards(q.finishRewards)
    };
  });
  tasks.sort((a,b) => a.level-b.level || a.trader.localeCompare(b.trader,'ru') || a.name.localeCompare(b.name,'ru'));
  const modeName = mode === 'regular' ? 'pvp' : 'pve';
  await fs.mkdir('public/data', {recursive:true});
  await fs.writeFile(`public/data/quests-${modeName}.json`, JSON.stringify({mode:modeName, updatedAt:new Date().toISOString(), tasks}));
  console.log(`Сохранено ${tasks.length} заданий (${modeName}).`);
}
