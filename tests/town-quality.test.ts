import test from "node:test";
import assert from "node:assert/strict";
import {PerspectiveCamera,Scene,RGFormat,ShaderChunk,ShaderLib,Vector3,
 type WebGLProgramParametersWithUniforms,type WebGLRenderer,type WebGLRenderTarget} from "three";
import {ink} from "../src/life3d/walk/surface.ts";
import type {Daylight} from "../src/life3d/walk/daylight.ts";
import {townQuality,pixelRatio,qualityValue,type Quality} from "../src/life3d/quality.ts";
import {FrameQueue,SoftwareStill} from "../src/life3d/frame-queue.ts";
import {WorkLight} from "../src/life3d/walk/pool.ts";
import {Contact,townBuffers} from "../src/life3d/walk/contact.ts";

test("实景材质接入当前 Three 的定向阴影，保留点光、聚光和其他材质的原始着色器",()=>{
  const original=ShaderChunk.lights_fragment_begin;
  const material=ink("architecture",{value:0},{value:new Vector3()},{uniforms:{}} as Daylight);
  const shader={...ShaderLib.lambert!,uniforms:{}} as WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader,{} as WebGLRenderer);
  material.dispose();
  const fragment=shader.fragmentShader;
  assert.match(fragment,/directionalLightShadow\.shadowIntensity \* sunCoverage\( vDirectionalShadowCoord\[ i \] \)/);
  assert.ok(fragment.replace(" * sunCoverage( vDirectionalShadowCoord[ i ] )","").includes(original));
  assert.doesNotMatch(ShaderChunk.lights_fragment_begin,/sunCoverage/);
  assert.match(fragment,/surfaceGrain\(p,124\.6,footprint\)/);
  assert.match(fragment,/surfaceGrain\(p\*blades,1\.,grassPixel\)/);
});

test("青庭町：只保留三档，未选择、旧模式和无效偏好都使用高清",()=>{
  assert.deepEqual(Object.entries(townQuality).map(([id,p])=>[id,p.label,p.shadow,p.reflections]),[
    ["low","流畅",1024,false],["high","高清",2048,true],["ultra","极致",8192,true],
  ]);
  for(const id of ["low","high","ultra"])assert.equal(qualityValue(id),id);
  for(const bad of [undefined,null,"","town","enhanced","constructor","__proto__",["low"]])
    assert.equal(qualityValue(bad),"high");
});

test("青庭町：按实际像素预算缩放，高分屏仍受各档上限约束",()=>{
  for(const [pixelDensity,cssHeight,budget] of [
    [1,720,[518,720,1440]],[1.5,1080,[720,1440,2160]],[2,2160,[720,1440,2160]],
  ] as const){
    const actual=(["low","high","ultra"] as const).map(level=>{
      const ratio=pixelRatio(level,pixelDensity,cssHeight);
      assert.ok(Number.isFinite(ratio)&&ratio>0);
      return Math.floor(cssHeight*ratio);
    });
    assert.deepEqual(actual,budget);
  }
  for(const [width,height] of [[3440,1440],[5120,1440],[3840,1080],[5120,2160]] as const){
    const r=pixelRatio("ultra",1,height,width);
    const pixels=Math.floor(width*r)*Math.floor(height*r);
    assert.ok(pixels<=9437184&&pixels>9400000);
    assert.equal(pixelRatio("high",1,height,width),pixelRatio("high",1,height));
  }
});

test("青庭町：合成画布不重复申请场景附件，直接绘制和探测失败时保留抗锯齿和深度",()=>{
  for(const supported of [true,false,undefined]){
    let released=0;
    const probe={width:300,height:150,getContext:(kind:string,options:WebGLContextAttributes)=>{
      assert.equal(kind,"webgl2");assert.equal(options.powerPreference,"high-performance");
      return supported===undefined?null:{getExtension:(name:string)=>{
        if(name==="EXT_color_buffer_float")return supported?{}:null;
        assert.equal(name,"WEBGL_lose_context");
        return {loseContext(){released++;}};
      }};
    }};
    const canvas={ownerDocument:{createElement:()=>probe}} as unknown as HTMLCanvasElement;
    const {canvas:owner,powerPreference,antialias,depth}=townBuffers(canvas);
    assert.equal(owner,canvas);
    assert.deepEqual({powerPreference,antialias,depth},{
      powerPreference:"high-performance",antialias:!supported,depth:!supported,
    });
    assert.deepEqual([probe.width,probe.height,released],[1,1,supported===undefined?0:1]);
  }
});

