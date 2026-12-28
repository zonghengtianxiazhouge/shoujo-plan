import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Object3D, PerspectiveCamera, Vector3 } from "three";
import { travelCheck } from "../src/life3d/walk/travel-check.ts";
import { ObservationCamera } from "../src/life3d/observation-camera.ts";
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
import type {Clip} from "../src/life3d/catalog.ts";
import {Lens} from "../src/life3d/camera.ts";
import {survey} from "../src/life3d/walk/survey.ts";
import {frameCast,inFrame} from "../src/life3d/cast-shot.ts";

const places=JSON.parse(readFileSync("assets/life3d/places.json","utf8")).places as Locations;
const plan=JSON.parse(readFileSync("assets/life3d/plan.json","utf8"));

test("现场座位和真实 16:9 近景：只有澪入镜；切成同场后才能看到莉奈",()=>{
  const desks=survey(plan,places).classroom!.seating!,desk=desks.lead!;
  function seated(id:string){
    const root=new Object3D(),head=new Object3D(),seat=desks[id]!;
    head.name="head";head.position.y=1.09;root.add(head);
    root.position.fromArray(seat.position);root.rotation.y=seat.yaw;
    return {root,head};
  }
  const actor=seated("lead"),partner=seated("rina"),lens=new Lens(),rig=new ObservationCamera();
  lens.camera.aspect=16/9;
  lens.set(desk,actor as Parameters<Lens["set"]>[1],"lesson",{posture:"sit"} as Clip,.016,true,"close");
  const camera=(distance:number)=>rig.update(lens.camera,distance,"classroom",true,desk.position[1],false,.016,true,false);
  const seen=()=>[actor.root,partner.root].map(root=>inFrame(rig.camera,root));
  camera(lens.distance);
  assert.deepEqual(seen(),[true,false]);
  camera(frameCast(lens.camera,[actor.root,partner.root],true));
  assert.deepEqual(seen(),[true,true]);
  partner.root.visible=false;
  assert.deepEqual(seen(),[true,false]);
  assert.equal(inFrame(rig.camera,undefined),false);
});

test("每个实景都有可用默认机位；自动跟随切换横竖屏，逐帧收敛后休眠",()=>{
  const defaults=new Set<string>();
  for(const site of Object.values(places)){
    defaults.add(JSON.stringify(site.anchors.default!.camera));
    for(const anchor of Object.values(site.anchors)){
      assert.ok(anchor.fov>10&&anchor.fov<110);
      assert.notDeepEqual(anchor.target,anchor.camera);
    }
  }
  assert.ok(Object.keys(places).length>=19&&defaults.size>=15);
  const {rig,base,target,render}=bench();
  render();
  assert.deepEqual([rig.mode,rig.camera.aspect,rig.moving],["auto",16/9,false]);
  base.position.x=target.x=2;base.lookAt(target);base.fov=25;
  const first=render();
  assert.ok(rig.moving&&first.x>0&&first.x<2);
  for(let i=0;i<130;i++)render();
  assert.equal(rig.moving,false);
  assert.ok(rig.camera.position.distanceTo(base.position)<1e-5);
  base.aspect=9/16;base.fov=56;render("room",false,false,true);
  assert.deepEqual([rig.camera.aspect,rig.moving,rig.camera.fov],[9/16,false,56]);
});

test("自由观察的三种操作各自有效，不随演员漂移或接受非有限输入",()=>{
  const {base,target,rig,render}=bench();
  let last=render();rig.setMode("free");
  for(const action of [()=>rig.orbit(.22,-.05),()=>rig.pan(.12,.1),()=>rig.dolly(.82)]){
    action();const next=render();assert.ok(next.distanceTo(last)>.1);last=next;
  }
  base.position.x=target.x=1;base.lookAt(target);assert.deepEqual(render(),last);
  for(let i=0;i<12;i++){
    rig.pan(99,-8);rig.dolly(100);rig.orbit(99,99);
    const eye=render();assert.ok(eye.length()<7&&eye.y>=.32);
  }
  const pinned=render();
  rig.pan(-Infinity,0);rig.dolly(NaN);rig.orbit(NaN,999);assert.deepEqual(render(),pinned);
});

test("固定机位可暂让给剧情；隐私门和换地点强制归还镜头",()=>{
  const {base,target,rig,render}=bench();
  render();rig.setMode("free");rig.orbit(.3,0);rig.dolly(.72);render();rig.setMode("fixed");
  const pin=render(),rotation=rig.camera.quaternion.clone(),fov=rig.camera.fov;
  base.position.x=target.x=-2;base.lookAt(target);base.fov=49;
  rig.pan(.2,-.2);rig.orbit(.2,.3);rig.dolly(2);
  assert.deepEqual(render("room",false,true),pin);assert.ok(rig.camera.quaternion.equals(rotation));
  assert.equal(rig.camera.fov,fov);base.fov=fov;
  rig.setStoryFocus(true);assert.equal(rig.setStoryFocus(true),false);
  for(let i=0;i<60;i++)render();
  assert.ok(rig.camera.fov<fov-4&&rig.camera.position.distanceTo(pin)>.2);
  rig.setStoryFocus(false);for(let i=0;i<70;i++)render();
  assert.ok(rig.camera.position.distanceTo(pin)<1e-7);assert.equal(rig.camera.fov,fov);
  rig.setStoryFocus(true);
  assert.deepEqual(render("room",true),base.position);
  rig.setMode("free");rig.setStoryFocus(true);rig.orbit(2,1);rig.pan(.7,.8);rig.dolly(.4);
  assert.deepEqual(render("room",true),base.position);
  assert.deepEqual([rig.mode,rig.storyFocus,rig.moving,rig.camera.fov],["fixed",false,false,base.fov]);
  base.position.set(8,2,-8);base.lookAt(target);
  assert.deepEqual(render("field",false,true),base.position);
});

test("碰撞只拦被墙隔开的视线移动，两侧一致",()=>{
  const a=new Vector3(-1,1,0),b=new Vector3(1,1,0),c=new Vector3(-1,1,1);
  for(const blocked of [true,false]){
    const passes=travelCheck((x,y,z,r)=>blocked&&Math.abs(x)<.1+r&&y<3&&Math.abs(z)<1.5);
    assert.deepEqual([passes(a,b),passes(b,a),passes(a,c)],[!blocked,!blocked,true]);
  }
});
