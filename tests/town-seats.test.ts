import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {BufferGeometry,Float32BufferAttribute,MeshLambertMaterial,Scene,SkinnedMesh} from "three";
import {bell,classmates} from "../src/life3d/walk/classmates.ts";
import {TownPath,type Plan,type Point} from "../src/life3d/walk/path.ts";

test("背景座位骨骼纹理在多视角和暂停时复用，动作或位置改变及时重传",()=>{
  const plan:Plan=JSON.parse(readFileSync(new URL("../assets/life3d/plan.json",import.meta.url),"utf8"));
  const scene=new Scene(),shapes=new Map<string,BufferGeometry>();
  for(const kind of ["pupil","packed","diner","hall","tray"])for(let i=0;i<8;i++){
    const g=new BufferGeometry();
    g.setAttribute("position",new Float32BufferAttribute([0,0,0,0,.7,.1,0,.7,.2,0,.4,.27],3));
    g.setAttribute("_surface",new Float32BufferAttribute([40,41,42,43],1));
    shapes.set(kind+i,g);
  }
  const school=classmates(scene,new TownPath(plan),shapes,new MeshLambertMaterial(),(_x,_z,y)=>y);
  const point=plan.sites.classroom!.slice(0,3) as Point;
  const draw=(t:number,hour:number)=>{
    school.update(point,t,0,1,hour,false,bell(1,hour,false),[],true);
    scene.updateMatrixWorld();
  };
  draw(0,9);
  const pupil=scene.children.find(m=>m.visible&&m.name.startsWith("pupil"));
  assert.ok(pupil instanceof SkinnedMesh);
  const skin=pupil.skeleton;
  skin.computeBoneTexture();
  assert.ok(skin.boneMatrices);
  const upload=()=>{skin.update();return skin.boneTexture!.version;};
  const version=upload(),before=skin.boneMatrices.slice();
  assert.equal(upload(),version);
  draw(0,9);assert.equal(upload(),version);
  draw(.6,9);assert.equal(upload(),version+1);
  assert.notDeepEqual(skin.boneMatrices,before);
  scene.position.x+=1;draw(.6,9);assert.equal(upload(),version+2);
  draw(.6,20);assert.equal(pupil.visible,false);
  draw(0,9);assert.equal(pupil.visible,true);
  assert.equal(upload(),version+3);
  skin.dispose();
});
