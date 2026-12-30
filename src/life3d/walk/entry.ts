import {frameRateMenu,qualityMenu,selectedFrameRate,tracingMenu} from "../quality.ts";
import { weekDay } from '../../life/places.ts';
import { enterWalk,loadWorld,type WalkAssets } from './world.ts';
import type {OpeningSurface} from '../opening-surface.ts';
import { steering } from './controls.ts';
import { address, atPlace, nameOf } from './atlas.ts';
import type { Point } from './path.ts';
import { mountAtlas } from '../../player/paper-map.ts';
import { fromPaper,toPaper } from './geography.ts';
import skySymbol from '../../player/wind-symbol.html';
import { clockFace } from '../../player/wind-digits.ts';
import markup from './town.html';

// Separate visit: no ability to observe a private frame, run the life clock,
// change a save, or communicate with a model.
export function openWalk(standalone=false,origin?:string|{point:Point;yaw:number},air?:{time:number,weather:string},owner?:AbortSignal,shared?:WalkAssets,opening?:OpeningSurface){
 const shell=document.createElement('dialog');
 shell.id='town-walk';shell.setAttribute('aria-label','青庭町 · 自由探索');
 shell.style.cssText='padding:0;max-width:none;max-height:none;inset:0;width:100%;height:100%;border:none;margin:0;background:#ece9dc;overflow:hidden';
 const container=document.createElement('div');shell.append(container);
 const root=container.attachShadow({mode:'open'});
 root.innerHTML=markup.replace('<!-- WIND_SYMBOL -->',skySymbol);
 (document.fullscreenElement??document.body).append(shell);
 shell.showModal();
 const $=(id:string)=>root.getElementById(id)!;
 const load=$('load'),back=$('back'),keys=new Set<string>(),dialog=root.querySelector('dialog')!;
 const scope=new AbortController(),opts={signal:scope.signal};
 let resolve!:()=>void;
 const ready=new Promise<void>(done=>{resolve=done;});
 function finish(){
  shell.onclose=null;
  scope.abort();
  shell.remove();
  resolve();
 }
 shell.onclose=finish;
 // Native close dispatches an event on a later task. On our own exits
 // return the canvas now; don't run another walk frame in a closed modal.
 function leave(){
  shell.close();
  finish();
 }
 owner?.addEventListener('abort',leave,opts);
 back.hidden=standalone;
 if(air)back.querySelector("span")!.textContent="返回生活";
 back.onclick=leave;
 shell.oncancel=e=>{if(standalone)e.preventDefault()};
 // Prevent life and player hotkeys from leaking through the modal.
 shell.onkeydown=e=>e.stopPropagation();shell.onkeyup=e=>e.stopPropagation();
 async function start(){
  // The direct-open page shows the departure board before parsing its
  // embedded binary resources. Wait for those script elements to exist.
  if(standalone&&document.readyState==='loading')
   await new Promise<void>(resolve=>document.addEventListener('DOMContentLoaded',()=>resolve(),{once:true}));
  if(scope.signal.aborted){opening?.dispose();return;}
  const slot=root.querySelector('canvas')!;
  const canvas=shared?.renderer.domElement??opening?.canvas??slot;
  if(shared){
   // A single live WebGL context; never clone the observer's drawing
   // buffer into a second canvas. Move it back even on cancel/load error.
   const marker=document.createComment("life-canvas");
   const label=canvas.ariaLabel,tab=canvas.getAttribute('tabindex');
   canvas.replaceWith(marker);slot.replaceWith(canvas);
   canvas.tabIndex=0;canvas.ariaLabel=slot.ariaLabel;
   scope.signal.addEventListener("abort",()=>{
    delete canvas.dataset.frame;
    if(tab===null)canvas.removeAttribute("tabindex");else canvas.setAttribute("tabindex",tab);
    canvas.ariaLabel=label;
    marker.replaceWith(canvas);
   },{once:true});
  }else if(canvas!==slot){
   canvas.tabIndex=slot.tabIndex;canvas.ariaLabel=slot.ariaLabel;
   slot.replaceWith(canvas);
  }
  const game=await (shared?loadWorld(canvas,shared.plan,scope.signal,shared):enterWalk(canvas,scope.signal,opening));
  const {plan}=game;
  if(scope.signal.aborted){game.dispose();return;}
  let task=0;
  scope.signal.addEventListener('abort',()=>{cancelAnimationFrame(task);game.dispose()},{once:true});
  const grade=$('walk-quality') as HTMLSelectElement;
  qualityMenu(grade,game.quality);
  frameRateMenu($('walk-rate') as HTMLSelectElement);
  tracingMenu($('walk-tracing') as HTMLSelectElement,canvas,scope.signal);
  const initial=typeof origin==='string'&&plan.sites[origin];
  if(origin&&typeof origin!=='string')game.reset(origin.point,origin.yaw,.094,3.09);
  else if(initial){
   const [x,y,z,a]=initial;
   if(origin==='room'){
    game.reset([x,y,z],Math.PI+a,.092,2.424);game.reverse();
   }else game.reset([x,y,z],a,.089,3.29);
  }
  // Enter from life at its own time of day. Any subsequent
  // changes are local to the stroll; never push a time back to the player.
  if(air)game.weather(air.time%86400000/36e5,air.weather==='rain',weekDay(Math.floor(air.time/86400000)));
  const skies=[[15.21,false],[18.17,false],[20.38,false],[11.63,true],[19.67,true],[7.12,false],[12.41,false]] as const;
  let weatherIndex=air?-1:0;
  const skyLabel=$('sky-label'),clock=$('walk-time'),sky=$('wind-sky'),tips=$('tips');
  let shownMinute=-1,shownRain=false;
  function showSky(hour:number,rain:boolean){
   const minute=Math.floor(hour*60);
   if(minute===shownMinute&&rain===shownRain)return;
   shownMinute=minute;shownRain=rain;
   const stamp=new Date(minute*60000).toISOString().slice(11,16);
   const night=hour<4.75||hour>=19;
   const tod=night?'夜晚':hour<8?'清晨':hour>=12&&hour<13.5?'午间':hour<16.78?'晴日':'傍晚';
   const label=rain?(night?'雨夜':'雨天'):tod;
   skyLabel.textContent=label+'　T 切换时段';
   $('air').ariaLabel=stamp+' '+label+'，切换天气与时段';
   $('air').dataset.weather=rain?'rain':night?'night':'sun';
   sky.dataset.light=rain?'rain':night?'moon':hour>=15?'late':hour<11?'early':'noon';
   sky.ariaLabel=label;
   clock.setAttribute('datetime',stamp);clock.innerHTML=clockFace(stamp);
  }
  const atmosphere=()=>{
   weatherIndex=(weatherIndex+1)%skies.length;
   const [hour,wet]=skies[weatherIndex]!;
   game.weather(hour,wet);
  };
  $('air').onclick=atmosphere;
  canvas.focus({preventScroll:true});
  let atlas:ReturnType<typeof mountAtlas>|undefined,fast=false,mark=false;
  const steer=steering(canvas,$('stick'),game.rotate,game.scale,takeOver,scope.signal);
  function release(){keys.clear();steer.clear()}
  function fold(){
   atlas?.dispose();atlas=undefined;
   dialog.close();release();last=undefined;canvas.focus({preventScroll:true});
  }
  scope.signal.addEventListener('abort',()=>atlas?.dispose(),{once:true});
  dialog.oncancel=e=>{e.preventDefault();if(!atlas?.back())fold()};
  const walk=['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowLeft','ArrowDown','ArrowRight'];
  let dest='',notice='',until=0;
  // The first rAF timestamp can predate completion of the GLB upload.
  // Only take deltas between ticks on the same animation clock.
  let last:number|undefined,next=0,hideTips=0;
  const hints=root.querySelector<HTMLElement>('.overlay')!;
  const progress=$('progress'),target=$('target'),stop=$('stop'),compass=$('compass');
  const region=$('region'),place=$('place'),rest=$('rest'),restLabel=$('rest-label');
  const sit=()=>{game.sit();canvas.focus({preventScroll:true})};
  rest.onclick=sit;
  function takeOver(){
   if(root.activeElement!==canvas)canvas.focus({preventScroll:true});
   notice='';
   if(dest&&!mark){dest='';game.cancel()}
  }
  function cancel(){
   game.cancel();release();dest='';notice='';progress.hidden=true;mark=false;
  }
  function toggle(){
   release();
   if(dialog.open){fold();return}
   const {person,yaw,route}=game.state;
   const paper=([x,,z]:Point)=>toPaper(plan.frame,x,z);
   dialog.showModal();
   atlas=mountAtlas($('atlas'),{
    position:paper(person),yaw:yaw+plan.frame.angle,route:route.map(paper),
    here:atPlace(person,plan),close:fold,
    choose(key,[u,v],action){
     if(action==='start'){
      if(!game.depart(key))return false;
      dest=notice='';mark=false;lastSpot=undefined;
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
       canvas.animate([{opacity:.34},{opacity:1}],{duration:260,easing:'ease-out'});
      return true;
     }
     const [x,z]=fromPaper(plan.frame,u,v);
     mark=action==='mark';
     if(!game.go(key==='pin'?[x,0,z]:key,mark)){cancel();return false}
     fast=action==='run';notice='';dest=key;
     stop.textContent=mark?'取消':'停下';
     return true;
    }
   });
  }
  $('map').onclick=toggle;stop.onclick=cancel;
  function drawPov(){
   const action=game.state.first?'第三人称':'第一人称';
   $('pov').dataset.hint=action+' · V';$('pov').setAttribute('aria-label',action);
  }
  function pov(){game.pov();drawPov()}
  function reverse(){game.reverse();drawPov()}
  $('front').onclick=reverse;$('pov').onclick=pov;
  const hide=()=>{hints.hidden=!hints.hidden;back.hidden=standalone||hints.hidden;game.hud(!hints.hidden)};
  const retreat=()=>{
   if(hints.hidden)hide();
   else if(dest)cancel();
   else if(!standalone)leave();
  };
  canvas.addEventListener('contextmenu',e=>{e.preventDefault();if(e.button===2&&e.pointerType!=='touch')retreat()},opts);
  shell.addEventListener('keydown',e=>{
   if(e.ctrlKey||e.metaKey||e.altKey||root.activeElement instanceof HTMLSelectElement&&['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code))return;
   if(e.code==='KeyM'&&!e.repeat){toggle();return}
   if(dialog.open)return;
   if(walk.includes(e.code)){e.preventDefault();takeOver()}
   if(e.code==='Escape'){e.preventDefault();if(!e.repeat)retreat();return}
   if(e.code==='Space'&&root.activeElement===canvas){
    e.preventDefault();if(!e.repeat&&!rest.hidden)sit();return;
   }
   if(!e.repeat&&e.code==='KeyT')atmosphere();
   if(!e.repeat&&e.code==='KeyV')pov();
   if(!e.repeat&&e.code==='KeyF')reverse();
   if(!e.repeat&&e.code==='KeyH')hide();
   keys.add(e.code);
  },opts);
  shell.addEventListener('keyup',e=>keys.delete(e.code),opts);
  addEventListener('blur',release,opts);
  document.addEventListener('visibilitychange',()=>{release();last=undefined},opts);
  addEventListener('resize',game.resize,opts);
  const pressed=(a:string,b:string)=>Number(keys.has(a)||keys.has(b));
  const meter=new URLSearchParams(location.search).has('meter');
  let lastSpot:Point|undefined;
  function tick(now:number){
   if(!shell.open)return;
   // Don't render 240 copies per second when left at a viewpoint.
   const step=selectedFrameRate()==='display'?0:1000/(dest&&!mark||keys.size||steer.active?60:30);
   if(step&&now<next-.8||!game.available()){task=requestAnimationFrame(tick);return}
   next=(now-next>step||next-now>step?now:next)+step;
   const dt=last===undefined ? 0 : Math.min(.115,(now-last)/1000);last=now;
   if(!dialog.open&&!document.hidden){
    const input=steer.input;
    const run=(!!dest&&fast)||input.run||pressed('ShiftLeft','ShiftRight')>0;
    const turn=Number(keys.has('KeyE'))-Number(keys.has('KeyQ'));
    if(turn)game.rotate(turn*dt*421,0);
    game.frame(dt,input.forward||pressed('KeyW','ArrowUp')-pressed('KeyS','ArrowDown'),
     input.side||pressed('KeyD','ArrowRight')-pressed('KeyA','ArrowLeft'),run);
    const {person,yaw,hour,rain,route,held,travelled,bearing,bench,clip,marked}=game.state;
    rest.hidden=!bench;
    if(bench&&restLabel.textContent!==bench)restLabel.textContent=bench;
    showSky(hour,rain);
    if(!hideTips){hideTips=now+5900;tips.hidden=false}
    if(!tips.hasAttribute('data-done')&&(now>hideTips||travelled>1.5||dest||bench))tips.setAttribute('data-done','');
    const [x,y,z]=person;
    if(!lastSpot||Math.hypot(x-lastSpot[0],y-lastSpot[1],z-lastSpot[2])>.54||dest&&!route.length){
     const [district,title]=address(person,plan);
     place.textContent=title;region.textContent=district===title?'青庭町':district;
     lastSpot=[x,y,z];
    }
    if(dest&&!route.length){notice='已到达 · '+nameOf(dest);until=now+3120;dest='';mark=false}
    const message=held?'正在等车通过':dest?(mark?'':'前往 ')+nameOf(dest):now<until?notice:'';
    if(target.textContent!==message)target.textContent=message;
    progress.hidden=!message;stop.hidden=!dest;compass.hidden=!dest;
    if(dest)compass.style.transform='rotate('+bearing+'rad)';
    if(meter)canvas.dataset.frame=JSON.stringify({x,y,z,yaw,hour,rain,held,travelled,dest,first:game.state.first,
     marked,bearing,clip,bench,run,quality:game.state.quality,street:game.state.street,frameRate:selectedFrameRate(),train:game.traffic.train});
    load.hidden=true;
   }
   task=requestAnimationFrame(tick);
  }
  task=requestAnimationFrame(tick);
 }
 void start().catch(e=>{
  if(scope.signal.aborted)return;
  load.textContent='未能打开小镇：'+e.message;console.error(e);
 });
 return ready;
}
