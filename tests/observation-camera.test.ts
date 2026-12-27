import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Vector3 } from "three";
import { CameraBarriers } from "../src/life3d/camera-barriers.ts";
import { ObservationCamera } from "../src/life3d/observation-camera.ts";
import { CastTripod, frameCast } from "../src/life3d/cast-shot.ts";
import type { Locations } from "../src/life3d/catalog.ts";

function bench(){
  const rig=new ObservationCamera(),base=new PerspectiveCamera(38,16/9,.02,210);
  const target=new Vector3(0,1,0);
  base.position.set(0,1.3,3);base.lookAt(target);
  const render=(place="room",priv=false,cut=false,reduced=false,dt=.05)=>{
    rig.update(base,base.position.distanceTo(target),place,place==="room",0,priv,dt,cut,reduced);
    return rig.camera.position.clone();
  };
  return {rig,base,target,render};
}
test("authored framing and damping follow the actor; all official locations have independent defaults",()=>{
  const {rig,base,target,render}=bench();render();
  assert.equal(rig.moving,false);
  assert.equal(rig.mode,"auto");assert.equal(rig.camera.aspect,16/9);
  base.position.x=target.x=2;base.lookAt(target);
  assert.ok(render().x>0 && rig.camera.position.x<2);
  assert.equal(rig.moving,true);
  for(let i=0;i<130;i++)render();
  assert.equal(rig.moving,false);
  assert.ok(Math.abs(rig.camera.position.x-2)<1e-5);
  base.aspect=9/16;render();assert.equal(rig.camera.aspect,9/16);
  const catalog=JSON.parse(readFileSync("assets/life3d/places.json","utf8")).places as Locations;
  const places=Object.values(catalog);
  assert.ok(places.length>=19);
  assert.ok(places.every(p=>p.anchors.default && Object.values(p.anchors).every(a=>a.fov>10 && a.fov<110 && a.target.join()!==a.camera.join())));
  assert.ok(new Set(places.map(p=>JSON.stringify(p.anchors.default!.camera))).size>=15);
});
test("暂停切镜的刷新只持续到相机收敛，减弱动态与私密切断不追拍",()=>{
  const {rig,base,render}=bench();render();
  base.fov=25;
  render("room",false,false,false,1/60);
  assert.equal(rig.moving,true);
  for(let i=0;i<60;i++)render("room",false,false,false,1/60);
  assert.equal(rig.moving,false);
  base.fov=56;render("room",false,false,true);assert.equal(rig.moving,false);
  base.fov=40;render("room",true);assert.equal(rig.moving,false);
});
test("free pan/orbit/dolly work while paused, are bounded, and do not drag the view with the actor",()=>{
  const {rig,base,target,render}=bench();render();rig.setMode("free");
  rig.orbit(.22,-.05);const rotated=render();assert.ok(rotated.distanceTo(base.position)>.1);
  rig.pan(.12,.1);const panned=render();assert.ok(panned.distanceTo(rotated)>.1);
  rig.dolly(.82);const zoomed=render();assert.ok(zoomed.distanceTo(panned)>.1);
  base.position.x=target.x=1;base.lookAt(target);assert.deepEqual(render().toArray(),zoomed.toArray());
  for(let i=0;i<12;i++){rig.pan(99,-8);rig.dolly(100);rig.orbit(99,99);render();}
  assert.ok(rig.camera.position.length()<7 && rig.camera.position.y>=.32);
  const prior=rig.camera.position.clone();rig.orbit(NaN,999);rig.dolly(NaN);rig.pan(-Infinity,0);
  assert.deepEqual(render().toArray(),prior.toArray());
});
test("fixed preserves a manually chosen world-space view, including framing, across fixture cuts",()=>{
  const {rig,base,target,render}=bench();render();rig.setMode("free");rig.orbit(.44,-.2);rig.dolly(.72);render();
  rig.setMode("fixed");const eye=render(),rotation=rig.camera.quaternion.toArray(),fov=rig.camera.fov;
  base.position.x=target.x=-2;base.lookAt(target);base.fov=49;
  for(let i=0;i<20;i++){rig.pan(.2,-.2);rig.orbit(.2,.3);rig.dolly(2);render("room",false,i===8);}
  assert.deepEqual(rig.camera.position,eye);assert.deepEqual(rig.camera.quaternion.toArray(),rotation);assert.equal(rig.camera.fov,fov);
  assert.deepEqual(render("field"),base.position);
  assert.equal(rig.camera.fov,49);
});
test("L2 uses presentation time, does not discard fixed camera, and never overrides a privacy frame",()=>{
  const {rig,base,target,render}=bench();render();rig.setMode("free");rig.orbit(.3,0);render();rig.setMode("fixed");
  const pinned=render(),fov=rig.camera.fov;rig.setStoryFocus(true);
  assert.equal(rig.setStoryFocus(true),false);
  for(let i=0;i<60;i++)render();
  assert.ok(rig.camera.fov<fov-4 && rig.camera.position.distanceTo(pinned)>.2);
  rig.setStoryFocus(false);for(let i=0;i<70;i++)render();
  assert.ok(rig.camera.position.distanceTo(pinned)<1e-7);assert.equal(rig.camera.fov,fov);
  rig.setStoryFocus(true);base.position.set(1.8,1.25,1.2);target.set(1,1,0);base.lookAt(target);
  assert.deepEqual(render("room",true),base.position);assert.equal(rig.storyFocus,false);
  rig.setMode("free");rig.setStoryFocus(true);rig.orbit(2,1);rig.dolly(.4);rig.pan(.7,.8);
  assert.equal(rig.mode,"fixed");assert.deepEqual(render("room",true),base.position);
  assert.equal(rig.camera.fov,base.fov);
  base.position.set(8,2,-8);base.lookAt(target);assert.deepEqual(render("classroom",false,true),base.position);
  assert.equal(rig.storyFocus,false);
});
test("同框镜头稳住呼吸，但换姿势越过余量时，从边界连续跟拍",()=>{
  const tripod=new CastTripod(),lens=new PerspectiveCamera(51,16/9,.02,210);
  const group=[-.9,-.3,.3,.9].map(x=>{
    const root=new Group(),head=new Group();
    root.position.x=x;head.name="head";head.position.y=1.15;root.add(head);
    return root;
  });
  const pose=(stable=true)=>{
    const d=frameCast(lens,group,true,Infinity,stable?tripod:undefined);
    return [d,...lens.position.toArray(),...lens.quaternion.toArray()];
  };
  const first=pose();
  assert.deepEqual(first,pose(false));
  const head=group[0]!.children[0]!;
  head.position.y+=.003;
  assert.notDeepEqual(pose(false),first);
  assert.deepEqual(pose(),first);
  const actual=head.position.y;
  head.position.y=1.155001;
  const tracking=pose();
  assert.notDeepEqual(tracking,first);
  assert.ok(Math.max(...tracking.map((x,i)=>Math.abs(x-first[i]!)))<.00001);
  head.position.y=1.57;
  const upright=pose();
  assert.ok(Math.abs(upright[2]!-first[2]!)>.02);
  assert.ok(Math.abs(upright[2]!-pose(false)[2]!)<.005);
  head.position.y=actual;
  group[0]!.position.x+=.02;
  assert.deepEqual(pose(),pose(false));
  assert.equal(head.position.y,actual);
  head.position.y+=.002;
  assert.notDeepEqual(pose(),pose(false));
  group[1]=group[1]!.clone();
  assert.deepEqual(pose(),pose(false));
  head.position.y-=.002;
  tripod.reset();assert.deepEqual(pose(),pose(false));
  assert.equal(frameCast(lens,group.slice(0,1),false,Infinity,tripod),0);
});

test("manual indoor motion cannot cross a registered wall in either direction",()=>{
  const m=new Mesh(new BoxGeometry(.2,3,3),new MeshBasicMaterial());m.name="Stucco";
  const scene=new Group();scene.add(m);scene.updateMatrixWorld(true);
  const barriers=new CameraBarriers();barriers.bind(scene,true);
  const a=new Vector3(-1,1,0),b=new Vector3(1,1,0);
  assert.equal(barriers.canTravel(a,b),false);assert.equal(barriers.canTravel(b,a),false);
  assert.equal(barriers.canTravel(a,new Vector3(-1,1,1)),true);
  barriers.bind(scene,false);assert.equal(barriers.canTravel(a,b),true);
});
