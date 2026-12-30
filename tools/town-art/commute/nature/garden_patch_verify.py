"""Check the two independent infill layers in the original survey frame."""
import os

for key in ('OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','OPENCV_FOR_THREADS_NUM'):
    os.environ[key] = '1'
if os.name=='nt':
    import ctypes
    ctypes.windll.kernel32.SetPriorityClass(ctypes.c_void_p(-1),0x40)

from hashlib import sha256
from io import BytesIO
import subprocess

import numpy as np
from PIL import Image

from garden_patch import Assembly, Bed, DATA, objects, original, rotate


def check_images(model,source):
    signatures = {sha256(source.buffer(i['bufferView'])).digest() for i in source.glb['images']}
    expected = 15 if any(m['name']=='ShioriCeramic' for m in model.glb['materials']) else 12
    assert len(model.glb['images'])==expected
    atlas = None
    for desc in model.glb['images']:
        raw = model.buffer(desc['bufferView'])
        assert sha256(raw).digest() in signatures
        with Image.open(BytesIO(raw)) as image:
            image.load()
            if desc['name']=='WoodlandBroadleafAlbedo':
                atlas = np.array(image.getchannel('A'))
    assert atlas is not None
    return atlas


def sightlines(eye,p,faces,taps,uv,mask):
    """Line-of-sight probes through the actual reading-room window.
    This does not evaluate lighting, mip filtering, walls or other trees.
    """
    d = p-eye
    assert (d[:,2]<-1.).all()
    w = (-98.-eye[2])/d[:,2]
    plane = d[:,:2]*w[:,None]+eye[:2]
    tri = plane[faces]
    lo,hi = tri.min(1),tri.max(1)
    hits = np.zeros(len(taps),dtype=bool)
    for j,q in enumerate(taps):
        keep = ((lo<=q)&(hi>=q)).all(1)
        if not keep.any():
            continue
        pts = tri[keep]
        a,b,c = pts.transpose(1,0,2)
        r,s,t = b-a,c-a,q-a
        def cross(u,v):
            return u[:,0]*v[:,1]-u[:,1]*v[:,0]
        det = cross(r,s)
        factor = 1./np.where(abs(det)<1e-13,np.nan,det)
        u,v = cross(t,s)*factor,cross(r,t)*factor
        bary = np.column_stack((1.-u-v,u,v))
        active = (bary>=0.).all(1)
        if not active.any():
            continue
        if mask is None:
            hits[j] = True
            continue
        indices = faces[keep][active]
        weight = bary[active]*w[indices]
        coords = np.einsum('ijk,ij->ik',uv[indices],weight/weight.sum(1)[:,None])
        x,y = np.floor((coords%1.)*np.array(mask.shape[::-1])).astype(int).T
        hits[j] = (mask[y,x]>=.32*255).any()
    return hits


def location(site,p):
    return (p[:,[0,2]]-site.centre)@site.rot.T


