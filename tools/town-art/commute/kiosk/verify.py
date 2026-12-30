"""Low-cost survey, visibility and loader checks. Does not launch a renderer."""
from io import BytesIO
from hashlib import sha256
import subprocess
import sys

from kiosk import ROOT,DATA,TARGET,HERE,SITES,WATER,ORDER,GOODS,survey
import numpy as np
from PIL import Image

sys.path[:0] = [str(HERE.parent),str(HERE.parents[1]/'classroom')]
from block import Assembly
from wing import original


def hits(tri,point,axes=(0,1)):
    """Intersect the actual triangles along a coordinate axis."""
    q=tri[:,:,axes]
    inside=((q.min(1)<=point)&(q.max(1)>=point)).all(1)
    idx=np.flatnonzero(inside)
    a,b,c=q[idx].transpose(1,0,2)
    def cross(s,t):
        return s[:,0]*t[:,1]-s[:,1]*t[:,0]
    d,e,h=b-a,c-a,point-a
    det=cross(d,e)
    ok=abs(det)>1e-12
    det=np.where(ok,det,1.)
    u,v=cross(h,e)/det,cross(d,h)/det
    weights=np.column_stack((1.-u-v,u,v))
    valid=(weights.min(1)>=-1e-7)&ok
    return idx[valid],weights[valid]


def footing(campus,x,z,expected,span=(.497,.263)):
    mat='CampusFlags' if expected==.012 else 'CampusTurf'
    geom=next(m for m in campus.glb['meshes'] if m['name']==mat)['primitives'][0]
    tri=campus.attr(geom['attributes']['POSITION'])[campus.attr(geom['indices']).reshape(-1,3)]
    for dx in (-span[0],span[0]):
        for dz in (-span[1],span[1]):
            ids,w=hits(tri,[x+dx,z+dz],(0,2))
            assert len(ids)
            ground=(tri[ids,:,1]*w).sum(1)
            assert np.max(abs(ground-expected))<.00002
    return expected


def geometry(model,site):
    title,x,y,z=site
    umbrella=next(n for n in model.glb['nodes'] if n['name']==title)
    assert umbrella['translation']==[x,y,z] and umbrella['rotation']==[0,0,0,1]
    faces,coords,slots=[],[],[]
    labels,casing=set(),set()
    for child in umbrella['children']:
        node=model.glb['nodes'][child]
        assert set(node)=={'name','mesh'}
        mesh=model.glb['meshes'][node['mesh']]
        prim=mesh['primitives'][0]
        fields={k:model.attr(i) for k,i in prim['attributes'].items()}
        assert set(fields)=={'POSITION','NORMAL','COLOR_0','TEXCOORD_0'}
        assert all(np.isfinite(a).all() for a in fields.values())
        assert abs(np.linalg.norm(fields['NORMAL'],axis=1)-1).max()<1e-5
        assert (fields['COLOR_0'][:,3]==1.).all()
        ids=model.attr(prim['indices']).reshape(-1,3)
        assert ids.max()<len(fields['POSITION'])
        p=fields['POSITION'][ids].astype('d')
        a,b,c=p.transpose(1,0,2)
        n=np.cross(b-a,c-a)
        assert ((n*fields['NORMAL'][ids].mean(1)).sum(1)>1e-10).all()
        if node['name'].endswith(('_metal','_trim')):
            casing.update(map(tuple,fields['POSITION']))
        if node['name'].endswith('_goods'):
            sleeves=fields['TEXCOORD_0'][:,1]<.5
            labels.update(map(tuple,fields['POSITION'][sleeves]))
            assert (fields['TEXCOORD_0']>=0.).all() and (fields['TEXCOORD_0']<=1.).all()
        if node['name'].endswith('_window'):
            assert len(ids)==6 and (fields['NORMAL'][:,2]>.999).all()
        faces.append(p)
        coords.append(fields['TEXCOORD_0'][ids])
        slots.extend([node['name'][len(title)+1:]]*len(ids))
    # All 54 sleeve seams on each machine share the exact float32 ring
    # coordinates of the shell. A coarser lower or upper ring leaves a slit.
    if site in SITES:
        assert len(labels)==27*2*32 and labels.issubset(casing),(len(labels),len(labels-casing))
    tri=np.vstack(faces)
    uv=np.vstack(coords)
    parts=np.array(slots)
    limits=tri.min((0,1)),tri.max((0,1))
    old=original('waterStation' if site==WATER else 'vending')['p']
    assert (limits[0][[0,2]]>=old.min(0)[[0,2]]-.00001).all()
    assert (limits[1]<=old.max(0)+.00001).all()
    return tri,uv,parts,limits


def inspect(model,campus,index):
    title,x,y,z=SITES[index]
    tri,uv,parts,limits=geometry(model,SITES[index])
    ground=footing(campus,x,z,.012 if index==2 else -.0025)
    assert -.006<=limits[0][1]+y-ground<=.00001
    # Every sample should be visible between the mullions. Check both
    # position and UV at the near side of the bottle, behind the glazing.
    def scan(px,py):
        ids,weights=hits(tri,[px,py])
        depth=(tri[ids,:,2]*weights).sum(1)
        order=np.argsort(depth)[::-1]
        colors=(uv[ids]*weights[:,:,None]).sum(1)
        return [(parts[ids[k]],depth[k],colors[k]) for k in order]
    for j,order in enumerate(ORDER[index]):
        row=.886+.298*j
        for i,product in enumerate(order):
            column=(i-4)*.119
            # Centre of the printed sleeve, independent of the cap shape.
            level=.054 if GOODS[product][-1]=='mini' else .08
            taps=scan(column,row+.045+level)
            assert taps[0][0]=='window' and taps[1][0]=='goods',(title,j,i,taps[:3])
            assert .056<taps[0][1]-taps[1][1]<.136
            u,v=taps[1][2]
            assert int(4*u)==product%4 and int(8*v)==product//4
            assert scan(column,row-.017)[0][0]=='power'
            assert scan(column,row+.022)[0][0]=='goods'
    assert scan(-.226,.609)[0][0]=='goods'
    assert scan(0.,.994)[-1][0]=='goods'
    print(title,len(tri),'triangles, 27 visible samples and selectors, base',limits[0][1]+y)
    return limits[0][0]+x,limits[1][0]+x


