"""Offline geometry, original registration, rail clearance and loader checks."""
import os

for option in ('OMP_NUM_THREADS','MKL_NUM_THREADS','OPENBLAS_NUM_THREADS','OPENCV_FOR_THREADS_NUM'):
    os.environ[option] = '1'
if os.name=='nt':
    import ctypes
    ctypes.windll.kernel32.SetPriorityClass(ctypes.c_void_p(-1),0x40)

from collections import defaultdict
from hashlib import sha256
from io import BytesIO
import subprocess

import numpy as np
from PIL import Image
from bankside_land import Assembly, Bank, DATA, HI, LO, objects, original, rotate, roots
from nature.gltf import unit


class Survey(Bank):
    ppu = 28.
    shape = tuple(((HI-LO)*ppu).astype(int)[::-1])


def textures(model):
    older = Assembly(DATA/'ultra-woodland.glb')
    hashes = {sha256(older.buffer(i['bufferView'])).digest() for i in older.glb['images']}
    for spec in model.glb['images']:
        raw = model.buffer(spec['bufferView'])
        assert sha256(raw).digest() in hashes
        with Image.open(BytesIO(raw)) as im:
            im.load()
            assert min(im.size)>=192
    print(len(model.glb['images']),'verified project textures')


def clearances(trees):
    # Conservative projection of the full shape onto the axis between
    # obstacles. The street feed and nearest eave both have trained crowns.
    wire = original('wire_87')['p']
    p = trees[-656.20029]
    wire = wire[(wire[:,2]<36.)&(wire[:,1]<p[:,1].max()+.34)]
    axis = unit(np.array([.949,0.,-.315]))
    gap = (p@axis).min()-(wire@axis).max()
    assert gap>.85
    print('wire separation',round(gap,3))
    homes = Assembly(DATA/'commute-homes.glb')
    neighbours = ((-607.052,'HomeRiver03',[.76,0.,.65]),(-609.4714,'HomeRiver04',[-.667,0.,-.745]))
    roof = defaultdict(list)
    for n,m,p,_ in objects(homes,'river'):
        for _,key,_ in neighbours:
            if n.startswith(key):
                roof[key].append(p@m[0,:,:3].T+m[0,:,3])
    for x,key,v in neighbours:
        axis = unit(np.array(v))
        gap = (trees[x]@axis).min()-(np.vstack(roof[key])@axis).max()
        assert gap>.75
        print(key,'separation',round(gap,3))


def verify():
    survey = Survey()
    model = Assembly(DATA/'ultra-bankside.glb')
    textures(model)
    selected = roots()
    trees = defaultdict(list)
    low = 10.
    separation = defaultdict(lambda:1000.)
    for name,mats,p,f in objects(model,'bankside'):
        a,b,c = p[f].transpose(1,0,2)
        assert np.min(np.linalg.norm(np.cross(b-a,c-a),axis=1))>1.e-10
        assert np.isfinite(mats).all() and np.min(np.linalg.det(mats[:,:,:3]))>1.e-6
        trunk = name.startswith('BanksideTrunks')
        tree = trunk or name.startswith('BanksideCrown')
        solid = name in ('WoodlandEarthBank','BanksideGravel','BanksideLitter')
        if tree:
            low = min(low,p[:,1].min()) if not trunk else low
            for m in mats:
                _,x,z,yaw = next(r for r in selected if abs(r[1]-m[0,3])<.00005)
                assert abs(z-m[2,3])<.00005 and m[1,3]==0.
                assert np.max(np.abs(m[[0,2],0]-rotate(yaw)[0]))<.0001
                trees[x].append(p@m[:,:3].T+m[:,3])
        for start in range(0,len(mats),1152):
            group = mats[start:start+1152]
            world = p@group[:,:,:3].transpose(0,2,1)+group[:,None,:,3]
            sample = world.reshape(-1,3)
            x,y,z = sample.T
            rail = np.abs(survey.track(x,z))
            key = ('grove' if tree else 'soil' if name=='WoodlandEarthBank' else
                   'gravel' if name=='BanksideGravel' else 'stems')
            separation[key] = min(separation[key],float(rail.min()))
            for cx,cz,yaw in survey.crossings:
                near = (np.abs(x-cx)<8.)&(np.abs(z-cz)<8.)
                gate = (sample[near][:,[0,2]]-[cx,cz])@rotate(yaw).T
                assert not ((np.abs(gate)<[5.658,4.295]).all(1)).any(),name
            if trunk:
                ground = y<.7
                assert (survey.at(survey.lane,x[ground],z[ground])>.18).all()
            if tree:
                continue
            assert x.min()>=LO[0] and x.max()<=HI[0] and z.min()>=LO[1] and z.max()<=HI[1]
            assert y.max()<.433 and (y[rail<7.12]<.274).all()
            fixed = survey.foot if solid else survey.hard
            disputed = survey.at(fixed,x,z)==0.
            if disputed.any():
                # Rounded pixels on the outside of the 351 mm root collar.
                # Resolve them analytically. Nothing at a road, fence, old
                # grass socket, crossing or ballast edge receives a waiver.
                assert not solid and np.all(rail[disputed]>4.),name
                assert (survey.at(survey.foot,x[disputed],z[disputed])>1.).all(),name
                centres = np.asarray(survey.trees)[:,:2]
                dr = sample[disputed][:,None,[0,2]]-centres[None]
                distances = np.linalg.norm(dr,axis=2).min(1)
                assert ((distances>.351)&(distances<.455)).all(),(name,distances)
            centres = world[:,f].mean(2).reshape(-1,3)
            assert (survey.at(fixed,centres[:,0],centres[:,2])>0).all(),name
    assert len(trees)==31 and all(len(v)==2 for v in trees.values())
    assert low>=2.
    assert separation['soil']>2.05 and separation['gravel']>2.09
    assert separation['grove']>3.29 and separation['stems']>3.12
    print('headroom',round(float(low),3),'minimum distance to line',
          {k:round(v,3) for k,v in separation.items()})
    clearances({k:np.vstack(v) for k,v in trees.items()})


