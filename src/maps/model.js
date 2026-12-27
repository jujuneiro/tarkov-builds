import { planQuests } from '../questPlanner.js';

export const root = (import.meta.env?.BASE_URL ?? '/') + 'maps/atlas/';
export const styles = {a:'Силуэт',b:'Цвет',c:'Контур'};
export const progressLabels = {all:'Любой прогресс',available:'Доступные',next:'Следующие',pending:'Не завершены',done:'Завершённые'};
export const groups = ['Выходы и переходы','Спавны','Боссы и ИИ','Задания','Лут','Контейнеры','Замки и механизмы','Опасности'];
export const clamp = (v,min,max) => Math.min(max, Math.max(min,v));
const norm = s => String(s).toLowerCase().replaceAll('ё','е');

export function toWorld(base, x, z) {
  const [[left,top],[right,bottom]] = base.bounds;
  // First normalise the two world axes to the bounds, then apply the configured quarter-turn.
  const u=(Math.max(left,right)-x)/Math.abs(left-right);
  const v=(z-Math.min(top,bottom))/Math.abs(top-bottom);
  if(base.rotation===90)return [1-v,u*base.ratio];
  if(base.rotation===270)return [v,(1-u)*base.ratio];
  return [u,v*base.ratio];
}
export function prepare(data) {
  const layers = new Map(data.layers.map(l=>[l.id,l]));
  const quests = new Map();
  const points = data.points.map((p,i)=>{
    const [x,y]=toWorld(data.base,p.p[0],p.p[2]);
    const layer=layers.get(p.kind);
    for (const t of p.targets ?? []) quests.set(t.id,t.name);
    const name=p.name ?? layer.label;
    const search=norm([name,layer.label,p.note,...(p.items??[]).map(id=>data.names[id])].join(' '));
    return {...p,i,x,y,layer,name,search};
  });
  return {...data,points,quests:[...quests].sort((a,b)=>a[1].localeCompare(b[1],'ru'))};
}
export function preferences(map, values, style) {
  const v = values instanceof URLSearchParams ? values : new URLSearchParams();
  const ids = new Set(v.get('layers')?.split(','));
  const on=map.layers.filter(l=>v.has('layers') ? ids.has(l.id) :
    ['Выходы и переходы','Боссы и ИИ','Задания'].includes(l.group)).map(l=>l.id);
  if(!on.length&&!v.has('layers'))on.push(...map.layers.map(l=>l.id));
  const floor=Number(v.get('floor')??0);
  const selected=v.get('style')??style;
  return {on, hidden:v.get('hidden')==='1', scheme:v.get('base')==='scheme', style:Object.hasOwn(styles,selected)?selected:'c',
    floor:Number.isInteger(floor)&&floor>=0&&floor<=map.base.floors.length?floor:0,
    q:(v.get('q')??'').slice(0,100), progress:Object.hasOwn(progressLabels,v.get('progress'))?v.get('progress'):'all',
    quest:map.quests.some(([id])=>id===v.get('quest'))?v.get('quest'):''};
}
export function encodeFilters(map,mode,prefs) {
  const {style,floor,q,progress,quest,on}=prefs;
  const active=new Set(on);
  const layers=map.layers.filter(l=>active.has(l.id)).map(l=>l.id).join(',');
  const params=new URLSearchParams({map:map.slug,mode,style,floor,q,progress,quest,layers});
  if(prefs.hidden)params.set('hidden','1');
  if(prefs.scheme)params.set('base','scheme');
  return params.toString();
}
export function questState(tasks, context) {
  const q=context?.quests;
  if (!tasks || q?.status!=='ready') return null;
  const progress={completed:q.completed,checks:q.checks??{}};
  const plan=planQuests(tasks,progress,context?.profile?.data);
  return {...progress,done:new Set(progress.completed),available:new Set(plan.available.map(t=>t.task.id)),
    next:new Set(plan.next.map(t=>t.task.id))};
}
function relevant(t,filter,state) {
  if (filter.quest && t.id!==filter.quest) return false;
  const mode=filter.progress;
  if (mode==='all') return true;
  if (!state) return false;
  const done=state.done.has(t.id)||!!state.checks[t.id+':'+t.objective];
  return mode==='done'?done:!done&&(mode==='pending'||state[mode].has(t.id));
}
export function filterPoints(map,prefs,state) {
  const term=norm(prefs.q.trim());
  const on=new Set(prefs.on),counts=new Map(),points=[];
  for(const p of map.points) {
    if (p.floor!==prefs.floor) continue;
    const matched=p.search.includes(term);
    let result=p;
    if (p.targets) {
      const targets=p.targets.filter(t=>relevant(t,prefs,state)&&(matched||norm(t.name+' '+t.text).includes(term)));
      if(!targets.length)continue;
      result={...p,targets,name:targets[0].name+(targets.length>1?' +'+(targets.length-1):'')};
    } else if (!matched) continue;
    counts.set(p.kind,(counts.get(p.kind)??0)+1);
    if(!prefs.hidden && on.has(p.kind)) points.push(result);
  }
  return {points,counts};
}

// Each pin checks just the nine neighboring grid cells. All source records stay selectable.
export function cluster(points,view,w,h,radius=42) {
  const buckets=new Map(),list=[];
  for(const p of points){
    const x=Math.round((p.x-view.x)*view.s+w/2), y=Math.round((p.y-view.y)*view.s+h/2);
    if(x < -12||x>w+12||y < -12||y>h+12) continue;
    const col=Math.floor(x/radius), row=Math.floor(y/radius);
    let target;
    for(let i=col-1;i<=col+1&&!target;i++) for(let j=row-1;j<=row+1&&!target;j++){
      const c=buckets.get(i+','+j);
      if(c && Math.abs(c.x-x)<radius && Math.abs(c.y-y)<radius)target=c;
    }
    if(target){target.members.push(p);continue;}
    const group={x,y,members:[p]};
    buckets.set(col+','+row,group);
    list.push(group);
  }
  return list;
}
export function bounds(points,ratio) {
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
  for(const {x,y} of points){
    left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
  }
  return points.length?{left,right,top,bottom}:{left:0,right:1,top:0,bottom:ratio};
}
export function zoomAt(old,newScale,dx,dy) {
  return {s:newScale,x:old.x+dx*(1/old.s-1/newScale),y:old.y+dy*(1/old.s-1/newScale)};
}
