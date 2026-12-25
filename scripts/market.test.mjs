import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadEconomyData, clearEconomyCache } from '../src/market.js';
import { personalBuild } from '../src/personalBuild.js';

const read = name => JSON.parse(readFileSync(new URL('../public/data/' + name + '.json', import.meta.url)));
const ids = [...read('weapons'), ...read('mods')].map(item => item.id);
const reply = data => Response.json(data);

test('Если API не отвечает, вернул пустой результат или ошибку, используется копия своего режима', async t => {
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; clearEconomyCache(); });
  for (const mode of ['pvp','pve']) {
    const copy = read('market-' + mode);
    assert.ok(ids.every(id => copy.items[id]));
    assert.ok(Object.keys(copy.traders).length);
    for (const failure of ['network','incomplete','server']) {
      clearEconomyCache(mode);
      let localRequests = 0;
      globalThis.fetch = async url => {
        if (url.startsWith('https:')) {
          if (failure === 'network') throw new Error('offline');
          if (failure === 'server') return new Response('', {status:503});
          return reply({data:{items:{}}});
        }
        localRequests++;
        assert.equal(url, '/data/market-' + mode + '.json');
        return reply(copy);
      };
      const [first, second] = await Promise.all([loadEconomyData(mode),loadEconomyData(mode)]);
      assert.equal(localRequests,1);
      assert.equal(first,second);
      assert.equal(first.mode,mode==='pve'?'pve':'regular');
      assert.equal(first.offline,true);
      assert.equal(first.loadedAt,Date.parse(copy.modified));
      const pick = personalBuild({id:ids[0]},new Map(),{mode,budget:100000,data:first});
      assert.equal(pick.success,false);
      assert.match(pick.message,/актуальные цены/);
    }
  }
});
test('Копия чужого режима отклоняется. Следующая попытка получает свежие данные', async t => {
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; clearEconomyCache(); });
  clearEconomyCache();
  globalThis.fetch = async url => url.startsWith('https:') ? new Response('',{status:503}) : reply(read('market-pvp'));
  await assert.rejects(loadEconomyData('pve'),/локальная копия/);
  const {items,traders} = read('market-pve');
  globalThis.fetch = async url => reply({data:url.endsWith('/items')?{items}:traders});
  const live = await loadEconomyData('pve');
  assert.equal(live.offline,false);
  assert.equal(live.mode,'pve');
});
