import test from "node:test";
import assert from "node:assert/strict";
import {Group,Scene,type Object3D,type WebGLRenderer} from "three";
import {prepareDistrict} from "../src/life3d/walk/district.ts";
import {Contact} from "../src/life3d/walk/contact.ts";
import {warmTown} from "../src/life3d/walk/observe.ts";

test("首帧：城镇与角色共用镇上灯光和线性目标，两个程序同时发出且都要就绪",async()=>{
  const scene=new Scene(),actor=new Group(),parent=new Group(),contact=new Contact();
  parent.add(actor);
  const previous={},calls:{root:Object3D;lighting?:Scene;target:unknown}[]=[];
  let target:unknown=previous,done=false,parallel=true;
  const completions:(()=>void)[]=[];
  const renderer={
    extensions:{has:(name:string)=>parallel&&name==="KHR_parallel_shader_compile"},
    getRenderTarget:()=>target,setRenderTarget:(value:unknown)=>{target=value;},
    compileAsync:(root:Object3D,_camera:unknown,lighting=scene)=>{
      calls.push({root,lighting,target});
      return new Promise<void>(resolve=>completions.push(resolve));
    },
  } as unknown as WebGLRenderer;
  try{
    const ready=prepareDistrict(renderer,scene,contact,actor).then(()=>{done=true;});
    assert.equal(calls.length,2);
    assert.equal(calls[0]!.root,scene);assert.equal(calls[1]!.root,actor);
    assert.equal(calls[1]!.lighting,scene);assert.equal(actor.parent,parent);
    assert.notEqual(calls[0]!.target,previous);assert.equal(calls[0]!.target,calls[1]!.target);
    assert.equal(target,previous);
    completions[0]!();await new Promise<void>(resolve=>setImmediate(resolve));assert.equal(done,false);
    completions[1]!();await ready;assert.equal(done,true);
    parallel=false;await prepareDistrict(renderer,scene,contact,actor);
    assert.equal(calls.length,2);
  }finally{contact.dispose();}
});

test("首帧：地图和城镇请求并行；切档丢弃后不再接管，读取失败不冒充可用",async t=>{
  const location=Object.getOwnPropertyDescriptor(globalThis,"location");
  Object.defineProperty(globalThis,"location",{value:new URL("https://fixture.invalid/"),configurable:true});
  t.after(()=>{if(location)Object.defineProperty(globalThis,"location",location);else Reflect.deleteProperty(globalThis,"location");});
  const calls:string[]=[];
  t.mock.method(globalThis,"fetch",async (url:string)=>{
    calls.push(url);
    return url.endsWith("plan.json")?Response.json({}):new Response(null,{status:404});
  });
  const warm=warmTown();
  assert.deepEqual(calls,["./life3d/plan.json","./life3d/town.glb"]);
  warm.dispose();warm.dispose();
  await assert.rejects(warm.take(),/already consumed/);
  await assert.rejects(warmTown().take(),/town\.glb.*404/);
});
