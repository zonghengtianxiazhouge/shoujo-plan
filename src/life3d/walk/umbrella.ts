import {local} from './geography.ts';
import * as T from 'three';
import type {Mio} from '../mio.ts';
import type {Plan} from './path.ts';

// Sample a cylindrical grip on a detached hierarchy: never start or stop
// a gesture on the live actor when entering a scene or changing quality.
function rightHand(mio:Mio,clip:T.AnimationClip){
 const {root}=mio;
 const model=root.clone();
 model.position.setScalar(0);model.rotation.set(0,0,0);
 const pose=new T.AnimationMixer(model);
 pose.clipAction(clip).play();pose.update(0);
 const hand=mio.hands[1]!,arm=root.getObjectByName('upper_armR')!;
 const bottle=model.getObjectByName('prop_bottle')!;
 const grip=model.getObjectByName('handR')!.worldToLocal(bottle.getWorldPosition(new T.Vector3()));
 const fingers:{node:T.Bone,hold:T.Quaternion,base:T.Quaternion}[]=[];
 root.getObjectByName('clavicleR')!.traverse(node=>{
  if(node instanceof T.Bone)fingers.push({node,hold:model.getObjectByName(node.name)!.quaternion.clone(),base:node.quaternion.clone()});
 });
 pose.stopAllAction();pose.uncacheRoot(model);
 const axis=new T.Vector3(),q=new T.Quaternion(),temp=new T.Quaternion();
 let applied=false;
 return {
  restore(){
   if(applied)for(const {node,base} of fingers)node.quaternion.copy(base);
   applied=false;
  },
  apply(weight:number,p:T.Vector3){
   for(const {node,hold,base} of fingers){
    base.copy(node.quaternion);node.quaternion.slerp(hold,weight);
   }
   // Move the shaft outboard of the hair while preserving the shape of
   // the fingers. Turn about the shoulder, not the origin of the model.
   arm.parent!.getWorldQuaternion(temp);
   axis.set(0,1,0).applyQuaternion(temp.invert());
   arm.quaternion.premultiply(q.setFromAxisAngle(axis,-.681*weight));
   root.worldToLocal(hand.localToWorld(p.copy(grip)));
   applied=true;
  }
 };
}
const openRibs=`
 #include <begin_vertex>
 float apex=.923;
 if(position.y>.34&&position.y<apex){
  vec3 d=position-vec3(0.,apex,0.);
  transformed.xz*=spread;
  transformed.y=apex-sqrt(max(0.,dot(d,d)-dot(transformed.xz,transformed.xz)));
 }
`;

export function rainGear(mio:Mio,library:T.Object3D,plan:Plan,shade:T.Vector4,clip:T.AnimationClip){
 const grip=rightHand(mio,clip);
 const canopy=new T.Group();canopy.name='rainCanopy';
 const spread={value:0};
 const frame=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.47,metalness:.163});
 const film=new T.MeshPhongMaterial({color:0x91bfcd,side:T.DoubleSide,shininess:91,transparent:true,depthWrite:false,opacity:.166});
 film.forceSinglePass=true;
 for(const [key,mat] of [['RainFrame',frame],['RainFilm',film]] as const){
  const source=library.getObjectByName(key) as T.Mesh;
  const part=new T.Mesh(source.geometry,mat);
  part.name=key;part.receiveShadow=true;part.renderOrder=mat===film?3:0;
  mat.onBeforeCompile=s=>{
   s.uniforms.spread=spread;
   s.vertexShader='uniform float spread; varying vec3 vinyl;\n'+s.vertexShader.replace('#include <begin_vertex>',openRibs+'\n vinyl=position;');
   if(mat===film){
    s.fragmentShader='varying vec3 vinyl;\n'+s.fragmentShader.replace('#include <opaque_fragment>',`
     float rim=pow(1.-abs(dot(normal,normalize(vViewPosition))),2.);
     vec2 st=vinyl.xz*45.;
     vec2 local=fract(st)-.5;
     vec2 key=floor(st);
     float phase=fract(52.982*fract(dot(key,vec2(.0671,.005837))));
     local+=.49*(vec2(phase,fract(phase*67.12))-.5);
     float bead=step(.651,phase)*(1.-smoothstep(.019,.096,length(local)));
     diffuseColor.a+=.23*rim+.44*bead;
     outgoingLight+=vec3(.068,.126,.177)*rim+vec3(.481,.632,.721)*bead;
     #include <opaque_fragment>`);
   }
  };
  canopy.add(part);
 }
 mio.root.add(canopy);
 let raised=0;
 const probe=new T.Vector3();
 function apply(wet:boolean,dt:number,snap:boolean,now:number){
  const {x,y,z}=mio.root.position;
  let clearance=1.55;
  if(wet)for(const [u,v,w,d,lo,hi,a] of plan.shelter){
   if(y<lo-.015||y>=hi)continue;
   const [X,Z]=local([u,v,a],x,z);
   clearance=Math.min(clearance,Math.hypot(Math.max(0,Math.abs(X)-w/2),Math.max(0,Math.abs(Z)-d/2)));
  }
  const open=wet?T.MathUtils.smoothstep(clearance,.61,1.51):0;
  const target=wet?T.MathUtils.smoothstep(clearance,.039,.615):0;
  raised=snap?target:T.MathUtils.damp(raised,target,14,dt);
  const progress=snap?open:T.MathUtils.damp(spread.value,open,10,dt);
  spread.value=progress;
  canopy.visible=raised>.041;
  shade.set(0,-1,0,0);
  if(!canopy.visible)return;
  grip.apply(raised,canopy.position);
  canopy.scale.setScalar(T.MathUtils.smoothstep(raised,.041,.473));
  canopy.rotation.set(-.213+.012*Math.sin(now*2.2),.025*Math.cos(now*.717),-.084+.013*Math.sin(now*1.693));
  canopy.localToWorld(probe.set(0,.811,0));
  shade.set(probe.x,probe.y,probe.z,.584*progress);
 }
 return {
  get visible(){return canopy.visible;},
  restore:grip.restore,apply,
  dispose(){
   grip.restore();canopy.removeFromParent();
   frame.dispose();film.dispose();
  }
 };
}
