import { clamp } from './model.js';

// Project the top-left and bottom-right of the world rectangle onto the source tile grid.
// A map's SVG bounds and its tile origin can differ, especially on Reserve.
export function tileRect(base) {
  const [[x1,z1],[x2,z2]]=base.bounds;
  const [a,b,c,d]=base.tiles.transform;
  const project=(x,z)=>{
    if(base.rotation===270)return [b+a*z,d+c*x];
    if(base.rotation===90)return [b-a*z,d-c*x];
    return [b-a*x,d+c*z];
  };
  const [ax,ay]=project(x1,z1), [bx,by]=project(x2,z2);
  return {left:Math.min(ax,bx),top:Math.min(ay,by),width:Math.abs(ax-bx),height:Math.abs(ay-by)};
}

export function visibleTiles(base,pattern,view,w,h) {
  if(!w||!h||!pattern)return [];
  const {minZoom,maxZoom,tileSize}=base.tiles;
  const rect=tileRect(base);
  // The Labs PNGs are served at 256 px but their logical cell is 175 px.
  let z=clamp(Math.floor(Math.log2(view.s/rect.width)),minZoom,maxZoom);
  const dx=w/(2*view.s),dy=h/(2*view.s);
  const left=Math.max(0,view.x-dx),right=Math.min(1,view.x+dx);
  const top=Math.max(0,view.y-dy),bottom=Math.min(base.ratio,view.y+dy);
  if(right<=left||bottom<=top)return [];
  while(z>minZoom && (right-left)*rect.width*(bottom-top)*rect.height/base.ratio*(2**z/tileSize)**2>64)z--;
  const cell=tileSize/(2**z);
  // Some SVGs extend beyond the tile pyramid by a few pixels.
  const index=n=>clamp(Math.floor(n/cell),0,2**z-1);
  const firstX=index(rect.left+rect.width*left),lastX=index(rect.left+rect.width*right-1e-6);
  const firstY=index(rect.top+rect.height*top/base.ratio),lastY=index(rect.top+rect.height*bottom/base.ratio-1e-6);
  const result=[];
  for(let y=firstY;y<=lastY;y++)for(let x=firstX;x<=lastX;x++){
    const url=pattern.replace('{z}',z).replace('{x}',x).replace('{y}',y);
    const x1=Math.round((cell*x-rect.left)*view.s/rect.width);
    const x2=Math.round((cell*(x+1)-rect.left)*view.s/rect.width);
    const y1=Math.round((cell*y-rect.top)*view.s*base.ratio/rect.height);
    const y2=Math.round((cell*(y+1)-rect.top)*view.s*base.ratio/rect.height);
    result.push({url,style:{left:x1,top:y1,width:x2-x1,height:y2-y1}});
  }
  return result;
}

export function floorPlan(base,floor) {
  const layer=base.floors[floor-1];
  const group=floor===0?base.ground:layer?.svg;
  if(base.filename&&group)return {file:base.filename,group};
  const tiles=floor===0?base.tiles?.ground:layer?.tiles;
  return tiles?{tiles}:{};
}
