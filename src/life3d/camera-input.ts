import type { ObservationCamera } from "./observation-camera.ts";
type Point = {x:number;y:number};
/** All listeners live on the canvas; chat typing, wheel scrolling and modal focus stay independent. */
export function bindCameraInput(canvas:HTMLCanvasElement,get:()=>ObservationCamera|undefined){
  const stop=new AbortController(), opts={signal:stop.signal};
  const points=new Map<number,Point>();
  const active=()=>{const rig=get();return rig?.mode==="free" && !rig.private && !rig.storyFocus?rig:undefined;};
  const clear=()=>{for(const id of points.keys())if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);points.clear();};
  window.addEventListener("blur",clear,opts);
  document.addEventListener("visibilitychange",()=>{if(document.hidden)clear();},opts);
  const pair=()=>{const [a,b]=[...points.values()];return a&&b?{x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.hypot(a.x-b.x,a.y-b.y)}:null;};
  canvas.addEventListener("pointerdown",e=>{
    if(!active() || (e.pointerType==="mouse"&&![0,1,2].includes(e.button)))return;
    // A third finger must not replace either active pointer in a pinch.
    if(points.size>=2)return;
    points.set(e.pointerId,{x:e.clientX,y:e.clientY});canvas.setPointerCapture(e.pointerId);
    canvas.focus({preventScroll:true});e.preventDefault();
  },opts);
  canvas.addEventListener("pointermove",e=>{
    const old=points.get(e.pointerId),rig=active();
    if(!old||!rig)return;
    const before=pair(), dx=e.clientX-old.x,dy=e.clientY-old.y,unit=Math.max(1,canvas.clientHeight);
    old.x=e.clientX;old.y=e.clientY;
    const after=pair();
    if(before&&after){
      rig.pan((before.x-after.x)/unit,(after.y-before.y)/unit);
      if(before.d>4&&after.d>4)rig.dolly(before.d/after.d);
    }else if(e.shiftKey||!!(e.buttons&6))rig.pan(-dx/unit,dy/unit);
    else rig.orbit(-dx/unit*3.8,-dy/unit*2.9);
    e.preventDefault();
  },opts);
  for(const name of ["pointerup","pointercancel","lostpointercapture"] as const)canvas.addEventListener(name,e=>{points.delete(e.pointerId);},opts);
  canvas.addEventListener("contextmenu",e=>{if(active())e.preventDefault();},opts);
  canvas.addEventListener("wheel",e=>{
    const rig=active();if(!rig)return;
    const px=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?canvas.clientHeight:1);
    rig.dolly(Math.exp(Math.max(-1,Math.min(1,px*.0017))));e.preventDefault();
  },{...opts,passive:false});
  canvas.addEventListener("keydown",e=>{
    const rig=active();if(!rig||e.ctrlKey||e.metaKey||e.altKey)return;
    if(e.key==="Home")rig.recenter();
    else if(e.key==="+"||e.key==="=")rig.dolly(.87);
    else if(e.key==="-")rig.dolly(1.15);
    else{
      const x=e.key==="ArrowLeft"?-1:e.key==="ArrowRight"?1:0;
      const y=e.key==="ArrowDown"?-1:e.key==="ArrowUp"?1:0;
      if(!x&&!y)return;
      if(e.shiftKey)rig.pan(x*.09,y*.09);else rig.orbit(x*.11,-y*.075);
    }
    e.preventDefault();
  },opts);
  return {cancel:clear,dispose(){clear();stop.abort();}};
}
