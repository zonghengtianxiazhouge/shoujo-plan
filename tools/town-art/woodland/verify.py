"""Verify the published selector, matrices, headroom and line clearance offline."""
import os
import sys

for setting in ('OPENBLAS_NUM_THREADS', 'MKL_NUM_THREADS', 'OMP_NUM_THREADS', 'OPENCV_FOR_THREADS_NUM'):
    os.environ[setting] = '1'
if os.name=='nt':
    import ctypes
    ctypes.windll.kernel32.SetPriorityClass(ctypes.c_void_p(-1),0x40)

from collections import Counter
from io import BytesIO
import json
from math import cos, sin
import subprocess

import numpy as np
import shapely as sh
from PIL import Image

from build import DATA, HERE, selected
from rays import Assembly, transform
sys.path.insert(0,str(HERE.parent/'classroom'))
from wing import original
from sites import Sites, rotate, yards, plan

CHECK = """
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {DoubleSide} from 'three';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {replacesWoodland as test} from './src/life3d/walk/woodland-layout.ts';
import {buildingSlot,woodland,millFiles} from './src/life3d/walk/commute-layout.ts';
const plan=JSON.parse(fs.readFileSync('assets/life3d/plan.json'));
const selected=plan.items.filter(([n,x,y,z])=>test(n,x,z,y));
assert.equal(selected.length,363);
const garden=JSON.parse(fs.readFileSync(0,'utf8'));
const original=/^(tree|leafCrown|dogwoodSprays)/;
assert.deepEqual(selected.filter(([n])=>!original.test(n)).sort(),garden.sort());
const trees=selected.filter(([n])=>n.startsWith('tree'));
assert.equal(trees.length,192);
const pivots=new Map(trees.map(([n,x,y,z])=>[x+':'+z,n]));
for(const [n,x,y,z] of selected){
 assert.equal(buildingSlot(n,x,z,y),woodland,n);
 assert.equal(buildingSlot('mid_'+n,x,z,y),woodland,n);
 assert(!test(n,x,z,y+1));
 const tree=pivots.get(x+':'+z);
 if(n.startsWith('tree'))assert.equal(buildingSlot(n.replace('tree','distantTree'),x,z,y),woodland,n);
 else if(n==='dogwoodSprays')assert.equal(tree,'tree2');
 else if(n.startsWith('leafCrown'))assert.equal(tree,n.replace('leafCrown','tree'));
}
for(const n of ['house8','wheatRows','treeWood8','dogwood','distantTree9','tree00'])assert(!test(n,-720,57,0));
for(const [x,z] of [[-760.001,52],[-627.999,52],[-760,51.999],[-628,196.001]])assert(!test('tree0',x,z,0));
globalThis.self=globalThis;
// Geometry-only pass. Pillow decodes every real embedded bitmap separately.
globalThis.createImageBitmap=async()=>({width:1,height:1});
const entry=millFiles.find(f=>f.slot===woodland);
const bytes=fs.readFileSync('assets/life3d/'+entry.file);
const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
for(const n of entry.required)assert(scene.getObjectByName(n)?.isInstancedMesh,n);
let trunks=0,leaves=0,triangles=0,distinct=0,instances=0;
scene.traverse(o=>{
 if(!o.isMesh)return;
 if(!o.isInstancedMesh)assert(/^WoodlandEarth(Mat|Bund)$/.test(o.name),o.name);
 instances+=o.count??1;
 const m=o.material,g=o.geometry;
 for(const key of ['uv','position','normal','color'])assert(g.attributes[key]);
 assert(m.map&&m.normalMap&&(m.roughnessMap||m.name.startsWith('WoodlandEarth')),o.name);
 if(m.transparent)assert(/^WoodlandEarth(Mat|Root)/.test(o.name));
 if(o.name.startsWith('WoodlandTrunks')){trunks+=o.count;assert.equal(m.alphaTest,0);}
 if(m.alphaTest>0){
  assert.equal(m.side,DoubleSide);
  assert.equal(m.alphaTest,.32);
  if(/^Woodland(Broadleaf|Needles)/.test(o.name))leaves+=o.count;
 }
 triangles+=g.index.count/3*(o.count??1);
 distinct+=g.index.count/3;
});
assert.equal(trunks,192);
assert.equal(leaves,192);
console.log({replaced:selected.length,trunks,leaves,triangles,distinct,instances});
"""


