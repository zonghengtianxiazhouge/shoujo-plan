import test from "node:test";
import assert from "node:assert/strict";
import {PerspectiveCamera,Scene,RGFormat,type WebGLRenderer,type WebGLRenderTarget} from "three";
import {townQuality,pixelRatio,qualityValue,type Quality} from "../src/life3d/quality.ts";
import {FrameQueue,SoftwareStill} from "../src/life3d/frame-queue.ts";
import {WorkLight} from "../src/life3d/walk/pool.ts";
import {Contact,townBuffers} from "../src/life3d/walk/contact.ts";

test("青庭町：只保留三档，未选择、旧模式和无效偏好都使用高清",()=>{
  assert.deepEqual(Object.values(townQuality).map(p=>p.label),["流畅","高清","极致"]);
  for(const id of ["low","high","ultra"])assert.equal(qualityValue(id),id);
  for(const bad of [undefined,null,"","town","enhanced","constructor","__proto__",["low"]])
    assert.equal(qualityValue(bad),"high");
});

test("青庭町：按实际像素预算缩放，高分屏仍受各档上限约束",()=>{
  const heights=(dpr:number,h:number)=> (["low","high","ultra"] as const)
    .map(grade=>Math.floor(pixelRatio(grade,dpr,h)*h));
  assert.deepEqual(heights(1,720),[518,720,900]);
  assert.deepEqual(heights(1.5,1080),[720,1440,1620]);
  assert.deepEqual(heights(2,2160),[720,1440,2160]);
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
    const params=townBuffers(canvas);
    assert.equal(params.canvas,canvas);
    assert.equal(params.powerPreference,"high-performance");
    assert.equal(params.antialias,!supported);
    assert.equal(params.depth,!supported);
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
  const draw=(level:Quality,samples:number,w:number,h:number)=>{
    targets.length=draws.length=0;
    pass.quality(level);
    pass.draw(render,root,cam);
    assert.equal(draws[0],root);
    const [main,mask,out]=targets;
    assert.ok(main&&mask);
    assert.deepEqual([main.width,main.height,main.samples],[921,519,samples]);
    assert.deepEqual([mask.width,mask.height,mask.texture.format],[w,h,RGFormat]);
    assert.equal(out,null);
    return main;
  };
  try{
    const main=draw("high",4,691,390);
    assert.equal(draw("low",2,461,260),main);
    assert.equal(draw("ultra",4,921,519),main);
    assert.equal(draw("high",4,691,390),main);
  }finally{pass.dispose();}
});

test("渲染排队：GPU 忙时不阻塞输入，不继续堆帧；恢复与退出释放全部同步对象",()=>{
  const created:WebGLSync[]=[],freed:WebGLSync[]=[];
  let busy=true;
  const gl={
    SYNC_GPU_COMMANDS_COMPLETE:1,TIMEOUT_EXPIRED:2,
    fenceSync:()=>{const f={};created.push(f);return f;},flush(){},
    clientWaitSync:(sync:WebGLSync,flags:number,timeout:number)=>{
      assert.equal(flags,0);assert.equal(timeout,0);assert.equal(sync,created[0]);
      return busy?2:3;
    },
    deleteSync:(sync:WebGLSync)=>freed.push(sync),
  } as unknown as WebGL2RenderingContext;
  const q=new FrameQueue(gl);
  for(let i=0;i<3;i++){assert.ok(q.available());q.submitted();}
  assert.equal(q.available(),false);assert.equal(freed.length,0);
  busy=false;assert.ok(q.available());q.submitted();
  assert.equal(created.length,4);assert.equal(freed[0],created[0]);
  q.clear();q.clear();assert.deepEqual(freed,created);
});

test("软件绘制：只复用已完成的静止画面；真实输入、回到观察和活动帧立即绘制",()=>{
  const still=new SoftwareStill();
  assert.ok(still.needsDraw("desk",0,true));
  still.completed(0,500);
  assert.equal(still.needsDraw("desk",2400,false),false);
  assert.ok(still.needsDraw("desk",2500,false));
  still.completed(2500,3000);
  assert.ok(still.needsDraw("close",3010,false));
  still.completed(3010,3500);
  assert.ok(still.needsDraw("close",3510,true));
  still.completed(3510,3900);
  assert.ok(still.needsDraw(undefined,3910,false));
  still.completed(3910,4200);
  assert.ok(still.needsDraw(undefined,4210,false));
  assert.ok(still.needsDraw("desk",4300,false));
  still.completed(4300,14300);
  assert.equal(still.needsDraw("desk",22299,false),false);
  assert.ok(still.needsDraw("desk",22300,false));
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
    move(0);move(.3);assert.equal(draws,1);
    move(6);assert.equal(draws,2);assert.equal(light.where.x,6);
    move(6,true);assert.equal(draws,3);
    move(30);assert.equal(light.where.w,0);assert.equal(draws,3);
    move(6);assert.equal(draws,4);
    assert.equal(render.shadowMap.autoUpdate,true);assert.equal(scene.overrideMaterial,null);
  }finally{light.dispose();}
});
