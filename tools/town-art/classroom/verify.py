"""Verify the production selector, real GLB geometry and embedded image data.

Use the project's Node and Three.js without starting the application or a GL
context. Pixel data is decoded separately with Pillow.
"""
import os
for name in ('OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','OMP_NUM_THREADS','OPENCV_FOR_THREADS_NUM'):
    os.environ[name]='1'
if os.name=='nt':
    import ctypes
    ctypes.windll.kernel32.SetPriorityClass(ctypes.c_void_p(-1),0x40)
from io import BytesIO
import json
import struct
import subprocess
from PIL import Image
from workshop import DATA, ITEMS


def images():
    with (DATA/'ultra-classroom.glb').open('rb') as file:
        magic,version,total,length,kind=struct.unpack('<5I',file.read(20))
        assert (magic,version,kind)==(0x46546c67,2,0x4e4f534a)
        doc=json.loads(file.read(length))
        size,kind=struct.unpack('<2I',file.read(8))
        offset=file.tell()
        assert total==offset+size and kind==0x004e4942
        for entry in doc['images']:
            b=doc['bufferViews'][entry['bufferView']]
            file.seek(offset+b.get('byteOffset',0))
            with Image.open(BytesIO(file.read(b['byteLength']))) as im:
                im.load()
                assert min(im.size)>=256 and im.mode in ('RGB','RGBA','L')
        print('decoded images',len(doc['images']))


CHECK=r"""
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {Raycaster,Vector3,DoubleSide} from 'three';
import {replacesClassroom as indoor} from './src/life3d/walk/classroom-layout.ts';
import {replacesCampus as outdoor} from './src/life3d/walk/campus-layout.ts';
import {buildingSlot,campus} from './src/life3d/walk/commute-layout.ts';
const plan=JSON.parse(fs.readFileSync('assets/life3d/plan.json'));
const expected=JSON.parse(fs.readFileSync(0,'utf8'));
const selected=([n,x,y,z])=>indoor(n,x,z,y);
const actual=plan.items.filter(selected);
assert.deepEqual(actual,expected);
assert.equal(plan.doors.some(selected),false);
for(const [name,x,y,z] of actual){
 assert(!outdoor(name,x,z,y),name);
 assert.equal(buildingSlot(name,x,z,y),campus,name);
}
const models=[];
globalThis.self=globalThis;
// GLTFLoader only needs a placeholder for the CPU geometry check.
globalThis.createImageBitmap=async()=>({width:1,height:1});
const raw=fs.readFileSync('assets/life3d/ultra-classroom.glb');
const {scene}=await new GLTFLoader().parseAsync(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),'');
scene.updateMatrixWorld(true);
let triangles=0;
scene.traverse(o=>{
 if(!o.isMesh)return;
 const geo=o.geometry,m=o.material;
 assert(m.name && geo.attributes.normal && geo.attributes.color,o.name);
 if(m.map||m.roughnessMap||m.normalMap)assert(geo.attributes.uv,o.name);
 o.material.side=DoubleSide;
 triangles+=geo.index.count/3*(o.count??1);
 models.push(o);
});
const cast=(start,dir,range)=>new Raycaster(new Vector3(...start),new Vector3(...dir),.0001,range).intersectObjects(models,false);
for(const x of [83.186,83.62,84.111,84.6,85.023]){
 for(const y of [.054,.802,1.602,2.21]){
  const blocked=cast([x,y,-125.27],[0,0,-1],1.209);
  assert.equal(blocked.length,0,blocked[0]?.object.name);
 }
}
for(const [x,z,name,y] of [[84.111,-125.785,'Gym_gym_door_metal',.0325],
 [84.1,-127.11,'GymCourt_maple',.029],[126.781,-96.839,'fieldStand0_enamel',.386],
 [135.1,-102,'athletics0_track',.024],[125.8,-120.455,'FieldWalk_grit',.021],
 [119.48,-101.31,'FieldWalk_grit',.02],[195,-108,'athletics0_turf',.031]]){
 const hit=cast([x,1.795,z],[0,-1,0],2.75)[0];
 assert.equal(hit.object.name,name);
 assert(Math.abs(hit.point.y-y)<.001,name);
}
console.log({replaced:actual.length,meshes:models.length,triangles});
"""


if __name__=='__main__':
    images()
    # Glass placements register the new curtains. Runtime keeps the old panes.
    rows=[q for q in ITEMS if q[0]!='Glass4498x2399']
    subprocess.run(['node','--input-type=module','-e',CHECK],cwd=DATA.parents[1],
                   input=json.dumps(rows).encode(),check=True)
