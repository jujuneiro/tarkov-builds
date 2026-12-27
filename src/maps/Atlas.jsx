import { useCallback, useEffect, useMemo, useState } from 'react';
import { root, encodeFilters, filterPoints, prepare, preferences, questState, styles, groups, progressLabels } from './model.js';
import Icon from './Icon.jsx';
import { loadQuests } from '../localQuests.js';
import Stage from './Stage.jsx';
import { floorPlans } from './tiles.js';
import './atlas.css';

const get = key => {try{return localStorage.getItem(key)}catch{return null}};
const save = (key,value) => {try{localStorage.setItem(key,value)}catch{/* Private browser */}};
const read = async (url,signal) => {
  const res=await fetch(url,{signal});
  if(!res.ok)throw Error('HTTP '+res.status);
  return res.json();
};

function Layers({prefs,map,update,counts,progress,close,background}) {
  function set(ids,show) {
    const next=new Set(prefs.on);
    for (const id of ids) if(show)next.add(id);else next.delete(id);
    update({on:[...next],hidden:false});
  }
  function bulk(list){
    const ids=list.map(l=>l.id);
    return <div className="atlas-bulk">
      <button onClick={()=>set(ids,true)}>Всё</button><button onClick={()=>set(ids,false)}>Ничего</button>
    </div>;
  }
  function quests(change) {
    update({...change,hidden:false,on:[...new Set([...prefs.on,'quest'])]});
  }
  const choices=map.layers.filter(l=>!prefs.q||counts.has(l.id));
  return <aside className="atlas-rail">
    <div className="atlas-tools">
      {background}
      <div><strong>Слои · {prefs.on.length}</strong>{bulk(map.layers)}</div>
      <input type="search" maxLength={100} placeholder="Метка, ключ, предмет или квест"
        aria-label="Поиск по карте" value={prefs.q} onChange={e=>update({q:e.target.value})}/>
      {map.quests.length>0&&<><select value={prefs.quest} aria-label="Квест" onChange={e=>quests({quest:e.target.value})}>
        <option value="">Все квесты · {map.quests.length}</option>
        {map.quests.map(([id,title])=><option value={id} key={id}>{title}</option>)}
      </select>
      <select aria-label="Мой прогресс" value={prefs.progress} onChange={e=>quests({progress:e.target.value})}>
        {Object.entries(progressLabels).map(([id,label])=><option key={id} value={id}>{label}</option>)}
      </select>
      {!progress&&<small>Нет данных прогресса. Доступен просмотр всех заданий.</small>}</>}
    </div>
    <div className="atlas-groups">
      {!choices.length&&<p>Совпадений нет. Измените запрос или этаж.</p>}
      {groups.map(group=>{
        const list=choices.filter(l=>l.group===group);
        if (!list.length)return null;
        return <details key={group} open>
          <summary>{group}<small>{list.filter(l=>prefs.on.includes(l.id)).length} / {list.length}</small></summary>
          {list.length>1&&bulk(list)}
          {list.map(l=><label className="atlas-row" key={l.id}>
            <input type="checkbox" checked={prefs.on.includes(l.id)} onChange={e=>set([l.id],e.target.checked)}/>
            <Icon name={l.icon} style={prefs.style}/><span>{l.label}</span><small>{counts.get(l.id)??0}</small>
          </label>)}
        </details>;
      })}
    </div>
    <button className="atlas-done" onClick={close}>Показать карту</button>
  </aside>;
}

