import assert from "node:assert/strict";
import test from "node:test";
import {Color,PerspectiveCamera,Vector3,type WebGLRenderer} from "three";
import {tracingMenu} from "../src/life3d/quality.ts";
import {HardwareLight} from "../src/life3d/walk/hardware-light.ts";
import {houseSwitch} from "../src/life3d/walk/house-light.ts";

import {atlasLayout,sharedSize,validExposure} from "../src/life3d/walk/ray-atlas.ts";

type Query=NonNullable<HardwareLight["query"]>;
type Reply=Awaited<ReturnType<Query>>;
function fixture(maxTextureSize=4096,blocked?:Parameters<HardwareLight["update"]>[7]){
 const requests:{packet:number[];surround:boolean;resolve:(bytes:Reply)=>void}[]=[];
 const closed:{pages:number;leases:number}={pages:0,leases:0};
 const exposure=(width:number,height:number)=>{
  const plane=width*height;
  const frames=[0,1].filter(i=>sharedSize(plane,i)>0).map(i=>({
   format:'RGBA',codedWidth:4096,codedHeight:sharedSize(plane,i),close(){closed.pages++;},
  } as VideoFrame));
  return {samples:1,frames,release(){closed.leases++;}};
 };
 const light=new class extends HardwareLight{
  override get query():Query{return (_,packet,surround=false)=>new Promise(resolve=>requests.push({packet,surround,resolve}));}
 }();
 const canvas=Object.assign(new EventTarget(),{width:16,height:9,dataset:{tracing:"CUDA"}}) as unknown as HTMLCanvasElement;
 const r={domElement:canvas,capabilities:{maxTextureSize},getRenderTarget(){return null;},
  setRenderTarget(){},render(){}} as unknown as WebGLRenderer;
 const cam=new PerspectiveCamera(48,16/9,.045,740);
 const sky:Parameters<HardwareLight["update"]>[3]={...houseSwitch(),dusk:{value:0},wet:{value:0},horizon:{value:new Color()},zenith:{value:new Color()}};
 const lamps={beam:{value:new Color()},skyUpper:{value:new Color()},skyLower:{value:new Color()}};
 const sun=new Vector3(0,1,0);
 const frame=(area:Parameters<Query>[0]|"off"="housing")=>light.update(r,cam,area==="off"?undefined:area,sky,sun,lamps,0,blocked);
 const reply=async(bytes?:Reply)=>{
  const next=requests.shift();assert.ok(next);
  const [w,h]=next.packet;
  next.resolve(bytes===undefined?exposure(w!,h!):bytes);
  await new Promise<void>(resolve=>setImmediate(resolve));
 };
 return {light,canvas,cam,sky,requests,frame,reply,exposure,closed,r};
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
 assert.partialDeepStrictEqual(light.uniforms.rayDiffuse.value?.image,{width:20,height:18});
 cam.position.x=1;
 assert.equal(frame(),true);
 assert.equal(light.uniforms.rayEye.value.x,0);
});

