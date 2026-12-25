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
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(6000);
  const click = name => page.getByRole('button', { name, exact: true }).first().click();
  await page.goto(origin);
  await page.locator('.weapon-row').filter({ hasText: 'STM-9' }).first().click();
  await page.locator('.generator-meta').click();
  await page.locator('.installed-list li').first().waitFor();
  assert.ok(await page.locator('.installed-list li').count() > 0);
  await click('ПРОФИЛЬ');
  const level = page.locator('.profile-field input').first();
  await level.fill('25');
  await page.locator('.profile-save').click();
  await page.locator('.profile-mode-switch button').last().click();
  assert.equal(await level.inputValue(), '');
  await page.locator('.profile-mode-switch button').first().click();
  assert.equal(await level.inputValue(), '25');
  await click('КВЕСТЫ');
  await page.locator('.quest-row').first().click();
  await click('КОНСТРУКТОР');
  assert.ok(await page.locator('.installed-list li').count() > 0);
  assert.deepEqual(errors, []);
  console.log('OK — Edge, META, раздельные профили PvP/PvE, квесты, возврат в конструктор');
} finally {
  await browser.close();
}
