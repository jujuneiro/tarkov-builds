import { floorPlans, visibleTiles, tileRect, tileFrame } from '../src/maps/tiles.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { toWorld,prepare,cluster,filterPoints,preferences,encodeFilters,zoomAt,questState } from '../src/maps/model.js';
const read=name=>JSON.parse(readFileSync('public/'+name+'.json','utf8'));
const reserve=prepare(read('maps/atlas/pvp-reserve'));
const opts=preferences(reserve);
const full={...opts,on:reserve.layers.map(l=>l.id)};
const all={points:reserve.points};
test('Резерв — оба режима, выходы, условия, вложенные группы и этажи',()=>{
  for(const mode of ['pvp','pve']){
    const map=prepare(read('maps/atlas/'+mode+'-reserve'));
    const count=id=>map.points.filter(p=>p.kind===id).length;
    assert.equal(count('ex-pmc'),3);
    assert.equal(count('ex-scav'),4);
    assert.equal(count('ex-shared'),4);
    assert.ok(map.points.some(p=>p.note?.includes('Карта минных полей')));
    assert.equal(count('transit'),3);
    assert.equal(count('quest'),57);
    assert.equal(count('door'),34);
    assert.equal(count('key'),18);
    assert.equal(count('scav'),79);
    assert.equal(count('all'),78);
    assert.equal(count('ai-bossGluhar'),5);
    assert.equal(map.layers.filter(l=>l.group==='Контейнеры').length,19);
    assert.equal(map.points.reduce((n,p)=>n+(p.amount||0),0),991);
    assert.equal(count('loose'),516);
    assert.equal(count('mine'),1);
    assert.equal(count('switch'),3);
    assert.equal(count('sniper'),3);
    assert.ok(map.base.floors.every((_,i)=>map.points.some(p=>p.floor===i+1)));
  }
});
test('Поиск, ссылка, пустые фильтры, прогресс и несколько целей в точке',()=>{
  const t=reserve.points.find(p=>p.floor===0&&p.targets).targets[0].id;
  const selected={...full,style:'a',floor:0,q:'Д-2',quest:t,progress:'done',on:[]};
  const link=encodeFilters(reserve,'pvp',selected);
  assert.deepEqual(preferences(reserve,new URLSearchParams(link)),selected);
  assert.equal(filterPoints(reserve,selected,null).points.length,0);
  const filtered={...full,on:['quest'],quest:t,progress:'done'};
  const state=questState(read('data/quests-pvp').tasks,{quests:{status:'ready',completed:[t]}});
  assert.ok(filterPoints(reserve,filtered,state).points.length);
  assert.equal(filterPoints(reserve,{...filtered,progress:'pending'},state).points.length,0);
  assert.ok(all.points.some(p=>p.targets?.length>1));
  assert.ok(filterPoints(reserve,{...full,q:'спортивная сумка'},null).points.length>0);
});
test('Группировка без потери записей и масштабирование под курсором',()=>{
  const view={x:.5,y:.5,s:350};
  const groups=cluster(all.points,view,960,840);
  assert.ok(groups.length<100);
  assert.equal(new Set(groups.flatMap(g=>g.members)).size,all.points.length);
  const z=zoomAt(view,700,110,40);
  assert.equal(z.x+110/z.s,view.x+110/view.s);
  const t=performance.now();
  for(let i=0;i<100;i++)cluster(all.points,{...view,s:350+10*i},960,840);
  console.log('100 кадров Резерва со всеми слоями, группировка, мс',Math.round(performance.now()-t));
});