def verify(site,source):
    site.survey()
    model = Assembly(site.out)
    atlas = check_images(model,source)
    tree_count = canopy_count = flowers = stems = pots = 0
    origins = []
    eye = np.array([28.,5.2365,-87.93])
    xs,ys = np.meshgrid(np.linspace(24.47,31.37,37),np.linspace(4.67,6.284,14))
    taps = np.column_stack((xs.ravel(),ys.ravel()))
    hits = np.zeros(len(taps),dtype=bool)
    all_uv = {}
    for mesh in model.glb['meshes']:
        p = mesh['primitives'][0]
        attributes = p['attributes']
        q = model.attr(attributes['POSITION']).astype('d')
        normal = model.attr(attributes['NORMAL'])
        uv = model.attr(attributes['TEXCOORD_0'])
        all_uv[mesh['name']] = uv
        idx = model.attr(p['indices']).reshape(-1,3)
        assert np.isfinite(uv).all() and np.isfinite(q).all() and np.isfinite(normal).all()
        assert abs(np.linalg.norm(normal,axis=1)-1).max()<1e-5
        a,b,c = q[idx].transpose(1,0,2)
        assert np.linalg.norm(np.cross(b-a,c-a),axis=1).min()>1e-12
    for name,copies,p,faces in objects(model,'local'):
        for t in copies:
            assert np.isfinite(t).all() and np.linalg.det(t[:,:3])>.012
            world = p@t[:,:3].T+t[:,3]
            u,v = location(site,world).T
            y = world[:,1]
            if 'Tree' in name or 'Canopy' in name:
                if 'Tree' in name:
                    tree_count += 1
                    assert y.min()<-.03
                    origins.append(tuple(t[[0,2],3]))
                else:
                    canopy_count += 1
                    assert y.min()>2.4 and 7.2<y.max()<8.56
                if site.school:
                    assert v.min()>-3.75 and v.max()<5.7
                    hits |= sightlines(eye,world,faces,taps,all_uv[name],
                                       atlas if 'Canopy' in name else None)
                else:
                    assert v.max()<1.125
                continue
            if 'Riser' in name:
                assert v.max()<1.695 and y.min()<-.018
                assert (abs(y-.074)<1e-6).any()
                for n,x,h,z,a,cx,cz in site.pots:
                    q = original(n)['p']
                    base = q[q[:,1]<.002][:,[0,2]]@rotate(a-site.yaw)+[cx,cz]
                    assert (base[:,0]>.91).all() and (base[:,0]<2.368).all()
                    assert (base[:,1]>1.262).all() and (base[:,1]<1.682).all()
                    assert abs(h-.074)<1e-7
                continue
            potted = 'Pot' in name or (('Blooms' in name or 'Pedicels' in name) and v.min()>1.)
            if potted:
                assert not site.school
                # The measured outer rail sits at 1.870 m. Below its top
                # retain at least 120 mm clear to each leaf and flower.
                assert u.min()>.899 and u.max()<2.379 and v.min()>1.2 and v.max()<1.75
                assert y.min()>.07399 and y.max()<.81
                if name.startswith('ShioriPot') and name[9:].isnumeric():
                    _,x,base,z,a,cx,cz = site.pots[int(name[9:])]
                    assert np.linalg.norm(t[:,3]-[x,base,z])<.000035
                    assert abs(y.min()-.074)<1e-6 and abs(y.max()-.324)<1e-6
                    assert np.hypot(u-cx,v-cz).max()<.196
                    pots += 1
                if 'Leaves' in name:
                    assert y.min()>.324
                if 'Pot' in name:
                    continue
            else:
                l,r,b,h = site.bounds
                assert u.min()>l-.0001 and u.max()<r+.0001 and v.min()>b-.0001 and v.max()<h+.0001
            if 'Earth' in name:
                assert y.min()>-.018 and y.max()<.05
            if 'Understory' in name:
                assert y.max()<.362 and y.min()<.043
            if 'Hedge' in name:
                assert y.max()<1.0 and abs(v).max()<.57
            if 'Stems' in name:
                assert y.min()<-.018
                base = np.column_stack([u,v])[y<.01]
                for *_,x,z in site.hedges:
                    assert (np.linalg.norm(base-[x,z],axis=1)<.311).any()
            if 'Blooms' in name:
                flowers += 1
                assert any(np.linalg.norm(t[:,3]-[x,h,z])<.000035 for _,x,h,z,*_ in site.flowers+site.potflowers)
            if 'Pedicels' in name:
                stems += 1
    assert tree_count==canopy_count==len(site.trees)
    for _,x,_,z,*_ in site.trees:
        assert min(np.linalg.norm(np.array(p)-[x,z]) for p in origins)<.000035
    assert pots==len(site.pots)
    assert flowers==stems==len(site.flowers)+len(site.potflowers)
    if site.school:
        print('Reading-room probes intercepted by these five trees',hits.sum(),'/',len(taps))
        assert .21<hits.mean()<.97
    print(site.name,tree_count,'trees,',flowers,'flower heads,',sha256(site.out.read_bytes()).hexdigest())


CHECK = """
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {replacesShioriGarden,replacesLibraryGarden} from './src/life3d/walk/garden-layout.ts';
import {buildingSlot,commuteSlot,commuteFiles,campusFiles,interiors,campus} from './src/life3d/walk/commute-layout.ts';
const plan=JSON.parse(fs.readFileSync('assets/life3d/plan.json'));
globalThis.self=globalThis;
globalThis.createImageBitmap=async()=>({width:1,height:1});
for(const [name,filter,count,registry,slot] of [
 ['Shiori',replacesShioriGarden,57,commuteFiles,interiors],
 ['Library',replacesLibraryGarden,92,campusFiles,campus]
]){
 const selected=plan.items.filter(([n,x,y,z])=>filter(n,x,z,y));
 assert.equal(selected.length,count);
 const filename='ultra-'+name.toLowerCase()+'-garden.glb';
 const entry=registry.find(row=>row.file===filename);
 for(const [n,x,y,z] of selected){
  assert(!commuteSlot(n,x,z));
  assert(!filter(n,x,z,y+1));
  assert(!filter('pot0',x,z,y));
  if(n.startsWith('pot')){
   assert(!filter('pot'+(n==='pot1'?'3':'1'),x,z,y));
   assert(!filter(n,x+.35,z,y));
  }
  if(entry){
   assert.equal(buildingSlot(n,x,z,y),slot);
   if(n.startsWith('tree'))assert.equal(buildingSlot(n.replace('tree','distantTree'),x,z,y),slot);
  }
 }
 const bytes=fs.readFileSync('assets/life3d/'+filename);
 const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
 for(const key of entry?.required??['Tree','Hedge','Earth'].map(key=>name+key)){
  assert(scene.getObjectByName(key)?.isMesh,key);
 }
 let triangles=0,instances=0;
 scene.traverse(o=>{
  if(!o.isMesh)return;
  const m=o.material,g=o.geometry;
  for(const k of ['position','normal','uv','color'])assert(g.attributes[k]);
  assert(m.map&&m.normalMap&&m.roughnessMap);
  assert.equal(m.transparent,m.name==='WoodlandEarthMat');
  assert.equal(m.alphaTest,m.name==='WoodlandBroadleaf'?.32:0);
  if(o.isInstancedMesh)instances+=o.count;
  triangles+=g.index.count/3*(o.count??1);
 });
 console.log({name,triangles,instances,count,registered:!!entry});
}
"""


if __name__=='__main__':
    source = Assembly(DATA/'ultra-woodland.glb')
    for school in (False,True):
        verify(Bed(school),source)
    subprocess.run(['node','--input-type=module','-e',CHECK],cwd=DATA.parents[1],check=True)
