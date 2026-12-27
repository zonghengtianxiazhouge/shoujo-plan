import {test} from "node:test";
import assert from "node:assert/strict";
import {Group,Mesh,MeshBasicMaterial,BoxGeometry,Texture} from "three";
import {release,retained} from "../src/life3d/assets.ts";
import * as T from "three";
import {bankDepth} from "../src/life3d/walk/canal.ts";
import {townPass} from "../src/life3d/walk/district.ts";
import type {Plan} from "../src/life3d/walk/path.ts";
import {addRibbon} from "../src/life3d/walk/static-ribbons.ts";
import {clearOfLens,opaqueCrowd} from "../src/life3d/walk/opaque-crowd.ts";
import {idleBuild} from "../src/life3d/idle-build.ts";

test("an exploration visit releases its own props without touching the actor buffers or textures",()=>{
  const map=new Texture(),geometry=new BoxGeometry(),original=new MeshBasicMaterial({map});
  const observer=new Mesh(geometry,original),kept=retained(observer);
  const visit=new Group(),paint=new MeshBasicMaterial({map}),prop=new BoxGeometry();
  visit.add(new Mesh(geometry,paint),new Mesh(prop,original));
  const events:string[]=[];
  geometry.addEventListener("dispose",()=>events.push("body"));
  map.addEventListener("dispose",()=>events.push("portrait"));
  original.addEventListener("dispose",()=>events.push("observer"));
  prop.addEventListener("dispose",()=>events.push("prop"));
  paint.addEventListener("dispose",()=>events.push("paint"));
  release(visit,kept);
  assert.deepEqual(events,["prop","paint"]);
});

test("an idle visit pauses, promotes an in-flight build, and never disposes a transferred visit",async t=>{
 t.mock.timers.enable({apis:["setTimeout"]});
 const callbacks=new Map<number,IdleRequestCallback>();
 let id=0,step=0,released=0;
 const before=Object.getOwnPropertyDescriptors(globalThis);
 Object.assign(globalThis,{
  requestIdleCallback:(callback:IdleRequestCallback)=>{callbacks.set(++id,callback);return id;},
  cancelIdleCallback:(n:number)=>callbacks.delete(n),
 });
 t.after(()=>{
  for(const name of ["requestIdleCallback","cancelIdleCallback"]){
   if(before[name])Object.defineProperty(globalThis,name,before[name]);
   else Reflect.deleteProperty(globalThis,name);
  }
 });
 const result={dispose(){released++;}};
 const make=()=>idleBuild(async next=>{step++;await next();step++;return result;});
 const early=make();
 assert.equal(await early.take(),result);
 early.dispose();
 const warm=make();
 t.mock.timers.tick(200);
 let budget=5;
 const flush=()=>{
  const cb=callbacks.get(id)!;callbacks.delete(id);
  cb({didTimeout:false,timeRemaining:()=>budget});
 };
 flush();budget=0;
 await new Promise<void>(done=>setImmediate(done));
 assert.equal(step,3);
 warm.enable(false);
 assert.equal(callbacks.size,0);
 warm.enable(true);
 assert.equal(callbacks.size,1);
 assert.equal(await warm.take(),result);
 assert.equal(step,4);
 assert.equal(callbacks.size,0);
 assert.throws(()=>warm.take(),/closed/);
 warm.dispose();assert.equal(released,0);
 const abort=make();abort.dispose();
 t.mock.timers.tick(200);assert.equal(callbacks.size,0);
 const parked=make();t.mock.timers.tick(200);budget=20;flush();
 await new Promise<void>(done=>setImmediate(done));
 assert.equal(step,6);
 parked.dispose();parked.dispose();
 assert.equal(released,1);
});

test("shoreline grid keeps exact distances across cells, crossings and repeated endpoints",()=>{
 const lines:Plan["banks"]=[[[-24,-16],[-16,8],[8,-8],[20,0]],[[12,10],[12,10],[-10,-12]],[[-7,0]]];
 const at=bankDepth(lines);
 for(let i=-55;i<=55;i++)for(let j=-34;j<=31;j++){
  const x=i/2,z=j/2;
  let r=2.84**2;
  for(const line of lines)for(let k=1;k<line.length;k++){
   const [u,v]=line[k-1]!,[X,Z]=line[k]!;
   const a=X-u,b=Z-v,t=Math.max(0,Math.min(1,((x-u)*a+(z-v)*b)/(a*a+b*b||1)));
   r=Math.min(r,(x-u-a*t)**2+(z-v-b*t)**2);
  }
  assert.equal(at(x,z),Math.sqrt(r));
 }
 assert.equal(bankDepth([])(-10,5),2.84);
});

