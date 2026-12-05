// Injected only by the external verifier. NOT bundled in game or author renderer.
export const observeNativeActors=`(()=>{
 const ctxs=new Set(),ids=new WeakMap(),draws=Object.create(null),audio=new Set(),reads=new Set();
 const original=HTMLCanvasElement.prototype.getContext;
 HTMLCanvasElement.prototype.getContext=function(kind,...rest){
   const gl=original.call(this,kind,...rest);
   if(kind==="webgl2"&&gl&&this.matches(".story-cubism-surface")){
     ctxs.add(gl);ids.set(gl,this.closest(".story-cast-slot")?.dataset.actor);
   }
   return gl;
 };
 let model=null,serial=0,patched=false,watch;
 const mouth=new Map(),lastMouth=new Map(),apertures=new WeakMap(),reading=new Map();
 function hook(){
   const proto=globalThis.Live2DCubismCore?.Model?.prototype,update=proto?.update;
   if(!patched&&typeof update==="function"){proto.update=function(...args){const r=update.apply(this,args);model=this;serial++;return r;};patched=true;}
   return patched;
 }
 globalThis.__g1ReadMouth=()=>Object.fromEntries(mouth);
 globalThis.__g1ReadPose=()=>Object.fromEntries(reading);
 globalThis.__g1BeginNativeCue=options=>{
   if(!hook())return false;
   watch={...options,last:-1,begin:performance.now(),trajectory:[],marks:Object.create(null),images:Object.create(null)};
   return true;
 };
 globalThis.__g1ReadNativeCue=(part,key)=>part==="image"?watch?.images?.[key]
   :watch?{trajectory:watch.trajectory,marks:watch.marks}:undefined;
 function sample(actor,gl){
   if(!watch||actor!==watch.actor||!model||serial===watch.last)return;
   watch.last=serial;const w=watch;
   const names=Array.from(model.parameters.ids);const index=names.indexOf(w.parameter);
   const v=index>=0?model.parameters.values[index]:null;
   const now=Number((performance.now()-w.begin).toFixed(1));
   if(w.trajectory.length<2000)w.trajectory.push({ms:now,value:v});
   if(v===null)return;
   const atRest=w.restMin!==undefined?v>=w.restMin:v<=w.restMax;
   const atPeak=w.peakMax!==undefined?v<=w.peakMax:v>=w.peakMin;
   const mark=w.marks.before===undefined&&atRest?"before"
     :w.marks.before!==undefined&&w.marks.peak===undefined&&atPeak?"peak"
       :w.marks.peak!==undefined&&w.marks.returned===undefined&&atRest?"returned":undefined;
   if(mark){
     const at=gl.canvas.getBoundingClientRect();
     w.marks[mark]={ms:now,value:v,actorRect:[at.x,at.y,at.width,at.height]};
     // One readback per control point, after the last drawable in this actual rendered frame.
     queueMicrotask(()=>{
       if(watch!==w)return;
       const img=document.createElement("canvas");img.width=gl.canvas.width;img.height=gl.canvas.height;
       const c=img.getContext("2d");c.drawImage(gl.canvas,0,0);w.images[mark]=img.toDataURL("image/png");
     });
   }
 }
 const draw=WebGL2RenderingContext.prototype.drawElements;
 WebGL2RenderingContext.prototype.drawElements=function(...a){
   const actor=ids.get(this);
   if(actor){
     draws[actor]=(draws[actor]??0)+1;
     if(hook()&&model&&lastMouth.get(actor)!==serial){
       lastMouth.set(actor,serial);
       if(!apertures.has(model)){
         const ids=Array.from(model.parameters.ids);apertures.set(model,["ParamMouthOpenY","ParamEyeLOpen","ParamEyeROpen"].map(id=>ids.indexOf(id)));
       }
       const [v,l,r]=apertures.get(model).map(idx=>idx<0?null:model.parameters.values[idx]);
       reading.set(actor,{jaw:v,eyeL:l,eyeR:r});
       const key=actor+"|"+(document.querySelector("[data-part=count]")?.textContent?.trim()??"");
       const row=mouth.get(key)??{frames:0,min:null,max:null,missing:0};
       if(v===null)row.missing++;else {row.frames++;row.min=row.min===null?v:Math.min(row.min,v);row.max=row.max===null?v:Math.max(row.max,v);}
       mouth.set(key,row);
     }
     sample(actor,this);
   }return draw.apply(this,a);
 };
 const media=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(...a){audio.add(this);return media.apply(this,a);};
 const originalFetch=globalThis.fetch.bind(globalThis);
 globalThis.fetch=(r,...args)=>{reads.add(new URL(r?.url??r,location.href).href);return originalFetch(r,...args);};
 globalThis.__g1StageProbe=()=>({draws:{...draws},contexts:ctxs.size,liveContexts:[...ctxs].filter(c=>!c.isContextLost()).length,
   playingAudio:[...audio].filter(a=>!a.paused&&!a.ended).length,requests:[...reads]});
})();`;
