import {local,origin,chromium,assert,readFile} from './browser-fixture.mjs';

const browser=await chromium.launch({channel:process.env.TEST_BROWSER??'msedge',headless:true});
const shot=async (p,tag)=>{if(process.env.TL_SHOTS)await p.screenshot({path:'.tactical-tools.local/'+process.env.TL_SHOTS+'-'+tag+'.png'})};
const loaded=async p=>{
 await p.locator('.atlas-stage').waitFor();
 await p.waitForFunction(()=>document.querySelector('.atlas-pin .atlas-icon use')?.getBBox().width>0);
};
let current;
try{
 const {page:p,errors}=await local(browser,{viewport:{width:1440,height:900}});
 current=p;
 await p.goto(origin);await p.getByRole('button',{name:'КАРТЫ',exact:true}).click();
 await loaded(p);
 await p.waitForFunction(()=>document.querySelector('.atlas-base img')?.naturalWidth>0);
 const panel=p.locator('.atlas-rail');
 await panel.locator('.atlas-tools').getByText('Всё',{exact:true}).click();
 await p.waitForFunction(()=>document.querySelector('.atlas-toggle')?.textContent.includes('1610'));
 for(const text of ['A','B','C']){
   await p.locator('.atlas-styles button').filter({hasText:text}).first().click();
   await p.waitForFunction(v=>document.querySelector('.atlas-row use')?.getAttribute('href')?.includes('tl-'+v+'-')&&document.querySelector('.atlas-row use').getBBox().width>0,text.toLowerCase());
 }
 await shot(p,'all');
 const group=p.locator('.combined').first();
 await group.click();await p.locator('.atlas-choice').first().click();await p.locator('.atlas-coords').waitFor();
 await p.locator('.atlas-close').click();
 await p.getByLabel('Исходный масштаб').click();
 await p.getByLabel('Поиск по карте').fill('Выход в сторону Леса');
 const pin=p.locator('.atlas-pin').first();
 await pin.hover();await p.locator('.atlas-tip:visible').waitFor();await pin.click();
 await p.getByText(/Карта минных полей/).first().waitFor();
 await shot(p,'detail');
 await p.getByLabel('Поиск по карте').fill('');
 await p.getByLabel('Этаж').selectOption({label:'Бункеры'});
 await p.getByLabel('Мой прогресс').selectOption('pending');
 await p.getByLabel('Квест',{exact:true}).selectOption({index:1});
 const link=p.url();assert.ok(link.includes('#map=reserve')&&link.includes('progress=pending'));
 await p.click('.atlas-share');
 await p.goto(origin+'#build=bad');
 await p.goto(link);await p.reload();await loaded(p);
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
 const {page:m,errors:touchErrors}=await local(browser,{viewport:{width:360,height:780},hasTouch:true,isMobile:true});
 current=m;
 await m.goto(origin+'#map=reserve&mode=pve&style=b&layers=ex-pmc');
 await loaded(m);
 await m.locator('.atlas-pin').first().tap();await m.locator('.atlas-detail').waitFor();await shot(m,'phone');
 await m.tap('.atlas-close');await m.tap('.atlas-toggle');await shot(m,'filters');
 assert.ok(await m.locator('.atlas-row').count()>=34);
 await m.locator('.atlas-tools').getByText('Ничего',{exact:true}).tap();
 await m.tap('.atlas-done');
 await m.getByText(/Нет меток по выбранным условиям/).waitFor();
 await m.getByText('Сбросить фильтры',{exact:true}).tap();
 await m.locator('.atlas-pin').first().waitFor();
 for(const [width,height] of [[360,740],[768,940],[1920,1080]]){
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
   await p.getByLabel('Этаж').selectOption('-1');
   if(await p.getByLabel('Квест',{exact:true}).count()){
     await p.getByLabel('Квест',{exact:true}).selectOption('');
     await p.getByLabel('Мой прогресс').selectOption('all');
   }
   await panel.locator('.atlas-tools').getByText('Всё',{exact:true}).click();
   await p.waitForFunction(count=>document.querySelector('.atlas-toggle').textContent==='Слои · '+count,map.points.length);
   if(map.base.filename)await p.waitForFunction(()=>document.querySelector('.atlas-base img')?.naturalWidth>0);
   else await p.getByText(/Нет проверенной подложки/).waitFor();
   if(mode==='pvp'&&['factory','streets-of-tarkov','the-lab'].includes(slug))await shot(p,slug);
   await p.getByLabel('Вписать точки').click();
   await p.locator('.atlas-pin').first().waitFor();
   assert.equal(await panel.locator('.atlas-row input:checked').count(),map.layers.length,slug);
  }
  console.log(mode,entries.length,'locations, loading, all layers and rendering OK');
 }
 assert.deepEqual(errors,[]);
}catch(e){
 if(current){console.error((await current.locator('body').innerText()).slice(0,450));await shot(current,'failed')}
 throw e;
}finally{await browser.close()}
