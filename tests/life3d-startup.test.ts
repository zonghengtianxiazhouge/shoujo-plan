import test from "node:test";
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
  early.dispose();warm.dispose();assert.equal(links,1);assert.equal(disposed,11);
});

test("首帧：提前链接只描述顶点布局，不提交临时画面，释放前保留材质",()=>{
  const previous={},layouts:string[]=[],programs:string[]=[];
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
        layouts.push(kind+":"+m.material.customProgramCacheKey()+(m.material.defines?.FULL_COVER?":opaque":""));
        for(const k of Object.keys(m.material.defines??{}))if(k.startsWith("COAT_"))programs.push(kind+":"+k);
        m.material.addEventListener("dispose",()=>{disposed++;});
      }
    },
  } as unknown as WebGLRenderer;
  const pass=townPass(renderer,{lamps:[],items:[]} as unknown as Plan);
  const initial=pass.scene.children.slice();
  const clear=linkTownCoats(renderer,pass);
  assert.deepEqual(layouts,["batches:architecture","batches:canopy","instances:architecture","bedding:architecture",
    "plain:architecture","skin:walkby","skin:walkby:opaque","plain:motor","plain:commuters",
    "batches:architecture","plain:architecture"]);
  assert.deepEqual(programs,["batches:COAT_TOWN","instances:COAT_TOWN","bedding:COAT_TOWN","plain:COAT_TOWN",
    "plain:COAT_VEHICLE","plain:COAT_VEHICLE","batches:COAT_LAND","plain:COAT_LAND"]);
  assert.equal(target,previous);assert.equal(disposed,0);
  assert.equal(surveys,4);assert.equal(shadows,5);
  assert.deepEqual(pass.scene.children,initial);
  clear();assert.equal(disposed,layouts.length);pass.dispose();
});

test("动画道具在分离的场景上只链接空布局，首次使用前保留程序",()=>{
  const scene=new Scene(),kinds:number[]=[];
  let freed=0,sent=0;
  const release=linkPropLayouts({
    getContext:()=>({flush(){sent++;}}),
    compile(group:Group,_camera:unknown,lighting:Scene){
      assert.equal(lighting,scene);
      for(const child of group.children){
        assert.ok(child instanceof Mesh);
        assert.equal(child.geometry.getAttribute("position").count,0);
        kinds.push(Number(!!child.material.map)+Number(!!child.material.emissiveMap));
        child.material.addEventListener("dispose",()=>{freed++;});
      }
    },
  } as unknown as WebGLRenderer,scene);
  assert.deepEqual(kinds,[0,1,2]);assert.equal(scene.children.length,0);
  assert.equal(freed,0);assert.equal(sent,1);
  release();assert.equal(freed,3);
});

