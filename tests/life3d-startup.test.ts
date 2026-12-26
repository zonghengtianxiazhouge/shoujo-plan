import test from "node:test";
import assert from "node:assert/strict";
import {BatchedMesh,DirectionalLight,Group,HemisphereLight,InstancedMesh,Mesh,Scene,SkinnedMesh,type Object3D,type WebGLRenderer} from "three";
import type {Plan} from "../src/life3d/walk/path.ts";
import {prepareDistrict,townPass,linkTownCoats} from "../src/life3d/walk/district.ts";
import {Contact} from "../src/life3d/walk/contact.ts";
import {townLayout,warmTown} from "../src/life3d/walk/observe.ts";

test("首帧：城镇与角色共用镇上灯光和线性目标，两个程序同时发出且都要就绪",async()=>{
  const scene=new Scene(),actor=new Group(),parent=new Group(),contact=new Contact();
  parent.add(actor);
  const previous={},calls:{root:Object3D;lighting?:Scene;target:unknown}[]=[];
  let target:unknown=previous,done=false,parallel=true;
  const completions:(()=>void)[]=[];
  const ink=new SkinnedMesh(),pen=new Mesh(),sun=new DirectionalLight();
  ink.name="prop_ink";pen.name="prop_pen";ink.visible=pen.visible=false;
  actor.add(ink,pen,new Mesh());scene.add(sun,new HemisphereLight());sun.shadow.needsUpdate=true;
  let draws=0;
  const renderer={
    extensions:{has:(name:string)=>parallel&&name==="KHR_parallel_shader_compile"},
    render:(sheet:Scene)=>{
      draws++;
      assert.equal(target,calls[0]!.target);assert.notEqual(sheet,scene);
      assert.equal(sheet.children.length,4);
      for(const prop of [ink,pen]){
        const sample=sheet.getObjectByName(prop.name);
        assert.ok(sample instanceof Mesh&&sample.visible&&!sample.frustumCulled);
        assert.equal(sample.geometry,prop.geometry);assert.equal(sample.material,prop.material);
        assert.equal(prop.visible,false);assert.equal(prop.parent,actor);
      }
      const light=sheet.children.find(c=>c instanceof DirectionalLight)!;
      assert.notEqual(light,sun);assert.equal(light.shadow.needsUpdate,false);assert.equal(light.shadow.autoUpdate,false);
      assert.equal(sun.shadow.needsUpdate,true);assert.equal(sun.parent,scene);
    },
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
    assert.equal(draws,0);
    completions[1]!();await ready;assert.equal(done,true);
    assert.equal(draws,1);assert.equal(target,previous);
    parallel=false;await prepareDistrict(renderer,scene,contact,actor);
    assert.equal(calls.length,2);assert.equal(draws,1);
  }finally{contact.dispose();}
});

test("首帧：地图和城镇请求并行；销毁后不再接管，读取失败不冒充可用",async t=>{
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

test("标题只预链接一次；未进入即取消不再创建光照，进入才读模型，失败释放一次",async t=>{
  const location=Object.getOwnPropertyDescriptor(globalThis,"location");
  Object.defineProperty(globalThis,"location",{value:new URL("https://fixture.invalid/"),configurable:true});
  t.after(()=>{if(location)Object.defineProperty(globalThis,"location",location);else Reflect.deleteProperty(globalThis,"location");});
  const calls:string[]=[];
  t.mock.method(globalThis,"fetch",async(url:string)=>{
    calls.push(url);
    return url.endsWith("plan.json")?Response.json({lamps:[],items:[]}):new Response(null,{status:404});
  });
  let links=0,disposed=0;
  const renderer={
    extensions:{has:()=>false},
    compile:(variants:Group)=>{
      links++;
      for(const m of variants.children)if(m instanceof Mesh)m.material.addEventListener("dispose",()=>{disposed++;});
    },
  } as unknown as WebGLRenderer;
  const cancelled=townLayout(renderer);cancelled.dispose();
  await cancelled.ready;assert.equal(links,0);
  const early=townLayout(renderer);await early.ready;
  assert.equal(links,1);assert.equal(disposed,0);
  assert.deepEqual(calls,["./life3d/plan.json","./life3d/plan.json"]);
  const warm=warmTown(renderer,early);
  assert.deepEqual(calls.slice(2),["./life3d/town.glb"]);
  await assert.rejects(warm.take(),/town\.glb.*404/);
  early.dispose();warm.dispose();assert.equal(links,1);assert.equal(disposed,8);
});

test("首帧：提前链接只描述顶点布局，不提交临时画面，释放前保留材质",()=>{
  const previous={},layouts:string[]=[];
  let target:unknown=previous,disposed=0;
  const renderer={
    extensions:{has:()=>true},
    getRenderTarget:()=>target,setRenderTarget:(value:unknown)=>{target=value;},
    compile:(variants:Group,_camera:unknown,lighting:Scene)=>{
      assert.equal(lighting,pass.scene);
      assert.notEqual(target,previous);
      for(const m of variants.children){
        assert.ok(m instanceof Mesh);
        assert.equal(m.geometry.attributes.position.count,0);
        assert.equal(m.geometry.attributes.color.itemSize,4);
        assert.equal(m.geometry.attributes.normal.itemSize,3);
        const kind=m instanceof BatchedMesh?"batches":m instanceof InstancedMesh?"instances":
          m instanceof SkinnedMesh?"skin":m.geometry.morphAttributes.position?.length===2?"bedding":"plain";
        layouts.push(kind+":"+m.material.customProgramCacheKey());
        m.material.addEventListener("dispose",()=>{disposed++;});
      }
    },
  } as unknown as WebGLRenderer;
  const pass=townPass(renderer,{lamps:[],items:[]} as unknown as Plan);
  const initial=pass.scene.children.slice();
  const clear=linkTownCoats(renderer,pass);
  assert.deepEqual(layouts,["batches:architecture","batches:canopy","instances:architecture","bedding:architecture",
    "plain:architecture","skin:walkby","plain:motor","plain:commuters"]);
  assert.equal(target,previous);assert.equal(disposed,0);
  assert.deepEqual(pass.scene.children,initial);
  clear();assert.equal(disposed,8);pass.dispose();
});
