import { useEffect, useMemo, useRef, useState } from 'react';
import { clamp, bounds, zoomAt } from './model.js';
import { tileFrame } from './tiles.js';

export default function useCamera(base, points) {
  const {ratio}=base;
  const ref=useRef(null);
  const [size,setSize]=useState({w:0,h:0});
  const [camera,setCamera]=useState(null);
  const [dragging,setDragging]=useState(false);
  const {w,h}=size;
  // Frame both plans identically, including the outer edges of larger satellite images.
  const home=useMemo(()=>{
    const frame=base.tiles?.bounds?tileFrame(base,1):{left:0,top:0,width:1,height:ratio};
    const left=Math.min(0,frame.left),top=Math.min(0,frame.top);
    const right=Math.max(1,frame.left+frame.width),bottom=Math.max(ratio,frame.top+frame.height);
    const s=Math.max(1,Math.min((w-24)/(right-left),(h-30)/(bottom-top)));
    return {x:(left+right)/2,y:(top+bottom)/2,s};
  },[base,ratio,w,h]);
  const initial=home.s;
  const view=camera??home;
  const limit=initial*70;
  const latest=useRef(view);
  const skip=useRef(false);
  function fit(items) {
    const {left,right,top,bottom}=bounds(items,ratio);
    setCamera({x:(left+right)/2,y:(top+bottom)/2,
      s:clamp(Math.min((w-80)/Math.max(right-left,.001),(h-80)/Math.max(bottom-top,.001)),.01,limit)});
  }
  function zoom(factor) {
    setCamera(zoomAt(view,clamp(view.s*factor,initial/8,limit),0,0));
  }
  useEffect(()=>{ latest.current=view; },[view]);
  useEffect(()=>{
    const el=ref.current;
    const observer=new ResizeObserver(([entry])=>{
      const {width,height}=entry.contentRect;
      setSize({w:width,h:height});
    });
    observer.observe(el);
    return ()=>observer.disconnect();
  },[]);
  useEffect(()=>{
    const el=ref.current;
    const active=new Map();
    let frame=0,down;
    const flush=next=>{
      latest.current=next;
      if(!frame)frame=requestAnimationFrame(()=>{frame=0;setCamera(latest.current)});
    };
    const gesture=()=>{
      const [a,b=a]=active.values();
      const r=el.getBoundingClientRect();
      return {x:(a.x+b.x)/2-r.left-r.width/2,y:(a.y+b.y)/2-r.top-r.height/2,
        d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
    };
    const start=e=>{
      if(e.button!==0||e.target.closest('.atlas-controls'))return;
      if(!active.size){down=[e.clientX,e.clientY];skip.current=false}
      active.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if(active.size>1)skip.current=true;
    };
    const move=e=>{
      if(!active.has(e.pointerId))return;
      const last=gesture();
      if(!skip.current && Math.hypot(e.clientX-down[0],e.clientY-down[1])<4)return;
      skip.current=true;setDragging(true);
      if(!el.hasPointerCapture(e.pointerId))el.setPointerCapture(e.pointerId);
      active.set(e.pointerId,{x:e.clientX,y:e.clientY});
      const now=gesture(),old=latest.current;
      const next=zoomAt(old,clamp(old.s*now.d/last.d,initial/8,limit),last.x,last.y);
      flush({...next,x:next.x-(now.x-last.x)/next.s,y:next.y-(now.y-last.y)/next.s});
    };
    const end=e=>{
      active.delete(e.pointerId);
      if(!active.size)setDragging(false);
    };
    const wheel=e=>{
      e.preventDefault();
      const r=el.getBoundingClientRect(),old=latest.current;
      flush(zoomAt(old,clamp(old.s*Math.exp(-e.deltaY*.002),initial/8,limit),
        e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2));
    };
    el.addEventListener('pointerdown',start);
    window.addEventListener('pointermove',move);
    window.addEventListener('pointerup',end);
    window.addEventListener('pointercancel',end);
    el.addEventListener('wheel',wheel,{passive:false});
    return ()=>{
      cancelAnimationFrame(frame);
      el.removeEventListener('pointerdown',start);
      window.removeEventListener('pointermove',move);
      window.removeEventListener('pointerup',end);
      window.removeEventListener('pointercancel',end);
      el.removeEventListener('wheel',wheel);
    };

  },[initial,limit]);
  return {ref,view,w,h,dragging,skip,limit,fit,zoom,reset:()=>setCamera(null),fitAll:()=>fit(points)};
}
