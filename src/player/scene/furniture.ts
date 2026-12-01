import { box, ellipse, face, line, metal, sprite, tile, white, wood } from "./iso.ts";
import type { Paint } from "./iso.ts";
const shadow = "#53697326";
export function book(x: number,y: number,z: number,w=15,d=10,color="#609d9c") {
  return box(x,y,z,w,d,2,[color,"#e3dfc8","#e9e6d7"])+tile(x,y,z+2,1.1,d,"#ffffff79");
}
function openBook(x: number,y: number,z: number) {
  return tile(x,y,z,23,14,"#fff7dc")+line([x+11.5,y,z],[x+11.5,y+14,z],"#c8b9a4",.8)+
    [0,12].map(dx=>[3,6,9].map(i=>line([x+dx+2,y+i,z+.1],[x+dx+8,y+i,z+.1],"#c6c2b4",.7)).join("")).join("");
}
export function desk(x: number,y: number,props: "work"|"books"|"plain"="plain") {
  const w=48,d=31,h=37;
  let s=tile(x+2,y+2,0,w+3,d+3,shadow);
  for(const dx of [4,w-6]) for(const dy of [4,d-6]) {
    s+=box(x+dx,y+dy,0,2.4,2.4,h,metal)+box(x+dx-.4,y+dy-.4,0,3.2,3.2,2.2,["#9faba9","#687e81","#576f76"]);
  }
  s+=line([x+5,y+5,12],[x+w-5,y+5,12],"#9bb0b1",2)+box(x+2,y+2,h-9,w-4,d-4,8,["#bb9e83","#c5a287","#ae8f78"])+
    box(x,y,h,w,d,3,wood)+line([x+.8,y+d,h+3],[x+w-.7,y+d,h+3],"#f8debb",1);
  if(props==="work") s+=openBook(x+11,y+9,h+3.2)+book(x+32,y+2,h+3,11,8,"#8baeb5")+
    line([x+8,y+12,h+3.5],[x+8,y+23,h+3.5],"#476277",1.5);
  if(props==="books") s+=book(x+3,y+3,h+3)+book(x+4,y+3,h+5,14,9,"#d69887");
  return s;
}
export function chair(x: number,y: number) {
  let s="";
  for(const u of [1,19]) for(const v of [1,18]) s+=box(x+u,y+v,0,2,2,v===1?39:20,metal);
  return s+box(x,y,20,23,22,2.5,wood)+box(x,y,32,23,2,9,wood);
}
export function shelf(x: number,y: number,w=86) {
  let s=box(x,y,0,w,20,51,["#eddbb6","#a6846b","#b39a7d"]);
  for(const z of [5,29]) {
    s+=face([[x+3,y+20,z+18],[x+w-3,y+20,z+18],[x+w-3,y+20,z],[x+3,y+20,z]],"#8a7767");
    const colors=["#90aaac","#d8ac86","#c7d7c0","#e4cfac","#6f8f9c","#c98271"];
    for(let i=0,pos=5;pos<w-10;i++,pos+=6+(i%3)) {
      const h=12+(i*7%8);
      s+=box(x+pos,y+17,z,4.5,4,h,[colors[(i+2)%6]!,colors[i%6]!,colors[(i+1)%6]!])+
        line([x+pos+.5,y+21,z+4],[x+pos+4,y+21,z+4],"#e9e2c9",1);
    }
  }
  return s+box(x-1,y-1,50,w+2,23,2.5,wood);
}
export function plant(x: number,y: number,z=0,scale=1) {
  const leaves=[[-20,-44,-34],[-10,-50,-18],[6,-56,17],[20,-39,49],[-2,-33,-30],[16,-27,55],[-16,-27,-53]];
  return sprite(x,y,z,`<ellipse cy="1" rx="14" ry="4" fill="${shadow}"/><path fill="#b17f66" d="m-11-17 22 0-2 16q-9 4-18-1z"/><path fill="#eec29b" d="m-12-20 24 0v5q-12 5-24 0z"/><ellipse cy="-20" rx="12" ry="3.4" fill="#8d7960"/>`+
    leaves.map(([a,b,r],i)=>`<path d="M0-19 Q${a!*.35} ${b!+12} ${a} ${b}" fill="none" stroke="#668e7f" stroke-width="1.4"/><ellipse cx="${a}" cy="${b}" rx="4.9" ry="10" transform="rotate(${r} ${a} ${b})" fill="${["#84a99a","#719985","#a1bb91"][i%3]}"/>`).join(""),scale);
}
export function satchel(x:number,y:number) {
  return sprite(x,y,10,'<path d="M-7-11q0-10 9-8l5 5" fill="none" stroke="#586975" stroke-width="2.8"/><path d="m-12-11 18-4 6 18-21 5z" fill="#506879"/><path d="m-12-10 18-4 1 8-17 4z" fill="#77929b"/><path d="m-3-5 2 6 3-.7-2-6" fill="#e3c68c"/>');
}
export function bed(x:number,y:number) {
  let s=tile(x-2,y-2,0,114,54,shadow)+box(x,y,0,110,49,13,wood)+box(x,y,12,110,49,11,["#f6eee0","#e0d8c9","#cec6b8"])+
    box(x+39,y-1,18,71,51,9,["#b6d8d3","#8fb5ad","#94c2bb"])+box(x+2,y+7,23,29,34,5,white);
  for(let i=0;i<3;i++) s+=line([x+44+i*4,y,27],[x+44+i*4,y+50,27],"#e5ead7",2);
  return s+box(x-3,y-1,0,4,52,35,wood);
}
export function cushion(x:number,y:number,c:Paint) {return box(x,y,0,32,30,10,c);}
