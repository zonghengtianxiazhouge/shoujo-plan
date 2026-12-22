// The canvas owns every active pointer, including a second finger looking
// around while the left thumb steers. HUD and map taps never start motion.
export function steering(canvas:HTMLCanvasElement,stick:HTMLElement,
 look:(dx:number,dy:number)=>void,zoom:(step:number)=>void,takeOver:()=>void,signal:AbortSignal){
 const thumb=stick.firstElementChild as HTMLElement;
 const fingers=new Map<number,{x:number; y:number}>();
 let drive:number|undefined;
 const input={side:0,forward:0,run:false};
 function reset(){
  drive=undefined;stick.hidden=true;
  input.side=input.forward=0;input.run=false;
 }
 function end(e:PointerEvent){
  if(drive===e.pointerId)reset();
  fingers.delete(e.pointerId);
 }
 const on=<K extends keyof HTMLElementEventMap>(type:K,fn:(e:HTMLElementEventMap[K])=>void)=>
   canvas.addEventListener(type,fn,{signal});
 on('pointerdown',e=>{
  if(e.button!==0)return;
  canvas.focus({preventScroll:true});canvas.setPointerCapture(e.pointerId);
  const {pointerId:id,clientX:x,clientY:y}=e;
  fingers.set(id,{x,y});
  if(e.pointerType!=='touch'||drive!==undefined||x>=innerWidth*.46||y<innerHeight*.28)return;
  drive=id;
  stick.style.left=x+'px';stick.style.top=y+'px';
  thumb.style.transform='';stick.removeAttribute('data-run');stick.hidden=false;
 });
 on('pointermove',e=>{
  const p=fingers.get(e.pointerId);
  if(!p)return;
  const x=e.clientX,y=e.clientY,dx=x-p.x,dy=y-p.y;
  if(drive===e.pointerId){
   const r=Math.hypot(dx,dy),n=Math.min(1,46/(r||1));
   thumb.style.transform='translate('+dx*n+'px,'+dy*n+'px)';
   if(r>9&&!input.forward&&!input.side)takeOver();
   input.forward=r>9?-dy/r:0;input.side=r>9?dx/r:0;
   input.run=r>(input.run?48:56);
   stick.toggleAttribute('data-run',input.run);
   return;
  }
  const other=[...fingers].find(([id])=>id!==e.pointerId&&id!==drive)?.[1];
  if(other){
   const span=(u:number,v:number)=>Math.hypot(u-other.x,v-other.y);
   zoom((span(p.x,p.y)-span(x,y))*.011);
  }else{
   const gain=e.pointerType==='touch'?1.65:1;
   look(dx*gain,dy*gain);
  }
  p.x=x;p.y=y;
 });
 on('pointerup',end);on('pointercancel',end);on('lostpointercapture',end);
 on('wheel',e=>{e.preventDefault();zoom(Math.sign(e.deltaY)*.26)});
 return {
  input,get active(){return fingers.size>0},
  clear(){
   for(const id of fingers.keys())if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
   fingers.clear();reset();
  }
 };
}