test('Весь каталог PvP/PvE — геометрия, стили, переходы и все слои',()=>{
  const icons=new Set();
  const sprite=readFileSync('public/maps/atlas/icons.svg','utf8');
  const approved=readFileSync('docs/design-0.6.0/round-3/icons.svg','utf8');
  assert.ok(sprite.includes(approved.match(/<defs>[\s\S]+?<\/defs>/)[0]));
  for(const [mode,index] of Object.entries(read('maps/atlas/index').maps)){
    const available=new Set(index.map(m=>m.slug));
    assert.equal(available.size,17);
    for(const {slug,name} of index){
      const map=prepare(read('maps/atlas/'+mode+'-'+slug));
      assert.equal(name,map.name);
      assert.equal(slug,map.slug);
      assert.ok(Number.isFinite(Date.parse(map.date)));
      assert.ok(map.base.ratio>0);
      const ids=map.layers.map(l=>l.id);
      const prefs={...preferences(map),on:ids};
      assert.ok(preferences(map).on.length);
      assert.equal(new Set(ids).size,ids.length);
      for(const l of map.layers){
        icons.add(l.icon);
        for(const style of 'abc')assert.ok(sprite.includes('id="tl-'+style+'-'+l.icon+'"'));
      }
      for(const p of map.points){
        assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.p.every(Number.isFinite));
        assert.ok(p.floor>=0&&p.floor<=map.base.floors.length);
        if(p.kind==='transit')assert.ok(available.has(p.destination));
      }
      const seen=new Set();
      for(let floor=0;floor<=map.base.floors.length;floor++){
        const [plan]=floorPlans(map.base,floor);
        if(slug!=='ground-zero-tutorial')assert.ok(plan.file||plan.tiles,slug);
        for(const p of filterPoints(map,{...prefs,floor},null).points){
          assert.equal(p.floor,floor);
          assert.ok(!seen.has(p.i));
          seen.add(p.i);
        }
      }
      assert.equal(seen.size,map.points.length);
      assert.equal(filterPoints(map,{...prefs,on:[]},null).points.length,0);
      assert.deepEqual(preferences(map,new URLSearchParams(encodeFilters(map,mode,prefs))),prefs);
    }
  }
  assert.equal(icons.size,63);
});
test('Ориентация подложки задана конфигурацией каждой карты',()=>{
  const base={bounds:[[10,20],[-40,80]],ratio:1.3};
  assert.deepEqual(toWorld({...base,rotation:180},10,20),[0,0]);
  assert.deepEqual(toWorld({...base,rotation:90},10,20),[1,0]);
  assert.deepEqual(toWorld({...base,rotation:270},10,20),[0,1.3]);
});
test('Показывается ровно один уровень. Старые ссылки открывают основной план',()=>{
  const migration=preferences(reserve,new URLSearchParams('floor=-1'));
  assert.equal(migration.floor,0);
  assert.equal(floorPlans(reserve.base,0,true)[0].group,'Ground_Level');
  assert.equal(floorPlans(reserve.base,5,true)[0].group,'Bunkers');
  assert.ok(!filterPoints(reserve,full,null).points.some(p=>p.name==='Д-2'));
  assert.ok(filterPoints(reserve,{...full,floor:5},null).points.some(p=>p.name==='Д-2'));
  const factory=read('maps/atlas/pvp-factory');
  assert.deepEqual([0,1,2,3].map(i=>floorPlans(factory.base,i,true)[0].group),['Ground_Floor','Second_Floor','Third_Floor','Basement']);
});
test('Скрытие меток сохраняет фильтры и порядок в ссылке, включая пустой список',()=>{
  const prefs={...full,on:[...full.on].reverse(),hidden:true,floor:5};
  const hash=encodeFilters(reserve,'pvp',prefs);
  const restored=preferences(reserve,new URLSearchParams(hash));
  assert.equal(encodeFilters(reserve,'pvp',restored),hash);
  assert.deepEqual(restored.on,full.on);
  assert.equal(filterPoints(reserve,restored,null).points.length,0);
  assert.ok(filterPoints(reserve,{...restored,hidden:false},null).points.length);
  assert.deepEqual(preferences(reserve,new URLSearchParams('layers=')).on,[]);
});
test('Лаборатория — разные планы, привязка по transform и соседние тайлы без зазоров',()=>{
  for(const slug of ['the-lab','the-lab-dark']){
    const map=prepare(read('maps/atlas/pvp-'+slug));
    const {base}=map;
    const plans=[0,1,2].map(i=>floorPlans(base,i)[0].tiles);
    assert.deepEqual(plans.map(url=>url.split('/')[5]),['1st','2nd','technical']);
    const rect=tileRect(base);
    for(const point of map.points){
      const [x,,z]=point.p;
      assert.ok(Math.abs(rect.left+point.x*rect.width-(281.2+z*.575))<1e-6);
      assert.ok(Math.abs(rect.top+point.y/base.ratio*rect.height-(193.7+x*.575))<1e-6);
    }
    for(const path of plans){
      const tiles=visibleTiles(base,path,{x:.5,y:base.ratio/2,s:700},860,780);
      assert.equal(tiles.length,16);
      assert.equal(tiles[0].style.left+tiles[0].style.width,tiles[1].style.left);
      assert.equal(tiles[0].style.top+tiles[0].style.height,tiles[4].style.top);
      assert.ok(tiles.every(t=>/^https:\/\/assets\.tarkov\.dev\/maps\/labs_v4\//.test(t.url)));
    }
  }
});

test('Границы фрагментов на всех планах и масштабах соответствуют сетке источника',()=>{
  for(const {slug} of read('maps/atlas/index').maps.pvp){
    const {base}=read('maps/atlas/pvp-'+slug);
    for(let floor=0;floor<=base.floors.length;floor++){
      const [{tiles}={}]=floorPlans(base,floor);
      if(!tiles)continue;
      for(const scale of [350,1000,3000,9000,35000]){
        const data=visibleTiles(base,tiles,{x:.5,y:base.ratio/2,s:scale},1920,1080);
        assert.ok(data.length>0&&data.length<130);
        for(const {url} of data){
          const [z,x,y]=url.slice(0,-4).split('/').slice(-3).map(Number);
          assert.ok(x>=0&&y>=0&&x<2**z&&y<2**z);
        }
      }
    }
  }
});

test('Спутник по умолчанию, схема по ссылке и запасной план того же этажа',()=>{
  for(const mode of ['pvp','pve']){
    const totals={satellite:0,scheme:0,both:0,grid:0};
    const locations=[];
    for(const {slug} of read('maps/atlas/index').maps[mode]){
      const map=prepare(read('maps/atlas/'+mode+'-'+slug));
      const {base}=map;
      if(base.tiles?.ground)locations.push(slug);
      for(let i=0;i<=base.floors.length;i++){
        const first=floorPlans(base,i);
        const other=floorPlans(base,i,true);
        assert.deepEqual(first,[...other].reverse());
        if(first[0]?.tiles)totals.satellite++;
        if(other[0]?.file)totals.scheme++;
        if(!first.length)totals.grid++;
        if(first.length!==2)continue;
        totals.both++;
        assert.equal(first[0].tiles,i?base.floors[i-1].tiles:base.tiles.ground);
        assert.equal(first[1].group,i?base.floors[i-1].svg:base.ground);
        const prefs=preferences(map,new URLSearchParams('floor='+i));
        assert.equal(prefs.scheme,false);
        const chosen={...prefs,scheme:true,hidden:true};
        assert.deepEqual(preferences(map,new URLSearchParams(encodeFilters(map,mode,chosen))),chosen);
      }
    }
    assert.deepEqual(totals,{satellite:51,scheme:38,both:26,grid:1});
    assert.equal(locations.length,14);
  }
});

test('Проекция меток совпадает на спутниковом плане и схеме при всех поворотах',()=>{
  for(const {slug} of read('maps/atlas/index').maps.pvp){
    const {base,points}=prepare(read('maps/atlas/pvp-'+slug));
    if(!base.tiles)continue;
    const [a,b,c,d]=base.tiles.transform;
    const rect=tileRect(base);
    const area=tileRect(base,base.tiles.bounds);
    const scale=1150;
    const frame=tileFrame(base,scale);
    const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-6,slug+' '+actual+' / '+expected);
    for(const p of points){
      const [x,,z]=p.p;
      const [tx,ty]=base.rotation===90?[b-a*z,d-c*x]:base.rotation===270?[b+a*z,d+c*x]:[b-a*x,d+c*z];
      close(frame.left+(tx-area.left)*frame.width/area.width,p.x*scale);
      close(frame.top+(ty-area.top)*frame.height/area.height,p.y*scale);
    }
    const cells=visibleTiles(base,base.tiles.ground,{x:.5,y:base.ratio/2,s:scale},900,650);
    assert.ok(cells.length);
    for(const {url,style} of cells){
      const [z,x,y]=url.slice(0,-4).split('/').slice(-3).map(Number);
      const cell=base.tiles.tileSize/(2**z);
      assert.ok(Math.abs(frame.left+style.left-(x*cell-rect.left)*scale/rect.width)<=.50001);
      assert.ok(Math.abs(frame.top+style.top-(y*cell-rect.top)*scale*base.ratio/rect.height)<=.50001);
    }
  }
});