def hardscape():
    """Actual triangles of the road, kerbs, aprons, drains and footways."""
    road = Assembly(DATA/'ultra-paving.glb')
    faces = []
    for mesh in road.glb['meshes']:
        if mesh['name'].startswith('Green'):
            continue
        for item in mesh['primitives']:
            points = road.attr(item['attributes']['POSITION'])
            tri = points[:,[0,2]][road.attr(item['indices']).reshape(-1,3)]
            keep = (tri.max(1)>Sites.lo).all(1)&(tri.min(1)<Sites.hi).all(1)
            if np.any(keep):
                faces.append(tri[keep])
    union = sh.union_all(sh.polygons(np.vstack(faces)),grid_size=.0001)
    sh.prepare(union)
    return union


def check_planting(node,points,matrices,pavement):
    world = points@matrices[:,:,:3].transpose(0,2,1)+matrices[:,None,:,3]
    samples = world.reshape(-1,3)
    samples = samples[samples[:,1]>.012]
    assert not sh.contains_xy(pavement,samples[:,0],samples[:,2]).any(),node
    spa = (samples[:,[0,2]]-[-641.04094,102.01587])@rotate(2.10859).T
    overlap = (np.abs(spa[:,0])<5.32)&(spa[:,1]>.16)&(spa[:,1]<4.49)
    assert not overlap.any(),node


