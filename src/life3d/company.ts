import { ordinary } from "../content/town/map.ts";
import type { Mio } from "./mio.ts";
import { seatHeight, type Movement } from "./walk/activity.ts";
import { trackUniform } from "./wardrobe.ts";
import { CastPace } from "./walk/cast-pace.ts";
import { flightAt } from "./walk/stairs.ts";
import type { AlongStreet } from "./walk/follow.ts";
import { inLine } from "./walk/school-route.ts";
import { SchoolHands } from "./walk/school-hands.ts";
import { CylinderGeometry, Group, Mesh, MeshToonMaterial, SphereGeometry, Vector3, type Object3D } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { loadCast, release } from "./assets.ts";
import { CastActor, companionAsset, omitIdleFitKeys, type CastId } from "./cast-actor.ts";
import { castBounds } from "./cast-bounds.ts";
import { compactCast } from "./cast-batches.ts";
import type { TownMoment } from "../observation/town.ts";
import { bindings, breakSpot, type Anchor, type Clips, type Location, type Vec3 } from "./catalog.ts";

// Soft monochrome, anonymous figures. They mark real participants without
// inventing faces for the supporting cast. The UI names them as stand-ins.
const castFor=(id:string)=>id==="lead"?"mio":companionAsset(id);
const tint:Record<string,number>={chinatsu:0xa47e78,rina:0x82709c,shiori:0x5f8990};
const sphere=new SphereGeometry(1,16,12);
const axis=new Vector3(0,1,0);
function silhouette(id:string,seated:boolean,student:boolean) {
  const root=new Group(), head=new Group();
  root.add(head);
  const jacket=tint[id]??0x60788f, ink=0x3f4965,skin=0xead7d0;
  const d=seated?-.29:0;
  head.position.y=1.38+d;
  function oval(group:Group, color:number, center:Vec3, size:Vec3) {
    const mesh=new Mesh(sphere.clone(),new MeshToonMaterial({color}));
    mesh.position.fromArray(center);mesh.scale.fromArray(size);
    group.add(mesh);return mesh;
  }
  function limb(color:number,a:Vec3,b:Vec3,r:number) {
    const p=new Vector3(...a),q=new Vector3(...b);
    const len=q.distanceTo(p);
    const m=oval(root,color,[0,0,0],[r,len*.5+r,r]);
    m.position.copy(p).lerp(q,.5);
    m.quaternion.setFromUnitVectors(axis,q.sub(p).normalize());
  }
  oval(head,skin,[0,0,.009],[.114,.153,.106]);
  oval(head,ink,[0,.047,-.02],[.136,.139,.134]);
  if(student)oval(head,ink,[0,-.037,-.065],[.137,.15,.079]);
  oval(head,ink,[-.037,.057,.09],[.091,.06,.03]).rotation.z=.31;
  // Readable, deliberately simple faces for temporary stand-ins.
  oval(head,0x87505c,[0,-.086,.097],[.008,.0016,.0018]);
  for(const sign of [-1,1]){
    const x=.043*sign;
    oval(head,0xf6ebe0,[x,-.028,.105],[.021,.020,.004]).rotation.y=.38*sign;
    oval(head,ink,[x,-.026,.109],[.015,.019,.004]).rotation.y=.38*sign;
    oval(head,ink,[x,-.014,.11],[.023,.005,.004]).rotation.y=.38*sign;
    oval(head,0xf6ebe0,[x-.003,-.019,.114],[.0034,.0034,.002]);
  }
  const body=new Mesh(new CylinderGeometry(.157,.135,.425,16),new MeshToonMaterial({color:jacket}));
  body.position.y=.985+d;body.scale.z=.72;root.add(body);
  oval(root,jacket,[0,1.18+d,0],[.174,.06,.114]);
  oval(root,skin,[0,1.23+d,0],[.052,.072,.053]);
  oval(root,ink,[0,.76+d,seated?.058:0],[.159,.087,seated?.175:.106]);
  for(const sign of [-1,1]){
    oval(head,ink,[.106*sign,0,.038],[.034,.118,.062]);
    const elbow:Vec3=[.195*sign,.967+d,seated?.063:.0];
    const wrist:Vec3=[.127*sign,(seated?.843:.763)+d,seated?.22:.063];
    limb(jacket,[.158*sign,1.147+d,0],elbow,.047);limb(jacket,elbow,wrist,.041);
    oval(root,skin,wrist,[.029,.054,.038]);
    const z=seated?.31:0, x=.081*sign, knee:Vec3=[x,.437,z+.017];
    limb(ink,[x,.75+d,0],knee,.072);limb(ink,knee,[x,.075,z],.05);
    oval(root,0x38445e,[x,.05,z+.034],[.06,.05,.108]);
    oval(root,0xd7e3eb,[sign*.044,1.16+d,.099],[.022,.06,.013]).rotation.z=sign*-.53;
  }
  // Keep draw calls low in the classroom without taking away the articulated head.
  for(const parent of [root,head]){
    const byColor=new Map<number,Mesh[]>();
    for(const node of parent.children) if(node instanceof Mesh) {
      const c=node.material.color.getHex();
      if(!byColor.has(c))byColor.set(c,[]);
      byColor.get(c)!.push(node);
    }
    for(const [color,group] of byColor){
      const geometry=mergeGeometries(group.map(m=>{m.updateMatrix();return m.geometry.applyMatrix4(m.matrix);}));
      for(const m of group){parent.remove(m);release(m);}
      const combined=new Mesh(geometry,new MeshToonMaterial({color}));
      combined.castShadow=true;parent.add(combined);
    }
  }
  return {root,head};
}

