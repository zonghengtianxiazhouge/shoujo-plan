import { CylinderGeometry, Group, Mesh, MeshToonMaterial, SphereGeometry, Vector3, type Object3D } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { loadCast, release } from "./assets.ts";
import { CastActor, companionAsset, type CastId } from "./cast-actor.ts";
import type { TownMoment } from "../observation/town.ts";
import { bindings, type Anchor, type Clips, type Location, type Vec3 } from "./catalog.ts";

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
  follow(proxy:Object3D,clip:string,posture?:string){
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
    if(!focus)return;
    const action=posture==="sit"?"sit":clip;
    focus.clip=focus.actor.clips.has(action)?action:"idle";
    focus.actor.wear(clip==="jog");
  }
  private actors:{head:Group;turn:number;partner:boolean}[]=[];
  private models=new Map<CastId,Promise<CastActor>>();
  private loaded=new Map<CastId,CastActor>();
  private visibleCast:{actor:CastActor;clip:string;turn:number}[]=[];
  private disposed=false;
  gaze=0;
  private readonly paint:(root:Object3D)=>void;
  constructor(paint:(root:Object3D)=>void){this.paint=paint;}
  get castAssets(){return this.visibleCast.map(v=>v.actor.id);}
  castRoots(partners?:readonly string[]){
    return this.visibleCast.filter(v=>v.actor.root.parent!==this.subject&&(!partners||partners.some(id=>castFor(id)===v.actor.id))).map(v=>v.actor.root);
  }
  private model(id:CastId){
    let pending=this.models.get(id);
    if(!pending){
      pending=loadCast(id).then(data=>{
        const actor=new CastActor(id,data);this.paint(actor.root);
        if(this.disposed){actor.free();release(actor.root);}
        else this.loaded.set(id,actor);
        return actor;
      });
      this.models.set(id,pending);
      void pending.catch(()=>this.models.delete(id));
    }
    return pending;
  }
  private clear(){
    for(const {actor} of this.visibleCast){actor.root.removeFromParent();actor.dynamics.clear();}
    this.visibleCast=[];this.subject=undefined;this.beside=undefined;
    release(this.group);this.group.clear();this.actors=[];
  }
  reset(){this.key="";this.clear();this.gaze=0;}
  dispose(){
    this.disposed=true;this.reset();
    for(const actor of this.loaded.values()){actor.free();release(actor.root);}
    this.loaded.clear();this.models.clear();
  }
  update(town:TownMoment, place:Location, anchor:Anchor, clips:Clips,showingSheetTo?:string){
    const partners=town.action?.partners??[];
    const comparing=town.action?.id==="compare-roles";
    const motion=town.action?bindings[town.action.id]?.sequence[0]:undefined;
    const moving=!!anchor.path&&(motion==="walk"||motion==="jog");
    const browsing=anchor===place.anchors.shelves&&motion==="browse";
    const key=JSON.stringify([town.id,town.location,anchor.position,partners,town.present,comparing,showingSheetTo,motion]);
    if(key===this.key)return;
    this.key=key;
    this.clear();this.gaze=0;
    let seat=0,standing=0;
    const seats=partners.length&&anchor.peer?
      place.peerSeats?.filter(s=>s.position.join()!==anchor.peer!.join()):place.peerSeats;
    const people=companionAsset(town.id)?[{id:town.id,action:town.action?.id??null},...town.present]:town.present;
    for(const p of people) {
      const selected=p.id===town.id;
      const student=p.action!==null || p.id==="classmates";
      const partner=partners.includes(p.id);
      const seatAction=p.action && clips[bindings[p.action]?.sequence[0]??""]?.posture==="sit";
      const peer=p.id===partners[0] && anchor.peer;
      const seatedPeer=peer && anchor.peerYaw!==undefined && anchor!==place.anchors.counter;
      const deskSeat=!selected && student && (seatAction || p.id==="classmates") && !peer && seats?.[seat++];
      const seated=selected?!!seatAction:!!seatedPeer||!!deskSeat;
      const inStep=(moving||browsing)&&p.id===partners[0]&&p.action===town.action?.id?motion:undefined;
      const pos=selected||inStep?anchor.position:peer || (deskSeat && deskSeat.position) || (!student && place.attendant) || place.peers?.[standing++];
      if(!pos)continue; // No physically safe spot in this framing. Still in the roster.
      const toMio=Math.atan2(anchor.position[0]-pos[0],anchor.position[2]-pos[2]);
      const root=new Group();
      if(selected)this.subject=root;
      if(inStep)this.beside={root,moving};
      const placeholder=silhouette(p.id,seated,student);
      root.add(placeholder.root);
      const head=placeholder.head;
      root.position.fromArray(pos);
      root.rotation.y=seatedPeer ? anchor.peerYaw! : deskSeat ? deskSeat.yaw :
        !student && !partner ? place.attendantYaw??toMio : toMio;
      // A shared page is visible from their existing seats. A glance must not
      // move a classmate, create a meeting or turn other students toward Mio.
      const sharing=seated&&(p.id===showingSheetTo||comparing&&partner);
      const limit=sharing?.87:.62;
      const angle=(n:number)=>Math.max(-limit,Math.min(limit,Math.atan2(Math.sin(n),Math.cos(n))));
      const turn=partner||sharing?angle(toMio-root.rotation.y):0;
      this.actors.push({head,turn,partner});
      if(!inStep&&(partner||sharing))this.gaze=angle(toMio+Math.PI-anchor.yaw);
      this.group.add(root);
      const id=castFor(p.id);
      if(id){
        const clip=inStep??(seated ? "sit" : p.action==="walk" ? "walk" :
          partner && p.action && /talk|discuss/.test(p.action) ? "talk" : "idle");
        const attach=(actor:CastActor)=>{
          if(this.disposed || root.parent!==this.group)return;
          this.actors=this.actors.filter(a=>a.head!==head);
          placeholder.root.removeFromParent();release(placeholder.root);
          root.add(actor.root);actor.dynamics.clear();actor.wear(clip==="jog");
          this.visibleCast.push({actor,clip,turn:sharing?turn:0});
        };
        const loaded=this.loaded.get(id);
        if(loaded)attach(loaded);
        else void this.model(id).then(attach,error=>console.warn("角色模型暂未载入 "+id,error));
      }
    }
  }
  tick(seconds:number,delta:number,physics:boolean){
    this.visibleCast.forEach(({actor,clip,turn})=>actor.pose(actor.clips.has(clip)?clip:"idle",seconds+(actor.root.parent===this.beside?.root ? .27 : 0),delta,physics,.008,false,turn));
    this.actors.forEach(({head,turn,partner},i)=>{
      head.rotation.y=turn+.065*Math.sin(.67*seconds+i*7.5);
      head.rotation.x=(partner?.09:.04)*Math.sin((partner?3.15:.85)*seconds+i);
    });
  }
}
