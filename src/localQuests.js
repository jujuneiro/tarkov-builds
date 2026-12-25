// Share the same immutable local snapshot across maps and the planner.
// Server edits and player progress are kept outside the cache.
const loads = new Map();
export function loadQuests(mode) {
  const key = mode === 'pve' ? 'pve' : 'pvp';
  if (!loads.has(key)) {
    const request = fetch(import.meta.env.BASE_URL + 'data/quests-' + key + '.json', {signal: AbortSignal.timeout(12000)})
      .then(async res => {
        if (!res.ok) throw Error('Не удалось загрузить задания.');
        const {tasks} = await res.json();
        if (!Array.isArray(tasks) || !tasks.length || tasks.some(t => !t?.id || !t.name || !Array.isArray(t.objectives))) {
          throw Error('Не удалось прочитать список заданий.');
        }
        return tasks;
      }).catch(error => {
        loads.delete(key);
        throw error;
      });
    loads.set(key,request);
  }
  return loads.get(key);
}