export class Company {
  readonly group=new Group();
  private key="";
  private subject:Group|undefined;
  private beside:{root:Group; moving:boolean}|undefined;
  get sideBySide(){return !!this.beside;}
  private kit:Object3D|undefined;
  private uniforms=new Map<CastId,ReturnType<typeof trackUniform>>();
  private equip(actor:CastActor,kit:Object3D){
    const wardrobe=actor.wardrobe;
    if(!wardrobe)return trackUniform(actor.root,kit,this.paint,actor.id);
    wardrobe.install({pe:kit},this.paint);
    return (training:boolean)=>wardrobe.wear(training?"pe":"uniform");
  }
  setKit(kit:Object3D){
    this.kit=kit;
    for(const [id,actor] of this.loaded)this.uniforms.set(id,this.equip(actor,kit));
  }
  private byId=new Map<string,Group>();
  follow(proxy:Object3D,clip:string,posture?:string,street?:ReturnType<AlongStreet["step"]>,district?:Parameters<AlongStreet["step"]>[0],active?:ReadonlyMap<string,Movement>){
    for(const wear of this.uniforms.values())wear(false);
    for(const cast of this.visibleCast){
      if(cast.movement)cast.clip=cast.still;
      cast.movement=undefined;
    }
    if(active&&district)for(const [id,m] of active){
      const root=this.byId.get(id);
      if(!root)continue;
      const [x,y,z]=m.mount??m.point;
      root.position.set(x,seatHeight(m,district.surface(x,z,y)),z);root.rotation.y=m.yaw;
      const cast=this.visibleCast.find(v=>v.actor.root.parent===root);
      if(cast){
        cast.movement=m;
        const base=/^(?:bench|talk_sit|listen_sit)(?:__|$)/.test(m.clip)?"sit":m.clip.endsWith("_walk")?"walk":m.clip.endsWith("_down")?"sit_down":m.clip;
        cast.clip=cast.actor.clips.has(base)?base:"idle";
        if(cast.actor.id!=="mio")cast.actor.wear(m.training);
        this.uniforms.get(cast.actor.id)?.(m.training);
        if(m.phase!==undefined)cast.pace.cycle=m.clip==="rise"?Math.min(.999999,m.phase):m.phase;
        if(base==="walk")cast.pace.travel(m.distance,undefined,district.surface,false);
        if(m.clip==="jog")cast.pace.cycle=m.distance/1.36%1;
      }
    }
    if(street&&district)for(const p of street.nearby){
      const root=this.byId.get(p.id);
      if(!root)continue;
      const [x,y,z]=p.point;
      root.position.set(x,district.surface(x,z,y),z);root.rotation.y=p.yaw;
      const cast=this.visibleCast.find(v=>v.actor.root.parent===root);
      if(cast){
        cast.clip=p.waiting?"idle":"walk";
        if(!p.waiting)cast.pace.travel(p.distance,flightAt(district.plan,x,y,z),district.surface,street.cut);
      }
    }
    // Stay in the same aisle or follow the path tangent. Start from the
    // actual rendered pose on every frame so pausing never adds drift.
    if(this.beside){
      const {root,moving}=this.beside;
      root.position.copy(proxy.position);root.rotation.copy(proxy.rotation);
      if(moving)root.translateX(.64).translateZ(-.71);
      else root.translateX(-.94).translateZ(.2);
    }
    if(!this.subject)return;
    this.subject.position.copy(proxy.position);this.subject.rotation.copy(proxy.rotation);
    this.subject.visible=posture!=="lie"&&clip!=="sleep";
    const focus=this.visibleCast.find(x=>x.actor.root.parent===this.subject);
    if(!focus||focus.movement)return;
    const action=posture==="sit"?"sit":clip;
    focus.clip=focus.actor.clips.has(action)?action:"idle";
    if(!active?.size&&focus.actor.id!=="mio")focus.actor.wear(clip==="jog");
    if(street&&district&&clip==="walk")focus.pace.travel(street.metres,street.stairs,district.surface,street.cut);
  }
  private queue:{root:Group;started:number;due:number}[]=[];
  private actors:{head:Group;turn:number;partner:boolean}[]=[];
  private models=new Map<CastId,Promise<CastActor>>();
  private loaded=new Map<CastId,CastActor>();
  private visibleCast:{actor:CastActor;clip:string;still:string;turn:number;activity:string;pace:CastPace;
    handOffset:number;hotMeal:boolean;movement:Movement|undefined;fittedClip?:string}[]=[];
  private hands=new Map<CastId,SchoolHands>();
  private disposed=false;
  gaze=0;
  private readonly paint:(root:Object3D)=>void;
  private readonly prepare:((root:Object3D)=>Promise<void>)|undefined;
  constructor(paint:(root:Object3D)=>void,prepare?:(root:Object3D)=>Promise<void>){this.paint=paint;this.prepare=prepare;}
  get castAssets(){return this.visibleCast.map(v=>v.actor.id);}
  shownActor(id:string){
    const root=this.byId.get(id);
    return root?.visible?this.visibleCast.find(c=>c.actor.root.parent===root&&c.actor.root.visible)?.actor.root:undefined;
  }
  castRoots(partners?:readonly string[]){
    return this.visibleCast.filter(v=>v.actor.root.parent!==this.subject&&(!partners||partners.some(id=>castFor(id)===v.actor.id))).map(v=>v.actor.root);
  }
  private model(id:CastId){
    let pending=this.models.get(id);
    if(!pending){
      pending=loadCast(id).then(async data=>{
        if(id!=="mio"){
          omitIdleFitKeys(data);
          compactCast(data);
        }
        const actor=new CastActor(id,data);this.paint(actor.root);
        if(id!=="mio")castBounds(actor.root);
        try{
          if(!this.disposed)await this.prepare?.(actor.root);
          if(!this.disposed){
            if(this.kit)this.uniforms.set(id,this.equip(actor,this.kit));
            this.loaded.set(id,actor);
          }
          return actor;
        }finally{
          if(!this.loaded.has(id)){actor.free();release(actor.root);}
        }
      });
      this.models.set(id,pending);
      void pending.catch(()=>this.models.delete(id));
    }
    return pending;
  }
  private clear(){
    for(const {actor,pace} of this.visibleCast){actor.wardrobe?.reset();pace.restore();}
    for(const hands of this.hands.values())hands.reset();
    for(const {actor} of this.visibleCast){actor.root.removeFromParent();actor.dynamics.clear();}
    this.byId.clear();this.visibleCast=[];this.subject=undefined;this.beside=undefined;
    release(this.group);this.group.clear();this.actors=[];this.queue=[];
  }
  reset(){this.key="";this.clear();this.gaze=0;}
  dispose(){
    this.disposed=true;this.reset();this.hands.clear();
    for(const actor of this.loaded.values()){actor.free();release(actor.root);}
    this.uniforms.clear();this.kit=undefined;this.loaded.clear();this.models.clear();
  }
  update(town:TownMoment, place:Location, anchor:Anchor, clips:Clips,showingSheetTo?:string){
    const partners=town.action?.partners??[];
    const comparing=town.action?.id==="compare-roles";
    const motion=town.action?bindings[town.action.id]?.sequence[0]:undefined;
    const moving=!!anchor.path&&(motion==="walk"||motion==="jog");
    const browsing=anchor===place.anchors.shelves&&motion==="browse";
    const nearby=place.file==="town.glb"?town.passers??[]:[];
    const key=JSON.stringify([place.file,town.id,town.location,anchor.position,partners,town.present,comparing,showingSheetTo,motion,nearby.map(p=>p.id)]);
    if(key===this.key)return;
    this.key=key;
    this.clear();this.gaze=0;
    let seat=0,standing=0,castSlot=0;
    const seats=partners.length&&anchor.peer?
      place.peerSeats?.filter(s=>s.position.join()!==anchor.peer!.join()):place.peerSeats;
    const people=[
      ...companionAsset(town.id)?[{id:town.id,action:town.action?.id??null,seat:town.action?.seat,queue:undefined}]:[],
      ...town.present,...nearby.map(p=>({id:p.id,action:"walk",seat:undefined,queue:undefined}))
    ];
    for(const p of people) {
      // The district roster puts each worker at her own post, including
      // when seen from outside. Do not draw a second observer-relative doll.
      if(place.file==="town.glb"&&Object.hasOwn(ordinary,p.id))continue;
      const selected=p.id===town.id;
      const student=p.action!==null || p.id==="classmates" || !!castFor(p.id);
      const partner=partners.includes(p.id);
      const activity=p.action?bindings[p.action]?.sequence[0]??"":"";
      const seatAction=clips[activity]?.posture==="sit"||
        p.action==="idle"&&(town.location==="classroom"||town.location==="library")||
        !p.action&&town.surveyed&&town.location==="classroom"&&!!castFor(p.id);
      const workSeat=town.location==="classroom"||p.action==="idle"||!!p.action&&bindings[p.action]?.anchor==="desk";
      const fixed=!selected&&seatAction&&(workSeat||p.seat)&&place.seating?.[p.seat??p.id];
      const peer=!fixed && p.id===partners[0] && anchor.peer;
      const seatedPeer=peer && anchor.peerYaw!==undefined && anchor!==place.anchors.counter;
      const deskSeat=fixed||!selected && student && (seatAction || p.id==="classmates") && !peer && seats?.[seat++];
      const seated=selected?!!seatAction:!!seatedPeer||!!deskSeat;
      const inStep=!("session" in p&&p.session)&&(moving||browsing)&&p.id===partners[0]&&p.action===town.action?.id?motion:undefined;
      const walking=nearby.some(q=>q.id===p.id);
      const spot=!selected&&breakSpot(place,p.id,p.action);
      const pos=selected||inStep||walking?anchor.position:(spot&&spot.position)||peer || (deskSeat && deskSeat.position) || (!student && place.attendant) || place.peers?.[standing++];
      if(!pos)continue; // No physically safe spot in this framing. Still in the roster.
      const toMio=Math.atan2(anchor.position[0]-pos[0],anchor.position[2]-pos[2]);
      const root=new Group();
      if(selected)this.subject=root;
      this.byId.set(p.id,root);
      if(p.queue&&place.file==="town.glb")this.queue.push({root,...p.queue});
      if(inStep)this.beside={root,moving};
      const id=castFor(p.id),loaded=id&&this.loaded.get(id);
      root.position.fromArray(pos);
      root.rotation.y=spot?spot.yaw:seatedPeer ? anchor.peerYaw! : deskSeat ? deskSeat.yaw :
        !student && !partner ? place.attendantYaw??toMio : toMio;
      // A shared page is visible from their existing seats. A glance must not
      // move a classmate, create a meeting or turn other students toward Mio.
      const sharing=seated&&(p.id===showingSheetTo||comparing&&partner);
      const limit=sharing?.87:.62;
      const angle=(n:number)=>Math.max(-limit,Math.min(limit,Math.atan2(Math.sin(n),Math.cos(n))));
      const turn=partner||sharing?angle(toMio-root.rotation.y):0;
      if(!inStep&&(partner||sharing))this.gaze=angle(toMio+Math.PI-anchor.yaw);
      this.group.add(root);
      // A seat or activity change rebuilds this projection. Do not construct
      // and immediately discard a whole stand-in for a cached classmate.
      const placeholder=loaded?undefined:silhouette(p.id,seated,student);
      if(placeholder){
        root.add(placeholder.root);
        this.actors.push({head:placeholder.head,turn,partner});
      }
      if(id){
        // Reserve the phase in projection order, before cached or pending models attach.
        const handOffset=++castSlot*1.571;
        const clip=inStep??(seated ? "sit" : p.action==="walk" ? "walk" :
          partner && p.action && /talk|discuss/.test(p.action) ? "talk" : "idle");
        const attach=(actor:CastActor)=>{
          if(this.disposed || root.parent!==this.group)return;
          if(placeholder){
            this.actors=this.actors.filter(a=>a.head!==placeholder.head);
            placeholder.root.removeFromParent();release(placeholder.root);
          }
          root.add(actor.root);actor.dynamics.clear();actor.wear(id!=="mio"&&clip==="jog");
          this.visibleCast.push({actor,clip,still:clip,turn:sharing?turn:0,activity,pace:new CastPace(root,id),
            handOffset,hotMeal:p.action==="eat-lunch"&&!!p.seat,movement:undefined});
        };
        if(loaded)attach(loaded);
        else void this.model(id).then(attach,error=>console.warn("角色模型暂未载入 "+id,error));
      }
    }
  }
  tick(seconds:number,delta:number,physics:boolean,frame?:{
    mio:Pick<Mio,"root"|"motionClip">,clips:Clips,id:string,time:number,step:boolean,now:number
  }){
    if(frame)for(const order of this.queue){
      const {root}=order;
      const p=inLine(frame.now,order);
      root.position.set(p.x,.062,p.z);root.rotation.y=Math.PI;
      const cast=this.visibleCast.find(v=>v.actor.root.parent===root);
      if(cast)cast.clip=p.walk?"walk":"idle";
    }
    this.visibleCast.forEach(cast=>{
      const {actor,clip,turn,activity,pace,handOffset,hotMeal,movement}=cast;
      const parent=actor.root.parent!,main=parent===this.subject;
      actor.wardrobe?.restore();
      pace.restore();
      const phase=pace.cycle;
      const pose=phase!==undefined?phase*actor.clips.get(clip)!.duration:
        main&&frame?.step?frame.time:seconds+(parent===this.beside?.root ? .27 : 0);
      let hands=this.hands.get(actor.id);
      hands?.restore();
      const base=actor.clips.has(clip)?clip:"idle",changed=actor.clip!==base;
      const bodyTime=actor.pose(base,pose,delta,physics,.008,false,turn,movement?.gather,"body");
      const action=main?frame?.id:movement?.clip??activity;
      let handTime:number|undefined;
      if(frame&&action&&(main||movement||clip==="sit"||clip==="idle"&&action==="breathe")){
        if(!hands){hands=new SchoolHands(actor,frame.mio);this.hands.set(actor.id,hands);}
        const carry=movement&&frame.clips[action];
        const at=main?frame.time:carry&&phase!==undefined?phase*carry.seconds:seconds+handOffset;
        handTime=hands.apply(parent,frame.clips,action,at,hotMeal,movement?.gather);
      }
      pace.place(delta,movement?.feet,movement?.clip);
      if(actor.wardrobe){
        const take=handTime!==undefined&&action?action:base;
        const posture=frame?.clips[take]?.posture??(base==="sit"?"sit":"stand");
        actor.wardrobe.apply(take,handTime??bodyTime,delta,posture,changed||cast.fittedClip!==take,physics);
        cast.fittedClip=take;
      }
    });
    this.actors.forEach(({head,turn,partner},i)=>{
      head.rotation.y=turn+.065*Math.sin(.67*seconds+i*7.5);
      head.rotation.x=(partner?.09:.04)*Math.sin((partner?3.15:.85)*seconds+i);
    });
  }
}
