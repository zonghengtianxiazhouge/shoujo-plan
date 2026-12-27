import {Box3,Frustum,Matrix4,Plane,Vector3,Vector4,WebGLCoordinateSystem,
 type Camera,type FrustumArray,type Scene,type Sphere} from 'three';
import {schoolPartitions} from './shadow-cover.ts';
import {cone,margin,type Cone} from './sight-cones.ts';

// Treat the window as an aperture, not as a second observer. A wall need
// not hide a whole tree: it has to hide every part of the tree that could
// reach a glass sample. Neither the main eye's mask nor yesterday's depth
// buffer can prove this in a moving reflection.
type Filter={hides(box:Box3):boolean;covers(sphere:Sphere):boolean};
type Pass=Filter&{camera:Camera;frustum:Frustum};
let active:Pass|undefined,mirror:Camera|undefined;
// Unlike occlusion, the reflected camera's near plane needs no wall.
export function windowCamera(camera:Camera){return mirror===camera;}
export function windowCover(view:Camera|Frustum|FrustumArray):Filter|undefined{
 if(!active||active.camera===view)return active;
 if(!(view instanceof Frustum)||view.planes.length!==6)return;
 for(let i=0;i<6;i++)if(!active.frustum.planes[i]!.equals(view.planes[i]!))return;
 return active;
}

function clearNear({min,max}:Box3,view:Frustum){
 const plane=view.planes[5]!,n=plane.normal;
 return plane.constant+n.x*(n.x>0?min.x:max.x)+n.y*(n.y>0?min.y:max.y)+n.z*(n.z>0?min.z:max.z)>.04;
}

// If the aperture ends at a wall, only the segment from the reflected
// eye to that wall can contribute. A ray grazing one edge may instead
// hit a floor or ceiling. Clip the padded sample rectangle to the open
// side of that edge, and require ONE real slab to close the entire gap.
function enclosed(scene:Scene,camera:Camera,frustum:Frustum,projection:Matrix4,wall:Box3,
 edge:Plane|undefined,left:number,bottom:number,right:number,top:number){
 const eye=camera.position;
 if(!edge)return wall.clone().expandByPoint(eye);
 const caps=schoolPartitions(scene,frustum,true);
 if(!caps?.length)return;
 const p=projection.elements;
 const ray=(x:number,y:number)=>new Vector3((x+p[8])/p[0],(y+p[9])/p[5],-1).applyQuaternion(camera.quaternion);
 const corners=[ray(left,bottom),ray(left,top),ray(right,top),ray(right,bottom)];
 const rays:Vector3[]=[];
 let start=corners[3]!,a=edge.normal.dot(start)+.0001;
 for(const end of corners){
  const b=edge.normal.dot(end)+.0001;
  if((a>=0)!==(b>=0))rays.push(start.clone().lerp(end,a/(a-b)));
  if(b>=0)rays.push(end);
  start=end;a=b;
 }
 if(!rays.length)return;
 const point=new Vector3(),region=new Box3();
 cap:for(let i=0;i<caps.length;i++){
  const {min,max}=caps[i]!.box;
  const rise=min.y-eye.y;
  if(Math.abs(rise)<.5||min.y!==max.y)continue;
  region.copy(wall).expandByPoint(eye);
  // Ray direction is affine in the image. With one sign for dy, the
  // extrema of each coordinate at the slab are at these vertices. Check
  // the actual hits against the oblique clip, not just the slab's box.
  for(let j=0;j<rays.length;j++){
   const direction=rays[j]!;
   const t=rise/direction.y;
   if(!(t>0&&Number.isFinite(t)))continue cap;
   point.copy(eye).addScaledVector(direction,t);
   if(!(point.x>min.x&&point.x<max.x&&point.z>min.z&&point.z<max.z&&
     frustum.planes[5]!.distanceToPoint(point)>.04&&frustum.planes[4]!.distanceToPoint(point)>.04))continue cap;
   region.expandByPoint(point);
  }
  return region;
 }
}

