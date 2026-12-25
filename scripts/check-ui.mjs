import { chromium } from '../.tactical-tools.local/node_modules/playwright-core/index.mjs';
import { build } from 'vite';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const output = await build({ configLoader: 'native', envDir: false, build: { write: false }, logLevel: 'error' });
const assets = new Map(output.output.map(item => [item.fileName, item.code ?? item.source]));
const origin = 'https://lab.invalid/tarkov-builds/';
const browser = await chromium.launch({ channel: process.env.TEST_BROWSER ?? 'msedge', headless: true });
const errors = [];
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 980 } });
  await context.route('**/*', async route => {
    const url = route.request().url();
    if (!url.startsWith(origin)) return route.abort();
    const name = url.slice(origin.length).split(/[?#]/)[0] || 'index.html';
    if (assets.has(name)) return route.fulfill({
      body: assets.get(name), contentType: name.endsWith('js') ? 'application/javascript' :
        name.endsWith('css') ? 'text/css' : 'text/html; charset=utf-8',
    });
    if (/^data\/[a-z-]+\.json$/.test(name)) return route.fulfill({
      body: await readFile('public/' + name), contentType: 'application/json',
    });
    return route.abort();
  });
  // Только синтетическая витрина для проверки интерфейса. В приложение цены не попадают.
  const weapons = JSON.parse(await readFile('public/data/weapons.json', 'utf8'));
  const mods = JSON.parse(await readFile('public/data/mods.json', 'utf8'));
  const items = Object.fromEntries([...weapons, ...mods].map(({ id }) =>
    [id, { lastLowPrice: 1000, minLevelForFlea: 1, lastOfferCount: 5, types: [] }]));
  await context.route('https://json.tarkov.dev/**', route => route.fulfill({
    json: { data: route.request().url().endsWith('/items') ? { items } : { test: { normalizedName:'prapor', levels:[] } } },
  }));
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(6000);
  const click = name => page.getByRole('button', { name, exact: true }).first().click();
  await page.goto(origin);
  await page.locator('.weapon-row').filter({ hasText: 'STM-9' }).first().click();
  await page.locator('.generator-meta').click();
  await page.locator('.installed-list li').first().waitFor();
  assert.ok(await page.locator('.installed-list li').count() > 0);
  await click('Сохранить сборку');
  const name = page.getByLabel('Название сборки');
  await name.fill('Тест');
  await click('Записать');
  await click('Переименовать');
  await name.fill('Новый вариант');
  await click('Записать');
  await click('В избранное');
  await page.reload();
  await page.locator('.shelf-toggle').click();
  await page.getByRole('button', { name: /Избранное · 1/ }).click();
  await click('Новый вариант');
  const count = await page.locator('.installed-list li').count();
  await click('Поделиться');
  const url = await page.locator('#share-url').inputValue();
  await click('Удалить');
  await click('Подтвердить удаление');
  assert.equal(await page.locator('.shelf-row').count(), 0);
  const other = await context.newPage();
  await other.goto(url);
  await other.locator('.installed-list li').first().waitFor();
  assert.equal(await other.locator('.installed-list li').count(), count);
  await other.close();
  console.log('OK — сохранение, переименование, избранное, удаление, открытие по ссылке');
  await click('ПРОФИЛЬ');
  const level = page.locator('.profile-field input').first();
  await level.fill('25');
  await page.getByRole('checkbox').check();
  await page.locator('.profile-save').click();
  await page.locator('.profile-mode-switch button').last().click();
  assert.equal(await level.inputValue(), '');
  await page.locator('.profile-mode-switch button').first().click();
  assert.equal(await level.inputValue(), '25');
  await click('КВЕСТЫ');
  await page.locator('.quest-row').first().click();
  await page.locator('.planner summary').click();
  await page.locator('.planner-tabs button').nth(1).click();
  await page.locator('.plan-quest').first().waitFor();
  await page.locator('.planner section > label input').check();
  const supply = page.locator('.plan-item input').first();
  await supply.check();
  await click('КОНСТРУКТОР');
  await click('КВЕСТЫ');
  await page.locator('.planner summary').click();
  await page.locator('.planner section > label input').check();
  await page.locator('.plan-item input:checked').first().waitFor();
  await page.locator('.plan-quest').first().click();
  console.log('OK — планировщик, переходы и локальные отметки');
  await click('КОНСТРУКТОР');
  assert.ok(await page.locator('.installed-list li').count() > 0);
  await click('По профилю');
  await page.locator('.meta-budget-field input').fill('3000');
  await page.locator('.generator-meta').click();
  await page.locator('.generator-notice').filter({ hasText: 'Комплект PVP' }).waitFor();
  const total = await page.locator('.shopping-total b').textContent();
  assert.ok(Number(total.replace(/\D/g, '')) <= 3000);
  await page.locator('.purchase-mode').getByText('PVE').click();
  await page.locator('.shopping-total').waitFor({state: 'detached'});
  await page.locator('.purchase-mode').getByText('PVP').click();
  await page.locator('.shopping-total').waitFor();
  console.log('OK — персональный подбор, смена режима и список покупок');
  assert.deepEqual(errors, []);
  console.log('OK — Edge, META, раздельные профили PvP/PvE, квесты, возврат в конструктор');
} finally {
  await browser.close();
}
