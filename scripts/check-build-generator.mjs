import { readFile } from 'node:fs/promises';
import { generateBuild } from '../src/buildGenerator.js';

const weapons = JSON.parse(
  await readFile('./public/data/weapons.json', 'utf8')
);
const mods = JSON.parse(
  await readFile('./public/data/mods.json', 'utf8')
);

const modsById = new Map(mods.map((mod) => [mod.id, mod]));

const candidates = weapons.filter((weapon) =>
  weapon.properties?.caliber !== 'Caliber26x75' &&
  (weapon.properties?.slots || []).length > 0
);

let total = 0;
let passed = 0;
const failures = [];

for (const weapon of candidates) {
  for (let attempt = 0; attempt < 10; attempt++) {
    total++;

    const result = generateBuild(weapon, modsById);

    if (result.success) {
      passed++;
    } else {
      failures.push({
        weapon: weapon.shortName,
        modules: Object.keys(result.installed).length,
        errors: result.validation.errors,
      });
    }
  }
}

console.log(`Оружий для проверки: ${candidates.length}`);
console.log(`Всего попыток: ${total}`);
console.log(`Успешных сборок: ${passed}`);
console.log(`Неудачных сборок: ${total - passed}`);
console.log(`Успешность: ${(passed / total * 100).toFixed(1)}%`);

console.log('\nПервые 15 неудачных попыток:');
console.log(failures.slice(0, 15));
if (!total || failures.length) process.exitCode = 1;
