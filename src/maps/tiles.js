import { clamp } from './model.js';

// Project the top-left and bottom-right of the world rectangle onto the source tile grid.
// A map's SVG bounds and its tile origin can differ, especially on Reserve.
export function tileRect(base,bounds=base.bounds) {
  const [[x1,z1],[x2,z2]]=bounds;
  const [a,b,c,d]=base.tiles.transform;
  const project=(x,z)=>{
    if(base.rotation===270)return [b+a*z,d+c*x];
    if(base.rotation===90)return [b-a*z,d-c*x];
    return [b-a*x,d+c*z];
  };
  const [ax,ay]=project(x1,z1), [bx,by]=project(x2,z2);
  return {left:Math.min(ax,bx),top:Math.min(ay,by),width:Math.abs(ax-bx),height:Math.abs(ay-by)};
}

// Maps with both sources share one camera and marker projection. The satellite
// may extend past the SVG (Factory) or start further north (Reserve).
export function tileFrame(base,scale) {
  const rect=tileRect(base);
  const area=base.tiles.bounds?tileRect(base,base.tiles.bounds):rect;
  const sx=scale/rect.width,sy=scale*base.ratio/rect.height;
  return {left:(area.left-rect.left)*sx,top:(area.top-rect.top)*sy,width:area.width*sx,height:area.height*sy};
}

export function visibleTiles(base,pattern,view,w,h,frame) {
  if(!w||!h||!pattern)return [];
  frame??=tileFrame(base,view.s);
  const {minZoom,maxZoom,tileSize}=base.tiles;
  const rect=tileRect(base);
  // The Labs PNGs are served at 256 px but their logical cell is 175 px.
  // Request the sharper zoom once upscaling would exceed 15%.
  const pixelsPerCell=view.s*tileSize/rect.width;
  let z=clamp(Math.ceil(Math.log2(pixelsPerCell/(256*1.15))),minZoom,maxZoom);
  const sx=view.s/rect.width,sy=view.s*base.ratio/rect.height;
  const left=Math.max(frame.left,view.x*view.s-w/2),right=Math.min(frame.left+frame.width,view.x*view.s+w/2);
  const top=Math.max(frame.top,view.y*view.s-h/2),bottom=Math.min(frame.top+frame.height,view.y*view.s+h/2);
  if(right<=left||bottom<=top)return [];
  while(z>minZoom && (right-left)*(bottom-top)/(sx*sy)*(2**z/tileSize)**2>64)z--;
  const cell=tileSize/(2**z);
  // Some SVGs extend beyond the tile pyramid by a few pixels.
  const index=n=>clamp(Math.floor(n/cell),0,2**z-1);
  const firstX=index(rect.left+left/sx),lastX=index(rect.left+right/sx-1e-6);
  const firstY=index(rect.top+top/sy),lastY=index(rect.top+bottom/sy-1e-6);
  const result=[];
  for(let y=firstY;y<=lastY;y++)for(let x=firstX;x<=lastX;x++){
    const url=pattern.replace('{z}',z).replace('{x}',x).replace('{y}',y);
    const x1=Math.round((cell*x-rect.left)*sx-frame.left);
    const x2=Math.round((cell*(x+1)-rect.left)*sx-frame.left);
    const y1=Math.round((cell*y-rect.top)*sy-frame.top);
    const y2=Math.round((cell*(y+1)-rect.top)*sy-frame.top);
    result.push({url,style:{left:x1,top:y1,width:x2-x1,height:y2-y1}});
  }
  return result;
}

// Only sources calibrated for this floor can replace one another.
export function floorPlans(base,floor,preferScheme=false) {
  const layer=base.floors[floor-1];
  const group=floor===0?base.ground:layer?.svg;
  const tiles=floor===0?base.tiles?.ground:layer?.tiles;
  const scheme=base.filename&&group&&{file:base.filename,group};
  const satellite=tiles&&{tiles};
  return (preferScheme?[scheme,satellite]:[satellite,scheme]).filter(Boolean);
}