test("青庭町：反复切档复用场景，接触阴影与抗锯齿预算实际作用于绘制目标",()=>{
  const pass=new Contact(),root=new Scene(),cam=new PerspectiveCamera();
  const targets:(WebGLRenderTarget|null)[]=[],draws:unknown[]=[];
  const render={
    domElement:{width:921,height:519},
    setRenderTarget:(value:WebGLRenderTarget|null)=>targets.push(value),
    render:(subject:unknown)=>draws.push(subject),
  } as unknown as WebGLRenderer;
  const draw=(level:Quality)=>{
    targets.length=draws.length=0;
    pass.quality(level);
    pass.draw(render,root,cam);
    assert.equal(draws[0],root);
    const [main,mask,out]=targets;
    assert.ok(main&&mask);
    assert.deepEqual([main.width,main.height],[921,519]);
    assert.deepEqual([out,mask.texture.format],[null,RGFormat]);
    return {main,layout:[main.samples,mask.width,mask.height]};
  };
  try{
    const expected={low:[2,461,260],high:[4,691,390],ultra:[4,921,519]};
    const targets=new Set<WebGLRenderTarget>();
    for(const grade of ["high","low","ultra","high","ultra","low"] as const){
      const {main,layout}=draw(grade);
      targets.add(main);
      assert.deepEqual(layout,expected[grade],grade);
    }
    assert.equal(targets.size,1);
  }finally{pass.dispose();}
});

test("渲染排队：GPU 忙时不阻塞输入，不继续堆帧；恢复与退出释放全部同步对象",()=>{
  const created:WebGLSync[]=[],freed:WebGLSync[]=[];
  let busy=true;
  const gl={
    SYNC_GPU_COMMANDS_COMPLETE:1,TIMEOUT_EXPIRED:2,
    fenceSync:()=>{const f={};created.push(f);return f;},flush(){},
    clientWaitSync:(sync:WebGLSync,flags:number,timeout:number)=>{
      assert.equal(flags,0);assert.equal(timeout,0);assert.equal(sync,created[freed.length]);
      return busy?2:3;
    },
    deleteSync:(sync:WebGLSync)=>freed.push(sync),
  } as unknown as WebGL2RenderingContext;
  const q=new FrameQueue(gl);
  for(let i=0;i<3;i++){assert.ok(q.available());q.submitted();}
  for(let cycle=0;cycle<4;cycle++){
    busy=true;
    for(let i=0;i<8;i++){
      assert.equal(q.available(),false);
      q.submitted();
    }
    assert.equal(created.length,cycle+3);
    assert.equal(freed.length,cycle);
    busy=false;assert.ok(q.available());q.submitted();
    assert.equal(freed[cycle],created[cycle]);
  }
  q.clear();q.clear();assert.deepEqual(freed,created);
  assert.ok(q.available());
});

test("软件绘制：只复用已完成的静止画面；真实输入、回到观察和活动帧立即绘制",()=>{
  const still=new SoftwareStill();
  for(const [key,now,force,finish] of [
    ["desk",0,true,500],["desk",2400,false,false],["desk",2500,false,3000],
    ["close",3010,false,3500],["close",3510,true,3900],
    [undefined,3910,false,4200],[undefined,4210,false,true],
    ["desk",4300,false,14300],["desk",22299,false,false],["desk",22300,false,true],
  ] as const){
    const draw=still.needsDraw(key,now,force);
    assert.equal(draw,finish!==false,"scene "+key+" @ "+now);
    if(typeof finish==="number")still.completed(now,finish);
  }
});

test("灯影复用：同一盏灯只复用深度，换灯、重入或切镜立即重绘",()=>{
  const light=new WorkLight([[0,2,0,3,1,0,1],[6,2,0,3,1,0,1]]);
  const scene=new Scene();let draws=0;
  const render={
    shadowMap:{autoUpdate:true},getRenderTarget:()=>null,setRenderTarget(){},
    render(){draws++;},
  } as unknown as WebGLRenderer;
  const move=(x:number,refresh=false)=>light.draw(render,scene,x,0,0,refresh);
  try{
    for(const [x,cut,expected] of [
      [0,false,1],[.3,false,1],[6,false,2],[6,true,3],[30,false,3],[6,false,4],[0,false,5],
    ] as const){
      move(x,cut);
      assert.equal(draws,expected);
      if(x===30)assert.equal(light.where.w,0);
      else assert.equal(light.where.x,x<1?0:6);
      assert.equal(render.shadowMap.autoUpdate,true);
      assert.equal(scene.overrideMaterial,null);
    }
  }finally{light.dispose();}
});
