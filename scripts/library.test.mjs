import test from 'node:test';
import assert from 'node:assert/strict';
import { libraryKey, readBuildHash, shareUrl } from '../src/buildLibrary.js';

const weapon = { id: 'test', properties: { slots: [{ nameId: 'паз', filters: { allowedItems: [{ id: 'mount' }] } }] } };
const mods = new Map([['mount', { id: 'mount' }]]);
const draft = { weaponId: weapon.id, installed: { '/паз': 'mount' } };
const link = data => new URL(shareUrl('https://lab.invalid/path/?ignore=1#old', data));

test('В ссылке только снимок оружия и модулей', () => {
  const url = link({ ...draft, name: 'test', userId: 'private' });
  assert.equal(url.pathname, '/path/');
  assert.equal(url.search, '');
  assert.equal(url.href, link(draft).href);
  assert.deepEqual(readBuildHash(url.hash, [weapon], mods), draft);
});

test('Повреждённые и устаревшие сборки отклоняются', () => {
  for (const hash of ['#build=%', '#build=' + 'a'.repeat(25000),
    link({ ...draft, weaponId: 'unknown' }).hash, link({ ...draft, installed: { '/bad': 'mount' } }).hash]) {
    assert.equal(readBuildHash(hash, [weapon], mods), null);
  }
  assert.equal(readBuildHash('#other', [], mods), undefined);
  assert.equal(new Set([libraryKey(null,'pve'), libraryKey('a','pve'), libraryKey('a','pvp'), libraryKey('b','pve')]).size, 4);
});
