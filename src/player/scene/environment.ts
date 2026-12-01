import type { Observation } from "../../observation/types.ts";
import { box, face, line, sprite, tile } from "./iso.ts";

export const WIDTH=404, DEPTH=282, HEIGHT=148;
export function slab(street=false) {
  const w=WIDTH,d=DEPTH;
  let s=`<ellipse cx="66" cy="208" rx="312" ry="72" fill="#779395" opacity=".12" filter="url(#ground-blur)"/>`+
    box(-4,-4,-17,w+8,d+8,12,["#e7e9dc","#b4cdce","#9bb8ba"])+
    box(-2,-2,-5,w+4,d+4,5,["#f8f2dc","#e7dec6","#c5beb0"]);
  if(street) return s+tile(0,0,0,w,d,"#d1d8d1");
  const wood=["#ead4b3","#f0ddbf","#e9d2ae","#f1dfc2","#ecd7b9"];
  for(let j=0,v=0;v<d;j++,v+=19) {
    let u=0;
    for(let i=0;u<w;i++) {
      const a=Math.min(w-u,i===0 ? 39+(j*37)%67 : 86+(j*19+i*27)%44);
      s+=tile(u,v,.01,a-.55,Math.min(18.4,d-v),wood[(i*3+j*2)%wood.length]!);
      if((i+j)%3===0 && a>32) s+=line([u+8,v+6,.03],[u+Math.min(a-6,37),v+6,.03],"#d4ba974d",.65);
      u+=a;
    }
  }
  return s;
}
export function defs() {
  return `<defs>
    <filter id="ground-blur" x="-18%" y="-30%" width="136%" height="160%"><feGaussianBlur stdDeviation="6"/></filter>
    <pattern id="rain-glass" patternUnits="userSpaceOnUse" width="23" height="28"><path d="m4 4-2 7m14 4-2 5m4-19-1 4" stroke="#eef8f8" opacity=".82" stroke-width="1.2"/></pattern>
    <pattern id="curtain-weave" patternUnits="userSpaceOnUse" width="6" height="4"><path d="M2 0v4" stroke="#e6f2eb" stroke-width="1"/></pattern>
  </defs>`;
}
function windows(o: Observation) {
  const w=DEPTH-48,x=24,y=18,h=87;
  const night=o.light==="night", rain=o.weather==="rain", evening=o.light==="evening";
  const sky=night?"#515f81":rain?"#a9bdc6":evening?"#edc9b5":"#b8dce5";
  let outside=`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${sky}"/>`;
  outside+=night?'<path d="M83 34a7 7 0 0 0 8 8 8 8 0 1 1-8-8" fill="#f3e8c9"/><path d="M41 29h1m67 10h1m67-10h1" stroke="#f3f4e1" stroke-width="2"/>' :
    '<path d="M17 53q7-8 14-4 4-12 14-5 9-3 13 4h14q5 0 7 5zM151 41q4-5 10-4 3-10 13-6 6-3 11 5 10-2 14 5z" fill="#f6faf2" opacity=".86"/>';
  outside+=`<path d="M24 76 45 65l11 3 28-19 21 17 19-7 26 13 30-16 28 9 28-10 25 13v35H24z" fill="${night?"#5a7487":"#a9c8c6"}"/>`;
  for(let i=0;i<9;i++) {
    const at=22+i*31,top=74+(i*17)%19;
    outside+=`<path d="M${at} 107v-${107-top}l11-7 14 6v${108-top}z" fill="${night?"#83939f":"#dce0cd"}"/><path d="m${at-2} ${top} 13-8 16 7" fill="none" stroke="${night?"#536979":"#a5b8b0"}" stroke-width="2"/>`;
    outside+=`<path d="M${at+5} ${top+4}h3m5 0h3" stroke="${night?"#efd2a4":"#a0b8bb"}" stroke-width="3"/>`;
  }
  for(let i=0;i<24;i++) outside+=`<circle cx="${24+i*10.3}" cy="${100+(i*17%11)}" r="${7+i%4*2}" fill="${night?"#557473":i%2?"#94b69f":"#a9c3a3"}"/>`;
  let s=`<rect x="20" y="14" width="${w+8}" height="${h+8}" fill="#91adb1"/><clipPath id="window-light"><rect x="${x}" y="${y}" width="${w}" height="${h}"/></clipPath>
    <g clip-path="url(#window-light)">${outside}<path d="m44 14 23 0-38 100H12zm72 0h8l-38 100h-8zm65 0h17l-38 100h-16z" fill="#fff" opacity=".18"/>
    ${rain ? '<rect class="window-rain" x="12" y="-10" width="260" height="140" fill="url(#rain-glass)"/>' : ""}</g>`;
  for (const a of [x+w*.25,x+w*.5,x+w*.75]) s+=`<rect x="${a}" y="${y}" width="3.7" height="${h}" fill="#f4f1de"/><path d="M${a+3.7} ${y}v${h}" stroke="#9eb4b5"/>`;
  s+=`<rect x="${x}" y="43" width="${w}" height="3.4" fill="#f9f7e8"/><rect x="17" y="105" width="${w+14}" height="5" fill="#e9e3d1"/>
    <path d="M9 9h264" stroke="#829ca3" stroke-width="2"/>`;
  const drape=(a:number,flip:number)=>`<g transform="translate(${a} 0) scale(${flip} 1)"><path d="M0 10h25q-5 28-16 51l6 44q-8 6-17 1z" fill="#a8ceca"/><path d="M2 11h15L7 61l5 44-9 2z" fill="url(#curtain-weave)"/><path d="m0 61 10-1 1 3-11 2z" fill="#859f9d"/></g>`;
  return s+drape(15,1)+drape(267,-1);
}
function board() {
  return `<g transform="translate(36 21)"><rect x="-3" y="-3" width="226" height="84" fill="#b0bab0"/><rect width="220" height="77" fill="#729187"/>
    <rect x="3" y="3" width="214" height="71" fill="#51776d"/><path d="M7 10h207" stroke="#638379" stroke-width="2"/>
    <g fill="#e2edda" font-family="serif"><text x="18" y="32" font-size="17" letter-spacing="2">自习</text><text x="19" y="51" font-size="9" opacity=".84">y = ax + b</text></g>
    <path d="M79 56h38m-35 6V27m2 21 28-16m-13 10v12m-14-7h14" fill="none" stroke="#c9dcca" stroke-width="1.3"/>
    <path d="m143 29 40 0m-40 7h27m-27 13 19 0m5 0h12" stroke="#b0c9b9" opacity=".75" stroke-width="1.5"/>
    <path d="M-4 79h229" stroke="#d4ba90" stroke-width="3"/><path d="M168 76h13m6 0h7" stroke="#f2e5ce" stroke-width="2.2"/>
  </g>`;
}
function clock() {
  return `<g transform="translate(293 32)"><circle r="14.6" fill="#a2b7b3"/><circle r="12.5" fill="#fbf6e9"/>
    <path d="M0-10v2m10 8H8M0 10V8M-10 0h2" stroke="#92a6a4" stroke-width="1.6"/>
    <path id="hour-hand" d="M0 1v-6.3" stroke="#536d74" stroke-width="2.1" stroke-linecap="round"/><path id="minute-hand" d="M0 1v-9" stroke="#536d74" stroke-width="1.3"/><circle r="1.5" fill="#cd9a79"/></g>`;
}
function door() {return `<g transform="translate(340 30)"><rect width="47" height="118" fill="#9aaeb0"/><rect x="3" y="3" width="41" height="115" fill="#c6d5cf"/><rect x="8" y="12" width="31" height="42" fill="#90afb6"/><rect x="10" y="14" width="27" height="38" fill="#bcd6da"/><path d="m21 15 8 0-11 37h-7z" fill="#e5eeee" opacity=".5"/><path d="M8 66h7" stroke="#748a8c" stroke-width="2.8"/><path d="M5 112h37" stroke="#b3c3bd"/></g>`;}
function pinboard() {return `<g transform="translate(90 31)"><rect width="106" height="57" fill="#b39374"/><rect x="2" y="2" width="102" height="53" fill="#cfaf86"/><g transform="rotate(-6 23 27)"><rect x="8" y="11" width="29" height="31" fill="#fff1d7"/><path d="m12 33 7-12 5 6 4-3 6 10" fill="#9bbbac"/><circle cx="23" cy="12" r="1.8" fill="#b67f68"/></g><path d="M47 9h17v21H47z" fill="#bfd6cf"/><path d="M65 24h28v23H65z" fill="#faf0d8"/><path d="M70 32h16m-16 4h12" stroke="#aab4a8" stroke-width="1.3"/></g>`;}
export function walls(o: Observation) {
  const w=WIDTH,d=DEPTH,h=HEIGHT;
  return box(-4,-4,0,w+8,4,h+2,["#eef4ed","#dbe7e1","#bfd1ce"])+box(-4,0,0,4,d+3,h+2,["#f5f6ec","#dfebe6","#c8dbd7"])+
    `<g transform="matrix(-1 .41 0 1 0 ${-h})"><rect width="${d}" height="${h}" fill="#e4eee8"/><rect y="115" width="${d}" height="32" fill="#c9dcd6"/><path d="M0 115h${d}" stroke="#f6f6e7" stroke-width="3"/>${windows(o)}</g>
    <g transform="matrix(1 .41 0 1 0 ${-h})"><rect width="${w}" height="${h}" fill="#f1efe3"/><rect y="112" width="${w}" height="36" fill="#d1ded3"/><path d="M0 113h${w}" stroke="#b3c8be" stroke-width="2"/>
    ${o.scene==="classroom"?board():pinboard()}${clock()}${door()}</g>`+
    box(0,d,0,3,3,h+1,["#f6f7ec","#c9d9d3","#b1c7c2"])+
    box(w,0,0,3,3,h+1,["#f6f7ec","#d1dcd1","#a8bfba"])+
    box(0,0,0,w,3,6,["#d8decb","#b6bfac","#a9b5a5"])+box(0,0,0,3,d,6,["#dce3d2","#bac7b9","#b8c6b8"]);
}
export function windowLight(o: Observation) {
  if(o.weather==="rain"||o.light==="night") return "";
  const color=o.light==="evening"?"#ffdfaa":"#fff7d9";
  const len=o.light==="day"?70:127;
  let s="";
  for(let i=0;i<4;i++) s+=face([[0,34+i*53,.1],[len,65+i*53,.1],[len,111+i*53,.1],[0,80+i*53,.1]],color,'opacity=".46"');
  return s;
}
export function street(o: Observation) {
  let s=slab(true)+tile(0,0,0,WIDTH,68,"#c1cfb9")+tile(0,78,.01,WIDTH,100,"#b4c3c2");
  for(let x=0;x<WIDTH;x+=41) s+=tile(x,125,.03,Math.min(WIDTH-x,20),2,"#f3edce");
  for(let i=0;i<12;i++) s+=box(4+i*34,27,0,4,4,31,["#c3cfc1","#a7b6ad","#8fa59c"]);
  s+=box(0,27,20,WIDTH,3,3,["#d6dfcf","#aebdb2","#99afa0"]);
  for(const x of [30,160,320]) s+=sprite(x,15,0,`<path d="M-3 0v-66h6V0" fill="#9c8d77"/><path d="m0-43-13-16m14 4 12-12" stroke="#988875" stroke-width="2"/><path d="M-30-55q-15-15 1-26-2-18 16-20 9-17 25-8 20 1 18 17 21 14 4 30-21 17-64 7" fill="${o.light==="night"?"#77978a":"#9ab89e"}"/><path d="M-29-75q2-13 15-15 4-11 15-9" stroke="#c1cda8" stroke-width="5" stroke-linecap="round" fill="none"/>`);
  return s+line([0,204,0],[WIDTH,204,0],"#dce3d8",3);
}
