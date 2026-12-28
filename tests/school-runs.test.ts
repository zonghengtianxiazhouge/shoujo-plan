import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {nearCover} from "../src/life3d/walk/occlusion.ts";
import {addRibbon} from "../src/life3d/walk/static-ribbons.ts";

const block=1152*3;
function geometry(){
 const g=new T.BufferGeometry(),ids=new Uint16Array(block*30+3);
 const vertices=[0,8,-8].flatMap(x=>[x-1,-1,-4,x+1,-1,-4,x,1,-4]);
 for(let i=0;i<ids.length;i++){
  const n=Math.floor(i/block);
  ids[i]=(n===1||n===11||n===30?0:n===18?3:6)+i%3;
 }
 g.setAttribute("position",new T.Float32BufferAttribute(vertices,3));
 g.setAttribute("_surface",new T.Float32BufferAttribute(new Float32Array(9),1));
 return g.setIndex(new T.BufferAttribute(ids,1));
}
function school(g:T.BufferGeometry,x=3){
 const scene=new T.Scene(),cover=nearCover(),m=new T.MeshLambertMaterial({side:T.DoubleSide});
 const wing=new T.Mesh(g,m);
 wing.name="schoolWing";wing.castShadow=true;wing.layers.mask=7;
 wing.position.x=x;wing.updateMatrixWorld(true);wing.matrixAutoUpdate=wing.matrixWorldAutoUpdate=false;
 cover.add(wing);
 const mask=wing.children[0],test=wing.intersectsFrustum;
 assert.ok(mask instanceof T.Mesh);
 assert.ok(addRibbon(scene,wing));
 assert.equal(scene.children.length,1);assert.equal(scene.children[0],wing);
 assert.equal(wing.intersectsFrustum,test);assert.equal(wing.material,m);assert.equal(wing.geometry,g);
 assert.equal(wing.children.length,1);assert.equal(wing.children[0],mask);assert.equal(mask.geometry,g);
 assert.ok(mask.material instanceof T.MeshBasicMaterial);
 assert.equal(mask.castShadow,false);assert.equal(mask.material.colorWrite,false);
 return {scene,wing,mask,coating:mask.material,cover};
}
function view(x:number){
 const camera=new T.OrthographicCamera(-1,1,1,-1,.1,20);
 camera.position.x=x;camera.updateMatrixWorld();
 return camera;
}
const depth=new T.MeshDepthMaterial(),lamp=new T.MeshBasicMaterial({colorWrite:false});
function draw(scene:T.Scene,mesh:T.Mesh,camera:T.Camera,material:T.Material,inside?:()=>void,fail=false){
 const ranges:number[][]=[],g=mesh.geometry,shadow=material===depth,eye=view(11);
 const calls:Pick<T.WebGLRenderer,"renderBufferDirect">={renderBufferDirect(c,s,b,m,o,group){
  assert.equal(c,camera);assert.equal(s,shadow?null:scene);assert.equal(b,g);assert.equal(o,mesh);assert.equal(m,material);
  assert.deepEqual(g.drawRange,{start:0,count:Infinity});
  if(fail)throw Error("extra draw");
  ranges.push([group.start,group.count]);
 }};
 const render=calls as T.WebGLRenderer;
 // Three passes the caster itself and no group for a single-material shadow.
 const caster=mesh as unknown as T.Scene;
 if(shadow)mesh.onBeforeShadow(render,caster,eye,camera,g,material,null!);
 else mesh.onBeforeRender(render,scene,camera,g,material,null!);
 ranges.push([g.drawRange.start,g.drawRange.count]);
 inside?.();
 if(shadow)mesh.onAfterShadow(render,caster,eye,camera,g,material,null!);
 else mesh.onAfterRender(render,scene,camera,g,material,null!);
 return ranges;
}

function full(g:T.BufferGeometry){
  assert.deepEqual(g.drawRange,{start:0,count:Infinity});
  assert.deepEqual(g.groups,[]);
}
const kept=[[block,block],[11*block,block],[30*block,3]];
for(const mode of ["material","lamp","depth","mask"] as const)test(mode+"：同一索引按镜头保留原顺序，末段不足整块也要绘制",()=>{
  const g=geometry(),index=g.index;
  const {scene,wing,mask,cover,coating}=school(g);
  const object=mode==="mask"?mask:wing;
  const material={material:wing.material,lamp,depth,mask:coating}[mode];
  const front=view(3);
  cover.update(front.position);
  assert.ok(mask.visible);
  assert.deepEqual(draw(scene,object,front,material),kept);
  cover.update(new T.Vector3(0,20,0));
  assert.equal(mask.visible,false);
  assert.equal(g.index,index);
  full(g);
});

test("远翼、空隙、多目相机不会复用上个视锥的范围",()=>{
  const g=geometry(),{scene,wing}=school(g);
  for(const [camera,mat,expected] of [
    [view(11),lamp,[[18*block,block]]],[view(7),depth,[[0,0]]],
    [new T.ArrayCamera(),wing.material,[[0,Infinity]]],[view(3),depth,kept],
  ] as const){
    assert.deepEqual(draw(scene,wing,camera,mat),expected);
    full(g);
  }
});

test("同一几何体嵌套借用，额外绘制失败后的下一次渲染仍有效",()=>{
  const g=geometry(),first=school(g),second=school(g,20);
  function nested(){
    const before={...g.drawRange};
    assert.deepEqual(before,{start:block,count:block});
    assert.deepEqual(draw(second.scene,second.mask,view(28),second.coating),[[18*block,block]]);
    assert.deepEqual(g.drawRange,before);
  }
  assert.deepEqual(draw(first.scene,first.wing,view(3),first.wing.material,nested),kept);
  assert.throws(()=>draw(second.scene,second.wing,view(20),depth,undefined,true),/extra draw/);
  full(g);
  assert.deepEqual(draw(first.scene,first.wing,view(3),depth),kept);
  g.setDrawRange(9,12);
  assert.deepEqual(draw(first.scene,first.wing,view(3),depth),[[9,12]]);
  assert.deepEqual(g.drawRange,{start:9,count:12});
});