def dispenser(model,campus):
    title,x,y,z=WATER
    tri,uv,parts,limits=geometry(model,WATER)
    ground=footing(campus,x,z,.012,(.342,.173))
    assert -.0012<=limits[0][1]+y-ground<=.00001
    assert set(parts)=={'case','trim','metal','mark','seal','power','chrome'}
    assert ((uv[parts=='mark']>=0.)&(uv[parts=='mark']<=1.)).all()
    # Check actual clearance with a cup under either spout. The lip has
    # a 63.3 mm outer radius. Both spring levers sit above the outlets.
    for px in (-.130,.130):
        for u,v in [(px,.350)]+[(px+.0633*np.cos(t),.350+.0633*np.sin(t))
                               for t in np.arange(16)*np.pi/8]:
            ids,w=hits(tri,[u,v],(0,2))
            levels=(tri[ids,:,1]*w).sum(1)
            assert not ((levels>.710)&(levels<.9189)).any()
            if u==px and v==.350:
                assert levels[(levels>.71)].min()<.926
        # The nozzle axis passes through a drainage slot. Probe the four
        # bearing points of the wire cup rest, not the void in its centre.
        for dx,dz in ((.053,0),(-.053,0),(0,.053),(0,-.053)):
            ids,w=hits(tri,[px+dx,.350+dz],(0,2))
            levels=(tri[ids,:,1]*w).sum(1)
            assert ((levels>.707)&(levels<.710)&(parts[ids]=='chrome')).any()
        for dx,dy,mat in ((0.,1.107,'mark'),(.012,.934,'chrome'),(0.,1.046,'trim')):
            ids,w=hits(tri,[px+dx,dy])
            assert parts[ids[np.argmax((tri[ids,:,2]*w).sum(1))]]==mat,(px,dx,dy)
    print(title,len(tri),'triangles, two clear cup bays, base',limits[0][1]+y)
    return x+limits[0][0]


def images(model):
    sizes={}
    for img in model.glb['images']:
        with Image.open(BytesIO(model.buffer(img['bufferView']))) as im:
            im.load()
            sizes[img['name']]=im.size
    assert sizes['UmikazePrint']==(4096,4096) and sizes['CampusWaterPrint']==(1024,1024)
    assert sum(m.get('alphaMode')=='BLEND' for m in model.glb['materials'])==1
    print(len(sizes),'decoded maps')


CHECK="""
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {replacesKiosk} from './src/life3d/walk/kiosk-layout.ts';
import {buildingSlot,campus,campusFiles} from './src/life3d/walk/commute-layout.ts';
const plan=JSON.parse(fs.readFileSync('assets/life3d/plan.json'));
const active=plan.items.filter(([n,x,y,z])=>replacesKiosk(n,x,z,y));
assert.deepEqual(active.map(([n,x,y,z])=>[n,x,y,z]).sort(),[
 ['vending',38.102,.011,-44.014],['vending',39.392,.011,-44.014],['vending',49,0,-116.334],
 ['waterStation',50.652,0,-116.338]
]);
const entry=campusFiles.find(v=>v.file==='ultra-kiosk.glb');
assert(entry&&entry.slot===campus);
for(const [n,x,y,z] of active){
 assert.equal(buildingSlot(n,x,z,y),campus);
 assert(replacesKiosk('mid_'+n,x,z,y));
 assert(!replacesKiosk(n,x,z,y+.001));
 assert(!replacesKiosk(n,x,z+.001,y));
 assert(!replacesKiosk(n,x+.001,z,y));
 assert(!replacesKiosk(n==='vending'?'waterStation':'vending',x,z,y));
}
globalThis.self=globalThis;
globalThis.createImageBitmap=async()=>({width:1,height:1});
const bytes=fs.readFileSync('assets/life3d/'+entry.file);
const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
for(const id of entry.required)assert(scene.getObjectByName(id),id);
let meshes=0;
scene.traverse(o=>{
 if(!o.isMesh)return;
 meshes++;
 const m=o.material;
 if(m.name==='KioskOpal')assert(m.emissiveMap);
 else if(m.name==='KioskGlass')assert(m.transparent&&m.opacity<.2);
 else assert(m.normalMap&&m.map&&m.roughnessMap);
});
assert.equal(meshes,28);
for(const n of ['vending','waterStation']){
 console.log(active.filter(v=>v[0]===n).length,'of',plan.items.filter(v=>v[0]===n).length,n,'instances replaced');
}
"""


if __name__=='__main__':
    model=Assembly(TARGET)
    site=Assembly(DATA/'ultra-campus.glb')
    town=survey()
    images(model)
    left,middle,court=(inspect(model,site,j) for j in range(3))
    gap=middle[0]-left[1]
    tap=dispenser(model,site)-court[1]
    assert gap>.022 and tap>.57
    print('Minimum clearances [m]',round(gap,5),round(tap,5))
    subprocess.run(['node','--input-type=module','-e',CHECK],cwd=ROOT,check=True)
    print(sha256(TARGET.read_bytes()).hexdigest())
