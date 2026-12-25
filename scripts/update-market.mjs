import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { join } from 'node:path';

const dir = 'public/data';
const json = async path => JSON.parse(await readFile(path, 'utf8'));
const ids = new Set((await Promise.all(['weapons','mods'].map(n => json(join(dir,n+'.json')))))
  .flat().map(item => item.id));
const backup = 'backup-market-' + Date.now() + '.local';
async function fetchMarket(mode) {
  if (process.argv.includes('--cached')) return json('.tactical-tools.local/market-' + mode + '.json');
  const [offers, traders] = await Promise.all(['items','traders'].map(async name => {
    const response = await fetch('https://json.tarkov.dev/' + mode + '/' + name, {signal:AbortSignal.timeout(60000)});
    if (!response.ok) throw Error(name + ' HTTP ' + response.status);
    return {data:(await response.json()).data, date:response.headers.get('last-modified')};
  }));
  return {mode, modified:offers.date ?? new Date().toISOString(), items:offers.data.items, traders:traders.data};
}

const entries = [];
for (const name of ['pvp','pve']) {
  const mode = name === 'pve' ? name : 'regular';
  const source = await fetchMarket(mode);
  const modified = new Date(source.modified).toISOString();
  if (source.mode !== mode || !Object.keys(source.traders).length) throw Error(mode);
  const items = {};
  for (const id of ids) {
    if (!source.items[id]) throw Error('Нет позиции ' + id + ' в ' + mode);
    const {lastLowPrice, minLevelForFlea, buyFromTrader, lastOfferCount, types, lastScan} = source.items[id];
    items[id] = {lastLowPrice,minLevelForFlea,buyFromTrader,lastOfferCount,types,lastScan};
  }
  const traders = Object.fromEntries(Object.entries(source.traders).map(([id, t]) =>
    [id, {normalizedName:t.normalizedName,levels:t.levels?.map(
      ({level,requiredPlayerLevel,requiredReputation,requiredCommerce}) =>
        ({level,requiredPlayerLevel,requiredReputation,requiredCommerce}))}]));
  entries.push(['market-' + name + '.json', {mode,modified,items,traders}]);
}
await mkdir(backup, {recursive:true});
for (const [file, data] of entries) {
  try { await copyFile(join(dir,file),join(backup,file)); }
  catch (e) { if (e.code !== 'ENOENT') throw e; }
  await writeFile(join(dir,file), JSON.stringify(data) + '\n');
  console.log(file, ids.size, data.modified);
}
