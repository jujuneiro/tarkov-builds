import { chromium } from '../.tactical-tools.local/node_modules/playwright-core/index.mjs';
import { build } from 'vite';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const origin='https://lab.invalid/tarkov-builds/';
const files=new Map();
async function local(browser, options={}, cloud=false) {
  if(!files.has(cloud)){
    const output=await build({configLoader:'native',envDir:false,build:{write:false},logLevel:'error',
      define:cloud?{'import.meta.env.VITE_SUPABASE_URL':JSON.stringify('https://test.invalid'),
        'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY':JSON.stringify('synthetic-for-tests')}:{}});
    files.set(cloud,new Map(output.output.map(it=>[it.fileName,it.code??it.source])));
  }
  const assets=files.get(cloud);
  const page=await browser.newPage(options);
  page.setDefaultTimeout(4500);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message.slice(0,140)));
  await page.route('**/*',async route=>{
    const url=route.request().url();
    if(!url.startsWith(origin))return route.abort();
    const path=url.slice(origin.length).split(/[?#]/)[0]||'index.html';
    if(!/^[.\w/-]+$/.test(path)||path.includes('..'))return route.abort();
    try {
      const body=assets.get(path)??await readFile('public/'+path);
      const types={html:'text/html; charset=utf-8',js:'application/javascript',css:'text/css',json:'application/json',svg:'image/svg+xml',webp:'image/webp',png:'image/png'};
      return route.fulfill({body,contentType:types[path.split('.').pop()]??'application/octet-stream'});
    }catch{return route.fulfill({status:404,body:'missing'})}
  });
  return {page,errors};
}
export {local,origin,chromium,assert,readFile};
