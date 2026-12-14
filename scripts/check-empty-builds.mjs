import { readFile } from 'node:fs/promises';
import { generateBuild } from '../src/buildGenerator.js';

const weapons = JSON.parse(await readFile('./public/data/weapons.json', 'utf8'));
const mods = JSON.parse(await readFile('./public/data/mods.json', 'utf8'));
const modsById = new Map(mods.map((mod) => [mod.id, mod]));

const candidates = weapons.filter((weapon) =>
  weapon.properties?.caliber !== 'Caliber26x75' &&
  (weapon.properties?.slots || []).length > 0
);

const empty = new Map();

for (const weapon of candidates) {
  let count = 0;

  for (let i = 0; i < 100; i++) {
    const result = generateBuild(weapon, modsById);
    if (Object.keys(result.installed).length === 0) count++;
  }

  if (count > 0) {
    empty.set(weapon.shortName, {
      empty: count,
      total: 100,
      slots: weapon.properties.slots.map((slot) => ({
        name: slot.name,
        nameId: slot.nameId,
        allowed: slot.filters?.allowedItems?.length || 0,
      })),
    });
  }
}

console.log(JSON.stringify(Object.fromEntries(empty), null, 2));
