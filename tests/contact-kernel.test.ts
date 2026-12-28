import assert from "node:assert/strict";
import test from "node:test";
import {HalfFloatType,NearestFilter,PerspectiveCamera,Scene,ShaderMaterial,type Mesh,type WebGLRenderer} from "three";
import {Contact} from "../src/life3d/walk/contact.ts";

function observe() {
  const stages:ShaderMaterial[]=[];
  const domElement={width:2560,height:1440};
  const render={domElement,setRenderTarget(){},render(object:Scene|Mesh){
    if ("material" in object && object.material instanceof ShaderMaterial) stages.push(object.material);
  }} as unknown as WebGLRenderer;
  const pass=new Contact(),scene=new Scene(),camera=new PerspectiveCamera(41,16/9,.018,740);
  function frame(quality:"low"|"high"|"ultra",focus?:number) {
    stages.length=0;
    pass.quality(quality);
    pass.draw(render,scene,camera,focus);
    assert.equal(stages.length,2);
    return {ao:stages[0]!,blend:stages[1]!};
  }
  return {frame,camera,domElement,dispose:()=>pass.dispose()};
}

test("分辨率、质量与焦距切换时，遮蔽和景深共用最近采样的深度，不沿用上一帧参数",t=>{
  const {frame,camera,domElement,dispose}=observe();
  t.after(dispose);
  for(const [level,w,h,focus,mw,mh] of [
    ["high",2560,1440,2.83,1920,1080],["low",1281,721,undefined,641,361],["ultra",1920,1080,1.5,1920,1080]
  ] as const) {
    Object.assign(domElement,{width:w,height:h});
    camera.near+=.001;
    const {ao,blend}=frame(level,focus);
    const depth=ao.uniforms.z!.value;
    assert.equal(depth,blend.uniforms.z!.value);
    assert.deepEqual([depth.minFilter,depth.magFilter],[NearestFilter,NearestFilter]);
    assert.deepEqual(ao.uniforms.clip!.value.toArray(),[camera.near,camera.far]);
    assert.deepEqual(blend.uniforms.delta!.value.toArray(),[1/w,1/h]);
    assert.deepEqual(blend.uniforms.maskDelta!.value.toArray(),[1/mw,1/mh]);
    assert.equal(blend.uniforms.mask!.value.type,HalfFloatType);
    assert.equal(blend.uniforms.focus!.value,focus??0);
  }
});

test("实际送给渲染器的内核保留 18、5×5 和 23 点采样",t=>{
  const {frame,dispose}=observe();
  t.after(dispose);
  const {ao,blend}=frame("high",2.83);
  const compact=(stage:ShaderMaterial)=>stage.fragmentShader.replace(/\s+/g,"");
  assert.match(compact(ao),/for\(inti=0;i<18;i\+\+\)/);
  assert.match(compact(blend),/for\(inti=-2;i<=2;i\+\+\)for\(intj=-2;j<=2;j\+\+\)/);
  assert.match(compact(blend),/for\(intj=0;j<23;j\+\+\)/);
});
