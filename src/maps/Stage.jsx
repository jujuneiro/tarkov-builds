import { useMemo, useState } from 'react';
import Plan from './Plan.jsx';
import { clamp, cluster, toWorld } from './model.js';
import useCamera from './useCamera.js';
import Icon from './Icon.jsx';

function Details({map,items,style,close,go,expand}) {
  const [index,pick]=useState(items.length===1?0:null);
  const p=items[index];
  return <aside className="atlas-detail" onKeyDown={e=>{if(e.key==='Escape')close()}}>
    <button className="atlas-close" onClick={close} aria-label="Закрыть карточку">×</button>
    {items.length>1&&<div className="atlas-multi">
      <button onClick={()=>pick(null)}>Все метки · {items.length}</button>
      <button onClick={expand}>Приблизить</button>
    </div>}
    {!p ? items.map((item,i)=><button className="atlas-choice" key={item.i} onClick={()=>pick(i)}>
      <Icon name={item.layer.icon} style={style}/>{item.name}
      <small>Y {item.p[1].toFixed(1)}</small></button>) : <>
      <div className="atlas-kicker"><Icon name={p.layer.icon} style={style}/>{p.layer.group}</div>
      <h3>{p.name}</h3>{p.name!==p.layer.label&&<p>{p.layer.label}</p>}
      {p.note&&<p>{p.note}</p>}
      {p.destination&&<button className="atlas-jump" onClick={()=>go(p.destination)}>Открыть карту назначения ↗</button>}
      {p.amount>1&&<p>Контейнеров в этой точке — {p.amount}</p>}
      {p.targets?.map((t,i)=><p key={i}><b>{t.name}</b><br/>{t.text}</p>)}
      {p.items?.length>0&&<><p>Возможные предметы</p><ul>{p.items.map(id=><li key={id}>{map.names[id]}</li>)}</ul></>}
      {(p.items||p.amount)&&<p>Лут может появиться здесь. Наличие не гарантировано.</p>}
      <div className="atlas-coords">{map.base.floors[p.floor-1]?.name??map.base.groundName??'Основной уровень'}<br/>
        {p.p.map((n,i)=>'XYZ'[i]+' '+n.toFixed(2)).join('   ')}</div>
    </>}
  </aside>;
}
export default function Stage({map,prefs,points,go,plan,onError}) {
  const {base}=map;
  const [picked,store]=useState(null);
  const choice=picked?.points===points?picked.items:null;
  function select(items){store(items?{points,items}:null)}
  const {ref,view,w,h,dragging,skip,limit,fit,zoom,reset,fitAll}=useCamera(base.ratio,points);
  const visible=useMemo(()=>cluster(points,view,w,h,44),[points,view,w,h]);
  const polygons=useMemo(()=>points.filter(p=>p.shape&&(p.layer.group==='Опасности'||choice?.includes(p))).map(p=>
    <polygon key={p.i} vectorEffect="non-scaling-stroke" points={p.shape.map(([x,z])=>toWorld(base,x,z).join(',')).join(' ')}/>),[points,choice,base]);
  function open(members) {
    if(skip.current)return;
    select(members);
    if(members.length>1&&view.s<limit && members.some(p=>p.x!==members[0].x||p.y!==members[0].y)) fit(members);
  }
  return <div className="atlas-canvas">
    <div ref={ref} className={'atlas-stage'+(dragging?' moving':'')} onClick={e=>{
      if(!skip.current&&!e.target.closest('button'))select(null);
    }}>
      <div className="atlas-base" style={{width:view.s,height:view.s*base.ratio,
        transform:'translate3d('+(w/2-view.x*view.s)+'px,'+(h/2-view.y*view.s)+'px,0)'}}>
        <Plan key={prefs.floor} base={base} plan={plan} view={view} w={w} h={h} onError={onError}/>
        <svg viewBox={'0 0 1 '+base.ratio}>{polygons}</svg>
      </div>
      {visible.map(({x,y,members})=>{
        const p=members[0],many=members.length>1;
        const label=many?'Меток рядом — '+members.length:p.name;
        const width=Math.min(w-12,210);
        return <button key={p.i} className={'atlas-pin'+(many?' combined':'')+(choice?.includes(p)?' selected':'')}
          style={{left:x,top:y}} aria-label={label} data-layer={p.kind}
          onClick={e=>{if(!e.detail)skip.current=false;open(members)}}>
          {many?<b>{members.length}</b>:<Icon name={p.layer.icon} style={prefs.style}/>}
          <span className="atlas-tip" style={{width,left:22+clamp(x-width/2,6,w-width-6)-x,
            ...(y>95?{bottom:44}:{top:44})}}><span>{label}</span></span>
        </button>;
      })}
    </div>
    <div className="atlas-controls">
      <button onClick={()=>zoom(1.55)} aria-label="Приблизить">+</button>
      <button onClick={()=>zoom(.65)} aria-label="Отдалить">−</button>
      <button onClick={reset} aria-label="Исходный масштаб" title="Исходный масштаб">⌂</button>
      <button onClick={fitAll} aria-label="Вписать точки" title="Вписать точки">⛶</button>
    </div>
    {choice&&<Details key={choice.map(p=>p.i).join()} map={map} style={prefs.style} items={choice}
      close={()=>select(null)} go={go} expand={()=>fit(choice)}/>}
  </div>;
}
