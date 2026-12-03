import { BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, MeshStandardMaterial } from "three";
import type { Clips } from "./catalog.ts";

// The moving nib and newest mark belong to the rig. For completed marks use
// the same stroke paths, in mm from the paper's centre, and its real pen width.
export function marks(clips:Clips){
  const ink=new MeshStandardMaterial({color:0x333654,side:DoubleSide,roughness:1});
  const pages=new Map<string,Mesh>();
  for(const [id,{strokes}] of Object.entries(clips)){
    if(!strokes)continue;
    const points:number[]=[];
    const dot=(x:number,y:number)=>points.push(-.001*x,.73868,.456-.001*y);
    const r=.61;
    for(const path of strokes){
      for(const [i,[x,y]] of path.entries()){
        const theta=Math.PI/4;
        for(let j=0;j<8;j++){
          dot(x,y);
          dot(x+r*Math.cos(j*theta),y+r*Math.sin(j*theta));
          dot(x+r*Math.cos((j+1)*theta),y+r*Math.sin((j+1)*theta));
        }
        if(!i)continue;
        const [u,v]=path[i-1]!;
        const len=Math.hypot(u-x,v-y);
        if(!len)continue;
        const a=r*(v-y)/len, b=r*(x-u)/len;
        dot(x+a,y+b);dot(x-a,y-b);dot(u+a,v+b);
        dot(x-a,y-b);dot(u-a,v-b);dot(u+a,v+b);
      }
    }
    const geo=new BufferGeometry().setAttribute("position",new Float32BufferAttribute(points,3));
    geo.computeVertexNormals();
    const mesh=new Mesh(geo,ink);
    mesh.visible=false;
    pages.set(id,mesh);
  }
  return pages;
}
