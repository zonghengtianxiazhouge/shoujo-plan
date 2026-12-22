// Compare the shipped street atlas with the orthographic survey. Run town-aerial.mjs first.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';
import {chart} from '../../src/player/atlas-data.ts';

const [dir='dist/青庭町',scale='1.5']=process.argv.slice(2);
const {width,height,target,span,aspect,pitch,zones,marks,routes}=JSON.parse(fs.readFileSync('dist/town-projection.json','utf8'));
const [x,y,w,h]=chart.spec.extent;
const depth=span/aspect/Math.sin(pitch*Math.PI/180);
const u=x=>(x-target[0])/span+.5,v=y=>(y-target[1])/depth+.5;
const meter=([x,y])=>[u(x)*width,v(y)*height];
// The six ground anchors must coincide without per-neighbourhood nudges.
// Elevated walk targets on stairs / upper floors keep their actual projected heights.
for(const {name,p} of chart.districts){
 const [x,y]=meter(p),[i,j]=zones.find(z=>z.name===name).at;
 assert.ok(Math.hypot(x-i,y-j)<.1,name);
}
assert.deepEqual(marks.map(m=>m.id).sort(),Object.keys(chart.list).sort());
const names=['去上学','逛商店街','去神社','沿着南岸'];
const colors=['#ffd28d','#ffb2b0','#e2c5fc','#a2eaff'];
assert.equal(routes.length,names.length);
const src=(p,type)=>`data:image/${type};base64,${fs.readFileSync(p,'base64')}`;
const lines=routes.map(({line,keys},i)=>{
 const points=line.map(([x,y])=>x.toFixed(2)+','+y.toFixed(2)).join(' ');
 const stops=keys.map(k=>marks.find(m=>m.id===k));
 const stations=stops.map(({at:[x,y],name})=>
  `<circle cx="${x}" cy="${y}" r="7" stroke="#483848" stroke-width="2"><title>${name}</title></circle>`).join('');
 return `<g data-trip="${i}" fill="${colors[i]}">
  <polyline points="${points}" stroke="#483848" stroke-opacity=".83" stroke-width="9"/>
  <polyline points="${points}" stroke="${colors[i]}" stroke-width="5"/>${stations}</g>`;
}).join('');
const buttons=routes.map(({keys},i)=>
 `<button data-route="${i}" aria-pressed="false" style="--tone:${colors[i]}" title="${keys.map(k=>marks.find(m=>m.id===k).name).join(' → ')}">${names[i]}</button>`).join('');
