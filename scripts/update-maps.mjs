import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import { normalizeMap } from './map-data.mjs';

const root = 'public/maps/atlas';
const args = process.argv.slice(2);
const cached = args.includes('--cached');
const cache = '.tactical-tools.local';
const sha = '5a8b6115d1c0cf56f2ebaac1a96fa5ae3074d178';
const repo = 'https://raw.githubusercontent.com/the-hideout/';
const json = async path => JSON.parse(await readFile(path,'utf8'));
const backup = 'backup-map-'+Date.now()+'.local';
async function replace(path, data) {
  try {
    await mkdir(backup,{recursive:true});
    await copyFile(join(root,path),join(backup,path));
  } catch (e) { if (e.code !== 'ENOENT') throw e; }
  await writeFile(join(root,path),data);
}
async function request(url) {
  const result = await fetch(url,{signal:AbortSignal.timeout(60000)});
  if (!result.ok) throw Error(result.status+' · '+url);
  return result;
}
async function load(mode, key) {
  if (cached) {
    const file = await json(join(cache,mode+'-'+key+'.json'));
    return {value:file.copy ?? file.data.data, date:file.modified ?? file.updated};
  }
  const result = await request('https://json.tarkov.dev/'+mode+'/'+key);
  const {data} = await result.json();
  return {value:key === 'maps' ? data : data[key] ?? data, date:result.headers.get('last-modified') ?? new Date().toISOString()};
}
const config = cached ? (await json(join(cache,'map-config.json'))).data :
  await (await request(repo+'tarkov-dev/main/src/data/maps.json')).json();
