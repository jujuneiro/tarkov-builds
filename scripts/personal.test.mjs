import test from 'node:test';
import assert from 'node:assert/strict';
import { personalBuild, shoppingList } from '../src/personalBuild.js';
import { getItemEconomy } from '../src/economy.js';

const weapon = { id: 'test', properties: { slots: [{ nameId: 'mod_pistol_grip', filters: { allowedItems: [{ id: 'grip' }] } }] } };
const mods = new Map([['grip', { id: 'grip', properties: { ergonomics: 1 } }]]);
const sell = (priceRUB) => ({
  trader: 'shop', priceRUB, price: priceRUB, currency: 'RUB', minTraderLevel: 2,
  taskUnlock: 'quest', restockAmount: 20, buyLimit: 2,
});
function settings() {
  return {
    mode: 'pvp', priority: 'recoil', budget: 1250,
    data: {
      mode: 'regular',
      traders: { shop: { normalizedName: 'prapor', levels: [
        { level: 2, requiredPlayerLevel: 10, requiredReputation: 0.2, requiredCommerce: 0 },
      ] } },
      items: { test: { buyFromTrader: [sell(1000)] }, grip: { buyFromTrader: [sell(250)] } },
    },
    context: {
      profile: { status: 'ready', data: { playerLevel: 10, traders: { prapor: 2 }, traderReputation: { prapor: 0.2 } } },
      quests: { status: 'ready', completed: ['quest'] },
    },
  };
}
const pick = options => personalBuild(weapon, mods, options);

test('Бюджет персонального подбора включает базовое оружие', () => {
  const opts = settings();
  const result = pick(opts);
  assert.ok(result.success);
  assert.equal(result.list.total, 1250);
  assert.deepEqual(result.list.rows.map(r => [r.trader,r.count,r.subtotal]), [['prapor',1,1000], ['prapor',1,250]]);
  assert.equal(pick({ ...opts, budget: 1249 }).success, false);
  assert.equal(pick({ ...opts, mode: 'pve' }).success, false);
  opts.data.mode = 'pve';
  assert.ok(pick({ ...opts, mode: 'pve' }).success);
});

test('Любое неподтверждённое условие покупки исключает предложение', () => {
  for (const change of [
    o => { o.context.profile.data.playerLevel = 9; },
    o => { o.context.profile.data.traders.prapor = 1; },
    o => { o.context.profile.data.traderReputation.prapor = 0.1; },
    o => { o.context.quests.completed = []; },
    o => { o.context.quests.status = 'error'; },
    o => { o.data.items.grip.buyFromTrader[0].restockAmount = 0; },
    o => { o.data.items.test.buyFromTrader[0].buyLimit = 0; },
    o => { o.data.items.test.buyFromTrader[0].priceRUB = -1; },
    o => { o.data.offline = true; },
  ]) {
    const opts = settings();
    change(opts);
    assert.equal(pick(opts).success, false);
  }
});

test('Барахолка требует доступа, прохождения порога, разрешения и наличия', () => {
  const opts = settings();
  const item = { lastLowPrice: 500, minLevelForFlea: 10, lastOfferCount: 1, types: [] };
  opts.data.items.test = item;
  assert.equal(pick(opts).success, false);
  opts.context.profile.data.fleaUnlocked = true;
  assert.equal(pick(opts).list.total, 750);
  for (const patch of [{ minLevelForFlea: 11 }, { types: ['noFlea'] }, { lastOfferCount: 0 }]) {
    opts.data.items.test = { ...item, ...patch };
    assert.equal(pick(opts).success, false);
  }
});

test('Повторяющиеся покупки суммируются с проверкой лимита', () => {
  const opts = settings();
  const item = { id: 'grip', ...getItemEconomy('grip',opts.data,opts.context) };
  const list = shoppingList({ weapon: item, mods: [item] });
  assert.equal(list.rows.length, 1);
  assert.equal(list.total, 500);
  assert.equal(shoppingList({ weapon: item, mods: [item,item] }), null);
});
