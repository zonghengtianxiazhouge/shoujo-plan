import test,{type TestContext} from "node:test";
import assert from "node:assert/strict";
import {BatchedMesh,DirectionalLight,Group,HemisphereLight,InstancedMesh,Mesh,MeshBasicMaterial,MeshDepthMaterial,Scene,SkinnedMesh,type Object3D,type WebGLRenderer} from "three";
import type {Plan} from "../src/life3d/walk/path.ts";
import {prepareDistrict,townPass,linkTownCoats} from "../src/life3d/walk/district.ts";
import {Contact} from "../src/life3d/walk/contact.ts";
import {townLayout,warmTown} from "../src/life3d/walk/observe.ts";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {prepareOpening,scheduleOpening,startScene,takeOpening} from "../src/life3d/opening-surface.ts";
import {enterWalk} from "../src/life3d/walk/world.ts";
import {linkPropLayouts} from "../src/life3d/walk/opening-programs.ts";
import type {LifeStage} from "../src/life3d/stage.ts";

for(const first of [0,1])test("首帧屏障："+(first?"人物":"城镇")+"先就绪仍须等另一程序，共用灯光与线性目标",async()=>{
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
    completions[first]!();await new Promise<void>(resolve=>setImmediate(resolve));assert.equal(done,false);
    assert.equal(draws,0);
    completions[1-first]!();await ready;assert.equal(done,true);
    assert.equal(draws,1);assert.equal(target,previous);
    parallel=false;await prepareDistrict(renderer,scene,contact,actor);
    assert.equal(calls.length,2);assert.equal(draws,1);
  }finally{contact.dispose();}
});

function locationAt(t:TestContext,source="shoujo://game/"){
  const before=Object.getOwnPropertyDescriptor(globalThis,"location");
  Object.defineProperty(globalThis,"location",{value:new URL(source),configurable:true});
  t.after(()=>{
    if(before)Object.defineProperty(globalThis,"location",before);
    else Reflect.deleteProperty(globalThis,"location");
  });
}