function Board({map,mode,scope,params,context,tasks,go,catalog}) {
  const storage='tl-map:'+scope+':'+mode+':'+map.slug;
  const [prefs,setPrefs]=useState(()=>preferences(map,params??new URLSearchParams(get(storage)??''),get('tl-map-style')));
  const [open,show]=useState(()=>window.innerWidth>850);
  const [link,message]=useState('');
  const progress=useMemo(()=>questState(tasks,context),[tasks,context]);
  const {on,hidden:hidePoints,q,floor,quest,progress:questFilter}=prefs;
  const {points,counts}=useMemo(()=>filterPoints(map,{on,hidden:hidePoints,q,floor,quest,progress:questFilter},progress),
    [map,on,hidePoints,q,floor,quest,questFilter,progress]);
  const {base}=map;
  const plans=floorPlans(base,floor,prefs.scheme);
  const [attempt,setAttempt]=useState(0);
  const schematic=attempt===plans.length&&base.schematic;
  const plan=schematic?{file:base.schematic.filename,group:base.schematic.groups[floor]}:plans[attempt]??{};
  // Several tile requests can fail at once. Advance only once per source.
  const onError=useCallback(()=>setAttempt(attempt+1),[attempt]);
  const fallback=plans.length===2&&attempt===1;
  const background=plans.length===2&&<>
    <div className="atlas-background" role="group" aria-label="Подложка карты">
      <button aria-pressed={!!plan.tiles} title="Подробный план Tarkov.dev" onClick={()=>changeBackground(false)}>Спутник</button>
      <button aria-pressed={!!plan.file} title="Локальная схема" onClick={()=>changeBackground(true)}>Схема</button>
    </div>
    {fallback&&<small role="status">{plan.file?'Спутник недоступен. Открыта локальная схема.':'Схема недоступна. Открыт спутниковый план.'}</small>}
  </>;
  const hidden=schematic||prefs.hidden||!prefs.on.length;
  const eyeLabel=hidden?'Показать метки':'Скрыть все метки';
  function togglePins(){
    if(schematic)onError();
    if(!prefs.on.length)update({hidden:false,on:map.layers.map(l=>l.id)});
    else update({hidden:!hidden});
  }
  function changeBackground(scheme) {
    setAttempt(0);
    update({scheme});
  }
  function changeFloor(event) {
    const floor=Number(event.target.value);
    if(floor===prefs.floor)return;
    setAttempt(0);
    update({floor});
  }
  function update(change){setPrefs(prev=>({...prev,...change}));message('')}
  const hash=encodeFilters(map,mode,prefs);
  useEffect(()=>{
    save(storage,hash);save('tl-map-style',prefs.style);save('tl-last-map:'+scope+':'+mode,map.slug);
    const url=new URL(location.href);
    if(!url.hash||url.hash.startsWith('#map=')||url.hash.startsWith('#build=')){
      url.hash=hash;
      history.replaceState(history.state,'',url);
    }
  },[hash,mode,storage,scope,map.slug,prefs.style]);
  async function share(){
    const url=new URL(location.href);
    url.search='';url.hash=hash;
    try{await navigator.clipboard.writeText(url.href);message('Ссылка скопирована')}
    catch{message(url.href)}
  }
  const status=schematic?'Показана локальная схема без привязки точек.':
    attempt&&!fallback?'План недоступен. Точки показаны на координатной сетке.':
    !plan.file&&!plan.tiles?'Нет проверенной подложки. Используется координатная сетка.':'';
  return <>
    <div className="atlas-bar">
      <div className="atlas-styles" role="group" aria-label="Стиль меток">
        {Object.entries(styles).map(([k,name])=><button key={k} aria-pressed={prefs.style===k}
          onClick={()=>update({style:k})}><b>{k.toUpperCase()}</b> {name}</button>)}
      </div>
      <select aria-label="Этаж" value={prefs.floor} onChange={changeFloor}>
        <option value="0">{base.groundName??'Основной уровень'}</option>
        {base.floors.map((f,i)=><option value={i+1} key={i}>{f.name}</option>)}
      </select>
      <button className="atlas-eye" aria-label={eyeLabel} title={eyeLabel} onClick={togglePins}>
        <svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 12Q6 4 12 4T22 12Q18 20 12 20T2 12Z"/><circle cx="12" cy="12" r="3.5"/>
          {hidden&&<path d="M3 3L21 21" strokeWidth="2.8"/>}
        </svg>
        <span>{hidden?'Показать метки':'Скрыть метки'}</span>
      </button>
      <button className="atlas-toggle" title="Фильтры и количество видимых меток" aria-expanded={open} onClick={()=>show(!open)}>Слои · {schematic?0:points.length}</button>
      <button className="atlas-share" onClick={share}>Поделиться</button>
    </div>
    {link&&<div className="atlas-feedback" role="status">{link.includes('://')?<input aria-label="Ссылка" readOnly value={link} onFocus={e=>e.target.select()}/>:link}
      <button onClick={()=>message('')}>×</button></div>}
    <div className="atlas-view">
      {open&&<Layers prefs={prefs} map={map} update={update} counts={counts} progress={progress} background={background} close={()=>show(false)}/>}
      <Stage map={map} prefs={prefs} points={schematic?[]:points} go={go} plan={plan}
        onError={onError}/>
    </div>
    <div className="atlas-notes">
      {status&&<strong>{status}</strong>}
      {schematic&&<button onClick={onError}>Точки на сетке</button>}
      {attempt>0&&!fallback&&<button onClick={()=>setAttempt(0)}>Повторить загрузку плана</button>}
      <span>Метки лута показывают возможное появление. Наличие не гарантировано.</span>
      <details><summary>Данные и ограничения</summary>
        <p>Показаны план и метки только выбранного уровня. Неразмеченные точки остаются на основном уровне.
          Ряд условий выходов отсутствует в источнике. Ключ отмечен только там, где возможен его спавн. Позиции ИИ не гарантируют встречу.</p>
        {!map.layers.some(l=>l.id==='pmc')&&<p>Отдельных спавнов игроков ЧВК в данных нет. Проверьте слой всех сторон.</p>}
        {!!map.missing.length&&<p>Нет позиций — {map.missing.join(', ')}</p>}
      </details>
    </div>
    <div className="atlas-foot">
      <a href={'https://json.tarkov.dev/'+(mode==='pve'?'pve':'regular')+'/maps'}>json.tarkov.dev · {new Date(map.date).toLocaleDateString('ru-RU',{timeZone:'UTC'})}</a>
      {plan.file&&<span><a href={'https://github.com/the-hideout/tarkov-dev-svg-maps/blob/'+catalog.sha+'/'+plan.file}>{schematic?'Shebuka, Razzmatazzz':base.author} / The Hideout</a>
        {' · '}<a href="https://creativecommons.org/licenses/by-nc-sa/4.0/">Адаптация · CC BY-NC-SA 4.0</a></span>}
      {plan.tiles&&<a href="https://tarkov.dev/">План · Tarkov.dev</a>}
    </div>
  </>;
}

