import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { validateBuild } from '../src/buildValidator.js';
import { generateMetaBuild } from '../src/metaGenerator.js';

const load = async (name) => JSON.parse(await readFile(
  new URL(`../public/data/${name}.json`, import.meta.url), 'utf8',
));
const indexMods = (mods) => new Map(mods.map((mod) => [mod.id, mod]));
const modsById = indexMods(await load('mods'));
const weapons = (await load('weapons')).filter((weapon) =>
  weapon.properties?.caliber !== 'Caliber26x75' && weapon.properties?.slots?.length > 0,
);
const available = (price) => ({ price, status: 'available' });

for (const budget of [null, 3000]) {
  for (const priority of ['recoil', 'balance', 'ergo']) {
    test(`${weapons.length} платформ, ${priority}, ${budget ?? 'без лимита'}`, () => {
      assert.ok(weapons.length > 0);
      for (const weapon of weapons) {
        const result = generateMetaBuild(weapon, modsById, {
          priority, budget,
          getEconomy(id) {
            assert.notEqual(budget, null, 'Без лимита цены не нужны');
            assert.notEqual(id, weapon.id, 'Оружие не входит в бюджет обвеса');
            return available(1000);
          },
        });
        assert.ok(result.success, `${weapon.shortName} — ${result.reason}`);
        const check = validateBuild(weapon, result.installed, modsById);
        assert.ok(check.valid, `${weapon.shortName} — ${check.errors.join(', ')}`);
        assert.ok(check.installedCount > 0, weapon.shortName);
        if (budget !== null) {
          assert.equal(result.spent, check.installedCount * 1000);
          assert.ok(result.spent <= budget, weapon.shortName);
        }
      }
    });
  }
}

const slot = (nameId, ...ids) => ({
  nameId, filters: { allowedItems: ids.map((id) => ({ id })) },
});
const item = (id, ergonomics, slots = [], conflicts = []) => ({
  id, properties: { slots, ergonomics },
  conflictingItems: conflicts.map((other) => ({ id: other })),
});
const grip = slot('mod_pistol_grip', 'grip');
const mount = slot('mod_mount', 'mount');
const weapon = item('weapon', 0, [mount, grip]);
const parts = indexMods([item('mount', 10), item('grip', -1)]);
const fixedPrice = () => available(1000);

test('Обязательная рукоятка имеет приоритет даже с отрицательной оценкой', () => {
  const result = generateMetaBuild(weapon, parts, { budget: 1000, getEconomy: fixedPrice });
  assert.equal(result.success, true);
  assert.deepEqual(result.installed, { '/mod_pistol_grip': 'grip' });
  assert.equal(result.spent, 1000);
});

test('При нехватке денег на обязательную деталь частичная сборка не возвращается', () => {
  const result = generateMetaBuild(weapon, parts, {
    budget: 999, getEconomy: (id) => available(id === 'mount' ? 1 : 1000),
  });
  assert.equal(result.success, false);
  assert.equal(result.reason, 'required');
  assert.deepEqual(result.installed, {});
  assert.equal(result.spent, 0);
});

test('Крепление и обязательная вложенная рукоятка оплачиваются вместе', () => {
  const base = item('base', 0, [slot('mod_mount', 'adapter', 'simple')]);
  const mods = indexMods([item('adapter', 30, [grip]), item('grip', 0), item('simple', 1)]);
  const getEconomy = (id) => available(id === 'grip' ? 500 : 1000);
  const limited = generateMetaBuild(base, mods, { budget: 1499, getEconomy });
  assert.deepEqual(limited.installed, { '/mod_mount': 'simple' });
  const exact = generateMetaBuild(base, mods, { budget: 1500, getEconomy });
  assert.deepEqual(exact.installed, { '/mod_mount': 'adapter', '/mod_mount/mod_pistol_grip': 'grip' });
  assert.equal(exact.spent, 1500);
});

test('Если дорогая рукоятка требует ещё одну, генератор выбирает доступную замену', () => {
  const base = item('base', 0, [slot('mod_pistol_grip', 'adapter', 'plain')]);
  const mods = indexMods([item('adapter', 30, [grip]), item('grip', 3), item('plain', 0)]);
  const result = generateMetaBuild(base, mods, { budget: 1000, getEconomy: fixedPrice });
  assert.deepEqual(result.installed, { '/mod_pistol_grip': 'plain' });
});

test('Нельзя потратить бюджет первого обязательного слота в ущерб второму', () => {
  const base = item('base', 0, [slot('mod_pistol_grip_000', 'expensive', 'plain'), grip]);
  const mods = indexMods([item('expensive', 20), item('plain', 1), item('grip', 1)]);
  const result = generateMetaBuild(base, mods, {
    budget: 2000, getEconomy: (id) => available(id === 'expensive' ? 1500 : 1000),
  });
  assert.deepEqual(result.installed, { '/mod_pistol_grip_000': 'plain', '/mod_pistol_grip': 'grip' });
  assert.equal(result.spent, 2000);
});

test('Конфликты в обе стороны учитываются и для вложенных модулей', () => {
  const base = item('base', 0, [mount, grip], ['blocked']);
  const mods = indexMods([
    item('grip', 0, [], ['other']),
    item('mount', 1, [slot('mod_stock', 'blocked', 'reverse', 'other', 'good')]),
    item('blocked', 20), item('reverse', 30, [], ['base']), item('other', 40), item('good', 1),
  ]);
  const result = generateMetaBuild(base, mods);
  assert.equal(result.installed['/mod_mount/mod_stock'], 'good');
  assert.ok(validateBuild(base, result.installed, mods).valid);
});

test('Выбор крепления учитывает фактическую цену необязательного дочернего модуля', () => {
  const base = item('base', 0, [slot('mod_mount', 'adapter', 'simple')]);
  const mods = indexMods([item('adapter', 0, [slot('mod_stock', 'stock')]), item('stock', 30), item('simple', 1)]);
  const result = generateMetaBuild(base, mods, { budget: 1000, getEconomy: fixedPrice });
  assert.deepEqual(result.installed, { '/mod_mount': 'simple' });
});

test('Неизвестные, недоступные и некорректные предложения исключаются', () => {
  for (const offer of [
    null, available(null), available(NaN), available(Infinity), available(-1), available(0),
    { status: 'unknown', price: 1 }, { status: 'unavailable', price: 1 },
  ]) {
    const result = generateMetaBuild(weapon, parts, { budget: 1000, getEconomy: () => offer });
    assert.equal(result.success, false);
    assert.deepEqual(result.installed, {});
  }
});

test('Неверный лимит не включает безлимитный режим', () => {
  for (const budget of [0, -1, NaN, Infinity, '100']) {
    assert.equal(generateMetaBuild(weapon, parts, { budget, getEconomy: fixedPrice }).reason, 'budget');
  }
});

test('Отсутствие слотов не считается успешной сборкой', () => {
  assert.equal(generateMetaBuild(item('base', 0), parts).reason, 'empty');
});