def checks():
    source = Assembly(DATA/'ultra-woodland.glb')
    glb = source.glb
    for image in glb['images']:
        with Image.open(BytesIO(source.buffer(image['bufferView']))) as im:
            im.load()
            assert min(im.size)>=192
            if im.mode=='RGBA':
                alpha = np.asarray(im)[:,:,3]
                assert .17<np.mean(alpha>81)<.79

    roots = selected()
    pavement = hardscape()
    matched = Counter()
    street = {}
    bath = []
    minimum = 10.
    for node in glb['nodes']:
        item = glb['meshes'][node['mesh']]['primitives'][0]
        fields = item['attributes']
        p = source.attr(fields['POSITION'])
        i = source.attr(item['indices']).reshape(-1,3)
        n = source.attr(fields['NORMAL'])
        assert np.isfinite(p).all() and np.max(abs(np.linalg.norm(n,axis=1)-1))<.0001
        a,b,c = p[i].transpose(1,0,2)
        assert np.min(np.linalg.norm(np.cross(b-a,c-a),axis=1))>1.e-11
        name = node['name']
        if 'extensions' not in node:
            assert name in ('WoodlandEarthMat','WoodlandEarthBund')
            continue
        attr = node['extensions']['EXT_mesh_gpu_instancing']['attributes']
        matrices = transform(*(source.attr(attr[k]) for k in ('TRANSLATION','ROTATION','SCALE')))
        assert np.isfinite(matrices).all() and np.linalg.det(matrices[:,:,:3]).min()>1.e-6
        if name.startswith(('WoodlandHerbs','WoodlandFine','WoodlandRoots','WoodlandUnderstory','WoodlandEarthLitter')):
            check_planting(name,p,matrices,pavement)
        if name=='WoodlandCeramicpot2':
            for m in matrices:
                if -642<m[0,3]<-636 and 96<m[2,3]<106:
                    bath.append(float((p@m[:,:3].T+m[:,3])[:,1].min()))
        if not name.startswith(('WoodlandTrunks','WoodlandUnderstory','WoodlandBroadleaf','WoodlandNeedles')):
            continue
        wood = name.startswith('WoodlandTrunks')
        if name=='WoodlandUnderstory':
            assert p[:,1].max()<.55
            continue
        if wood:
            trunk = p[(p[:,1]>.42)&(p[:,1]<1.96)]
            assert np.linalg.norm(trunk[:,[0,2]],axis=1).max()<.48
            assert p[:,1].min()<0
        else:
            minimum = min(minimum,float(p[:,1].min()))
        for m in matrices:
            x,y,z = m[:,3]
            key, = (root for root in roots if abs(root[1]-x)<.00005 and abs(root[2]-z)<.00005)
            matched[key,wood] += 1
            style,_,_,angle = key
            assert y==0 and np.isfinite(m).all()
            u = m[:,0]/np.linalg.norm(m[:,0])
            assert np.linalg.norm(u-[cos(angle),0,-sin(angle)])<.0001
            if name.endswith('Pruned'):
                street.setdefault(style,[]).append(p@m[:,:3].T+m[:,3])
    assert len(matched)==384 and set(matched.values())=={1}
    assert len(bath)==2 and all(abs(y-.118)<.0001 for y in bath)
    print('spa saucers',bath)
    assert minimum>=2.
    print('lowest canopy',round(minimum,3),'m, unique stems',len(matched)//2)
    clearances({k: np.vstack(v) for k,v in street.items()})


def clearances(street):
    # Work in the surveyed street frame. Projections give conservative gaps
    # for the *entire* crowns rather than sampled tip-to-tip distances.
    road = np.array([[.913,0,.407],[0,1,0],[-.407,0,.913]])
    wires = original('wire_87')['p']@road
    plan = json.loads((DATA/'plan.json').read_bytes())
    gap = 999.
    cable = 999.
    for style, points in street.items():
        q = points@road
        lo,hi = q.min(0),q.max(0)
        for name,x,y,z,yaw in plan['items']:
            if name!='house8' or np.hypot(x-points[0,0],z-points[0,2])>12.:
                continue
            rot = np.array([[cos(yaw),0,-sin(yaw)],[0,1,0],[sin(yaw),0,cos(yaw)]])
            house = (original(name)['p']@rot+[x,y,z])@road
            gap = min(gap, max(lo[2]-house[:,2].max(),house[:,2].min()-hi[2]))
        # The lowest conductor and the upper pair follow the same span.
        near = wires[(wires[:,2]>lo[2]-4)&(wires[:,2]<hi[2]+4)]
        for low,high in ((5.,7.),(7.,9.5)):
            line = near[(near[:,1]>low)&(near[:,1]<high)]
            if not len(line):
                continue
            crown = q[q[:,1]>=line[:,1].min()-.48]
            if len(crown):
                cable = min(cable, crown[:,0].min()-line[:,0].max())
    homes = Assembly(DATA/'commute-homes.glb')
    seen = []
    for node in homes.glb['nodes']:
        if node['name'] not in ('HomeRiver01','HomeRiver02'):
            continue
        m = transform(node['translation'],node['rotation'],[1,1,1])[0]
        tree = (street[11]-m[:,3])@m[:,:3]
        shell = np.vstack([homes.attr(prim['attributes']['POSITION']) for i in node['children']
                           for prim in homes.glb['meshes'][homes.glb['nodes'][i]['mesh']]['primitives']])
        overlap = max(tree[:,0].min()-shell[:,0].max(),shell[:,0].min()-tree[:,0].max())
        seen.append(float(overlap))
    assert len(seen)==2 and min(seen)>.54
    print('new house separations',*(round(value,3) for value in seen))
    assert gap>.25 and cable>.49
    print('minimum separations to original roof planes and wires',round(gap,3),round(cable,3))


if __name__=='__main__':
    checks()
    sockets = [row for p,children in yards(plan()) for row in (p,*children)]
    subprocess.run(['node','--input-type=module','-e',CHECK], cwd=DATA.parents[1],
                   input=json.dumps(sockets).encode(),check=True)