test("local survey is reused, but placement, index edits and position edits are per visit",()=>{
 const g=new T.BufferGeometry();
 const p=new T.Float32BufferAttribute([0,0,0,0,1,0,0,0,1, 100,0,0,100,1,0,100,0,1],3);
 g.setAttribute("position",p);g.setIndex(Array.from({length:12000},(_,i)=>i%3));
 const index=g.index!,read=index.getX.bind(index);
 let scans=0;
 index.getX=i=>{scans++;return read(i);};
 const view=new T.Frustum().setFromProjectionMatrix(new T.Matrix4());
 function visible(x:number){
  const m=new T.Mesh(g),scene=new T.Scene();
  m.name="hillValley2";m.position.x=x;m.updateMatrixWorld();
  assert.ok(addRibbon(scene,m));
  return scene.children.some(o=>(o as T.Mesh).intersectsFrustum!(view));
 }
 assert.ok(visible(0));const first=scans;
 assert.equal(visible(-100),false);assert.equal(scans,first);
 for(let i=0;i<12000;i++)index.setX(i,i%3+3);
 index.needsUpdate=true;
 assert.ok(visible(-100));
 for(let i=3;i<6;i++)p.setX(i,0);
 p.needsUpdate=true;
 assert.ok(visible(0));assert.equal(visible(-100),false);
});

test("the observer lends scratch buffers, not the active lamp override or light probes",()=>{
 const render={extensions:{has:()=>true}} as unknown as T.WebGLRenderer;
 const plan={lamps:[],items:[]} as unknown as Plan;
 const host=townPass(render,plan);
 const {day,contact}=host;
 assert.ok(contact);
 let lamps=0,overrides=0,targets=0;
 day.lamps.addEventListener("dispose",()=>lamps++);
 const dispose=contact.dispose.bind(contact);
 contact.dispose=()=>{targets++;dispose();};
 day.useLights([]);
 const desk=day.uniforms.lightRecords.value!;
 desk.addEventListener("dispose",()=>overrides++);
 const visit=townPass(render,plan,{contact,lamps:day.lamps,level:"high"});
 assert.equal(visit.contact,contact);assert.equal(visit.day.uniforms.lightRecords.value,day.lamps);
 assert.notEqual(visit.day.uniforms.roofLine.value,day.uniforms.roofLine.value);
 visit.day.useLights([]);visit.dispose();
 assert.equal(day.uniforms.lightRecords.value,desk);
 assert.deepEqual([lamps,overrides,targets],[0,0,0]);
 host.dispose();
 assert.deepEqual([lamps,overrides,targets],[1,1,1]);
 const noFloat=townPass({extensions:{has:()=>false}} as unknown as T.WebGLRenderer,plan);
 assert.equal(noFloat.contact,undefined);noFloat.dispose();
});

test("an intervening person keeps both feather shaders, even after cuts and vertical views",()=>{
 const eye=new T.Vector3(10,1.5,12),lead=new T.Vector3(10,3,15);
 assert.equal(clearOfLens(eye,lead,10,13),false);
 assert.equal(clearOfLens(eye,lead,10.4791,13),false);
 assert.equal(clearOfLens(eye,lead,9.6,15.1),false);
 assert.equal(clearOfLens(eye,lead,10,11),true);
 assert.equal(clearOfLens(eye,eye,10,12),false);
 assert.equal(clearOfLens(eye,eye,11,12),true);
 const cloth=new T.MeshLambertMaterial(),depth=new T.MeshBasicMaterial({colorWrite:false,side:T.DoubleSide});
 const body=new T.SkinnedMesh(new T.BufferGeometry(),cloth),mask=new T.SkinnedMesh(body.geometry,depth);
 mask.name="seatDepth";body.add(mask);
 const scene=new T.Scene();scene.add(body);
 const batch=opaqueCrowd(scene,cloth);
 for(const x of [10,11,10.2,20,10]){
  body.position.set(x,0,13);scene.updateMatrixWorld();
  batch.select(eye,lead);
  assert.equal(body.material===cloth,x<11);assert.equal(mask.material===depth,x<11);
  batch.restore();
  assert.equal(body.material,cloth);assert.equal(mask.material,depth);
 }
 batch.dispose();
});
