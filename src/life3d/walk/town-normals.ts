import { BufferAttribute, BufferGeometry } from "three";

export type Surface = { position:Float32Array; index:Uint16Array|Uint32Array };

// Use the project's own Three.js version and the same accumulation order.
// No partial sums across workers: one mesh belongs to exactly one batch.
export function normals({position,index}:Surface) {
  const geometry=new BufferGeometry();
  geometry.setAttribute("position",new BufferAttribute(position,3));
  geometry.setIndex(new BufferAttribute(index,1));
  geometry.computeVertexNormals();
  return geometry.getAttribute("normal").array as Float32Array;
}
