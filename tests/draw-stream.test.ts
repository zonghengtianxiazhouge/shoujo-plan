import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import {drawStream} from '../src/life3d/walk/draw-stream.ts';

const webgl={isWebGLRenderer:true} as unknown as T.WebGLRenderer;
const original={} as T.WebGLRenderer;
const scene=new T.Scene(),group=new T.Group(),material=new T.MeshBasicMaterial();
const eye=new T.PerspectiveCamera(),glass=eye.clone(),sun=new T.OrthographicCamera();
glass.layers.enable(3);

function read(batch:T.BatchedMesh){
 const b=batch as unknown as {
  _indirectTexture:T.DataTexture;_multiDrawCount:number;_multiDrawCounts:Int32Array;_multiDrawStarts:Int32Array;
 };
 const n=b._multiDrawCount,t=b._indirectTexture;
 const data=t.image.data;
 assert.ok(data instanceof Uint32Array&&data.length>=n);
 return {texture:t,packet:[data.slice(0,n),b._multiDrawStarts.slice(0,n),b._multiDrawCounts.slice(0,n)]};
}

const capacity = 737;
const visible = [0,1,31,32,63,64,255,256,736];
function street(width:number) {
  const batch = new T.BatchedMesh(capacity,width,144,material);
  batch.perObjectFrustumCulled = batch.sortObjects = false;
  const tower = batch.addGeometry(new T.BoxGeometry());
  const ground = batch.addGeometry(new T.PlaneGeometry(2,2,2,2));
  for (let i=0; i<capacity; i++) {
    batch.addInstance(i%2 ? tower : ground);
    batch.setVisibleAt(i,false);
  }
  return batch;
}

function compare(width:number) {
  const native = street(width), sparse = street(width);
  let selection = new Set<number>();
  drawStream(sparse,(_,set) => {
    for (let i=0; i<capacity; i++) if (selection.has(i)!==sparse.getVisibleAt(i)) set(i,selection.has(i));
  });
  function draw(camera:T.Camera, ids:number[], renderer=webgl) {
    selection = new Set(ids);
    for (let i=0; i<capacity; i++) native.setVisibleAt(i,selection.has(i));
    for (const mesh of [native,sparse]) {
      if (camera===sun) mesh.onBeforeShadow(renderer,scene,eye,camera,mesh.geometry,material,group);
      else mesh.onBeforeRender(renderer,scene,camera,mesh.geometry,material,group);
    }
    const {packet,texture} = read(sparse);
    assert.deepEqual(packet,read(native).packet);
    assert.deepEqual(Array.from(packet[0]!),Array.from(selection).sort((a,b)=>a-b));
    return texture;
  }
  return {draw,native,sparse};
}

for (const width of [128,65536]) {
  test("街景跨视角复用实例纹理，换几何时只重排原始字节范围："+width, () => {
    const {draw,native,sparse} = compare(width);
    const initial = draw(eye,visible);
    const stamp = initial.version;
    assert.ok(initial.image.width*initial.image.height<capacity);
    const mirror = draw(glass,[141,36,3]);
    const shadow = draw(sun,[0,17,31,732]);
    assert.equal(new Set([mirror,shadow,initial]).size,3);
    assert.equal(draw(eye,[...visible].reverse()),initial);
    assert.equal(initial.version,stamp);
    for (const mesh of [native,sparse]) mesh.setGeometryIdAt(31,1);
    assert.equal(draw(eye,visible).version,stamp);
    draw(eye,[]);
    const released:T.DataTexture[] = [];
    const watch = (texture:T.DataTexture) => texture.addEventListener("dispose",()=>{released.push(texture);});
    for (const texture of [initial,mirror,shadow]) watch(texture);
    const grown = draw(eye,Array.from({length:capacity},(_,i)=>i));
    assert.notEqual(grown,initial);
    assert.deepEqual(released,[initial]);
    assert.equal(grown.image.width,read(native).texture.image.width);
    watch(grown);
    draw(eye,visible,original);
    draw(eye,visible);
    sparse.dispose();
    native.dispose();
    assert.equal(released.length,4);
    assert.equal(new Set(released).size,4);
  });
}