for(const early of [false,true])test("地图 404 与取消：提前链接="+early,async t=>{
  locationAt(t,"https://fixture.invalid/");
  const requests:string[]=[];
  t.mock.method(globalThis,"fetch",async(url:string)=>{
    requests.push(url);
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
  const layout=()=>townLayout(renderer);
  const skip=early?layout():warmTown();
  skip.dispose();skip.dispose();
  const plan="./life3d/plan.json",model="./life3d/town.glb";
  if("ready" in skip){
    await skip.ready;
    assert.deepEqual(requests,[plan]);
    assert.equal(links,0);
  }else{
    assert.deepEqual(requests,[plan,model]);
    await assert.rejects(skip.take(),/already consumed/);
  }
  requests.length=0;
  const linked=early?layout():undefined;
  if(linked){
    await linked.ready;
    assert.deepEqual(requests,[plan]);
    assert.deepEqual([links,disposed],[1,0]);
  }
  const warm=linked?warmTown(renderer,linked):warmTown();
  assert.deepEqual(requests,[plan,model]);
  await assert.rejects(warm.take(),/town\.glb.*404/);
  linked?.dispose();warm.dispose();
  assert.deepEqual([links,disposed],early?[1,11]:[0,0]);
});

test("首帧：提前链接只描述顶点布局，不提交临时画面，释放前保留材质",()=>{
  const previous={},variantsSeen:[string,string,string][]=[];
  let target:unknown=previous,disposed=0,surveys=0,shadows=0;
  const renderer={
    extensions:{has:()=>true},
    getRenderTarget:()=>target,setRenderTarget:(value:unknown)=>{target=value;},
    compile:(variants:Group|Mesh,_camera:unknown,lighting:Scene)=>{
      assert.notEqual(target,previous);
      if(variants instanceof Mesh){
        assert.equal(variants.geometry.getAttribute("position").count,0);
        if(variants.material instanceof MeshDepthMaterial){
          assert.notEqual(lighting,pass.scene);assert.equal(lighting.fog,null);
          assert.equal(lighting.children.length,2);
          shadows++;
        }else{
          assert.equal(lighting,pass.scene);
          const {roof,low,work}=pass.day.overrides;
          assert.deepEqual(variants.material,variants.geometry.morphAttributes.position?[roof,low,work]:[roof,low]);surveys++;
        }
        return;
      }
      assert.equal(lighting,pass.scene);
      for(const m of variants.children){
        assert.ok(m instanceof Mesh);
        assert.equal(m.geometry.attributes.position.count,0);
        assert.equal(m.geometry.attributes.color.itemSize,4);
        assert.equal(m.geometry.attributes.normal.itemSize,3);
        const kind=m instanceof BatchedMesh?"batches":m instanceof InstancedMesh?"instances":
          m instanceof SkinnedMesh?"skin":m.geometry.morphAttributes.position?.length===2?"bedding":"plain";
        const key=m.material.customProgramCacheKey()+(m.material.defines?.FULL_COVER?":opaque":"");
        const coat=Object.keys(m.material.defines??{}).filter(k=>k.startsWith("COAT_")).join();
        variantsSeen.push([kind,key,coat]);
        m.material.addEventListener("dispose",()=>{disposed++;});
      }
    },
  } as unknown as WebGLRenderer;
  const pass=townPass(renderer,{lamps:[],items:[]} as unknown as Plan);
  const initial=pass.scene.children.slice();
  const clear=linkTownCoats(renderer,pass);
  const town="COAT_TOWN",land="COAT_LAND",car="COAT_VEHICLE";
  assert.deepEqual(variantsSeen,[
    ["batches","architecture",town],["batches","canopy",""],["instances","architecture",town],
    ["bedding","architecture",town],["plain","architecture",town],["skin","walkby",""],
    ["skin","walkby:opaque",""],["plain","motor",car],["plain","commuters",car],
    ["batches","architecture",land],["plain","architecture",land],
  ]);
  assert.deepEqual([surveys,shadows,disposed],[4,5,0]);
  assert.equal(target,previous);
  assert.deepEqual(pass.scene.children,initial);
  clear();assert.equal(disposed,variantsSeen.length);
  pass.dispose();
});

test("道具预链接：三种地图组合共享照明但不能挂入当前场景",()=>{
  const scene=new Scene(),resident=new Group();
  scene.add(resident);
  const events:string[]=[];
  const release=linkPropLayouts({
    getContext:()=>({flush(){events.push("flush");}}),
    compile(group:Group,_camera:unknown,lighting:Scene){
      assert.equal(lighting,scene);
      for(const sample of group.children){
        assert.ok(sample instanceof Mesh);
        assert.equal(sample.geometry.getAttribute("position").count,0);
        const channels=[sample.material.map,sample.material.emissiveMap].filter(Boolean).length;
        events.push("link:"+channels);
        sample.material.addEventListener("dispose",()=>events.push("release"));
      }
    },
  } as unknown as WebGLRenderer,scene);
  assert.deepEqual(events,["link:0","link:1","link:2","flush"]);
  assert.deepEqual(scene.children,[resident]);
  release();assert.deepEqual(events.slice(4),["release","release","release"]);
});

for(const pending of [0,2])test("真实人物布局只读已链接的程序，未就绪的编号："+pending,async()=>{
  const actor=new Group(),skin=new SkinnedMesh(),facade=new MeshBasicMaterial();
  skin.castShadow=true;skin.layers.enable(2);actor.add(skin);
  const original=skin.material,ready:number[]=[];
  let target:unknown=null,shadows=0,lamps=0,disposed=0;
  const renderer={
    extensions:{has:()=>true},getRenderTarget:()=>target,setRenderTarget:(value:unknown)=>{target=value;},
    getContext:()=>({getExtension:()=>({COMPLETION_STATUS_KHR:1}),getProgramParameter:(id:number)=>id!==pending}),
    info:{programs:[1,2,3].map(id=>({program:id,getUniforms(){ready.push(id);}}))},
    compile:(group:Group,_camera:unknown,scene:Scene)=>{
      const sample=group.children[0]!;
      assert.ok(sample instanceof SkinnedMesh);assert.notEqual(sample,skin);assert.equal(sample.geometry,skin.geometry);
      if(scene===pass.scene){
        assert.equal(sample.material,pass.day.overrides.work);lamps++;
        const batch=group.children[1];assert.ok(batch instanceof BatchedMesh);assert.equal(batch.material,facade);
      }else{
        assert.ok(sample.material instanceof MeshDepthMaterial);shadows++;
        sample.material.addEventListener("dispose",()=>{disposed++;});
      }
    },
    compileAsync:async()=>{},
  } as unknown as WebGLRenderer;
  const pass=townPass(renderer,{lamps:[],items:[]} as unknown as Plan);
  await prepareDistrict(renderer,pass.scene,pass.contact,actor,{day:pass.day,facade});
  assert.equal(skin.parent,actor);assert.equal(skin.material,original);assert.equal(target,null);
  assert.deepEqual(ready,[1,2,3].filter(id=>id!==pending));
  assert.deepEqual([lamps,shadows],[1,1]);
  assert.equal(disposed,0);pass.dispose();assert.equal(disposed,1);
});

// A separate surface for every ownership path. Count requests by asset so a
// second scene load cannot hide behind an otherwise correct total.
function openingFixture(t:TestContext,{software=false,refusePlan=false,lost=false}={}){
  locationAt(t);
  const calls=new Map<string,number>(),shutdown:string[]=[];
  const renderer={
    domElement:new EventTarget(),extensions:{has:()=>false},compile:()=>{},
    dispose(){shutdown.push("dispose");},forceContextLoss(){shutdown.push("loss");},
  } as unknown as WebGLRenderer;
  const surface={renderer,gl:{isContextLost:()=>lost} as WebGL2RenderingContext,parallel:!software,software};
  t.mock.method(globalThis,"fetch",async (url:string)=>{
    const file=url.split("/").at(-1)!,attempt=(calls.get(file)??0)+1;
    calls.set(file,attempt);
    switch(file){
      case "plan.json":return refusePlan&&attempt===1?new Response(null,{status:503}):Response.json({lamps:[],items:[]});
      case "places.json":return Response.json({version:1,places:{}});
      case "motions.json":return Response.json({version:2,clips:{}});
      case "town.glb":case "mio.glb":return new Response("glTF");
      default:throw Error("unexpected opening read: "+file);
    }
  });
  t.mock.method(GLTFLoader.prototype,"parseAsync",async()=>({scene:new Group(),animations:[]}));
  const title=prepareOpening(surface);
  function reads(models:boolean,plans=software?0:1){
    const expected:Record<string,number>=plans?{"plan.json":plans}:{};
    if(models)for(const file of ["town.glb","mio.glb","places.json","motions.json"])expected[file]=1;
    assert.deepEqual(Object.fromEntries(calls),expected);
  }
  return {title,surface,reads,shutdown};
}

for(const story of [true,false])for(const refusePlan of [true,false])
test("标题移交："+(story?"序幕后":"立即")+"进入；首次地图"+(refusePlan?"拒绝，仅重读地图":"就绪，复用全部资产"),async t=>{
  const {title,surface,reads,shutdown}=openingFixture(t,{refusePlan});
  assert.equal(title.loading,false);
  reads(false);
  if(story){
    for(let page=0;page<5;page++){
      title.preload();
      assert.ok(title.loading);
      reads(true);
    }
  }
  const input=startScene(title.canvas,title);
  assert.equal(input.surface,surface);
  assert.throws(()=>startScene(title.canvas,title),/already consumed/);
  title.dispose();
  const [[{clips},model],town]=await Promise.all([input.actor,input.warm.take()]);
  try{
    assert.ok(model.scene instanceof Group);
    assert.deepEqual(clips,{});
    reads(true,refusePlan?2:1);
    assert.deepEqual(shutdown,[]);
  }finally{town.clear?.();town.pass?.dispose();}
});

for(const [software,lost] of [[true,false],[false,false],[false,true]] as const)
test("未移交前退出：软件绘制="+software+"，上下文已丢失="+lost,t=>{
  const {title,reads,shutdown}=openingFixture(t,{software,lost});
  title.preload();reads(!software);
  title.dispose();title.dispose();
  title.preload();
  assert.throws(()=>title.take(),/already consumed/);
  reads(!software);
  assert.deepEqual(shutdown,lost?["dispose"]:["dispose","loss"]);
});

for(const claim of [true,false])test("首个空闲切片前"+(claim?"进入：独占已有装配任务":"取消：不得再开始装配"),async t=>{
  const {title,surface,reads,shutdown}=openingFixture(t);
  const idle=Object.getOwnPropertyDescriptor(globalThis,"requestIdleCallback");
  Object.defineProperty(globalThis,"requestIdleCallback",{value:()=>assert.fail("unexpected idle wait"),configurable:true});
  t.after(()=>{if(idle)Object.defineProperty(globalThis,"requestIdleCallback",idle);else Reflect.deleteProperty(globalThis,"requestIdleCallback");});
  const lifecycle:string[]=[];
  const stage={dispose:()=>lifecycle.push("dispose")} as unknown as LifeStage;
  title.preload(async(input,next)=>{
    lifecycle.push("begin");
    assert.equal(input.surface,surface);
    await input.actor;await next();
    const town=await input.warm.take();
    town.clear?.();town.pass?.dispose();
    lifecycle.push("complete");
    return stage;
  });
  title.preload(async()=>assert.fail("second builder"));
  assert.throws(()=>title.take(),/reserved/);
  if(claim)assert.equal(await title.takeStage(),stage);
  title.dispose();
  assert.throws(()=>title.takeStage(),/consumed/);
  await new Promise<void>(resolve=>setImmediate(resolve));
  reads(true);
  assert.deepEqual(lifecycle,claim?["begin","complete"]:[]);
  assert.deepEqual(shutdown,claim?[]:["dispose","loss"]);
});

test("标题探索：等人物或等城镇时退出，撤掉两份读取，晚到的布置不编译也不重试",async t=>{
  locationAt(t);
  let links=0,disposed=0,plans=0,fast=false,finish!:(value:Response)=>void;
  const reads:AbortSignal[]=[];
  const renderer={
    domElement:new EventTarget(),extensions:{has:()=>false},compile:()=>{links++;},
    dispose(){disposed++;},forceContextLoss(){},
  } as unknown as WebGLRenderer;
  t.mock.method(GLTFLoader.prototype,"parseAsync",async()=>({scene:new Group(),animations:[]}));
  t.mock.method(globalThis,"fetch",async(url:string,init?:RequestInit)=>{
    if(url.endsWith("plan.json")){plans++;return new Promise<Response>(resolve=>{finish=resolve;});}
    if(url.endsWith("places.json"))return Response.json({version:1,places:{}});
    if(url.endsWith("motions.json"))return Response.json({version:2,clips:{}});
    const signal=init!.signal!;reads.push(signal);
    if(fast&&url.endsWith("mio.glb"))return new Response("glTF");
    return new Promise<Response>((_,reject)=>signal.addEventListener("abort",()=>reject(signal.reason),{once:true}));
  });
  for(const [ready,fail] of [[false,false],[true,true],[false,true],[true,false]] as const){
    fast=ready;
    const from=reads.length;
    const scope=new AbortController();
    const opening=prepareOpening({renderer,gl:{} as WebGL2RenderingContext,parallel:true,software:false});
    const attempt=enterWalk(opening.canvas,scope.signal,opening);
    await new Promise<void>(resolve=>setImmediate(resolve));
    scope.abort();
    finish(fail?new Response(null,{status:503}):Response.json({lamps:[],items:[]}));
    await assert.rejects(attempt,{name:"AbortError"});
    assert.equal(reads.length-from,2);
    assert.ok(reads.slice(from).every(s=>s.aborted));
  }
  await new Promise<void>(resolve=>setImmediate(resolve));
  assert.equal(plans,4);assert.equal(links,0);assert.equal(disposed,4);
  assert.equal(reads.length,8);
});

test("标题：立即进入或离开时撤销等待中的空闲任务，不在正式画布后再建上下文",t=>{
  const page=new EventTarget();
  let paint!:()=>void,idle!:()=>void,attempts=0;
  const globals={
    window:Object.assign(page,{
      setTimeout(fn:()=>void){paint=fn;},
      requestAnimationFrame(fn:()=>void){paint=fn;},
      requestIdleCallback(fn:()=>void){idle=fn;},
    }),
    document:{hidden:false,querySelector:(key:string)=>key==="#town-start:enabled"?{}:null,createElement(){attempts++;throw Error("no WebGL");}},
  };
  for(const [key,value] of Object.entries(globals)){
    const old=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(()=>{if(old)Object.defineProperty(globalThis,key,old);else Reflect.deleteProperty(globalThis,key);});
  }
  for(const action of ["claim","leave","idle"]){
    scheduleOpening(action==="leave"?"prologue":"title");
    paint();
    if(action==="claim")assert.equal(takeOpening(),undefined);
    if(action==="leave")page.dispatchEvent(new Event("pagehide"));
    idle();
    assert.equal(attempts,Number(action==="idle"),action);
    assert.equal(takeOpening(),undefined);
  }
});
