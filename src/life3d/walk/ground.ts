import type {BufferGeometry} from 'three';
import type {Plan} from './path.ts';

// Only the boardwalks, slabs, tracks, paths and stair flights are load
// bearing. A blade of grass, a stool or a car must never become a step.
// Keep the travel/nav height independent: e.g. all the tiles on the second
// storey still share one A* plane, regardless of their finished thickness.
const terrain=/^(ground|road\w+|outRoad\d|yellowBlock|grate|sewer|railwalk|rail|levee|drive|flagstones|familyGarden|greenPlot|yardWicket|rearPassage|laneMat|forecourt|marketParking|ironFoot|bridgeShoe|crossing\d|riverRail|canal|lawnTrail|parkLawn|landing|sandlot|gate|campusPaving|schoolWing|stairHand|homeroom|messHall|libraryRoom|photoClub|artRoom|staffRoom|broadcastRoom|gymHall|athletics|swimDeck|tennisCourt|cloister|platform|station|island|inahoStair|inahoApron|stoneFace|haiden|ishiBlock|house\w+|interior\d|room|\w+-home|bookstore|cafe|convenience|studio|flower|tea|cinema|supermarket)$/;
const levels=/^(stairHand|homeroom|schoolWing|libraryRoom|photoClub|platform|station|inahoStair|inahoApron|stoneFace|haiden|ishiBlock)$/;
const cell=(n:number)=>Math.floor(n/4);
// Edges in the ground plane, and a precomputed inverse basis. Querying
// the mesh this way requires no raycasts on a frame or on camera previews.
type Face={x:number,z:number,h:number,ux:number,uz:number,vx:number,vz:number,du:number,dv:number};

export function makeGround(plan:Plan,shapes:ReadonlyMap<string,BufferGeometry>){
 const cells=new Map<number,Face[]>();
 // The valley floor is flat apart from holes already rejected by TownPath.
 // Index asphalt, apron, stripes and decks exactly; the bare earth needs one
 // height, not millions of buckets for kilometre-wide triangles.
 const soil=shapes.get('ground')!.getAttribute('position').getY(0);
 for(const [name,x,y,z,angle] of plan.items){
  if(name==='ground'||!terrain.test(name))continue;
  const slope=name.startsWith('road')||name==='levee'?.081:.035;
  const geo=shapes.get(name)!,at=geo.attributes.position!,idx=geo.index;
  const cos=Math.cos(angle),sin=Math.sin(angle),max=levels.test(name)?7.34:.24;
  for(let k=0,n=idx?.count??at.count;k<n;k+=3){
   const a=idx?idx.getX(k):k;
   const h=at.getY(a)+y;
   if(h<-.09||h>max)continue;
   const b=idx?idx.getX(k+1):k+1,c=idx?idx.getX(k+2):k+2;
   const du=at.getY(b)+y-h,dv=at.getY(c)+y-h;
   if(Math.max(Math.abs(du),Math.abs(dv))>slope)continue;
   const X=x+cos*at.getX(a)+sin*at.getZ(a),Z=z-sin*at.getX(a)+cos*at.getZ(a);
   const U=x+cos*at.getX(b)+sin*at.getZ(b),V=z-sin*at.getX(b)+cos*at.getZ(b);
   const S=x+cos*at.getX(c)+sin*at.getZ(c),T=z-sin*at.getX(c)+cos*at.getZ(c);
   const d=(U-X)*(T-Z)-(V-Z)*(S-X);
   if(Math.abs(d)<.002)continue;
   const face={x:X,z:Z,h,ux:(T-Z)/d,uz:(X-S)/d,vx:(Z-V)/d,vz:(U-X)/d,du,dv};
   const hi=cell(Math.max(X,U,S)),end=cell(Math.max(Z,V,T));
   for(let i=cell(Math.min(X,U,S));i<=hi;i++)for(let j=cell(Math.min(Z,V,T));j<=end;j++){
    const key=i+1024*j;
    const list=cells.get(key);
    if(list)list.push(face);else cells.set(key,[face]);
   }
  }
 }
 function top(x:number,z:number,y:number){
  const bucket=cells.get(cell(x)+1024*cell(z));
  let best=y===0?soil:-Infinity;
  if(bucket)for(const f of bucket){
   if(f.h<best-.082||f.h<y-.148||f.h>y+.272)continue;
   const p=x-f.x,q=z-f.z;
   const u=p*f.ux+q*f.uz;
   if(u<-.000001||u>1.000001)continue;
   const v=p*f.vx+q*f.vz;
   if(v<-.000001||u+v>1.000001)continue;
   const h=f.h+u*f.du+v*f.dv;
   if(h<=y+.191&&h>=y-.112)best=Math.max(h,best);
  }
  return best;
 }
 return (x:number,z:number,y:number)=>{
  const h=top(x,z,y);
  // Bridge narrow drainage gaps between pavers, not real ledges.
  let bearing=Number.isFinite(h)?h:y;
  const a=Math.min(top(x-.069,z,y),top(x+.069,z,y));
  const b=Math.min(top(x,z-.069,y),top(x,z+.069,y));
  if(a>h&&a-h<.036)bearing=a;
  if(b>bearing&&b-h<.036)bearing=b;
  return bearing;
 };
}
