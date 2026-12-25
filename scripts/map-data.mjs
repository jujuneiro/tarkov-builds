// One offline file per map and game mode. World coordinates are preserved, including Y.
const point = p => [p.x, p.y, p.z];
const valid = p => p && [p.x, p.y, p.z].every(Number.isFinite);
const inside = (n, a, b) => n >= Math.min(a, b) && n <= Math.max(a, b);
export function getFloor([x, y, z], floors) {
  return floors.findIndex(f => f.extents?.some(e =>
    inside(y, ...e.height) && (!e.bounds?.length ||
      e.bounds.some(([a,b]) => inside(x,a[0],b[0]) && inside(z,a[1],b[1]))))) + 1;
}

export function normalizeMap({ data, ru, tasks, taskRu, items, itemRu, map, base, date, localTasks }) {
  const layers = new Map(), lookup = new Map(), names = {}, missing = new Set();
  const title = (token, fallback) => ru[token] || fallback;
  const item = id => {
    const key = items[id]?.name ?? items[id];
    const n = itemRu[key] || itemRu[id + ' Name'] || id;
    names[id] = n;
    return n;
  };
  const layer = (id, label, group, icon = id) => {
    if (!layers.has(id)) layers.set(id, {id, label, group, icon});
    return id;
  };
  const add = (kind, position, attrs = {}, outline) => {
    if (!valid(position)) return;
    const p = point(position);
    const key = kind + '/' + p.join('/');
    if (!lookup.has(key)) {
      const obj = {kind, p, floor: getFloor(p, base.floors), ...attrs};
      if (outline?.length >= 3 && outline.every(v => Number.isFinite(v.x) && Number.isFinite(v.z))) {
        obj.shape = outline.map(v => [v.x, v.z]);
      }
      lookup.set(key, obj);
    }
    return lookup.get(key);
  };
  const labels = {pmc:'ЧВК',scav:'Диких',all:'всех сторон',none:'без указанной фракции'};
  for (const side of ['pmc','scav','all','none']) {
    for (const s of map.spawns.filter(s => s.categories.includes('player') && s.sides.includes(side))) {
      add(layer(side === 'none' ? 's-unknown' : side, 'Спавн ' + labels[side], 'Спавны'), s.position);
    }
  }
  for (const b of map.bosses) {
    const mob = b.mob;
    const n = title(data.mobs[mob]?.name, mob);
    const bot = /^pmc(BEAR|USEC)$/i.test(mob);
    const icon = mob === 'PmcBot' ? 'raider' : bot ? 'pmc' : 'boss';
    const coords = b.spawnLocations.flatMap(l => l.positions ?? []);
    if (!coords.length) missing.add(n);
    for (const p of coords) add(layer('ai-' + mob, n + (bot ? ' · ИИ' : ''), 'Боссы и ИИ', icon), p);
  }
  const controls = new Map(map.switches.map(s => [s.id,title(s.name,'Рубильник')]));
  const switchName = id => controls.get(id?.switch ?? id) ?? 'Неизвестный рубильник';
  for (const e of map.extracts) {
    const faction = ['pmc','scav','shared'].includes(e.faction) ? e.faction : 'unknown';
    const name = faction === 'shared' ? 'Общий выход' : 'Выход ' + (labels[faction] || 'без указанной фракции');
    const need = e.transferItem;
    const rules = [];
    if (need?.item) rules.push('Требуется ' + item(need.item) + ' × ' + need.count);
    if (e.switches?.length) rules.push('Рубильники — ' + e.switches.map(switchName).join(', '));
    else if (e.switch) rules.push('Требуется переключатель');
    if (!rules.length) rules.push('Условия не указаны в данных. Проверьте требования в рейде.');
    add(layer('ex-'+faction,name,'Выходы и переходы'),e.position,
      {name:title(e.name,name),note:rules.join(' · ')},e.outline);
  }
  for (const t of map.transits) {
    const target = data.maps[t.map];
    add(layer('transit','Переход между картами','Выходы и переходы'),t.position,
      {name:title(t.description, title(target?.name,'Переход')), destination:target?.normalizedName},t.outline);
  }
  const quests = new Map(localTasks.map(t => [t.id,t]));
  for (const t of Object.values(tasks)) {
    const task = quests.get(t.id);
    for (const o of t.objectives) {
      const spots = [...(o.zones ?? []).filter(z => z.map === map.id),
        ...(o.possibleLocations ?? []).filter(l => l.map === map.id)
          .flatMap(l => (l.positions ?? []).map(position => ({position})))];
      for (const z of spots) {
        const marker = add(layer('quest','Цель квеста','Задания'),z.position,{targets:[]},z.outline);
        if (!marker || marker.targets.some(d => d.id === t.id && d.objective === o.id)) continue;
        marker.targets.push({id:t.id, objective:o.id, name:task?.name ?? taskRu[t.name] ?? t.id,
          text:task?.objectives.find(d => d.id === o.id)?.description ?? taskRu[o.description] ?? ''});
      }
    }
  }
  const keys = new Set();
  for (const d of map.locks) {
    const trunk = d.lockType === 'trunk';
    if (d.key) keys.add(d.key);
    add(layer(trunk?'trunk':'door',trunk?'Запертый багажник':'Запертая дверь','Замки и механизмы'),d.position,
      {note:(d.key ? 'Ключ — '+item(d.key) : 'Ключ не указан')+(d.needsPower?' · Требуется питание':'')});
  }
  for (const s of map.switches) {
    const notes = [];
    if (s.activatedBy) notes.push('Сначала — '+switchName(s.activatedBy));
    if (s.activates?.length) notes.push('Связанные устройства — '+s.activates.map(switchName).join(', '));
    add(layer('switch','Рубильник','Замки и механизмы'),s.position,{name:controls.get(s.id), note:notes.join(' · ')},s.outline);
  }
  for (const h of map.hazards) {
    const [id,label] = ({minefield:['mine','Минное поле'],sniper:['sniper','Снайпер']})[h.hazardType] ?? ['hazard','Опасная зона'];
    add(layer(id,label,'Опасности'),h.position,{name:title(h.name,label)},h.outline);
  }
  const containers = new Map(Object.values(data.lootContainers).map(t => [t.id,title(t.name,t.normalizedName)]));
  for (const c of map.lootContainers) {
    const id = c.lootContainer;
    const obj = add(layer(id,containers.get(id) ?? id,'Контейнеры'),c.position);
    if (obj) obj.amount = (obj.amount ?? 0)+1;
  }
  for (const c of map.lootLoose) {
    const ids = [...new Set(c.items || [])];
    ids.forEach(item);
    add(layer('loose','Россыпной лут','Лут'),c.position,{items:ids});
    const found = ids.filter(id=>keys.has(id));
    if (found.length) add(layer('key','Ключи от замков карты','Замки и механизмы'),c.position,{items:found});
  }
  const list = [...layers.values()];
  for (const l of list) if (l.group==='Контейнеры' && [...containers.values()].filter(n=>n===l.label).length>1)
    l.label += ' · '+l.id.slice(-6).toUpperCase();
  const points = [...lookup.values()];
  if (!points.length) throw Error('Нет координат '+map.normalizedName);
  return {slug:map.normalizedName,name:title(map.name,map.normalizedName),date,base,layers:list,points,names,
    missing:[...missing].filter(n=>!list.some(l=>l.label.startsWith(n)))};
}
