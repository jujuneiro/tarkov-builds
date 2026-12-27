import { chromium, assert, readFile, local as offline, origin as offlineOrigin } from './browser-fixture.mjs';
import * as deployed from './published-fixture.mjs';

const published=process.argv.includes('--published');
const openPage=published?deployed.published:offline;
const origin=published?deployed.origin:offlineOrigin;

const browser=await chromium.launch({channel:process.env.TEST_BROWSER??'msedge',headless:true});
const shot=async (p,tag)=>{if(process.env.TL_SHOTS)await p.screenshot({path:'.tactical-tools.local/'+process.env.TL_SHOTS+'-'+tag+'.png'})};
const loaded=async p=>{
 await p.locator('.atlas-stage').waitFor();
 await p.waitForFunction(()=>{
   const icon=document.querySelector('.atlas-pin .atlas-icon use');
   return icon?icon.getBBox().width>0:Number(document.querySelector('.atlas-pin.combined b')?.textContent)>1;
 });
};
async function assertSvg(page,group){
  await page.waitForFunction(id=>{
    const el=document.querySelector('.atlas-vector');
    return el?.dataset.level===id&&el?.naturalWidth>0;
  },group);
  const groups=await page.locator('.atlas-vector').evaluate(async el=>{
    const xml=await (await fetch(el.src)).text();
    const svg=new DOMParser().parseFromString(xml,'image/svg+xml').documentElement;
    return [...svg.children].filter(el=>el.localName==='g').map(el=>el.getAttribute('data-keep-with-group')||el.id);
  });
  assert.deepEqual([...new Set(groups)],[group]);
}
async function assertTiles(page,pattern){
  await page.waitForFunction(prefix=>{
    const els=[...document.querySelectorAll('.atlas-tiles img')];
    return els.length>0&&els.every(i=>i.src.startsWith(prefix)&&i.complete&&i.naturalWidth>0&&i.dataset.ready==='yes');
  },pattern.split('{z}')[0],{timeout:23000});
  assert.equal(await page.locator('.atlas-vector').count(),0);
  const outside=await page.locator('.atlas-tiles').evaluate(el=>{
    const rect=el.getBoundingClientRect();
    const stage=el.closest('.atlas-stage').getBoundingClientRect();
    return rect.left<stage.left-1||rect.top<stage.top-1||rect.right>stage.right+1||rect.bottom>stage.bottom+1;
  });
  assert.equal(outside,false,'initial camera must fit the entire floor');
}
let current,currentFloor='';
const liveTiles=published||process.env.TL_MAP_TILES==='1';
const allowTiles=async p=>{
 if(liveTiles&&!published)await p.route(/^https:\/\/(assets|maps)\.tarkov\.dev\/(maps|icebreaker|terminal)\//,r=>r.request().method()==='GET'?r.continue():r.abort());
};
const reserve=JSON.parse(await readFile('public/maps/atlas/pvp-reserve.json','utf8')).base;
const assertReserve=async (p,i=0)=>{
 const layer=reserve.floors[i-1];
 if(liveTiles)await assertTiles(p,layer?.tiles??reserve.tiles.ground);
 else await assertSvg(p,layer?.svg??reserve.ground);
};
try{
 const {page:p,errors}=await openPage(browser,{viewport:{width:1440,height:900}});
 current=p;
 if(liveTiles)p.on('response',r=>{if(r.status()>=400&&r.url().includes('tarkov.dev/'))console.log(r.status(),new URL(r.url()).pathname)});
 await allowTiles(p);
 await p.goto(origin,{waitUntil:'domcontentloaded'});await p.getByRole('button',{name:'КАРТЫ',exact:true}).click();
 await loaded(p);
 await assertReserve(p);
 const panel=p.locator('.atlas-rail');
 await panel.locator('.atlas-tools').getByText('Всё',{exact:true}).click();
 await p.waitForFunction(()=>document.querySelector('.atlas-toggle')?.textContent.includes('686'));
 for(const text of ['A','B','C']){
   await p.locator('.atlas-styles button').filter({hasText:text}).first().click();
   await p.waitForFunction(v=>document.querySelector('.atlas-row use')?.getAttribute('href')?.includes('tl-'+v+'-')&&document.querySelector('.atlas-row use').getBBox().width>0,text.toLowerCase());
 }
 await shot(p,'all');
 const switcher=p.getByRole('group',{name:'Подложка карты'});
 const scheme=switcher.getByText('Схема',{exact:true});
 const satellite=switcher.getByText('Спутник',{exact:true});
 assert.equal(await (liveTiles?satellite:scheme).getAttribute('aria-pressed'),'true');
 await scheme.click();
 await p.waitForFunction(()=>location.hash.includes('base=scheme'));
 await assertSvg(p,'Ground_Level');
 await p.getByLabel('Скрыть все метки').click();
 await p.waitForFunction(()=>location.hash.includes('hidden=1'));
 await p.reload();await assertSvg(p,'Ground_Level');
 assert.equal(await p.locator('.atlas-pin,.atlas-base polygon,.atlas-none').count(),0);
 assert.ok(p.url().includes('base=scheme'));
 await p.getByLabel('Этаж').selectOption('1');
 if(liveTiles)await assertReserve(p,1);
 else await p.getByText(/План недоступен/).waitFor();
 assert.equal(await switcher.count(),0);
 await p.getByLabel('Этаж').selectOption('0');
 await assertSvg(p,'Ground_Level');
 assert.equal(await scheme.getAttribute('aria-pressed'),'true');
 await satellite.click();
 await p.waitForFunction(()=>!location.hash.includes('base=scheme'));
 await assertReserve(p);
 if(!liveTiles)await p.getByText(/Спутник недоступен/).waitFor();
 await p.getByLabel('Показать метки').click();
 await p.waitForFunction(()=>document.querySelector('.atlas-toggle')?.textContent==='Слои · 686');
 const group=p.locator('.combined').first();
 await group.click();await p.locator('.atlas-choice').first().click();await p.locator('.atlas-coords').waitFor();
 await p.locator('.atlas-close').click();
 await p.getByLabel('Исходный масштаб').click();
 await p.getByLabel('Поиск по карте').fill('Выход в сторону Леса');
 const pin=p.locator('.atlas-pin').first();
 await pin.hover();await p.locator('.atlas-tip:visible').waitFor();await pin.click();
 await p.getByText(/Карта минных полей/).first().waitFor();
 await shot(p,'detail');
 const position=await pin.boundingBox();
 await scheme.click();await assertSvg(p,'Ground_Level');
 assert.deepEqual(await pin.boundingBox(),position);
 await p.locator('.atlas-detail').waitFor();
 await satellite.click();await assertReserve(p);
 await p.getByLabel('Поиск по карте').fill('');
 await p.getByLabel('Этаж').selectOption({label:'Бункеры'});
 await p.getByLabel('Мой прогресс').selectOption('pending');
 await p.getByLabel('Квест',{exact:true}).selectOption({index:1});
 const link=p.url();assert.ok(link.includes('#map=reserve')&&link.includes('progress=pending'));
 await p.click('.atlas-share');
 await p.goto(origin+'#build=bad');
 await p.goto(link);await p.reload();await assertReserve(p,5);
 assert.equal(p.url(),link);
 assert.equal(await p.getByLabel('Мой прогресс').inputValue(),'pending');
 assert.ok(await p.getByLabel('Квест',{exact:true}).inputValue());
 assert.equal(await p.getByLabel('Этаж').locator('option:checked').textContent(),'Бункеры');
 const base=p.locator('.atlas-base');
 const before=await base.boundingBox();
 await p.mouse.move(690,380);await p.mouse.wheel(0,-400);await p.waitForFunction(w=>document.querySelector('.atlas-base').getBoundingClientRect().width>w,before.width);
 const moved=await base.boundingBox();await p.mouse.down();await p.mouse.move(770,450,{steps:6});await p.mouse.up();
 await p.waitForFunction(x=>document.querySelector('.atlas-base').getBoundingClientRect().x>x+20,moved.x);
 await p.getByRole('button',{name:'PvE',exact:true}).click();await loaded(p);
 await p.waitForFunction(()=>location.hash.includes('mode=pve'));
 await p.getByRole('button',{name:'PvP',exact:true}).click();await loaded(p);
 assert.deepEqual(errors,[]);
 console.log('Reserve style, filters, details, quests, groups, zoom, drag, share and modes OK');
 const {page:m,errors:touchErrors}=await openPage(browser,{viewport:{width:360,height:780},hasTouch:true,isMobile:true});
 current=m;
 await allowTiles(m);
 await m.goto(origin+'#map=reserve&mode=pve&style=b&layers=ex-pmc');
 await loaded(m);await assertReserve(m);
 await shot(m,'mobile-exits');
 await m.locator('.atlas-pin').first().tap();await m.locator('.atlas-detail').waitFor();await shot(m,'phone');
 await m.tap('.atlas-close');await m.tap('.atlas-toggle');await shot(m,'filters');
 assert.ok(await m.locator('.atlas-row').count()>=34);
 await m.getByRole('button',{name:'Схема',exact:true}).tap();
 await assertSvg(m,'Ground_Level');
 await m.getByRole('button',{name:'Спутник',exact:true}).tap();
 await assertReserve(m);
 await m.locator('.atlas-tools').getByText('Ничего',{exact:true}).tap();
 await m.tap('.atlas-done');
 assert.equal(await m.locator('.atlas-pin,.atlas-base polygon,.atlas-none').count(),0);
 await m.getByLabel('Показать метки').tap();
 await m.locator('.atlas-pin').first().waitFor();
 for(const [width,height] of [[360,740],[650,930],[768,940],[852,900],[1024,940],[1920,1080]]){
  await m.setViewportSize({width,height});
  assert.ok(await m.evaluate(()=>document.body.scrollWidth<=innerWidth),'overflow '+width);
 }
 assert.deepEqual(touchErrors,[]);
 console.log('Touch and responsive map OK');
 const index=JSON.parse(await readFile('public/maps/atlas/index.json','utf8'));
 current=p;
 for(const [mode,entries] of Object.entries(index.maps)){
  await p.getByRole('button',{name:mode==='pvp'?'PvP':'PvE',exact:true}).click();
  for(const {slug} of entries){
   const map=JSON.parse(await readFile('public/maps/atlas/'+mode+'-'+slug+'.json','utf8'));
   await p.getByLabel('Локация').selectOption(slug);
   await p.waitForFunction(([slug,mode])=>{
     const v=new URLSearchParams(location.hash.slice(1));
     return v.get('map')===slug&&v.get('mode')===mode&&document.querySelector('.atlas-stage')!==null;
   },[slug,mode]);
   await p.getByLabel('Этаж').selectOption('0');
   if(await p.getByLabel('Квест',{exact:true}).count()){
     await p.getByLabel('Квест',{exact:true}).selectOption('');
     await p.getByLabel('Мой прогресс').selectOption('all');
   }
   await panel.locator('.atlas-tools').getByText('Всё',{exact:true}).click();
   assert.equal(await panel.locator('.atlas-row input:checked').count(),map.layers.length,slug);
   for(let i=0;i<=map.base.floors.length;i++){
    currentFloor=mode+' '+slug+' '+i;
    await p.getByLabel('Этаж').selectOption(String(i));
    const layer=map.base.floors[i-1];
    const group=i===0?map.base.ground:layer.svg;
    const pattern=i===0?map.base.tiles?.ground:layer.tiles;
    assert.equal(await switcher.count(),pattern&&group?1:0);
    if(pattern&&liveTiles)await assertTiles(p,pattern);
    else if(group)await assertSvg(p,group);
    else if(pattern&&map.base.schematic){
      await assertSvg(p,map.base.schematic.groups[i]);
      assert.equal(await p.locator('.atlas-pin').count(),0);
      await p.getByText('Точки на сетке',{exact:true}).click();
    }else if(pattern)await p.getByText(/План недоступен/).waitFor();
    else await p.getByText(/Нет проверенной подложки/).waitFor();
    const count=map.points.filter(pt=>pt.floor===i).length;
    await p.waitForFunction(n=>document.querySelector('.atlas-toggle').textContent==='Слои · '+n,count);
    if(mode==='pvp'&&(i===0||['reserve','factory','the-lab'].includes(slug))){
      if(i===0&&liveTiles&&['factory','customs','reserve'].includes(slug)){
        await panel.locator('.atlas-tools').getByText('Ничего',{exact:true}).click();
        await panel.locator('.atlas-row').filter({hasText:'Выход ЧВК'}).locator('input').first().check();
        await p.locator('.atlas-pin').first().waitFor();
        await shot(p,slug+'-exits');
        await panel.locator('.atlas-tools').getByText('Всё',{exact:true}).click();
      }
      if(slug==='the-lab'&&i===0&&liveTiles){
        await p.getByLabel('Поиск по карте').fill('Парковка');
        await p.locator('.atlas-pin[data-layer="ex-pmc"]').first().waitFor();
        await shot(p,'lab-with-pins');
        await p.getByLabel('Поиск по карте').fill('');
      }
      await p.locator('.atlas-eye').click();
      assert.equal(await p.locator('.atlas-pin,.atlas-base polygon,.atlas-detail,.atlas-none').count(),0);
      if(slug!=='icebreaker'||i===0)await shot(p,slug+'-'+i);
      await p.locator('.atlas-eye').click();
    }
    if(group&&pattern&&liveTiles){
      await scheme.click();await assertSvg(p,group);
      assert.equal(await p.locator('.atlas-tiles').count(),0);
      await satellite.click();await assertTiles(p,pattern);
    }
    if(count){
      await p.getByLabel('Вписать точки').click();
      await p.locator('.atlas-pin').first().waitFor();
      await p.getByLabel('Исходный масштаб').click();
    }else assert.equal(await p.locator('.atlas-pin').count(),0);
   }
  }
  console.log(mode,entries.length,'locations, loading, all layers and rendering OK');
 }
 assert.deepEqual(errors,[]);
}catch(e){
 console.error(currentFloor);
 if(current){console.error((await current.locator('body').innerText()).slice(0,450));await shot(current,'failed')}
 throw e;
}finally{await browser.close()}
