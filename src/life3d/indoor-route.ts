import type { Anchor, Vec3 } from "./catalog.ts";
import { roomWalkGrid as grid } from "./room-walk-grid.ts";

export const indoorAnchor = "indoor-approach";
export const doorOutside:Vec3 = [-1.425,0,.70];
export const indoorFrame:Anchor = {
  position:[-.47,0,-.57], yaw:0, camera:[1.10,1.84,1.83],
  target:[-.48,.89,-.66], fov:55,
};
export interface FiniteRoute { points:Vec3[]; spans:number[]; length:number }
const cells=grid.width*grid.rows.length;
const free=new Uint8Array(cells);
for(const [z,r] of grid.rows.entries()) for(let i=0;i<r.length;i+=2)
  free.fill(1,z*grid.width+r[i]!,z*grid.width+r[i+1]!);
const px=(n:number)=>n%grid.width;
const pz=(n:number)=>Math.floor(n/grid.width);
function cell(p:Vec3) {
  if(!Number.isFinite(p[0]+p[1]+p[2]) || Math.abs(p[1])>.04)return -1;
  const i=Math.round((p[0]-grid.origin[0]!)/grid.step), j=Math.round((p[2]-grid.origin[1]!)/grid.step);
  return i>=0&&i<grid.width&&j>=0&&j<grid.rows.length ? j*grid.width+i:-1;
}
const at=(n:number):Vec3=>[grid.origin[0]!+px(n)*grid.step,0,grid.origin[1]!+pz(n)*grid.step];
export const distance=(a:Vec3,b:Vec3)=>Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
const lerp=(a:Vec3,b:Vec3,t:number):Vec3=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
export const canStandInRoom=(p:Vec3)=>free[cell(p)]===1;
export function clearRoomEdge(a:Vec3,b:Vec3) {
  const n=Math.max(1,Math.ceil(distance(a,b)/(.35*grid.step)));
  for(let i=0;i<=n;i++)if(!canStandInRoom(lerp(a,b,i/n)))return false;
  return true;
}
function finite(points:Vec3[]):FiniteRoute {
  const clean=points.filter((p,i)=>i===0||distance(p,points[i-1]!)>1e-6);
  const spans=clean.slice(1).map((p,i)=>distance(p,clean[i]!));
  return {points:clean,spans,length:spans.reduce((a,b)=>a+b,0)};
}

// Use the authored public-floor mask. Waypoints derive from actual free cells,
// not pairs of activities; turns begin from the last visible position.
export function roomRoute(from:Vec3,to:Vec3):FiniteRoute|undefined {
  const start=cell(from), finish=cell(to);
  if(free[start]!==1||free[finish]!==1)return;
  if(clearRoomEdge(from,to))return finite([from,to]);
  const came = new Int32Array(cells).fill(-1), queue = new Int32Array(cells);
  came[start]=start;queue[0]=start;
  let tail=1;
  for(let head=0;head<tail&&came[finish]===-1;head++){
    const i=queue[head]!, x=px(i),z=pz(i);
    for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]] as const){
      if(x+dx<0||x+dx>=grid.width||z+dz<0||z+dz>=grid.rows.length)continue;
      const j=i+dx+dz*grid.width;
      if(free[j]!==1||came[j]!==-1||dx&&dz&&(free[i+dx]!==1||free[i+dz*grid.width]!==1))continue;
      came[j]=i;queue[tail++]=j;
    }
  }
  if(came[finish]===-1)return;
  const reversed:Vec3[]=[];
  for(let i=finish;i!==start;i=came[i]!)reversed.push(at(i));
  const chain=[from,at(start),...reversed.reverse(),to];
  const reduced=[from];
  for(let i=0;i<chain.length-1;){
    let j=chain.length-1;
    while(j>i&&!clearRoomEdge(chain[i]!,chain[j]!))j--;
    if(j===i)return;
    reduced.push(chain[j]!);i=j;
  }
  return finite(reduced);
}
export function sampleFinite(route:FiniteRoute,metres:number,otherwise=0) {
  const travelled=Math.min(route.length,Math.max(0,metres));
  const atEnd=travelled>=route.length;
  let left=travelled;
  let result={position:route.points.at(-1)!,yaw:otherwise,travelled,atEnd};
  for(const [i,len] of route.spans.entries()){
    if(left<=len||i===route.spans.length-1){
      const a=route.points[i]!,b=route.points[i+1]!;
      result={position:atEnd?route.points.at(-1)!:lerp(a,b,left/len),
        yaw:Math.atan2(b[0]-a[0],b[2]-a[2]),travelled,atEnd};
      break;
    }
    left-=len;
  }
  return result;
}
export function blendYaw(from:number,to:number,t:number) {
  const d=to-from;return from+Math.max(0,Math.min(1,t))*Math.atan2(Math.sin(d),Math.cos(d));
}
