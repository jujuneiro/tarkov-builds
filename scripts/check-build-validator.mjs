import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { validateBuild } from '../src/buildValidator.js';

const weapons = JSON.parse(
  await readFile(new URL('../public/data/weapons.json', import.meta.url), 'utf8')
);
const mods = JSON.parse(
  await readFile(new URL('../public/data/mods.json', import.meta.url), 'utf8')
);

const modsById = new Map(mods.map((mod) => [mod.id, mod]));

let passed = 0;

function test(name, callback) {
  try {
    callback();
    passed++;
    console.log(`PASS: ${name}`);
  } catch (error) {
    console.error(`FAIL: ${name}`);
    console.error(error.message);
    process.exitCode = 1;
  }
}

// Проверка реальной базы.
test('Загружены все данные оружия и модулей', () => {
  assert.equal(weapons.length, 172);
  assert.equal(mods.length, 2314);
});

let withGripRequired = 0;
let withoutGripRequired = 0;

for (const weapon of weapons) {
  const result = validateBuild(weapon, {}, modsById);

  if (result.usabilityErrors.some((error) => error.includes('пистолетная рукоятка'))) {
    withGripRequired++;
  } else {
    withoutGripRequired++;
  }
}

test('Все оружия проходят проверку без исключений', () => {
  assert.equal(withGripRequired + withoutGripRequired, weapons.length);
});

console.log(`Оружий с обязательной рукояткой: ${withGripRequired}`);
console.log(`Оружий без требования рукоятки: ${withoutGripRequired}`);

// Искусственные данные для проверки логики.
const grip = {
  id: 'grip-1',
  name: 'Тестовая рукоятка',
  conflictingItems: [],
  properties: { slots: [] },
};

const optic = {
  id: 'optic-1',
  name: 'Тестовый прицел',
  conflictingItems: [],
  properties: {
    slots: [
      {
        id: 'nested-1',
        name: 'MOD_NESTED',
        nameId: 'mod_nested',
        filters: { allowedItems: [{ id: 'nested-mod' }] },
      },
    ],
  },
};

const nestedMod = {
  id: 'nested-mod',
  name: 'Вложенный модуль',
  conflictingItems: [],
  properties: { slots: [] },
};

const conflictingMod = {
  id: 'conflict-1',
  name: 'Конфликтующий модуль',
  conflictingItems: [{ id: 'optic-1' }],
  properties: { slots: [] },
};

const fixtureMods = new Map(
  [grip, optic, nestedMod, conflictingMod].map((mod) => [mod.id, mod])
);

const fixtureWeapon = {
  id: 'weapon-test',
  name: 'Тестовое оружие',
  conflictingItems: [],
  properties: {
    slots: [
      {
        id: 'grip-slot',
        name: 'MOD_PISTOL_GRIP',
        nameId: 'mod_pistol_grip',
        filters: { allowedItems: [{ id: 'grip-1' }] },
      },
      {
        id: 'optic-slot',
        name: 'MOD_SCOPE',
        nameId: 'mod_scope',
        filters: { allowedItems: [{ id: 'optic-1' }] },
      },
      {
        id: 'conflict-slot',
        name: 'MOD_EXTRA',
        nameId: 'mod_extra',
        filters: { allowedItems: [{ id: 'conflict-1' }] },
      },
    ],
  },
};

test('Пустая сборка совместима, но непригодна без рукоятки', () => {
  const result = validateBuild(fixtureWeapon, {}, fixtureMods);
  assert.equal(result.compatible, true);
  assert.equal(result.usable, false);
  assert.equal(result.valid, false);
});

test('Корректная установка рукоятки делает оружие пригодным', () => {
  const result = validateBuild(
    fixtureWeapon,
    { '/mod_pistol_grip': 'grip-1' },
    fixtureMods
  );
  assert.equal(result.valid, true);
  assert.equal(result.installedCount, 1);
});

test('Разрешённый вложенный модуль принимается', () => {
  const result = validateBuild(
    fixtureWeapon,
    {
      '/mod_pistol_grip': 'grip-1',
      '/mod_scope': 'optic-1',
      '/mod_scope/mod_nested': 'nested-mod',
    },
    fixtureMods
  );
  assert.equal(result.valid, true);
  assert.equal(result.installedCount, 3);
});

test('Несуществующий модуль отклоняется', () => {
  const result = validateBuild(
    fixtureWeapon,
    { '/mod_pistol_grip': 'missing-module' },
    fixtureMods
  );
  assert.equal(result.compatible, false);
  assert.ok(result.errors.some((error) => error.includes('не найден')));
});

test('Модуль из чужого слота отклоняется', () => {
  const result = validateBuild(
    fixtureWeapon,
    { '/mod_pistol_grip': 'optic-1' },
    fixtureMods
  );
  assert.equal(result.compatible, false);
  assert.ok(result.errors.some((error) => error.includes('не разрешён')));
});

test('Конфликтующие модули отклоняются', () => {
  const result = validateBuild(
    fixtureWeapon,
    {
      '/mod_pistol_grip': 'grip-1',
      '/mod_scope': 'optic-1',
      '/mod_extra': 'conflict-1',
    },
    fixtureMods
  );
  assert.equal(result.compatible, false);
  assert.ok(result.errors.some((error) => error.includes('Конфликт модулей')));
});

test('Неизвестный путь установки отклоняется', () => {
  const result = validateBuild(
    fixtureWeapon,
    {
      '/mod_pistol_grip': 'grip-1',
      '/unknown_slot': 'nested-mod',
    },
    fixtureMods
  );
  assert.equal(result.compatible, false);
  assert.ok(result.errors.some((error) => error.includes('Неизвестный путь')));
});

console.log(`\nПройдено тестов: ${passed}/9`);
if (process.exitCode) {
  console.error('Есть ошибки. Валидатор пока не готов к подключению.');
} else {
  console.log('Все проверки пройдены.');
}
