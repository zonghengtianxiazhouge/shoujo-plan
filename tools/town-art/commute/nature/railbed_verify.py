"""Single-threaded offline clearance, registration and Three.js import checks."""
import os
import subprocess
from hashlib import sha256
from io import BytesIO

for key in ('OPENBLAS_NUM_THREADS','OPENCV_FOR_THREADS_NUM','OMP_NUM_THREADS','MKL_NUM_THREADS'):
    os.environ[key] = '1'
if os.name=='nt':
    import ctypes
    ctypes.windll.kernel32.SetPriorityClass(ctypes.c_void_p(-1),0x40)

import numpy as np
from PIL import Image
from railbed import Track, OUT
from bankside_land import Assembly, DATA, objects, original, plan


def stations(track):
    path = np.array(track.plan['rail'])
    path = path[(-701.<path[:,0]) & (path[:,0]<-618.),:2]
    d = path[1:]-path[:-1]
    def error(p):
        delta = p[:,None]-path[None,:-1]
        projection = np.clip((delta*d).sum(2)/(d*d).sum(1),0.,1.)
        return np.linalg.norm(delta-projection[:,:,None]*d,axis=2).min(1).max()
    u = np.linspace(track.start,track.end,2049)
    p = np.array([track.frame(x).origin[::2] for x in u])
    old = np.array([track.sections[j](x-track.stations[j],0.,0.)[::2]
                    for x in u for j in [min(5,int((x-track.start)/12.))]])
    assert error(p)<.030 and error(p)<error(old)
    print('Peak alignment error in mm, old/new',round(1000*error(old),3),round(1000*error(p),3))
    for u, side, offset in ((track.start,0,6.),(track.end,-1,-6.)):
        a = track.frame(u)
        b = track.original[side]
        for v in (-.5335,.5335,-.381,.381):
            assert np.allclose(a(0.,0.,v),b(offset,0.,v),rtol=0.,atol=1e-7)
    for x, f in zip(track.stations,track.sections):
        assert np.allclose(track.frame(x).origin,f.origin,atol=.00002,rtol=0.)


def material_check(model):
    doc = model.glb
    assert len(doc['images'])==15
    for image in doc['images']:
        with Image.open(BytesIO(model.buffer(image['bufferView']))) as im:
            im.load()
            assert im.mode=='RGB' and min(im.size)>=320
    for mesh in doc['meshes']:
        primitive, = mesh['primitives']
        i = primitive['attributes']
        pos = model.attr(i['POSITION']).astype('d')
        normal = model.attr(i['NORMAL'])
        uv = model.attr(i['TEXCOORD_0'])
        idx = model.attr(primitive['indices']).reshape(-1,3)
        assert np.isfinite(uv).all() and np.ptp(uv)>0
        assert idx.max()<len(pos)
        assert np.isfinite(pos).all() and np.isfinite(normal).all()
        assert np.abs(np.linalg.norm(normal,axis=1)-1.).max()<1e-5
        tri = pos[idx]
        n = np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0])
        n /= np.linalg.norm(n,axis=1)[:,None]
        assert np.all((normal[idx]*n[:,None]).sum(2)>.04),mesh['name']


