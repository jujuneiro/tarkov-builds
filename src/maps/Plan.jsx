import { useEffect, useRef, useState } from 'react';
import { root } from './model.js';
import { tileFrame, visibleTiles } from './tiles.js';

const art=new Map();
function readPlan(file) {
  if(!art.has(file)){
    const request=fetch(root+file,{signal:AbortSignal.timeout(12000)}).then(async res=>{
      if(!res.ok)throw Error('HTTP '+res.status);
      const svg=new DOMParser().parseFromString(await res.text(),'image/svg+xml').documentElement;
      if(svg.localName!=='svg')throw Error('SVG');
      return svg;
    }).catch(error=>{art.delete(file);throw error});
    art.set(file,request);
  }
  return art.get(file);
}

// The source marks parts belonging to the same floor via data-keep-with-group.
// Copy only that floor to a separate image. Hidden groups cannot leak through.
function singleLevel(svg,group) {
  const plan=svg.cloneNode(false);
  let found=false;
  for(const node of svg.children){
    if(node.localName==='g'){
      if(node.id!==group&&node.getAttribute('data-keep-with-group')!==group)continue;
      if(node.id===group)found=true;
    }
    const copy=node.cloneNode(true);
    if(node.localName==='g'){
      copy.style.setProperty('display','inline','important');
      copy.style.setProperty('opacity','1','important');
    }
    plan.appendChild(copy);
  }
  if(!found)throw Error('Слой отсутствует');
  const style=document.createElementNS('http://www.w3.org/2000/svg','style');
  style.textContent='.land{fill:#35534f}.trees{fill:#1f3f38}.cement{fill:#788782}.rock{fill:#546865}.building{fill:#21363b;stroke:#92a8a6;stroke-width:.78}.road_tarmac{stroke:#677873}.road_gravel{stroke:#776b4c}.railroad{stroke:#ca9864}.wood{fill:#7c6546}.fence{stroke:#91a79e}.map_border{stroke:#72877e;stroke-width:1}.misc{fill:#586e68}.chopper{fill:#172a2b}.bunker_entr{fill:#425b61}';
  plan.appendChild(style);
  return new XMLSerializer().serializeToString(plan);
}

function Vector({file,group,onError}) {
  const [src,setSrc]=useState('');
  useEffect(()=>{
    let active=true,uri;
    readPlan(file).then(svg=>{
      if(!active)return;
      const content=singleLevel(svg,group);
      uri=URL.createObjectURL(new Blob([content],{type:'image/svg+xml'}));
      setSrc(uri);
    }).catch(()=>{if(active)onError()});
    return ()=>{active=false;if(uri)URL.revokeObjectURL(uri)};
  },[file,group,onError]);
  return src?<img className="atlas-vector" data-level={group} src={src} draggable="false" alt="" onError={onError}/>:
    <span className="atlas-bg-hint">Загрузка плана…</span>;
}

function TileSet({tiles,frame,onError}) {
  const container=useRef(null);
  const key=tiles.map(t=>t.url).join('|');
  useEffect(()=>{
    if(!key)return;
    const images=Array.from(container.current.children);
    // A cached response can finish before the browser has attached the event listeners.
    const verify=()=>{
      if(images.some(i=>i.complete&&!i.naturalWidth))onError();
      else for(const img of images)if(img.naturalWidth)img.dataset.ready='yes';
    };
    verify();
    const deadline=setTimeout(()=>{
      if(images.some(i=>!i.complete||!i.naturalWidth))onError();
    },14000);
    return ()=>clearTimeout(deadline);
  },[key,onError]);
  return <div className="atlas-tiles" style={frame} ref={container} aria-hidden="true">
    {tiles.map(({url,style})=><img key={url} alt="" draggable="false" style={style}
      src={url} referrerPolicy="no-referrer" onLoad={e=>{e.currentTarget.dataset.ready='yes'}} onError={onError}/>)}
  </div>;
}
export default function Plan({base,plan,view,w,h,onError}) {
  if(plan.file)return <Vector key={plan.group} {...plan} onError={onError}/>;
  if(!plan.tiles)return null;
  const frame=tileFrame(base,view.s);
  const tiles=visibleTiles(base,plan.tiles,view,w,h,frame);
  return <TileSet tiles={tiles} frame={frame} onError={onError}/>;
}
