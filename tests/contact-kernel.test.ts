import assert from "node:assert/strict";
import test from "node:test";
import {HalfFloatType,NearestFilter,PerspectiveCamera,Scene,ShaderMaterial,type Mesh,type WebGLRenderer} from "three";
import {Contact} from "../src/life3d/walk/contact.ts";

test("接触遮蔽和景深共用镜头深度，切焦保留 18、5×5 和 23 点采样",()=>{
  const pass=new Contact(),scene=new Scene(),camera=new PerspectiveCamera(41,16/9,.018,740);
  const stages:ShaderMaterial[]=[];
  const render={
    domElement:{width:2560,height:1440},setRenderTarget(){},
    render(object:Scene|Mesh){
      if("material" in object&&object.material instanceof ShaderMaterial)stages.push(object.material);
    },
  } as unknown as WebGLRenderer;
  try{
    pass.quality("high");
    pass.draw(render,scene,camera,2.83);
    const [ao,blend]=stages;
    assert.ok(ao&&blend);
    assert.equal(ao.uniforms.z!.value,blend.uniforms.z!.value);
    assert.equal(ao.uniforms.z!.value.minFilter,NearestFilter);
    assert.equal(ao.uniforms.z!.value.magFilter,NearestFilter);
    assert.deepEqual(ao.uniforms.clip!.value.toArray(),[camera.near,camera.far]);
    assert.deepEqual(blend.uniforms.maskDelta!.value.toArray(),[1/1920,1/1080]);
    assert.equal(blend.uniforms.mask!.value.type,HalfFloatType);
    assert.equal(blend.uniforms.focus!.value,2.83);
    const compact=(stage:ShaderMaterial)=>stage.fragmentShader.replace(/\s+/g,"");
    assert.match(compact(ao),/for\(inti=0;i<18;i\+\+\)/);
    assert.match(compact(blend),/for\(inti=-2;i<=2;i\+\+\)for\(intj=-2;j<=2;j\+\+\)/);
    assert.match(compact(blend),/for\(intj=0;j<23;j\+\+\)/);
    pass.draw(render,scene,camera);
    assert.equal(stages[3]!.uniforms.focus!.value,0);
  }finally{pass.dispose();}
});