export default function Atlas({mode,setMode,sessionUser,context,route}) {
  const scope=sessionUser?.id??'guest';
  const [catalog,setCatalog]=useState(null);
  const [payload,setData]=useState(null);
  const [error,setError]=useState('');
  const [attempt,retry]=useState(0);
  const [params,setParams]=useState(()=>route?new URLSearchParams(route.slice(1)):null);
  const [slug,choose]=useState(()=>params?.get('map')||get('tl-last-map:'+scope+':'+mode)||'reserve');
  useEffect(()=>{
    const controller=new AbortController();
    read(root+'index.json',controller.signal).then(index=>{
      if(!index.maps?.[mode]?.length)throw Error('Пустой каталог');
      setCatalog(index);
    }).catch(()=>{if(!controller.signal.aborted)setError('Не удалось открыть каталог карт.')});
    return ()=>controller.abort();
  },[mode,attempt]);
  const options=catalog?.maps[mode]??[];
  const valid=options.some(m=>m.slug===slug);
  useEffect(()=>{
    if(!valid)return;
    const controller=new AbortController();
    const signal=controller.signal;
    Promise.all([read(root+mode+'-'+slug+'.json?levels=3',signal).then(prepare),
      loadQuests(mode).catch(()=>null)])
      .then(([map,quests])=>{if(!signal.aborted)setData({mode,map,tasks:quests})})
      .catch(()=>{if(!signal.aborted)setError('Не удалось загрузить локальную карту.')});
    return ()=>controller.abort();
  },[slug,mode,valid,attempt]);
  function go(next){choose(next);setParams(null);setError('')}
  const notice=error||(catalog&&!valid?'Карты из ссылки нет в каталоге.':'');
  return <section className="atlas" aria-label="Интерактивные карты">
    <div className="atlas-head">
      <select aria-label="Локация" value={slug} onChange={e=>go(e.target.value)}>
        {!valid&&<option value={slug}>Выбрать карту</option>}
        {options.map(m=><option key={m.slug} value={m.slug}>{m.name}</option>)}
      </select>
      <div>{['pvp','pve'].map(k=><button key={k} aria-pressed={k===mode}
        onClick={()=>{if(mode!==k){setMode(k);setError('');setParams(null)}}}>{k==='pve'?'PvE':'PvP'}</button>)}</div>
    </div>
    {notice?<div className="atlas-state" role="alert">{notice}
      <button onClick={()=>{go(valid?slug:'reserve');retry(x=>x+1)}}>Повторить</button></div>:
      payload?.map.slug===slug&&payload.mode===mode?<Board key={scope+mode+slug} {...payload}
        scope={scope} go={go} catalog={catalog} context={context} params={params}/>:<div className="atlas-state">Загружаем карту…</div>}
  </section>;
}
