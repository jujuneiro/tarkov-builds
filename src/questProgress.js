export const progressKey = (mode) => `tactical-lab-quests-guest-${mode}`;

// Формат прогресса: { completed: [id квестов], checks: { 'квест:цель': true, 'квест:цель#2': true } }
// Старый формат { completed: [...] } читается без потерь.
export function readProgress(mode) {
  try {
    const value = JSON.parse(localStorage.getItem(progressKey(mode)));
    return { completed: value?.completed ?? [], checks: value?.checks ?? {} };
  } catch {
    return { completed: [], checks: {} };
  }
}

export function saveProgress(mode, value) {
  try { localStorage.setItem(progressKey(mode), JSON.stringify(value)); } catch { /* хранилище недоступно */ }
}

// Подпись галочки зависит от типа цели
const CHECK_LABELS = {
  findItem: 'Нашёл',
  findQuestItem: 'Нашёл',
  giveItem: 'Передал',
  giveQuestItem: 'Передал',
  plantItem: 'Установил',
  plantQuestItem: 'Установил',
};
export const checkLabel = (objective) => CHECK_LABELS[objective.type] ?? 'Выполнено';

export const objectiveKey = (task, objective, index) => `${task.id}:${objective.id ?? index}`;
export const itemKey = (key, itemIndex) => `${key}#${itemIndex}`;

export function taskProgress(task, checks, questDone) {
  const required = task.objectives
    .map((objective, index) => ({ objective, index }))
    .filter(({ objective }) => !objective.optional);
  const total = required.length;
  const done = questDone
    ? total
    : required.filter(({ objective, index }) => checks[objectiveKey(task, objective, index)]).length;
  return { done, total };
}

export function rewardLines(r) {
  if (!r) return [];
  const out = (r.items ?? []).map((x) => `${x.name}${x.count > 1 ? ` × ${x.count}` : ''}`);
  (r.traderStanding ?? []).forEach((x) => out.push(`${x.trader}: ${x.standing > 0 ? '+' : ''}${x.standing} репутации`));
  [
    ['traderUnlock', 'Открытие торговца'],
    ['offerUnlock', 'Открытие предмета'],
    ['craftUnlock', 'Открытие крафта'],
    ['achievement', 'Достижение'],
    ['skillLevelReward', 'Навык'],
  ].forEach(([key, title]) => { if (r[key]) out.push(`${title}: ${r[key]}`); });
  return out;
}
