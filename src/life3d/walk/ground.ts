import type {BufferGeometry} from 'three';
import type {Plan} from './path.ts';

// Only the boardwalks, slabs, tracks, paths and stair flights are load
// bearing. A blade of grass, a stool or a car must never become a step.
// Keep the travel/nav height independent: e.g. all the tiles on the second
// storey still share one A* plane, regardless of their finished thickness.
const terrain=/^(ground|road\w+|outRoad\d|yellowBlock|grate|sewer|railwalk|rail|levee|drive|flagstones|familyGarden|greenPlot|yardWicket|rearPassage|laneMat|forecourt|marketParking|ironFoot|bridgeShoe|crossing\d|riverRail|canal|lawnTrail|parkLawn|landing|sandlot|gate|campusPaving|schoolWing|stairHand|homeroom|messHall|libraryRoom|photoClub|artRoom|staffRoom|broadcastRoom|gymHall|athletics|swimDeck|tennisCourt|cloister|platform|station|island|inahoStair|inahoApron|stoneFace|haiden|ishiBlock|house\w+|interior\d|room|\w+-home|bookstore|cafe|convenience|studio|flower|tea|cinema|supermarket)$/;
const levels=/^(stairHand|homeroom|schoolWing|libraryRoom|photoClub|platform|station|inahoStair|inahoApron|stoneFace|haiden|ishiBlock)$/;
const cell=(n:number)=>Math.floor(n/4);

const minDet=.002;
const stride=9; // X, Z, height, inverse 2x2 basis, two height deltas

// Horizontal translation and yaw preserve the slope and height tests. Filter each
// prototype at its actual elevation before placing all of its copies.
function candidates(name:string,geo:BufferGeometry,y:number){
 const slope=name.startsWith('road')||name==='levee'?.081:.035;
 const max=levels.test(name)?7.34:.24;
 const at=geo.attributes.position!,idx=geo.index,vertices:number[]=[];
 let estimate=0;
 for(let k=0,n=idx?.count??at.count;k<n;k+=3){
  const a=idx?idx.getX(k):k;
  const h=at.getY(a)+y;
  if(h<-.09||h>max)continue;
  const b=idx?idx.getX(k+1):k+1,c=idx?idx.getX(k+2):k+2;
  const du=at.getY(b)+y-h,dv=at.getY(c)+y-h;
  if(Math.max(Math.abs(du),Math.abs(dv))>slope)continue;
  const ax=at.getX(a),az=at.getZ(a),bx=at.getX(b),bz=at.getZ(b),cx=at.getX(c),cz=at.getZ(c);
  // Coincident corners stay coincident. Area, on the other hand, can
  // round differently after placement: use local area only to size storage.
  if(ax===bx&&az===bz||ax===cx&&az===cz||bx===cx&&bz===cz)continue;
  if(Math.abs((bx-ax)*(cz-az)-(bz-az)*(cx-ax))>=minDet)estimate++;
  vertices.push(a,b,c);
 }
 return {vertices,estimate};
}

export function makeGround(plan:Plan,shapes:ReadonlyMap<string,BufferGeometry>){
 const cells=new Map<number,number[]>();
 const templates=new Map<string,Map<number,ReturnType<typeof candidates>>>();
 const placements=[];
 let reserve=0,limit=0;
 // The valley floor is flat apart from holes already rejected by TownPath.
 // Index asphalt, apron, stripes and decks exactly; the bare earth needs one
 // height, not millions of buckets for kilometre-wide triangles.
 const soil=shapes.get('ground')!.getAttribute('position').getY(0);
 for(const [name,x,y,z,angle] of plan.items){
  if(name==='ground'||!terrain.test(name))continue;
  const geo=shapes.get(name)!;
  let elevations=templates.get(name);
  if(!elevations)templates.set(name,elevations=new Map());
  let template=elevations.get(y);
  if(!template)elevations.set(y,template=candidates(name,geo,y));
  const {vertices,estimate}=template;
  placements.push({x,y,z,angle,at:geo.attributes.position!,vertices});
  reserve+=estimate;limit+=vertices.length/3;
 }

 // Store each face once, in the original order and full JS precision.
 // Grid cells contain offsets instead of retaining per-triangle objects.
 let faces=new Float64Array(reserve*stride),used=0;
 for(const {x,y,z,angle,at,vertices} of placements){
  const cos=Math.cos(angle),sin=Math.sin(angle);
  for(let i=0;i<vertices.length;i+=3){
   const a=vertices[i]!,b=vertices[i+1]!,c=vertices[i+2]!;
   const X=x+cos*at.getX(a)+sin*at.getZ(a),Z=z-sin*at.getX(a)+cos*at.getZ(a);
   const U=x+cos*at.getX(b)+sin*at.getZ(b),V=z-sin*at.getX(b)+cos*at.getZ(b);
   const S=x+cos*at.getX(c)+sin*at.getZ(c),T=z-sin*at.getX(c)+cos*at.getZ(c);
   const d=(U-X)*(T-Z)-(V-Z)*(S-X);
   if(Math.abs(d)<minDet)continue;
   if(used===faces.length){
    const full=new Float64Array(limit*stride);
    full.set(faces);faces=full;
   }
   const k=used,h=at.getY(a)+y;
   used+=stride;
   faces[k]=X;faces[k+1]=Z;faces[k+2]=h;
   faces[k+3]=(T-Z)/d;faces[k+4]=(X-S)/d;faces[k+5]=(Z-V)/d;faces[k+6]=(U-X)/d;
   faces[k+7]=at.getY(b)+y-h;faces[k+8]=at.getY(c)+y-h;
   const lo=cell(Math.min(X,U,S)),hi=cell(Math.max(X,U,S)),end=cell(Math.max(Z,V,T));
   for(let row=cell(Math.min(Z,V,T));row<=end;row++)for(let col=lo;col<=hi;col++){
    const key=col+1024*row;
    const list=cells.get(key);
    if(list)list.push(k);else cells.set(key,[k]);
   }
  }
 }
 function top(x:number,z:number,y:number){
  const bucket=cells.get(cell(x)+1024*cell(z));
  let best=y===0?soil:-Infinity;
  const lower=y-.148,upper=y+.272;
  if(bucket)for(let i=0;i<bucket.length;i++){
   const k=bucket[i]!,h=faces[k+2]!;
   if(h<lower||h>upper||h<best-.082)continue;
   const p=x-faces[k]!,q=z-faces[k+1]!;
   const u=p*faces[k+3]!+q*faces[k+4]!;
   if(u<-.000001||u>1.000001)continue;
   const v=p*faces[k+5]!+q*faces[k+6]!;
   if(v<-.000001||u+v>1.000001)continue;
   const height=h+u*faces[k+7]!+v*faces[k+8]!;
   if(height<=y+.191&&height>=y-.112)best=Math.max(height,best);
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
