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

test("the school, its near mask and each override keep the indexed order and final short run",()=>{
 const g=geometry(),index=g.index,{scene,wing,mask,coating,cover}=school(g),camera=view(3);
 const kept=[[block,block],[11*block,block],[30*block,3]];
 cover.update(camera.position);assert.ok(mask.visible);
 assert.deepEqual(draw(scene,mask,camera,coating),kept);
 cover.update(new T.Vector3(0,20,0));assert.ok(!mask.visible);
 for(const m of [wing.material,lamp,depth])assert.deepEqual(draw(scene,wing,camera,m),kept);
 assert.deepEqual(draw(scene,wing,view(11),lamp),[[18*block,block]]);
 assert.deepEqual(draw(scene,wing,view(7),depth),[[0,0]]);
 assert.deepEqual(draw(scene,wing,new T.ArrayCamera(),wing.material),[[0,Infinity]]);
 assert.equal(g.index,index);assert.equal(g.groups.length,0);assert.deepEqual(g.drawRange,{start:0,count:Infinity});
});

test("a borrowed school restores a nested range and an extra draw failure leaves the full shell available",()=>{
 const g=geometry(),a=school(g),b=school(g,20);
 const outer=draw(a.scene,a.wing,view(3),a.wing.material,()=>{
  assert.deepEqual(draw(b.scene,b.mask,view(28),b.coating),[[18*block,block]]);
  assert.deepEqual(g.drawRange,{start:block,count:block});
 });
 assert.deepEqual(outer,[[block,block],[11*block,block],[30*block,3]]);
 assert.throws(()=>draw(b.scene,b.wing,view(20),depth,undefined,true),/extra draw/);
 assert.deepEqual(g.drawRange,{start:0,count:Infinity});
 g.setDrawRange(9,12);
 assert.deepEqual(draw(a.scene,a.wing,view(3),depth),[[9,12]]);
 assert.deepEqual(g.drawRange,{start:9,count:12});
});
