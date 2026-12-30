import assert from "node:assert/strict";
import test from "node:test";
import {Color,PerspectiveCamera,Vector3,type WebGLRenderer} from "three";
import {tracingMenu} from "../src/life3d/quality.ts";
import {HardwareLight} from "../src/life3d/walk/hardware-light.ts";
import {houseSwitch} from "../src/life3d/walk/house-light.ts";

type Query=NonNullable<HardwareLight["query"]>;
type Reply=Awaited<ReturnType<Query>>;
function fixture(maxTextureSize=4096){
 const requests:{packet:number[];resolve:(bytes:Reply)=>void}[]=[];
 const light=new class extends HardwareLight{
  override get query():Query{return (_,packet)=>new Promise(resolve=>requests.push({packet,resolve}));}
 }();
 const canvas=Object.assign(new EventTarget(),{width:16,height:9,dataset:{tracing:"CUDA"}}) as unknown as HTMLCanvasElement;
 const r={domElement:canvas,capabilities:{maxTextureSize},getRenderTarget(){return null;},
  setRenderTarget(){},render(){}} as unknown as WebGLRenderer;
 const cam=new PerspectiveCamera(48,16/9,.045,740);
 const sky={...houseSwitch(),dusk:{value:0},wet:{value:0},horizon:{value:new Color()},zenith:{value:new Color()}};
 const lamps={beam:{value:new Color()},skyUpper:{value:new Color()},skyLower:{value:new Color()}};
 const sun=new Vector3(0,1,0);
 const frame=(area:Parameters<Query>[0]|"off"="housing")=>light.update(r,cam,area==="off"?undefined:area,sky,sun,lamps);
 const reply=async(bytes?:Reply)=>{
  const next=requests.shift();assert.ok(next);
  const [w,h]=next.packet;
  next.resolve(bytes===undefined?new Uint8Array(1+12*w!*h!).fill(1):bytes);
  await new Promise<void>(resolve=>setImmediate(resolve));
 };
 return {light,canvas,cam,sky,requests,frame,reply};
}

test("光追左右预留不缩小原画面，每个可见像素仍对应原射线",async t=>{
 const {light,frame,requests,cam,canvas,reply}=fixture();
 t.after(()=>light.dispose());
 assert.equal(frame(),false);
 const packet=requests[0]!.packet;
 assert.deepEqual(packet.slice(0,2),[20,9]);
 for(let i=0;i<canvas.width;i++){
  const projected=(2*(i+.5)/canvas.width-1)/cam.projectionMatrix.elements[0];
  const traced=(2*(i+2+.5)/packet[0]!-1)*packet[8]!;
  assert.ok(Math.abs(traced-projected)<1e-12);
 }
 await reply();
 assert.equal(frame(),true);
 assert.equal(light.uniforms.rayMargin.value,2);
 assert.partialDeepStrictEqual(light.uniforms.rayDiffuse.value?.image,{width:20,height:9});
 cam.position.x=1;
 assert.equal(frame(),true);
 assert.equal(light.uniforms.rayEye.value.x,0);
});

test("宽屏优先保留可见像素，超出原生像素数、纹理边长或帧尺寸时不发请求",t=>{
 for(const [width,height,limit,film] of [
  [3840,2160,16384,4368],[4096,2304,16384,4096],[8192,1024,16384,8192],
  [3001,1000,3200,3199],[4097,2304,16384,0],[1600,1200,3200,0],[8193,720,16384,0],
 ] as const){
  const {light,frame,canvas,requests}=fixture(limit);
  t.after(()=>light.dispose());
  canvas.width=width;canvas.height=height;
  assert.equal(frame(),false);
  assert.equal(requests[0]?.packet[0]??0,film);
  assert.equal(canvas.dataset.radiance,film?"loading":"unavailable");
 }
});

