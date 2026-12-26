import assert from "node:assert/strict";
import test from "node:test";
import {Mesh,OrthographicCamera,PerspectiveCamera,Scene,ShaderMaterial,type WebGLRenderer,type WebGLRenderTarget} from "three";
import {Contact} from "../src/life3d/walk/contact.ts";

test("预链接与正式后处理使用相同材质、目标和顶点格式，不先画一帧",()=>{
 const contact=new Contact(),root=new Scene();
 const previous={} as WebGLRenderTarget;
 let target:WebGLRenderTarget|null=previous;
 const linked:{mesh:Mesh;target:typeof target|null}[]=[];
 let draws=0;
 const order:string[]=[];
 const renderer={
  domElement:{width:2560,height:1440},
  getContext:()=>({flush(){order.push("submit");}}),
  getRenderTarget:()=>target,
  setRenderTarget:(next:WebGLRenderTarget|null)=>{target=next;},
  compile(mesh:Mesh,camera:OrthographicCamera){
   assert.ok(camera.isOrthographicCamera&&mesh.material instanceof ShaderMaterial);
   assert.equal(mesh.geometry.getAttribute("position").count,0);
   linked.push({mesh,target});
  },
  render(object:Scene|Mesh){
   order.push(object===root?"scene":target?"contact":"colour");
   if(object===root)return;
   assert.ok(object instanceof Mesh);
   const early=linked[draws++]!;
   assert.equal(object.material,early.mesh.material);
   assert.equal(target,early.target);
   const slots=(mesh:Mesh)=>Object.entries(mesh.geometry.attributes).map(([k,a])=>[k,a.itemSize,a.array.constructor]);
   assert.deepEqual(slots(object),slots(early.mesh));
  },
 } as unknown as WebGLRenderer;
 try{
  contact.link(renderer);
  assert.equal(target,previous);
  assert.equal(draws,0);
  assert.equal(linked.length,2);
  assert.ok(linked[0]!.target&&linked[0]!.target!==previous);
  assert.equal(linked[1]!.target,null);
  contact.quality("high");
  contact.splitSubmission=true;
  contact.draw(renderer,root,new PerspectiveCamera());
  assert.equal(draws,2);
  assert.deepEqual(order,["scene","submit","contact","colour"]);
 }finally{contact.dispose();}
});

test("预链接失败时还原调用者的目标，释放空顶点布局",()=>{
 for(const failAt of [1,2]){
  const contact=new Contact(),previous={};
  let calls=0,released=0,target:unknown=previous;
  const renderer={
   getRenderTarget:()=>target,setRenderTarget:(next:unknown)=>{target=next;},
   compile(mesh:Mesh){
    if(++calls!==failAt)return;
    mesh.geometry.addEventListener("dispose",()=>{released++;});
    throw Error("link failed");
   },
  } as unknown as WebGLRenderer;
  try{
   assert.throws(()=>contact.link(renderer),/link failed/);
   assert.equal(target,previous);assert.equal(released,1);
  }finally{contact.dispose();}
 }
});