def registration(model,track):
    pieces = original('rail')['p']
    crossing = original('railwalk')['p']
    rail_y = pieces[pieces[:,1]<.24,1].max()
    overhead = pieces[pieces[:,1]>5.,1]
    assert abs(rail_y-.1735)<1e-6 and abs(crossing[:,1].max()-.1875)<1e-6
    road_levels = [.1695,.1725,.1765,.1775,.184,.1865,.1875]
    for val in road_levels:
        assert np.any(np.abs(crossing[:,1]-val)<1e-6)
    m = np.array((track.deck.x,track.deck.y,track.deck.z)).T
    def local(p):
        return (np.asarray(p)-track.deck.origin)@m
    signals = np.array([local([x,y,z])[::2] for name,x,y,z,a in track.plan['items']
                        if name=='signal' and abs(x-track.deck.origin[0])<9.])
    assert len(signals)==4
    head = []
    heights = {}
    hangers = []
    sleepers = []
    socket_count = 0
    for name,copies,pos,idx in objects(model,'railbed'):
        key = name.split('_')[0]
        for transform in copies:
            assert np.all(np.isfinite(transform))
            assert abs(np.linalg.det(transform[:,:3])-1.)<1e-5
            p = pos@transform[:,:3].T+transform[:,3]
            uvw = local(p)
            u, y, v = uvw.T
            assert np.all((np.abs(uvw[:,[0,2],None]-signals.T)>np.array([.51,.62])[:,None]).any(1))
            assert np.all((np.abs(u)<5.121) | (np.abs(v)<2.28))
            assert np.all((np.abs(u)>5.121) | (np.abs(v)<2.421))
            heights[key] = max(heights.get(key,0.),y.max())
            if key=='RailRunning':
                head.append(p)
            elif key=='RailContact':
                assert abs(y.min()-overhead.min())<1e-6
                assert abs(y.max()-overhead.max())<1e-6
            elif key=='RailHangers':
                hangers.append(transform[:,3])
                assert y.min()>5.17
            elif key=='RailSocket':
                socket_count += 1
                assert y.max()<.1765 and y.min()>.153
            elif key.startswith('RailSleeper'):
                sleepers.append(tuple(transform[:,3]))
                assert abs(y.max()-.0945)<1e-6 and abs(u).min()>5.12
            elif key=='RailDeck':
                for mask, expected in ((abs(v)<.441,.1725),(abs(v)>.626,.1765)):
                    assert abs(y[mask].max()-expected)<1e-6
            elif key.startswith('RailRock'):
                assert y.max()<.116 and abs(u).min()>5.12
            if key not in ('RailHangers','RailContact'):
                assert y.max()<.18751
                assert np.all((abs(u)<5.166) | (y<rail_y+.00001))
    for name,h in [('RailRunning',.1865),('RailPressureStrip',.184),('RailApproach',.1695),
                   ('RailGuides',.1875),('RailCess',.1455)]:
        assert abs(heights[name]-h)<1e-6, (name,heights[name])
    assert len(hangers)==72 and socket_count==120 and len(sleepers)==len(track.ties)==97
    refs = [track.frame(u).origin for u in track.ties]
    assert np.linalg.norm(np.array(sorted(sleepers))-np.array(sorted(refs)),axis=1).max()<.00004
    pts = np.vstack(head)
    for u,axis,h in [(track.start,.5335,rail_y),(track.end,.5335,rail_y),(0.,.533,.1865)]:
        f = track.frame(u)
        x,y,z = ((pts-f.origin)@np.array([f.x,f.y,f.z]).T).T
        peak = z[(abs(x)<.0001)&(abs(y-h)<1e-6)]
        for s in (-1,1):
            edge = peak[s*peak>0]
            assert len(edge)>=2
            assert abs((edge.min()+edge.max())*.5-s*axis)<.00008
    print('6 rail sections, 97 sleepers, 120 countersinks, 72 hangers, all bearing levels verified')


CHECK = """
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {replacesRailbed as test} from './src/life3d/walk/railbed-layout.ts';
import {buildingSlot,millFiles,woodland} from './src/life3d/walk/commute-layout.ts';
const plan=JSON.parse(fs.readFileSync('assets/life3d/plan.json'));
const rows=plan.items.filter(([n,x,y,z])=>test(n,x,z,y));
assert.equal(rows.length,7);
assert.equal(rows.filter(([n])=>n==='rail').length,6);
assert.equal(rows.filter(([n])=>n==='railwalk').length,1);
const filename='ultra-railbed.glb';
const entry=millFiles.find(row=>row.file===filename);
assert(entry&&entry.slot===woodland);
for(const [name,x,y,z] of rows){
 assert(!test(name,x,z,1));
 assert(!test(name,x+.001,z,y));
 assert(!test(name,x,z-.001,y));
 for(const n of ['signal','pylon','barrier','blinker'])assert(!test(n,x,z,y));
 assert.equal(buildingSlot(name,x,z,y),woodland);
 // town.glb has no mid_rail or mid_railwalk meshes. No other LOD is replaced.
 assert.equal(test('mid_'+name,x,z,y),false);
}
globalThis.self=globalThis;
globalThis.createImageBitmap=async()=>({width:1,height:1});
const bytes=fs.readFileSync('assets/life3d/'+filename);
const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
for(const key of entry.required){
 assert(scene.getObjectByName(key)?.isMesh,key);
}
let instances=0,triangles=0,unique=0,materials=new Set();
scene.traverse(o=>{
 if(!o.isMesh)return;
 const m=o.material,g=o.geometry;
 for(const k of ['position','normal','uv','color'])assert(g.attributes[k]);
 assert(m.map&&m.normalMap&&m.roughnessMap&&!m.transparent);
 if(o.isInstancedMesh)instances+=o.count;
 if(!materials.has(m.name))unique+=g.index.count/3;
 materials.add(m.name);triangles+=g.index.count/3*(o.count??1);
});
console.log({instances,triangles,unique,materials:materials.size,registered:!!entry});
"""


if __name__=='__main__':
    track = Track(plan())
    stations(track)
    source = Assembly(OUT)
    material_check(source)
    registration(source,track)
    print('File size, SHA256',OUT.stat().st_size,sha256(OUT.read_bytes()).hexdigest())
    subprocess.run(['node','--input-type=module','-e',CHECK],cwd=DATA.parents[1],check=True)