const html=`<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>青庭町 · 地图与实景</title>
<style>
*{box-sizing:border-box}
body{margin:0;color:#fffbf3;background:#262435;font:500 clamp(14px,1.25vw,24px)/1.4 'Microsoft YaHei UI',sans-serif;display:grid;align-content:center;justify-items:center;min-height:100svh}
main{position:relative;max-width:100vw;width:min(100vw,calc(100svh * ${width/height}));aspect-ratio:${width}/${height};--split:48%;overflow:hidden;isolation:isolate;user-select:none}
img,.paper,.track,main:after,input{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.paper{clip-path:inset(0 calc(100% - var(--split)) 0 0)}
.paper img{inset:${100*v(y)}% auto auto ${100*u(x)}%;width:${100*w/span}%;height:${100*h/depth}%}
main:after{content:'';background:linear-gradient(180deg,#1f1b30a6,transparent 17%,transparent 80%,#1e192cc4);z-index:1}
polyline{stroke-linecap:round;stroke-linejoin:round;fill:none}
[data-trip]:not(.show){display:none}
header,nav{position:absolute;z-index:3;display:flex;align-items:center}
header{inset:3% 3% auto;font-size:1.18em;letter-spacing:.17em;justify-content:space-between;text-shadow:0 1px 5px #252033,0 0 14px #292638}
header span{color:#ffdda2;font-size:.78em;margin:0 .6em}
button{background:none;font:inherit;border:none;color:inherit;cursor:pointer;letter-spacing:.12em;padding:.35em;text-shadow:0 1px 5px #252033}
button:focus-visible{outline:2px solid #ffd491;outline-offset:2px}
input{margin:0;opacity:0;z-index:2;pointer-events:auto;cursor:ew-resize;touch-action:pan-y}
.ruler{position:absolute;inset:0 auto 0 var(--split);width:2px;background:#fffce9;box-shadow:0 0 4px #302c42;pointer-events:none}
.ruler svg{width:2.5em;position:absolute;left:1px;top:49%;transform:translate(-50%,-50%);filter:drop-shadow(0 1px 5px #24152a78)}
input:focus-visible+.ruler svg{outline:2px solid white;border-radius:50%}
nav{bottom:3%;left:50%;transform:translateX(-50%);white-space:nowrap;gap:1.4em}
nav button{position:relative}
nav button:before{content:'';background:var(--tone);width:.48em;height:.48em;transform:rotate(45deg);display:inline-block;margin-right:.66em;box-shadow:0 0 4px #383042}
nav button[aria-pressed=true]{color:var(--tone);border-bottom:1px solid}
button:hover{color:#ffe4af}
@media(max-aspect-ratio:1/1){
 nav{position:static;grid-column:1;transform:none;padding-top:1em;gap:.5em}
 main{overflow:visible}
 .paper{overflow:hidden}
}
@media(max-width:700px){nav{gap:.45em;font-size:13px} header{font-size:1em}nav button{padding:.28em .15em;letter-spacing:0} .ruler svg{width:2em}}
</style>
<body><main>
<img src="${src(path.join(dir,'青庭町鸟瞰.png'),'png')}" alt="Blender 场景在 Three.js 中的正交鸟瞰">
<div class="paper"><img src="${src('assets/life3d/atlas/town.webp','webp')}" alt="游戏内的青庭町地图"></div>
<svg class="track" viewBox="0 0 ${width} ${height}">${lines}</svg>
<input aria-label="左右拖动，对照地图和实景" type="range" min="0" max="1000" value="480">
<div class="ruler"><svg viewBox="0 0 48 48" fill="none"><circle cx="24" cy="24" r="22" fill="#393048da" stroke="#fff5e6" stroke-width="1.6"/>
<path d="M18 17l-7 7 7 7M30 17l7 7-7 7" stroke="#fff3cf" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
<header><button data-side="1000"><span>✦</span>青庭町地图</button><button data-side="0">三维实景<span>✦</span></button></header>
<nav aria-label="叠加实走路线">${buttons}</nav>
</main>
<script>
const main=document.querySelector('main'),range=document.querySelector('input'),nav=document.querySelector('nav');
const layout=()=>matchMedia('(max-aspect-ratio:1/1)').matches?document.body.append(nav):main.append(nav);
layout();addEventListener('resize',layout);
function draw(){
 main.style.setProperty('--split',range.value/10+'%');
 document.querySelector('.ruler').hidden=+range.value===0||+range.value===1000;
}
range.oninput=draw;
for(const b of document.querySelectorAll('[data-side]'))b.onclick=()=>{
 range.value=range.value===b.dataset.side?480:b.dataset.side;draw();
};
for(const b of nav.children)b.onclick=()=>{
 const active=b.getAttribute('aria-pressed')!=='true';
 b.setAttribute('aria-pressed',active);
 document.querySelector('[data-trip="'+b.dataset.route+'"]').classList.toggle('show',active);
};
</script></body></html>`;
const file=path.resolve(dir,'地图与实景对照.html');
fs.writeFileSync(file,html);
const browser=await chromium.launch();
try{
 const vw=1536,vh=Math.round(vw*height/width);
 const p=await browser.newPage({offline:true,viewport:{width:vw,height:vh},deviceScaleFactor:Number(scale)});
 await p.goto(pathToFileURL(file).href);
 const dims=await p.evaluate(async()=>{await document.fonts.ready;return Promise.all(Array.from(document.images,async el=>{await el.decode();return el.naturalWidth}))});
 assert.equal(dims[0],width);
 await p.screenshot({path:path.join(dir,'地图与实景对照.png')});
 await p.mouse.move(vw*.48,vh/2);await p.mouse.down();await p.mouse.move(vw*.2,vh/2);await p.mouse.up();
 assert.ok(Math.abs(Number(await p.locator('input').inputValue())-200)<8);
 await p.locator('[data-side="0"]').click();
 for(const b of await p.locator('[data-route]').all())await b.click();
 assert.equal(await p.locator('.show').count(),routes.length);
 await p.screenshot({path:path.join(dir,'青庭町步行图.png')});
 await p.setViewportSize({width:375,height:812});
 assert.equal(await p.evaluate(()=>document.body.scrollWidth),375);
 console.log('Aligned:',zones.length,'districts,',marks.length,'stops,',routes.length,'walks.',file);
}finally{await browser.close()}