test("宽屏优先保留可见像素，超出原生像素数、纹理边长或帧尺寸时不发请求",async t=>{
 for(const [width,height,limit,film] of [
  [3840,2160,16384,4368],[4096,2304,16384,4096],[8192,1024,16384,8192],
  [3001,1000,3200,3199],[4097,2304,16384,0],[1600,1200,3200,0],[8193,720,16384,0],
 ] as const){
  const {light,frame,canvas,requests,reply}=fixture(limit);
  t.after(()=>light.dispose());
  canvas.width=width;canvas.height=height;
  assert.equal(frame(),false);
  assert.equal(canvas.dataset.radiance,film?"loading":"unavailable");
  if(requests[0]?.surround){
   assert.deepEqual(requests[0].packet.slice(0,2),[3072,2048]);
   await reply();assert.equal(frame(),true);
  }
  assert.equal(requests[0]?.packet[0]??0,film);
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
 await reply({samples:0,frames:[],release(){}});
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

test("共享页只容纳原始像素，超过 4096² 时拆成两页，不能收到半帧",t=>{
 const {light,exposure}=fixture(16384);
 t.after(()=>light.dispose());
 for(const [w,h,rows] of [
  [317,181,[64]],[3164,1476,[4096]],[3072,2048,[4096,512]],[4096,2304,[4096,4096]],
 ] as const){
  const frame=exposure(w,h);
  assert.deepEqual(frame.frames.map(f=>f.codedHeight),rows);
  assert.ok(validExposure(frame,w*h));
  assert.ok(!validExposure({...frame,frames:frame.frames.slice(1)},w*h));
  assert.ok(!validExposure({...frame,frames:[...frame.frames,frame.frames[0]!]},w*h));
  assert.ok(!validExposure({...frame,samples:0},w*h));
 }
 assert.deepEqual(atlasLayout(3164,1476,16384),{views:2,cubes:2,width:3164,height:7048});
});

test("180° 转身依赖已到的六面光照，反向镜头到达后转回仍用原位置对应的高清图",async t=>{
 const {light,cam,frame,reply,requests,closed}=fixture(16384);
 t.after(()=>light.dispose());
 assert.equal(frame(),false);
 assert.equal(requests[0]!.surround,true);
 assert.deepEqual(requests[0]!.packet.slice(0,2),[3072,2048]);
 await reply();
 assert.equal(frame(),true);
 assert.equal(requests[0]!.surround,false);
 assert.equal(light.uniforms.rayConfidence.value,0);
 assert.ok(light.uniforms.rayWorld.value[0]!.w>=0);
 assert.deepEqual(closed,{pages:2,leases:1});
 await reply();
 assert.equal(frame(),true);
 assert.equal(light.uniforms.rayConfidence.value,1);
 const original=light.uniforms.rayChart.value.z;
 cam.rotation.y=Math.PI;
 assert.equal(frame(),true);
 assert.equal(light.uniforms.rayConfidence.value,0);
 assert.ok(light.uniforms.rayWorld.value[0]!.w>=0);
 await reply(); // A refinement of the previous direction.
 assert.equal(frame(),true);
 assert.equal(light.uniforms.rayConfidence.value,0);
 await reply(); // First screen-facing result for the opposite direction.
 assert.equal(frame(),true);
 assert.equal(light.uniforms.rayConfidence.value,1);
 assert.notEqual(light.uniforms.rayChart.value.z,original);
 cam.rotation.y=0;
 assert.equal(frame(),true);
 assert.equal(light.uniforms.rayConfidence.value,1);
 assert.equal(light.uniforms.rayChart.value.z,original);
 assert.deepEqual(closed,{pages:5,leases:4});
});

test("两组光照分开刷新，跨街、天气和灯光越界时不使用错误缓存",async t=>{
 const {light,cam,frame,reply,sky,requests}=fixture(16384);
 t.after(()=>light.dispose());
 frame();await reply();frame();
 cam.position.x=2.5;
 await reply();assert.ok(frame()); // A full camera chart is followed by a new capture.
 assert.equal(requests[0]?.surround,true);
 assert.equal(requests[0]?.packet[4],2.5);
 await reply();assert.ok(frame());
 const [fresh,prior]=light.uniforms.rayWorld.value;
 assert.equal(fresh!.x,2.5);
 assert.equal(prior!.x,0);
 assert.notEqual(fresh!.w,prior!.w);
 cam.position.x=40;
 assert.equal(frame(),false);
 assert.ok(light.uniforms.rayWorld.value.every(v=>v.w<0));
 cam.position.x=2.5;
 assert.ok(frame());
 sky.quietBounds.value.w=.28;
 assert.equal(frame(),false);
 assert.ok(light.uniforms.rayWorld.value.every(v=>v.w<0));
 sky.quietBounds.value.w=0;
 sky.wet.value=.7;
 assert.equal(frame(),false);
 assert.equal(light.uniforms.rayConfidence.value,0);
});

test("区外迟到帧、已到未画帧和尺寸变化都释放全部共享页，不能在下一次访问复用",async t=>{
 const {light,frame,reply,closed,canvas}=fixture(16384);
 t.after(()=>light.dispose());
 frame();frame('campus');
 await reply();
 assert.deepEqual(closed,{pages:2,leases:1});
 await reply();frame('off');
 assert.deepEqual(closed,{pages:4,leases:2});
 frame();await reply();
 canvas.width=20;
 assert.equal(frame(),false);
 assert.deepEqual(closed,{pages:6,leases:3});
 await reply();frame();assert.equal(frame('off'),false);
 await reply();assert.equal(frame('campus'),false);
 assert.deepEqual(closed,{pages:9,leases:5});
});

test("最小化、超宽窗口和上传中断都释放已到的光照页，重新开启能恢复",async t=>{
 for(const width of [0,8193,16]){
  const {light,frame,canvas,reply,closed,r}=fixture(16384);
  t.after(()=>light.dispose());
  frame();await reply();
  canvas.width=width;
  if(width===16)r.render=()=>{throw new Error("context lost");};
  assert.equal(frame(),false);
  assert.deepEqual(closed,{pages:2,leases:1});
  if(width!==0)assert.equal(canvas.dataset.radiance,"unavailable");
  assert.equal(frame("off"),false);
  canvas.width=16;
  r.render=()=>{};
  frame();await reply();
  assert.ok(frame());
  assert.deepEqual(closed,{pages:4,leases:2});
 }
});

test("第三人称环视沿镜头轨道取光，各方向独立避墙，静止时补齐斜向投影",async t=>{
 const {light,frame,reply,requests,sky,cam}=fixture(16384,(x,_,z)=>z>2.4||x>1.7);
 t.after(()=>light.dispose());
 sky.lead={value:new Vector3(0,1.1,0)};
 cam.position.set(0,1.3,3.2);
 frame();
 const first=requests[0]!.packet;
 assert.deepEqual(first.slice(4,7),[0,1.3,0]);
 assert.equal(first[9],3.2);
 assert.ok(first[12]!>1.5&&first[12]!<1.7);
 assert.equal(first[14],3.2);
 assert.ok(first[17]!>2.2&&first[17]!<2.4);
 await reply();frame();
 for(let i=0;i<2;i++){
  assert.equal(requests[0]!.surround,false);
  await reply();frame();
 }
 const second=requests[0]!;
 assert.equal(second.surround,true);
 assert.equal(second.packet[13],-1);
 assert.ok(Math.abs(second.packet[8]!-Math.SQRT1_2)<1e-6);
 assert.ok(Math.abs(second.packet[10]!-Math.SQRT1_2)<1e-6);
 await reply();frame();
 const [a,b]=light.uniforms.rayWorld.value;
 assert.ok(a!.w>=0&&b!.w>=0&&a!.w!==b!.w);
 assert.equal(light.uniforms.rayBasis.value[0]!.x,1);
 // Rotate around the same person. The resident diagonal should be nearest.
 cam.position.set(-2.26,1.3,2.26);
 cam.lookAt(0,1.3,0);
 assert.equal(frame(),true);
 assert.ok(Math.abs(light.uniforms.rayBasis.value[0]!.x-Math.SQRT1_2)<1e-6);
 assert.equal(light.uniforms.rayBasis.value[0]!.z,5);
});
