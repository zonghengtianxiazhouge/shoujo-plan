import {Box3,Matrix4,Vector4,type Camera} from 'three';

// Integer texel rectangle on the original render target. For a box wholly
// in front of the eye each extremum of x/w or y/w is attained at a corner.
// Never divide across the eye plane. In that case keep the full reflection.
export function windowRegion(boxes:readonly Box3[],view:Matrix4,width:number,height:number){
 const point=new Vector4();
 let x0=1,y0=1,x1=-1,y1=-1;
 if(!boxes.length)return;
 for(const {min,max} of boxes)for(let i=0;i<8;i++){
  point.set(i&1?min.x:max.x,i&2?min.y:max.y,i&4?min.z:max.z,1).applyMatrix4(view);
  if(!(point.w>.025))return;
  const x=point.x/point.w,y=point.y/point.w;
  x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);
 }
 // The shader clamps out-of-range samples to the edge. Keep that texel,
 // bilinear neighbours and a guard band for raster and projection error.
 const l=Math.max(0,Math.floor((1+x0)*width*.5)-12);
 const b=Math.max(0,Math.floor((1+y0)*height*.5)-12);
 const r=Math.min(width,Math.ceil((1+x1)*width*.5)+12);
 const t=Math.min(height,Math.ceil((1+y1)*height*.5)+12);
 const w=r-l,h=t-b;
 if(!(w*h<.8*width*height))return;
 return new Vector4(l,b,w,h);
}

// Shrinking a viewport alone would downsample. Apply its exact inverse in
// clip space: fragment centres, pixel footprints, oblique depth and the
// texture matrix used by the glass shader remain in the original grid.
export function focusWindow(camera:Camera,width:number,height:number,rect:Vector4){
 const {x,y,z:w,w:h}=rect;
 camera.projectionMatrix.premultiply(new Matrix4().set(
  width/w,0,0,(width-2*x-w)/w,
  0,height/h,0,(height-2*y-h)/h,
  0,0,1,0, 0,0,0,1));
}
