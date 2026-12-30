"""Offline loader, rooting and pavement checks for the west street lawn."""
import os
for key in ('OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','OMP_NUM_THREADS','OPENCV_FOR_THREADS_NUM'):
    os.environ[key] = '1'
if os.name=='nt':
    import ctypes
    ctypes.windll.kernel32.SetPriorityClass(ctypes.c_void_p(-1),0x40)

from hashlib import sha256
from io import BytesIO
import subprocess

import numpy as np
from PIL import Image

from lawns import Assembly, DATA, West, objects, mix, rotate


class Survey(West):
    # Rebuild on a different grid so approval does not depend on the same
    # pixel rounding as the original hand-off and the blade placement.
    ppu = 48.
    shape = tuple(((West.hi-West.lo)*ppu).astype(int)[::-1])

    def road(self, fixed):
        self.fixed = fixed
        self.triangles = []
        self.circles = []
        super().road(fixed)

    def tiles(self, mask, tri, value=1):
        if mask is self.fixed:
            use = (tri.max(1)>=self.lo).all(1)&(tri.min(1)<=self.hi).all(1)
            if use.any():
                self.triangles.append(tri[use])
        super().tiles(mask,tri,value)

    def box(self, mask, x,z,w,d,a,u=0.,v=0.):
        if mask is self.fixed:
            p = (self.corners*[w*.5,d*.5]+[u,v])@rotate(a)+[x,z]
            self.triangles.append(p[[[0,1,2],[0,2,3]]])
        super().box(mask,x,z,w,d,a,u,v)

    def disk(self, mask, x,z,radius):
        if mask is self.fixed:
            self.circles.append((x,z,radius))
        super().disk(mask,x,z,radius)

    def clear(self, points, soil):
        # A raster cell may straddle a corner by a few millimetres. For each
        # flagged ground sample, resolve the exact triangle or circular bed.
        footprint = self.foot if soil else self.hard
        flagged = self.at(footprint,points[:,0],points[:,2])==0.
        if not flagged.any():
            return True
        if not soil:
            return False
        tri = np.vstack(self.triangles)
        low,high = tri.min(1),tri.max(1)
        x,z,r = np.asarray(self.circles).T
        for pt in points[flagged][:,[0,2]]:
            if np.any((x-pt[0])**2+(z-pt[1])**2<=r**2):
                return False
            sample = tri[(low[:,0]<=pt[0])&(low[:,1]<=pt[1])&
                         (high[:,0]>=pt[0])&(high[:,1]>=pt[1])]
            edge = np.roll(sample,-1,axis=1)-sample
            rel = pt-sample
            cross = edge[:,:,0]*rel[:,:,1]-edge[:,:,1]*rel[:,:,0]
            if np.any((cross>0).all(1)|(cross<0).all(1)):
                return False
        return True


def verify():
    sites = Survey()
    lawn = Assembly(DATA/'ultra-lawns.glb')
    motifs = set()
    for image in lawn.glb['images']:
        raw = lawn.buffer(image['bufferView'])
        with Image.open(BytesIO(raw)) as img:
            img.load()
            assert min(img.size)>=192
        motifs.add(sha256(raw).digest())
    assert len(motifs)==9
    woodland = Assembly(DATA/'ultra-woodland.glb')
    assert motifs.issubset({sha256(woodland.buffer(i['bufferView'])).digest()
                             for i in woodland.glb['images']})
    del woodland
    for name,mats,p,faces in objects(lawn,'ultra-lawns'):
        assert np.isfinite(mats).all() and np.min(np.linalg.det(mats[:,:,:3]))>1.e-6
        a,b,c = p[faces].transpose(1,0,2)
        assert np.min(np.linalg.norm(np.cross(b-a,c-a),axis=1))>1.e-10
        soil = name=='WoodlandEarthWest'
        for i in range(0,len(mats),1000):
            m = mats[i:i+1000]
            world = p@m[:,:,:3].transpose(0,2,1)+m[:,None,:,3]
            x,y,z = world.reshape(-1,3).T
            assert x.min()>=sites.lo[0] and x.max()<=sites.hi[0]
            assert z.min()>=sites.lo[1] and z.max()<=sites.hi[1]
            assert y.min()>-.041 and y.max()<.333
            assert sites.clear(world.reshape(-1,3),soil),name
            # Mid-face checks catch oblique triangles near the drains.
            centres = world[:,faces].mean(2).reshape(-1,3)
            assert sites.clear(centres,soil),name
            if soil or name=='WestFallenLeaf':
                continue
            # Check every instance, including the rolled shoulder where the
            # surface reverts to the pre-existing town lawn beneath it.
            j = p[:,1].argmin()
            x,y,z = world[:,j].T
            q = sites.field(x,z)
            raw = sites.grass_y(x,z)
            fade = q['use']*mix((q['gap']-.054)/.213)
            support = raw+fade*(q['grade']-raw)
            assert (y-support<.004).all(),(name,(y-support).max())
    roots = np.array(sites.trees)
    near = sites.at(sites.foot,roots[:,0],roots[:,1])>.26
    assert len(roots)==28 and near.sum()==24
    print('public grass around',near.sum(),'trees. Compacted yards retained at',(~near).sum())


LOADER = """
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {DoubleSide} from 'three';
import {commuteFiles} from './src/life3d/walk/commute-layout.ts';
const entry=commuteFiles.find(f=>f.file==='ultra-lawns.glb');
const bytes=fs.readFileSync('assets/life3d/'+entry.file);
globalThis.self=globalThis;
globalThis.createImageBitmap=async()=>({width:1,height:1});
const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
for(const key of entry.required) assert(scene.getObjectByName(key)?.isMesh,key);
let instances=0,triangles=0,unique=0;
scene.traverse(o=>{
 if(!o.isMesh)return;
 const g=o.geometry,m=o.material;
 for(const key of ['uv','position','normal','color'])assert(g.attributes[key]);
 assert(m.map&&m.normalMap&&m.roughnessMap);
 if(o.name==='WoodlandEarthWest'){
  assert.equal(m.name,'WoodlandEarthMat');assert(m.transparent);
 }else if(o.name.startsWith('WestTurf')){
  assert.equal(m.name,'WoodlandFernSedge');assert.equal(m.alphaTest,.32);
  assert.equal(m.side,DoubleSide);assert(o.isInstancedMesh);
 }else{
  assert.equal(m.name,'Lawn blades');assert.equal(m.alphaTest,0);
 }
 if(o.isInstancedMesh)instances+=o.count;
 unique+=g.index.count/3;
 triangles+=g.index.count/3*(o.count??1);
});
console.log({instances,triangles,unique});
"""


if __name__=='__main__':
    verify()
    subprocess.run(['node','--input-type=module','-e',LOADER], cwd=DATA.parents[1],check=True)
