import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { planQuests, requiredItems } from '../src/questPlanner.js';
import { objectiveItems } from './quest-data.mjs';

const progress = { completed: [], checks: {} };
const task = (id, previous) => ({
  id, name: id, objectives: [], level: 1,
  planning: { required: previous ? [{ id: previous, status: ['complete'] }] : [] },
});

test('Переход по цепочке и исключение выполненного задания', () => {
  const tasks = [task('A'),task('B','A'),task('C','B')];
  const start = planQuests(tasks, progress, { playerLevel: 1 });
  assert.equal(start.available[0].task.id,'A');
  assert.equal(start.next[0].task.id,'B');
  assert.equal(start.later[0].task.id,'C');
  const after = planQuests(tasks, { ...progress, completed: ['A'] }, { playerLevel: 1 });
  assert.equal(after.available[0].task.id,'B');
  assert.equal(after.next[0].task.id,'C');
  assert.equal(after.later.length,0);
});

test('Учитываются активность, условия торговца, уровень и непроверяемые ограничения', () => {
  const next = task('B','A');
  next.planning.required[0].status = ['active'];
  next.planning.traders = [{ id: 'prapor', type: 'reputation', comparison: '>=', value: 0.3 }];
  const profile = { playerLevel: 5, traderReputation: { prapor: 0.4 } };
  const active = { completed: [], checks: { 'A:1':true } };
  assert.equal(planQuests([next], active, profile).available.length,1);
  assert.equal(planQuests([next], progress, profile).available.length,0);
  assert.equal(planQuests([next], active, {}).available.length,0);
  next.planning.extra = ['dialogue'];
  assert.equal(planQuests([next], active, profile).available.length,0);
});

test('Альтернативы одной цели имеют общее количество', () => {
  const result = objectiveItems({ count: 3, items: ['a','b'] },new Map([['a','A'],['b','B']]),'Любые');
  assert.equal(result.length,1);
  assert.equal(result[0].count,3);
  assert.deepEqual(result[0].examples,['A','B']);
});

test('Найти и передать не удваивают итог, завершённые и необязательные цели не учитываются', () => {
  const goal = (type,count) => ({ type, items: [{ id:'x', name:'X', count }] });
  const tasks = [
    { ...task('A'), objectives: [goal('findItem',2), goal('giveItem',2)] },
    { ...task('B'), objectives: [goal('giveItem',3), { ...goal('giveItem',5), optional:true }] },
  ];
  assert.equal(requiredItems(tasks,progress)[0].count,5);
  assert.equal(requiredItems(tasks,{ completed:['B'],checks:{} })[0].count,2);
  assert.equal(requiredItems(tasks,{ completed:['B'],checks:{ 'A:0':true, 'A:1':true } }).length,0);
});

for (const mode of ['pvp','pve']) {
  test('Локальный снимок ' + mode + ' содержит реальные названия, количества и условия', async () => {
    const { tasks } = JSON.parse(await readFile('public/data/quests-' + mode + '.json','utf8'));
    const items = tasks.flatMap(t => t.objectives.flatMap(o => o.items));
    assert.ok(items.length > 0 && items.every(i => i.name && i.name !== 'Предмет' && i.count > 0));
    const groups = planQuests(tasks, progress, { playerLevel: 25 });
    assert.equal(Object.values(groups).flat().length, tasks.length);
    assert.ok(groups.next.length > 0 && groups.available.length > 0);
    assert.ok(requiredItems(tasks,progress).length > 0);
  });
}