// Use the original projection for texture coordinates. The cropped camera
// is only for checking that the real occluder will be drawn in this pass.
function aperture(scene:Scene,main:Camera,view:Frustum,camera:Camera,projection:Matrix4,
 panes:readonly Box3[],width:number,height:number):Pass|undefined{
 const p=projection.elements;
 if(camera.parent||camera.reversedDepth||camera.coordinateSystem!==WebGLCoordinateSystem||
   main.reversedDepth||main.coordinateSystem!==WebGLCoordinateSystem||!camera.layers.isEnabled(0)||
   !(p[0]>0&&p[5]>0&&p[11]===-1)||p[1]||p[3]||p[4]||p[7]||p[12]||p[13]||p[15])return;
 const walls=schoolPartitions(scene,view);
 if(!walls?.length)return;
 const clip=new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
 const frustum=new Frustum().setFromProjectionMatrix(clip);
 if(!schoolPartitions(scene,frustum))return;
 clip.multiplyMatrices(projection,camera.matrixWorldInverse);
 const eye=camera.position.toArray(),actual=main.position.toArray(),point=new Vector4();
 // Recompute each wall at the exact eye. Only the independent normalized
 // Plane copies below can escape this projection.
 const scratch:Cone=[];
 const coords:number[]=[];
 let left=1,bottom=1,right=-1,top=-1;
 pane:for(const box of panes){
  // The worker's generous swept bounds can include a pane in the next
  // room. Exclude it only behind an intact partition in the real view.
  const {min,max}=box;
  for(let j=0;j<walls.length;j++){
   const wall=walls[j]!;
   if(!view.intersectsBox(wall.box)||!clearNear(wall.box,view))continue;
   const planes=cone(wall.panel,actual,margin,scratch);
   if(planes?.every(({x,y,z,d,ax,ay,az})=>x*(x>0?max.x:min.x)+y*(y>0?max.y:min.y)+
    z*(z>0?max.z:min.z)+.04*(ax+ay+az)<d-.0001))continue pane;
  }
  // Perspective extrema are at corners if w never changes sign.
  for(let i=0;i<8;i++){
   point.set(i&1?min.x-.01:max.x+.01,i&2?min.y-.01:max.y+.01,i&4?min.z-.01:max.z+.01,1).applyMatrix4(clip);
   if(!(point.w>.025))return;
   const x=point.x/point.w,y=point.y/point.w;
   coords.push(x,y);
   left=Math.min(left,x);right=Math.max(right,x);bottom=Math.min(bottom,y);top=Math.max(top,y);
  }
 }
 if(!coords.length)return;
 const inverse=camera.quaternion.clone().invert(),axis=new Vector3();
 // An edge plane through the virtual eye is linear in NDC: a*x+b*y+c.
 // Bound the projected pane, the shader's clamp to the texture edges and
 // three extra texels for floating point projection and bilinear sampling.
 function containsSamples(edge:Plane){
  axis.copy(edge.normal).applyQuaternion(inverse);
  const a=axis.x/p[0],b=axis.y/p[5],c=a*p[8]+b*p[9]-axis.z;
  const u=Math.abs(a),v=Math.abs(b);
  let high=-Infinity;
  for(let i=0;i<coords.length;i+=2)high=Math.max(high,a*coords[i]!+b*coords[i+1]!+c);
  if(a>0?left< -1:right>1)high=Math.max(high,c-u+v);
  if(b>0?bottom< -1:top>1)high=Math.max(high,c+u-v);
  return Math.min(high,c+u+v)+6*(u/width+v/height)<-1e-5;
 }
 let best:{edges:Plane[];wall:Box3}|undefined;
 for(let j=0;j<walls.length;j++){
  const wall=walls[j]!;
  if(!frustum.intersectsBox(wall.box)||!clearNear(wall.box,frustum)||wall.box.distanceToPoint(camera.position)>12)continue;
  const planes=cone(wall.panel,eye,0,scratch);
  if(!planes)continue;
  const keep:Plane[]=[];
  // Always test depth. For every other edge either ALL samples or the
  // ENTIRE object must be inside. Inconclusive cases draw normally.
  for(const {x,y,z,d} of planes){
   const plane=new Plane(new Vector3(x,y,z),-d).normalize();
   if(!keep.length||!containsSamples(plane))keep.push(plane);
   if(keep.length>2)break;
  }
  if(keep.length<=2&&(!best||keep.length<best.edges.length))best={edges:keep,wall:wall.box};
  if(best?.edges.length===1)break;
 }
 if(!best)return;
 const {edges,wall}=best;
 const region=enclosed(scene,camera,frustum,projection,wall,edges[1],
  Math.max(-1,left-6/width),Math.max(-1,bottom-6/height),
  Math.min(1,right+6/width),Math.min(1,top+6/height));
 const bounds=region?.clone().expandByScalar(.1);
 return {camera,frustum,
  covers({center,radius}){
   if(region&&region.distanceToPoint(center)>radius+.4)return true;
   for(const plane of edges)if(plane.distanceToPoint(center)>=-radius-.4)return false;
   return true;
  },
  hides(box){
   if(bounds&&!bounds.intersectsBox(box))return true;
   const {min,max}=box;
   for(const plane of edges){
    const {x,y,z}=plane.normal;
    if(x*(x>0?max.x:min.x)+y*(y>0?max.y:min.y)+z*(z>0?max.z:min.z)+plane.constant>=-.1)return false;
   }
   return true;
  }};
}

// Only inside Reflector's synchronous render. The renderer reuses its
// frustum for shadows and for the main eye; object identity isn't enough.
export function openWindow(...args:Parameters<typeof aperture>){
 const previous=active,outer=mirror;
 active=aperture(...args);
 mirror=args[0].overrideMaterial?undefined:args[3];
 return ()=>{active=previous;mirror=outer;};
}
