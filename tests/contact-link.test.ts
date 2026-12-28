import assert from "node:assert/strict";
import test from "node:test";
import {Mesh,OrthographicCamera,PerspectiveCamera,Scene,ShaderMaterial,type WebGLRenderer,type WebGLRenderTarget} from "three";
import {Contact} from "../src/life3d/walk/contact.ts";

function pipeline() {
 const contact=new Contact(),root=new Scene(),previous={} as WebGLRenderTarget;
 let target:WebGLRenderTarget|null=previous,failAt=0,released=0;
 const linked:{mesh:Mesh;target:WebGLRenderTarget|null}[]=[];
 const rendered:{mesh:Mesh;target:WebGLRenderTarget|null}[]=[];
 const order:string[]=[];
 const renderer={
   domElement:{width:2560,height:1440},
   getContext:()=>({flush(){order.push("submit");}}),
   getRenderTarget:()=>target,
   setRenderTarget:(next:WebGLRenderTarget|null)=>{target=next;},
   compile(mesh:Mesh,camera:OrthographicCamera) {
     assert.ok(camera.isOrthographicCamera&&mesh.material instanceof ShaderMaterial);
     assert.equal(mesh.geometry.getAttribute("position").count,0);
     linked.push({mesh,target});
     if (linked.length===1)mesh.geometry.addEventListener("dispose",()=>released++);
     if (linked.length===failAt) throw Error("link failed");
   },
   render(object:Scene|Mesh) {
     order.push(object===root?"scene":target?"contact":"colour");
     if (object instanceof Mesh) rendered.push({mesh:object,target});
   }
 } as unknown as WebGLRenderer;
 const link=(fail=0)=>{
   failAt=fail;
   linked.length=0;
   contact.link(renderer);
 };
 return {contact,renderer,previous,root,order,linked,rendered,link,releases:()=>released};
}

for(const split of [false,true])test("预链接空布局与正式目标、材质一致，绘制拆分："+split,t=>{
 const p=pipeline();
 t.after(()=>p.contact.dispose());
 p.link();
 assert.equal(p.renderer.getRenderTarget(),p.previous);
 assert.deepEqual(p.order,[]);
 assert.equal(p.linked.length,2);
 assert.ok(p.linked[0]!.target&&p.linked[0]!.target!==p.previous);
 assert.equal(p.linked[1]!.target,null);
 assert.equal(p.releases(),1);
 p.contact.quality("high");
 p.contact.splitSubmission=split;
 p.contact.draw(p.renderer,p.root,new PerspectiveCamera());
 assert.deepEqual(p.order,split?["scene","submit","contact","colour"]:["scene","contact","colour"]);
 const slots=(mesh:Mesh)=>Object.entries(mesh.geometry.attributes).map(([k,a])=>[k,a.itemSize,a.array.constructor]);
 assert.equal(p.rendered.length,2);
 for(const [i,{mesh,target}] of p.rendered.entries()) {
   const compiled=p.linked[i]!;
   assert.equal(mesh.material,compiled.mesh.material);
   assert.equal(target,compiled.target);
   assert.deepEqual(slots(mesh),slots(compiled.mesh));
 }
});

for (const phase of [1,2])test("预链接第 "+phase+" 步失败后释放布局并可在原目标重试",t=>{
 const p=pipeline();
 t.after(()=>p.contact.dispose());
 assert.throws(()=>p.link(phase),/link failed/);
 assert.equal(p.releases(),1);
 assert.equal(p.renderer.getRenderTarget(),p.previous);
 p.link();
 assert.equal(p.releases(),2);
 assert.equal(p.renderer.getRenderTarget(),p.previous);
 assert.throws(()=>p.contact.prepare(p.renderer,()=>{throw Error("interrupted");}),/interrupted/);
 assert.equal(p.renderer.getRenderTarget(),p.previous);
});
