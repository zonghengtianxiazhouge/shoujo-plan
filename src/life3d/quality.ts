/** One geographic model. These presets only budget the renderer's work. */
export const townQuality = {
  low:   {label:"流畅", shadow:1024, shadowHz:15, samples:2, occlusion:.5,   reflections:false},
  high:  {label:"高清", shadow:2048, shadowHz:30, samples:4, occlusion:.75,  reflections:true},
  ultra: {label:"极致", shadow:8192, shadowHz:60, samples:4, occlusion:1,    reflections:true},
} as const;
export type Quality = keyof typeof townQuality;
export const defaultQuality:Quality = "high";

export function qualityValue(value:unknown):Quality {
  return typeof value==="string"&&Object.hasOwn(townQuality,value)?value as Quality:defaultQuality;
}
export function pixelRatio(level:Quality,dpr:number,height:number,width=height*16/9) {
  switch(level){
    case "low":return Math.min(.72,dpr,720/height);
    case "high":return Math.min(1.6,dpr,1440/height);
    // Resolve fine slats, ballast and grass at twice the display size.
    // On wider screens keep the colour and ray buffers at the same size.
    case "ultra":return Math.min(2,2160/height,Math.sqrt(9437184/(width*height)));
  }
}

// Display preferences never enter a timeline, character prompt or save.
export type FrameRate="standard"|"display";
function preference<T extends string>(key:string,parse:(value:unknown)=>T){
  let choice:T|undefined;
  return {
    get(){
      if(choice===undefined){
        try{choice=parse(localStorage.getItem(key));}
        catch{choice=parse(null);}
      }
      return choice;
    },
    set(value:string){
      choice=parse(value);
      try{localStorage.setItem(key,choice);}catch{/* Window-local if storage is disabled. */}
      return choice;
    },
  };
}
const tracing=preference("shoujo:town-tracing:v1",v=>v==="on"?"on":"off");
export const selectedTracing=()=>tracing.get()==="on";
export function tracingMenu(menu:HTMLSelectElement,canvas:HTMLCanvasElement,signal:AbortSignal){
  const enable=new Option("光追 · 开","on");
  menu.replaceChildren(new Option("光追 · 关","off"),enable);
  const description="极致档在住宅、通学路、校园和水车河湾使用 DXR 追踪反射和间接光。全镇环境遮蔽使用 CUDA 或 CPU";
  const sync=()=>{
    const state=canvas.dataset.tracing;
    const lighting=canvas.dataset.radiance;
    const choice=tracing.get();
    const updating=choice==="on"&&lighting==="updating";
    menu.title=updating?"DXR 正在更新当前视角，暂时使用场景自身光照":description;
    if(menu.value!==choice)menu.value=choice;
    const label=choice==="off"?"光追 · 开":lighting==="DXR"||updating?"光追 · DXR":
      lighting==="loading"?"光追准备中":state==="unavailable"?"光追不可用":
      state==="CUDA"||state==="CPU"?"光追 · "+state:"光追准备中";
    if(enable.textContent!==label)enable.textContent=label;
  };
  menu.onchange=()=>{tracing.set(menu.value);sync();};
  canvas.addEventListener("town-light",sync,{signal});
  sync();
  return sync;
}
const grade=preference("shoujo:town-quality:v1",qualityValue);
const rate=preference<FrameRate>("shoujo:town-framerate:v1",v=>v==="display"?v:"standard");
export const selectedQuality=grade.get;
export const selectedFrameRate=rate.get;

export function qualityMenu(menu:HTMLSelectElement,onChange:(level:Quality)=>void,local=false) {
  const level=local?defaultQuality:selectedQuality();
  menu.replaceChildren(...Object.entries(townQuality).map(([id,{label}])=>new Option(label,id,false,id===level)));
  menu.onchange=()=>onChange(local?qualityValue(menu.value):grade.set(menu.value));
}
export function frameRateMenu(menu:HTMLSelectElement) {
  const value=selectedFrameRate();
  menu.replaceChildren(new Option("60 帧","standard",false,value==="standard"),
    new Option("跟随屏幕","display",false,value==="display"));
  menu.title="帧率上限 · 跟随屏幕会增加显卡负载";
  menu.onchange=()=>{rate.set(menu.value)};
}