CHECK = """
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {DoubleSide} from 'three';
import {replacesBankside as test} from './src/life3d/walk/bankside-layout.ts';
import {replacesWoodland} from './src/life3d/walk/woodland-layout.ts';
import {buildingSlot,millFiles,woodland} from './src/life3d/walk/commute-layout.ts';

const plan=JSON.parse(fs.readFileSync('assets/life3d/plan.json'));
const rows=plan.items.filter(([name,x,y,z])=>test(name,x,z,y));
const trees=rows.filter(([name])=>name.startsWith('tree'));
assert.equal(rows.length,57);
assert.equal(trees.length,31);
for(const [name,x,y,z] of rows){
 assert(!replacesWoodland(name,x,z,y));
 assert(!test(name,x,z,1));
 assert.equal(buildingSlot(name,x,z,y),woodland);
 assert.equal(buildingSlot('mid_'+name,x,z,y),woodland);
 if(name.startsWith('tree'))assert.equal(buildingSlot(name.replace('tree','distantTree'),x,z,y),woodland);
 else assert(trees.some(([stem,u,_,v])=>u===x&&v===z&&
    stem===(name==='dogwoodSprays'?'tree2':name.replace('leafCrown','tree'))));
}
for(const key of ['rail','railwalk','willow','treeWood4','signal','lamp','fence','grate','drive']){
 assert(!test(key,-642,5,0));
}
for(const [x,z] of [[-628,52],[-629,65],[-680,4],[-674,-14.001],[-573.99,108],[-599,124.01]]){
 assert(!test('tree0',x,z,0));
}
globalThis.self=globalThis;
globalThis.createImageBitmap=async()=>({width:1,height:1});
const entry=millFiles.find(file=>file.file==='ultra-bankside.glb');
const bytes=fs.readFileSync('assets/life3d/'+entry.file);
const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
for(const key of entry.required)assert(scene.getObjectByName(key)?.isMesh,key);
let count=0,triangles=0,unique=0,trunks=0,leaves=0;
scene.traverse(o=>{
 if(!o.isMesh)return;
 const m=o.material,g=o.geometry;
 for(const key of ['position','normal','uv','color'])assert(g.attributes[key]);
 assert(m.map&&m.normalMap&&m.roughnessMap);
 if(o.name.startsWith('BanksideTrunks'))trunks+=o.count;
 if(o.name.startsWith('BanksideCrown'))leaves+=o.count;
 if(m.alphaTest>0){assert.equal(m.alphaTest,.32);assert.equal(m.side,DoubleSide);}
 if(m.transparent)assert.equal(o.name,'WoodlandEarthBank');
 if(o.isInstancedMesh)count+=o.count;
 unique+=g.index.count/3;triangles+=g.index.count/3*(o.count??1);
});
assert.equal(trunks,31);assert.equal(leaves,31);
console.log({trunks,leaves,count,triangles,unique});
"""


if __name__=='__main__':
    verify()
    subprocess.run(['node','--input-type=module','-e',CHECK],cwd=DATA.parents[1],check=True)
