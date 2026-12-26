import * as T from 'three';

// The walkby components of the Blender library share one rest pose. Weight
// the cloth over the hinge on both sides, but never bend a shoe or a bag.
const smooth=T.MathUtils.smoothstep;
const hip=.912,ankle=.092,length=hip-ankle,stride=1.118;
export function tailoring(shape:T.BufferGeometry){
 if(shape.hasAttribute('skinWeight'))return;
 const tags=shape.getAttribute('_surface'),p=shape.getAttribute('position');
 const indices=new Uint8Array(4*p.count),weights=new Float32Array(4*p.count);
 for(let i=0;i<p.count;i++){
  const patch=tags.getX(i),y=p.getY(i),k=i*4;
  function seam(a:number,b=a,t=0){
   indices[k]=a;indices[k+1]=b;weights[k]=1-t;weights[k+1]=t;
  }
  if(patch===40)seam(0,1,smooth(y,.936,1.1));
  else if(patch===41)seam(2);
  else if(patch===42)seam(3);
  else if(patch===43||patch===44){
   const b=patch===43?4:10;
   if(y>1.198)seam(b,1,smooth(y,1.245,1.382)*.646);
   else if(y<.885)seam(b+2,b+1,smooth(y,.736,.824));
   else seam(b+1,b,smooth(y,.962,1.131));
  }else if(patch===45||patch===46){
   const b=patch===45?7:13;
   if(y>.712)seam(b,0,smooth(y,.719,.858));
   else seam(b+1,b,smooth(y,.394,.591));
  }else if(patch===47||patch===48)seam(patch===47?9:15);
  else if(patch===49||patch===50)seam(patch===49?6:12);
  else throw Error('街景人物缺少活动分区：'+patch);
 }
 shape.setAttribute('skinIndex',new T.BufferAttribute(indices,4));
 shape.setAttribute('skinWeight',new T.BufferAttribute(weights,4));
}

function legTarget(phase:number,blend:number){
 // Support phase lasts 54 percent. The planted shoe travels back exactly
 // as fast as its owner travels forward, rather than swinging like a pendulum.
 const p=phase%1;
 const u=Math.max(0,(p-.54)/.46),arc=Math.sin(u*Math.PI);
 const z=(p<.54?.27-p:.54*smooth(u,0,1)-.27-.043*Math.sin(2*Math.PI*u))*stride;
 const angle=.354*Math.sin(2*Math.PI*u);
 const lift=.074*arc**2+.205*Math.max(0,angle)+.083*Math.max(0,-angle);
 return {z:z*blend,y:lift*blend+ankle,angle:angle*blend};
}

// At jogging pace a stride contains two flight phases. The sole is flat
// during support; the heel folds toward the seat before the knee comes
// through. Angles are relative to a horizontal shoe, not to the shin.
const jogStride=2.064;
function jogTarget(phase:number){
 const p=phase%1;
 const a=.151*jogStride,b=a-.32*jogStride;
 if(p<=.32)return {y:ankle,z:a-p*jogStride,angle:0};
 const ease=(x:number,y:number)=>smooth(p,x,y);
 const t=ease(.32,.489),u=ease(.489,.616),v=ease(.616,.864),w=ease(.864,1);
 let z=b-(b+.513)*t+.251*u+.636*v+(a-.374)*w;
 // Hermite end tangents match the velocity at toe-off and at landing.
 if(p<.489)z-=jogStride*(p-.32)*((.489-p)/.169)**2;
 if(p>.864)z+=jogStride*(1-p)*((p-.864)/.136)**2;
 const pitch=.868*t+.085*u-1.047*v+.094*w;
 const lift=.331*t+.028*u-.302*v-.057*w;
 return {y:ankle+lift,z,angle:pitch};
}

// Light, mirror and main cameras share the completed stride. A moved
// parent can still change the skin without a new pose.
class WalkerRig extends T.Skeleton{
 private origin=new T.Matrix4();
 dirty=true;
 override update(){
  const hips=this.bones[0]!.matrixWorld;
  if(!this.dirty&&this.origin.equals(hips))return;
  super.update();
  this.origin.copy(hips);
  this.dirty=false;
 }
}

