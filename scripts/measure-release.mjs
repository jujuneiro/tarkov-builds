import { readFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { gzipSync } from 'node:zlib';
import { build } from 'vite';
import { generateMetaBuild } from '../src/metaGenerator.js';

const load = async name => JSON.parse(await readFile(new URL('../public/data/'+name+'.json',import.meta.url)));
const modsById = new Map((await load('mods')).map(m => [m.id,m]));
const weapons = (await load('weapons')).filter(w =>
  w.properties?.caliber !== 'Caliber26x75' && w.properties?.slots?.length > 0);

for (const cloud of [false,true]) {
  const result = await build({
    configLoader:'native', envDir:false, build:{write:false}, logLevel:'error',
    define:cloud ? {
      'import.meta.env.VITE_SUPABASE_URL':JSON.stringify('https://example.invalid'),
      'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY':JSON.stringify('demo'),
    } : {},
  });
  const chunks = result.output.filter(o => o.type === 'chunk');
  const initial = new Set();
  function include(chunk) {
    if (!chunk || initial.has(chunk)) return;
    initial.add(chunk);
    for (const key of chunk.imports) include(chunks.find(c => c.fileName === key));
  }
  chunks.filter(c => c.isEntry).forEach(include);
  const combined = [...initial].map(c => c.code).join('');
  console.log({cloud, initialJS:Buffer.byteLength(combined), gzip:gzipSync(combined).length});
}

function bench() {
  const start = performance.now();
  for (const priority of ['recoil','balance','ergo']) {
    for (const weapon of weapons) {
      const result = generateMetaBuild(weapon,modsById,{priority});
      if (!result.success) throw Error(weapon.id);
    }
  }
  return Math.round(performance.now()-start);
}
const runs = [bench(),bench(),bench()];
console.log({builds:weapons.length*3, timesMs:runs, medianMs:[...runs].sort((a,b)=>a-b)[1]});
