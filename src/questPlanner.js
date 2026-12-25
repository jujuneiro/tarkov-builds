import { objectiveKey, itemKey } from './questProgress.js';
import { TRADERS } from './playerProfile.js';

const compare = {
  '>=': (a, b) => a >= b, '<=': (a, b) => a <= b, '<': (a, b) => a < b,
  '>': (a, b) => a > b, '=': (a, b) => a === b,
};
const known = value => value !== '' && value != null && Number.isFinite(Number(value));

export function planQuests(tasks, progress, profile) {
  const byId = new Map(tasks.map(t => [t.id, t]));
  const done = new Set(progress.completed);
  const started = new Set(Object.keys(progress.checks).filter(k => progress.checks[k]).map(k => k.split(':')[0]));
  const pending = tasks.filter(task => !done.has(task.id)).map(task => {
    const p = task.planning;
    const reasons = [];
    const missing = [];
    if (task.level > 0 && (!known(profile?.playerLevel) || Number(profile.playerLevel) < task.level)) {
      reasons.push('Уровень ' + task.level);
    }
    if (!p) reasons.push('Нужна проверка условий вручную');
    for (const req of p?.required ?? []) {
      const status = req.status ?? [];
      if (done.has(req.id) && status.includes('complete')) continue;
      if (!done.has(req.id) && started.has(req.id) && status.includes('active')) continue;
      if (status.includes('complete') && byId.has(req.id)) missing.push(req.id);
      else reasons.push((byId.get(req.id)?.name ?? 'Предыдущее задание') +
        (status.includes('failed') ? ' · нужен провал' : ' · проверь статус'));
    }
    for (const rule of p?.traders ?? []) {
      const value = rule.type === 'level' ? profile?.traders?.[rule.id] :
        rule.type === 'reputation' ? profile?.traderReputation?.[rule.id] : null;
      if (!known(value) || !compare[rule.comparison]?.(Number(value), rule.value)) {
        const trader = TRADERS.find(t => t.id === rule.id)?.name ?? 'Торговец';
        reasons.push(trader + (rule.type === 'level' ? ' · лояльность ' : ' · репутация ') +
          rule.comparison + ' ' + rule.value);
      }
    }
    if (p?.faction && p.faction !== 'Any') reasons.push('Фракция ' + p.faction);
    if (p?.delay) reasons.push('Проверь таймер в игре');
    for (const type of p?.extra ?? []) {
      reasons.push(type === 'dialogue' ? 'Диалог с торговцем' : 'Дополнительное условие в игре');
    }
    const active = started.has(task.id);
    return { task, missing, reasons, active };
  });
  const ready = new Set(pending.filter(r => r.active || (!r.missing.length && !r.reasons.length)).map(r => r.task.id));
  const groups = { available: [], next: [], later: [] };
  for (const row of pending) {
    const id = row.task.id;
    const group = ready.has(id) ? 'available' :
      row.missing.length && row.missing.every(prev => ready.has(prev)) ? 'next' : 'later';
    groups[group].push({
      task: row.task,
      reasons: row.active ? ['В процессе'] : [
        ...row.missing.map(prev => 'После «' + byId.get(prev).name + '»'), ...row.reasons,
      ],
    });
  }
  return groups;
}

export function requiredItems(tasks, progress) {
  const done = new Set(progress.completed);
  const combined = new Map();
  for (const task of tasks) {
    if (done.has(task.id)) continue;
    const perTask = new Map();
    task.objectives.forEach((objective, i) => {
      const key = objectiveKey(task, objective, i);
      if (objective.optional || progress.checks[key]) return;
      (objective.items ?? []).forEach((item, j) => {
        if (item.name === 'Предмет' || !item.name || !Number.isInteger(item.count) || item.count < 1) return;
        if (objective.items.length > 1 && progress.checks[itemKey(key, j)]) return;
        const id = item.id ?? (item.alternatives ? [...item.alternatives].sort().join(',') : item.name);
        const identity = JSON.stringify([id, item.dogTagLevel, item.minDurability, item.maxDurability]);
        const entry = perTask.get(identity) ?? { item, find: 0, consume: 0, fir: false };
        if (objective.type.startsWith('find')) entry.find += item.count;
        else entry.consume += item.count;
        entry.fir ||= item.foundInRaid;
        perTask.set(identity, entry);
      });
    });
    // Поиск и передача одного предмета в рамках одного квеста не удваивают потребность.
    for (const [identity, entry] of perTask) {
      const id = identity + ':' + entry.fir;
      const row = combined.get(id) ?? { ...entry.item, id, foundInRaid: entry.fir, count: 0, tasks: [] };
      row.count += Math.max(entry.find, entry.consume);
      row.tasks.push({ id: task.id, name: task.name });
      combined.set(id, row);
    }
  }
  return [...combined.values()].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
}
