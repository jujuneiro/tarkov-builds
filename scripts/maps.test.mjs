import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { toWorld,prepare,cluster,filterPoints,preferences,encodeFilters,zoomAt,questState } from '../src/maps/model.js';
const read=name=>JSON.parse(readFileSync('public/'+name+'.json','utf8'));
const reserve=prepare(read('maps/atlas/pvp-reserve'));
const opts=preferences(reserve);
const full={...opts,on:reserve.layers.map(l=>l.id)};
const all=filterPoints(reserve,full,null);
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
  const t=reserve.quests[0][0];
  const selected={...full,style:'a',floor:0,q:'Д-2',quest:t,progress:'done',on:[]};
  const link=encodeFilters(reserve,'pvp',selected);
  assert.deepEqual(preferences(reserve,new URLSearchParams(link)),selected);
  assert.equal(filterPoints(reserve,selected,null).points.length,0);
  const filtered={...full,on:['quest'],quest:t,progress:'done'};
  const state=questState(read('data/quests-pvp').tasks,{quests:{status:'ready',completed:[t]}});
  assert.ok(filterPoints(reserve,filtered,state).points.length);
  assert.equal(filterPoints(reserve,{...filtered,progress:'pending'},state).points.length,0);
  assert.ok(all.points.some(p=>p.targets?.length>1));
  assert.ok(filterPoints(reserve,{...full,q:'спортивная сумка'},null).points.length>=178);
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
      assert.equal(filterPoints(map,prefs,null).points.length,map.points.length);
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