test("光追菜单只在首张有效光照前等待，转镜、跑动和急转不重新报启动",async t=>{
 const {light,canvas,cam,requests,frame,reply}=fixture();
 const stop=new AbortController();
 t.after(()=>{stop.abort();light.dispose();});
 class Choice{
  textContent:string;
  constructor(label:string){this.textContent=label;}
 }
 const original=Object.getOwnPropertyDescriptor(globalThis,"Option");
 Object.defineProperty(globalThis,"Option",{value:Choice,configurable:true});
 t.after(()=>{if(original)Object.defineProperty(globalThis,"Option",original);else Reflect.deleteProperty(globalThis,"Option");});
 let on:Choice;
 const menu={value:"",replaceChildren(_:Choice,enable:Choice){on=enable;}} as unknown as HTMLSelectElement;
 tracingMenu(menu,canvas,stop.signal);
 const toggle=(value:string)=>{menu.value=value;menu.onchange!(new Event("change"));};
 toggle("on");
 assert.equal(frame(),false);
 assert.equal(on!.textContent,"光追准备中");
 await reply("busy");
 assert.equal(frame(),false);
 assert.equal(on!.textContent,"光追准备中");
 await reply();
 assert.equal(frame(),true);
 assert.equal(on!.textContent,"光追 · DXR");
 const title=menu.title;
 cam.position.x=1;
 cam.rotation.y=Math.PI/4;
 assert.equal(frame(),true);
 assert.equal(light.uniforms.rayConfidence.value,1);
 assert.equal(on!.textContent,"光追 · DXR");
 cam.rotation.y=Math.PI;
 assert.equal(frame(),false);
 assert.equal(light.uniforms.rayConfidence.value,0);
 assert.equal(on!.textContent,"光追 · DXR");
 assert.match(menu.title,/正在更新/);
 assert.equal(requests.length,1);
 await reply(); // Still the old view. Only the next request sees the new heading.
 assert.equal(frame(),false);
 assert.equal(on!.textContent,"光追 · DXR");
 await reply();
 assert.equal(frame(),true);
 assert.equal(menu.title,title);
 cam.position.x+=4;
 assert.equal(frame(),false);
 assert.equal(on!.textContent,"光追 · DXR");
 await reply(null);
 assert.equal(frame(),false);
 assert.equal(canvas.dataset.radiance,"unavailable");
 assert.equal(on!.textContent,"光追 · CUDA");
 canvas.dataset.tracing="unavailable";
 canvas.dispatchEvent(new Event("town-light"));
 assert.equal(on!.textContent,"光追不可用");
 toggle("off");
 assert.equal(on!.textContent,"光追 · 开");
 assert.equal(frame("off"),false);
 assert.equal(canvas.dataset.radiance,undefined);
 toggle("on");
 assert.equal(frame(),false);
 assert.equal(on!.textContent,"光追准备中");
 await reply();
 assert.equal(frame(),true);
 assert.equal(on!.textContent,"光追 · DXR");
 toggle("off");
});

test("换区和改尺寸后不使用迟到的返回值，损坏的首帧不能点亮 DXR",async t=>{
 const {light,canvas,frame,reply}=fixture();
 t.after(()=>light.dispose());
 assert.equal(frame(),false);
 assert.equal(frame("campus"),false);
 await reply();
 assert.equal(frame("campus"),false);
 assert.equal(canvas.dataset.radiance,"loading");
 await reply();
 assert.equal(frame("campus"),true);
 canvas.width+=1;
 await reply();
 assert.equal(frame("campus"),false);
 assert.equal(canvas.dataset.radiance,"loading");
 await reply();
 assert.equal(frame("campus"),true);
 assert.equal(frame("mill"),false);
 await reply();
 assert.equal(frame("mill"),false);
 assert.equal(canvas.dataset.radiance,"loading");
 await reply(new Uint8Array([1]));
 assert.equal(frame("mill"),false);
 assert.equal(canvas.dataset.radiance,"unavailable");
 assert.equal(light.uniforms.rayConfidence.value,0);
});

test("更新灯光和天气时不用旧阴影，关闭后丢弃在途光照",async t=>{
 const {light,sky,canvas,frame,reply}=fixture();
 t.after(()=>light.dispose());
 assert.equal(frame(),false);
 await reply();
 assert.equal(frame(),true);
 sky.quietBounds.value.x=2;
 assert.equal(frame(),false);
 assert.equal(canvas.dataset.radiance,"updating");
 await reply();
 assert.equal(frame(),false);
 await reply();
 assert.equal(frame(),true);
 sky.wet.value=.7;
 assert.equal(frame(),false);
 assert.equal(light.uniforms.rayConfidence.value,0);
 assert.equal(frame("off"),false);
 await reply();
 assert.equal(frame(),false);
 assert.equal(canvas.dataset.radiance,"loading");
});