export function dressWalker(shape:T.BufferGeometry,material:T.Material,scale:number,seed:number,jog=false){
 tailoring(shape);
 const mesh=new T.SkinnedMesh(shape,material);
 mesh.name='walkby';
 mesh.castShadow=mesh.receiveShadow=true;
 // Joint centres are in the Blender library's local coordinates.
 const bones:T.Bone[]=[];
 function joint(parent:T.Object3D,x:number,y:number,z:number){
  const b=new T.Bone();b.position.set(x,y,z);parent.add(b);bones.push(b);return b;
 }
 const hips=joint(mesh,0,hip,0);
 const body=joint(hips,0,1.01-hip,0);
 const head=joint(body,0,1.41-1.01,.013);
 const lids=joint(head,0,1.488-1.41,.108);
 const sides=[-1,1].map(q=>{
  const arm=joint(body,.179*q,.305,0);
  const elbow=joint(arm,.05*q,-.272,-.04);
  const wrist=joint(elbow,.047*q,-.306,.064);
  const thigh=joint(hips,.099*q,0,0);
  const knee=joint(thigh,0,-length/2,0);
  const shoe=joint(knee,0,-length/2,0);
  return {arm,elbow,wrist,thigh,knee,shoe};
 });
 const rig=new WalkerRig(bones);
 mesh.bind(rig);
 mesh.boundingSphere=new T.Sphere(new T.Vector3(0,.855,0),1.064);
 mesh.scale.setScalar(scale);
 const carrying=shape.getAttribute('_surface').array.includes(49);
 let swing=0,pace=seed,glance=0;
 function pose(t:number,dt:number,metres:number,strength:number,look:number,snap:boolean,work=0){
  rig.dirty=true;
  const time=t+seed*19.401;
  swing=snap?strength:T.MathUtils.damp(swing,strength,9,dt);
  glance=snap?look:T.MathUtils.damp(glance,look,5,dt);
  pace=(pace+metres/(jog?jogStride:stride)/scale)%1;
  const phase=pace*Math.PI*2;
  const left=jog?jogTarget(pace):legTarget(pace,swing);
  const right=jog?jogTarget(pace+.5):legTarget(pace+.5,swing);
  const sway=Math.sin(phase)*swing;
  const ceiling=(leg:typeof left)=>leg.y+Math.sqrt(length*length-leg.z*leg.z);
  const height=jog?.883-.032*Math.cos(phase*2-1.797):hip-.009-.007*swing;
  hips.position.y=Math.min(height,ceiling(left)-.003,ceiling(right)-.003);
  hips.position.x=.017*sway+.004*Math.cos(time*1.517);
  if(jog){
   body.rotation.set(.149+.026*Math.sin(phase*2),.156*Math.cos(phase+.596),-.045*sway);
   head.rotation.set(-.109+.022*Math.sin(phase*2),glance-body.rotation.y*.73,.019*sway);
  }else{
   body.rotation.set(.027+.044*swing+.01*Math.sin(2.4*time),.112*Math.cos(phase-.14)*swing,-.041*sway);
   head.rotation.set(.021+.029*Math.sin(1.913*time),glance+.127*Math.sin(.836*time)-body.rotation.y*.484,.028*Math.cos(2.317*time));
  }
  lids.scale.y=1-.953*(1-smooth(Math.abs(time%3.823-1.927),.014,.083));
  sides.forEach(({arm,elbow,wrist,thigh,knee,shoe},j)=>{
   const leg=j?right:left;
   const down=hips.position.y-leg.y;
   const bend=Math.acos(Math.min(1,Math.hypot(leg.z,down)/length));
   thigh.rotation.x=-Math.atan2(leg.z,down)-bend;
   knee.rotation.x=2*bend;
   shoe.rotation.x=leg.angle-thigh.rotation.x-knee.rotation.x;
   if(jog){
    const pump=Math.cos(phase+.493)*(j?-1:1);
    arm.rotation.set(.338+.599*pump,0,(j?1:-1)*.054);
    elbow.rotation.set(-1.208+.116*pump,(j?-1:1)*.159,0);
    wrist.rotation.x=.049-.119*pump;
    return;
   }
   const swingArm=(j?-1:1)*Math.cos(phase-.124)*swing;
   const weight=!j&&carrying;
   const reach=j===1?work:0;
   arm.rotation.x=.043+(weight?.147:.384)*swingArm+.014*Math.sin(j+2*time)-.575*reach;
   elbow.rotation.x=-.066-.098*swing-.054*swingArm-1.265*reach;
   wrist.rotation.set(-.934*(arm.rotation.x+elbow.rotation.x+body.rotation.x),0,-body.rotation.z);
  });
 }
 return {mesh,pose};
}
