import { readFileSync } from 'node:fs';

const weapons = JSON.parse(readFileSync('public/data/weapons.json', 'utf8'));

const akm =
  weapons.find((w) => /АКМ/.test(w.shortName || '') || /AKM/.test(w.shortName || '')) ||
  weapons[0];

const { slots, ...rest } = akm.properties;

console.log('Оружие:', akm.name, '|', akm.shortName);
console.log('Вес:', akm.weight);
console.log('Свойства без слотов:');
console.log(rest);
console.log('Слотов:', (slots || []).length);

const noErgo = weapons.filter(
  (w) => w.properties.defaultErgonomics === undefined || w.properties.defaultErgonomics === null
).length;
console.log(`Без defaultErgonomics: ${noErgo} из ${weapons.length}`);
