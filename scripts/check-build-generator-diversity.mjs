import { readFile } from 'node:fs/promises';
import { generateBuild } from '../src/buildGenerator.js';

const weapons = JSON.parse(await readFile('./public/data/weapons.json', 'utf8'));
const mods = JSON.parse(await readFile('./public/data/mods.json', 'utf8'));
const modsById = new Map(mods.map((mod) => [mod.id, mod]));

const candidates = weapons.filter((weapon) =>
  weapon.properties?.caliber !== 'Caliber26x75' &&
  (weapon.properties?.slots || []).length > 0
);

let gripRequired = 0;
let gripInstalled = 0;
let emptyBuilds = 0;
const uniqueBuilds = new Set();
const moduleCounts = [];

for (const weapon of candidates) {
  const gripSlots = (weapon.properties?.slots || []).filter((slot) =>
    /pistol.?grip|пистолетн.*рукоят/i.test(`${slot.nameId || ''} ${slot.name || ''}`)
  );

  for (let attempt = 0; attempt < 20; attempt++) {
    const result = generateBuild(weapon, modsById);

    const signature = `${weapon.id}:${JSON.stringify(result.installed)}`;
    uniqueBuilds.add(signature);

    const count = Object.keys(result.installed).length;
    moduleCounts.push(count);

    if (count === 0) emptyBuilds++;

    if (gripSlots.length) {
      gripRequired++;
      if (gripSlots.every((slot) =>
        result.installed[`/${slot.nameId || slot.id}`]
      )) gripInstalled++;
    }
  }
}

console.log('Всего попыток:', candidates.length * 20);
console.log('Уникальных сборок:', uniqueBuilds.size);
console.log('Пустых сборок:', emptyBuilds);
console.log('Проверок обязательной рукоятки:', gripRequired);
console.log('Установлено обязательных рукояток:', gripInstalled);
console.log('Минимум модулей:', Math.min(...moduleCounts));
console.log('Максимум модулей:', Math.max(...moduleCounts));