test("首帧：角色灯光使用真实布局，不改父节点或材质；只读取已完成链接的程序",async()=>{
  const actor=new Group(),skin=new SkinnedMesh(),facade=new MeshBasicMaterial();
  skin.castShadow=true;skin.layers.enable(2);actor.add(skin);
  const original=skin.material,ready:number[]=[];
  let target:unknown=null,shadows=0,lamps=0,disposed=0;
  const renderer={
    extensions:{has:()=>true},getRenderTarget:()=>target,setRenderTarget:(value:unknown)=>{target=value;},
    getContext:()=>({getExtension:()=>({COMPLETION_STATUS_KHR:1}),getProgramParameter:(id:number)=>id!==2}),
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
  assert.deepEqual(ready,[1,3]);assert.equal(lamps,1);assert.equal(shadows,1);
  assert.equal(disposed,0);pass.dispose();assert.equal(disposed,1);
});

test("标题与五屏：验证前不读模型；提前加载和立即进入都只移交一次，晚到的地图错误只重试地图",async t=>{
  const location=Object.getOwnPropertyDescriptor(globalThis,"location");
  Object.defineProperty(globalThis,"location",{value:new URL("shoujo://game/"),configurable:true});
  t.after(()=>{if(location)Object.defineProperty(globalThis,"location",location);else Reflect.deleteProperty(globalThis,"location");});
  const calls:string[]=[];
  let plans=0,disposed=0,closed=0;
  const renderer={
    domElement:new EventTarget(),extensions:{has:()=>false},compile:()=>{},
    dispose(){disposed++;},forceContextLoss(){closed++;},
  } as unknown as WebGLRenderer;
  const surface={renderer,gl:{isContextLost:()=>false} as WebGL2RenderingContext,parallel:true,software:false};
  t.mock.method(globalThis,"fetch",async (url:string)=>{
    const file=url.split("/").at(-1)!;calls.push(file);
    if(file==="plan.json")return ++plans===1?new Response(null,{status:503}):Response.json({lamps:[],items:[]});
    if(file==="places.json")return Response.json({version:1,places:{}});
    if(file==="motions.json")return Response.json({version:2,clips:{}});
    assert.ok(file==="mio.glb"||file==="town.glb");
    return new Response("glTF");
  });
  t.mock.method(GLTFLoader.prototype,"parseAsync",async()=>({scene:new Group(),animations:[]}));
  for(const story of [false,true]){
    calls.length=0;
    const title=prepareOpening(surface);
    assert.deepEqual(calls,["plan.json"]);
    if(story){title.preload();title.preload();assert.ok(calls.includes("town.glb"));}
    const game=startScene(title.canvas,title);
    assert.equal(game.surface,surface);
    assert.throws(()=>startScene(title.canvas,title),/already consumed/);
    title.dispose();
    const [[{clips},model],town]=await Promise.all([game.actor,game.warm.take()]);
    assert.deepEqual(clips,{});assert.ok(model.scene instanceof Group);
    assert.deepEqual(calls.filter(c=>c!=="plan.json").sort(),["mio.glb","motions.json","places.json","town.glb"]);
    assert.equal(calls.filter(c=>c==="plan.json").length,story?1:2);
    assert.equal(disposed,0);assert.equal(closed,0);
    town.clear?.();town.pass?.dispose();
  }
  const cancelled=prepareOpening(surface);
  cancelled.preload();cancelled.dispose();cancelled.dispose();
  assert.throws(()=>cancelled.take(),/already consumed/);
  assert.equal(disposed,1);assert.equal(closed,1);
  calls.length=0;
  const software=prepareOpening({...surface,software:true,parallel:false});
  software.preload();software.dispose();
  assert.deepEqual(calls,[]);

  // A fast page turn must consume the original work, even before its
  // first idle slice. A different consumer must not take the raw scene.
  const idle=Object.getOwnPropertyDescriptor(globalThis,"requestIdleCallback");
  Object.defineProperty(globalThis,"requestIdleCallback",{value:()=>assert.fail("unexpected idle wait"),configurable:true});
  t.after(()=>{if(idle)Object.defineProperty(globalThis,"requestIdleCallback",idle);else Reflect.deleteProperty(globalThis,"requestIdleCallback");});
  const story=prepareOpening(surface);
  let builds=0;
  const stage={dispose:()=>assert.fail("already claimed")} as unknown as LifeStage;
  story.preload(async(input,next)=>{
    builds++;
    assert.equal(input.surface,surface);
    await input.actor;await next();
    const town=await input.warm.take();
    town.clear?.();town.pass?.dispose();
    return stage;
  });
  story.preload(async()=>assert.fail("second builder"));
  assert.throws(()=>story.take(),/reserved/);
  assert.equal(await story.takeStage(),stage);
  assert.throws(()=>story.takeStage(),/consumed/);
  story.dispose();
  assert.equal(builds,1);
  assert.deepEqual(calls.slice().sort(),["mio.glb","motions.json","places.json","plan.json","town.glb"]);
  const abandoned=prepareOpening(surface);
  abandoned.preload(async()=>assert.fail("cancelled before the first slice"));
  abandoned.dispose();
  assert.throws(()=>abandoned.takeStage(),/consumed/);
  assert.equal(disposed,3);assert.equal(closed,3);
});

test("标题探索：等人物或等城镇时退出，撤掉两份读取，晚到的布置不编译也不重试",async t=>{
  const location=Object.getOwnPropertyDescriptor(globalThis,"location");
  Object.defineProperty(globalThis,"location",{value:new URL("shoujo://game/"),configurable:true});
  t.after(()=>{if(location)Object.defineProperty(globalThis,"location",location);else Reflect.deleteProperty(globalThis,"location");});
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
  for(fast of [false,true]){
    const scope=new AbortController();
    const opening=prepareOpening({renderer,gl:{} as WebGL2RenderingContext,parallel:true,software:false});
    const attempt=enterWalk(opening.canvas,scope.signal,opening);
    await new Promise<void>(resolve=>setImmediate(resolve));
    scope.abort();
    finish(fast?new Response(null,{status:503}):Response.json({lamps:[],items:[]}));
    await assert.rejects(attempt,{name:"AbortError"});
  }
  await new Promise<void>(resolve=>setImmediate(resolve));
  assert.equal(plans,2);assert.equal(links,0);assert.equal(disposed,2);
  assert.equal(reads.length,4);assert.ok(reads.every(s=>s.aborted));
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
  scheduleOpening("title");paint();
  assert.equal(takeOpening(),undefined);
  idle();assert.equal(attempts,0);
  scheduleOpening("prologue");paint();
  page.dispatchEvent(new Event("pagehide"));
  idle();assert.equal(attempts,0);
  scheduleOpening("title");paint();idle();
  assert.equal(attempts,1);assert.equal(takeOpening(),undefined);
});
