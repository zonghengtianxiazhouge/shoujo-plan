export type Surface = { position:Float32Array; index:Uint16Array|Uint32Array };

// Match Three.js computeVertexNormals on the town's packed, indexed meshes.
// Keep the triangle order and round each sum through the Float32 buffer.
// Splitting one mesh across workers would change rounding at shared edges.
function accumulate(n:Float32Array,p:Float32Array,index:Surface["index"]){
  for(let i=0;i<index.length;i+=3){
    const a=3*index[i]!,b=3*index[i+1]!,c=3*index[i+2]!;
    const x=p[a]!-p[b]!,y=p[a+1]!-p[b+1]!,z=p[a+2]!-p[b+2]!;
    const u=p[c]!-p[b]!,v=p[c+1]!-p[b+1]!,w=p[c+2]!-p[b+2]!;
    const nx=v*z-w*y,ny=w*x-u*z,nz=u*y-v*x;
    n[a]!+=nx;n[a+1]!+=ny;n[a+2]!+=nz;
    n[b]!+=nx;n[b+1]!+=ny;n[b+2]!+=nz;
    n[c]!+=nx;n[c+1]!+=ny;n[c+2]!+=nz;
  }
}

export function normals({position,index}:Surface){
  const n=new Float32Array(position.length);
  accumulate(n,position,index);
  for(let i=0;i<n.length;i+=3){
    const x=n[i]!,y=n[i+1]!,z=n[i+2]!;
    const scale=1/(Math.sqrt(x*x+y*y+z*z)||1);
    n[i]=x*scale;n[i+1]=y*scale;n[i+2]=z*scale;
  }
  return n;
}
