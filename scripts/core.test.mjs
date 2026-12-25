import test from 'node:test';
import assert from 'node:assert/strict';
import { compatibleOptions, replaceSlot, validateBuild } from '../src/buildValidator.js';
import { profileFromRow, withProfile, PROFILE_KEY } from '../src/playerProfile.js';
import { progressKey } from '../src/questProgress.js';

test('Профиль сохраняет старый режим и сторонние настройки при первом переключении', () => {
  const old = { selected_mode: 'pvp', settings: { playerProfile: { playerLevel: 42 }, other: 7 } };
  const saved = { selected_mode: 'pve', settings: withProfile(old, 'pve', { playerLevel: 5 }) };
  assert.equal(profileFromRow(saved, 'pvp').playerLevel, 42);
  assert.equal(profileFromRow(saved, 'pve').playerLevel, 5);
  assert.equal(saved.settings.other, 7);
  assert.equal(profileFromRow(null, 'pvp').playerLevel, '');
  assert.notEqual(PROFILE_KEY('pve'), PROFILE_KEY('pvp'));
  assert.notEqual(progressKey('pve'), progressKey('pvp'));
});

test('Ручная замена учитывает оружие, удаляет только поддерево и проверяет оставшиеся детали', () => {
  const slot = { nameId: 'mod', filters: { allowedItems: ['a','b','c','d'].map(id => ({ id })) } };
  const weapon = { id: 'w', properties: { slots: [slot] }, conflictingItems: [{ id: 'a' }] };
  const mods = new Map([['a',''], ['b','w'], ['c','child'], ['d','other']].map(([id, bad]) =>
    [id, { id, conflictingItems: [{ id: bad }] }]));
  const installed = { '/mod': 'a', '/mod/sub': 'child', '/mod2': 'other' };
  for (const id of ['child', 'other']) mods.set(id, { id });
  const choices = compatibleOptions(weapon, installed, slot, '/mod', mods);
  assert.deepEqual(choices.map(m => m.id), ['c']);
  assert.deepEqual(replaceSlot(installed, '/mod', 'c'), { '/mod': 'c', '/mod2': 'other' });
  assert.equal(validateBuild(weapon, { '/mod': 'b' }, mods).compatible, false);
  assert.equal(validateBuild(weapon, { '/mod': 'c' }, mods).valid, true);
});