const sprite = await readFile('docs/design-0.6.0/round-3/icons.svg','utf8');
const defs = sprite.match(/<defs>[\s\S]+?<\/defs>/)?.[0];
if (!defs || (defs.match(/<symbol /g)??[]).length!==189 || /<script|onload=|<image|href=/i.test(defs)) throw Error('Неверный SVG');
const assets = new Map([['icons.svg','<svg xmlns="http://www.w3.org/2000/svg">'+defs+'</svg>']]);
const catalog={sha,maps:{}};
const floorNames={
  Tunnels:'Тоннели', Underground:'Подземелье', Garage:'Гараж', Bunkers:'Бункеры',
  'Second Level':'Второй уровень', Technical:'Технический уровень',
  'Helipad (1)':'Вертолётная площадка (1)', 'Gym/Canteen (2)':'Спортзал и столовая (2)',
  'Archives (3)':'Архив (3)', 'Conference Room (4)':'Конференц-зал (4)', 'Cabins (5)':'Каюты (5)',
  "Officers' Deck (6)":'Офицерская палуба (6)', 'Stairs (blocked) (7)':'Лестница закрыта (7)',
  'Bridge (8)':'Мостик (8)', 'Bridge Roof (9)':'Крыша мостика (9)', 'Engine Room (-3)':'Машинное отделение (−3)',
  'Fuel Pumps (-2)':'Топливные насосы (−2)', 'Storage/Security (-1)':'Склад и охрана (−1)',
};
function gridBounds(points) {
  const xs=points.map(p=>p.p[0]), zs=points.map(p=>p.p[2]);
  return [[Math.max(...xs)+1,Math.min(...zs)-1],[Math.min(...xs)-1,Math.max(...zs)+1]];
}
function tilePath(pattern) {
  if(!pattern)return;
  if(!/^https:\/\/(assets|maps)\.tarkov\.dev\/[\w./-]+\/\{z\}\/\{x\}\/\{y\}\.png$/.test(pattern)){
    throw Error('Проверьте адрес плана карты');
  }
  return pattern;
}
async function readPlan(filename) {
  if(!/^[a-z]+\.svg$/i.test(filename))throw Error('Имя SVG');
  const raw=assets.get(filename)??(cached?await readFile(join(cache,filename.replace('.svg','-current.svg')),'utf8'):
    await (await request(repo+'tarkov-dev-svg-maps/'+sha+'/'+filename)).text());
  if(!raw.includes('<svg ')||/<script|<foreignObject|\son\w+=|javascript:|<image/i.test(raw))throw Error('Проверьте SVG '+filename);
  assets.set(filename,raw.trimEnd().replace(/[ \t]+$/gm,'')+'\n');
  return raw;
}
async function background(map) {
  const settings=config.flatMap(c=>c.maps).find(c=>c?.projection==='interactive'&&
    (c.key===map.normalizedName||c.altMaps?.includes(map.normalizedName)));
  const floors=(settings?.layers??[]).filter(l=>l.extents?.length).map(l=>({
    name:floorNames[l.name]??l.name.replace(/^(\d+)\w* Floor$/,'Этаж $1'),extents:l.extents,svg:l.svgLayer,tiles:tilePath(l.tilePath),
  }));
  const rotation=settings?.coordinateRotation??180;
  if (![90,180,270].includes(rotation)) throw Error('Неподдерживаемый поворот');
  const bounds=settings?.svgBounds??settings?.bounds;
  const base={bounds,rotation,floors};
  const filename=settings?.svgPath?.split('/').pop();
  if(settings?.tilePath || floors.some(l=>l.tiles)) {
    const {tileSize=256,minZoom,maxZoom,transform}=settings;
    if(!bounds||transform?.length!==4||!transform.every(Number.isFinite)||
       !(tileSize>0)||!Number.isInteger(minZoom)||!Number.isInteger(maxZoom)||minZoom>maxZoom)throw Error(map.normalizedName);
    base.tiles={tileSize,minZoom,maxZoom,transform,ground:tilePath(settings.tilePath)};
    // Keep separate extents when the local drawing and the satellite do not cover the same area.
    if(settings.svgBounds)base.tiles.bounds=settings.bounds;
    if(!filename)base.author=settings.author;
    if(settings.key==='icebreaker')base.groundName='Лазарет (0)';
    if(settings.key==='the-lab'){
      base.groundName='Первый уровень';
      // The SVG is a schematic and has no published projection. Never draw game points on it.
      const raw=await readPlan('Labs.svg');
      const groups=['First_Level','Second_Level','Technical_Level'];
      if(!groups.every(id=>raw.includes('id="'+id+'"'))||floors[0]?.name!=='Второй уровень'||floors[1]?.name!=='Технический уровень')throw Error('Этажи Лаборатории изменены');
      base.schematic={filename:'Labs.svg',groups};
    }
  }
  if(!filename)return base;
  if(!bounds)throw Error(map.normalizedName);
  const raw=await readPlan(filename);
  const size=raw.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
  for(const group of [settings.svgLayer,...floors.map(l=>l.svg)].filter(Boolean)){
    if(!raw.includes('id="'+group+'"'))throw Error('Отсутствует группа '+group);
  }
  return {...base,filename,author:settings.author,ratio:Number(size[2])/Number(size[1]),ground:settings.svgLayer};
}
for (const mode of ['pvp','pve']) {
  const source=mode==='pve'?'pve':'regular';
  const [maps,ru,tasks,taskRu,items,itemRu]=await Promise.all(
    ['maps','maps_ru','tasks','tasks_ru','items','items_ru'].map(k=>load(source,k)));
  const data=maps.value.maps?maps.value:{maps:maps.value};
  if(!data.lootContainers)throw Error('Неполная выгрузка карт');
  const date=new Date(maps.date).toISOString();
  const localTasks=(await json('public/data/quests-'+mode+'.json')).tasks;
  const index=[];
  for (const map of Object.values(data.maps).sort((a,b)=>Number(b.normalizedName==='reserve')-Number(a.normalizedName==='reserve'))) {
    const base=await background(map);
    const result=normalizeMap({data,ru:ru.value,tasks:tasks.value,taskRu:taskRu.value,items:items.value,
      itemRu:itemRu.value,map,base,date,localTasks});
    if(!base.bounds)base.bounds=gridBounds(result.points);
    if(!base.ratio){
      const [[x,z],[x2,z2]]=base.bounds;
      const ratio=Math.abs((z2-z)/(x2-x));
      base.ratio=base.rotation===180?ratio:1/ratio;
    }
    if(!/^[a-z0-9-]+$/.test(result.slug))throw Error('Неверное имя карты');
    for (const l of result.layers) if(!defs.includes('id="tl-c-'+l.icon+'"'))throw Error('Нет знака '+l.icon);
    assets.set(mode+'-'+result.slug+'.json',JSON.stringify(result));
    index.push({slug:result.slug,name:result.name});
    console.log(mode,result.slug,result.layers.length,result.points.length);
  }
  if(!index.length)throw Error('Пустой каталог карт');
  catalog.maps[mode]=index;
}
await mkdir(root,{recursive:true});
for(const [name,content] of assets)await replace(name,content);
await replace('index.json',JSON.stringify(catalog));
