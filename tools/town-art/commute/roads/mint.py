"""The stationary mint commuter, 41-09. Original Aoniwa asset, 2026-12-29.

Run python tools/town-art/commute/roads/mint.py at the project root.
--check validates the envelope, wheel contacts and source without writing.
The only output is assets/life3d/ultra-mint.glb, rooted at ParkedMint.
Its six materials use the parked van's established glass and clearcoat shader
contracts. Keep the original plan collision, the adjacent canopy and every
other car1, including moving traffic. Replace only the exact ANCHOR below.

Proportions, colours and plate follow the project's aoniwa/motor.py, car1.
The project homes authoring library supplies the frame, primitive forms,
seats, glazing edge, dashboard, trim and cloth finishes. No external model,
brand, commercial typeface, photograph or precomputed lighting is embedded.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import sys

for key in ('OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','NUMEXPR_NUM_THREADS','OMP_NUM_THREADS'):
    os.environ[key]='1'
import cv2
import numpy as np

HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parent/'homes'))
cv2.setNumThreads(1)

from model import FINISH, Frame, GLB
from mint_cabin import cabin, greenhouse, FRAMES, SIDE_LIMITS, reveal_heights, station
from mint_panel import body
from mint_lamps import nose, hatch
from mint_wheel import wheel, AXLE, FLOOR


ASSETS=HERE.parents[3]/'assets/life3d'
ANCHOR=(-308.29664,.024,-185.32851,2.82259)


def rechart(batch,key):
    """The suede and rubber strips have normal maps. Preserve tangent space
    where a folded return is nearly edge-on in the main projection."""
    vs=np.asarray(batch.vertices,dtype='f')
    idx=np.asarray(batch.indices).reshape(-1,3)
    tri=vs[idx,:3].astype('d')
    normal=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0])
    uv=vs[idx,6:8].astype('d')
    area=np.abs(np.linalg.det(uv[:,1:]-uv[:,:1]))
    pitch=FINISH[key][4]
    for face in np.flatnonzero(area*pitch**2<.095*np.linalg.norm(normal,axis=1)):
        k=np.abs(normal[face]).argmax()
        a,b=((2,1),(0,2),(0,1))[k]
        for i,index in enumerate(idx[face]):
            point=batch.vertices[index]
            uv=(point[a]/pitch,-point[b]/pitch)
            batch.indices[3*face+i]=len(batch.vertices)
            batch.vertices.append((*point[:6],*uv,*point[8:]))


def assemble():
    frame=Frame()
    body(frame)
    greenhouse(frame)
    cabin(frame)
    nose(frame)
    hatch(frame)
    for side in (-1,1):
        for axle in (-AXLE,AXLE):wheel(frame,side,axle)
    for key,b in frame.batches.items():
        if FINISH[key][1]:rechart(b,key)
        b.ids.clear()
    return frame


def check_reveals(frame):
    """An outer edge and a return at each end of the four curved posts.
    The exported mesh must give the glass gaskets the very same points."""
    at={}
    for key in ('vanpaint','vantrim'):
        at[key]=set(map(tuple,np.asarray(frame.batches[key].vertices,dtype='f')[:,:3]))
    joined=at['vanpaint']&at['vantrim']
    for end in (-1,1):
        for side in (False,True):
            for v in reveal_heights(*(SIDE_LIMITS if side else FRAMES[end][2:])):
                w,y,a,b,r=station(v)
                d=a if end>0 else b
                for inset in (0.,.043):
                    x,z=(w-inset,d-r) if side else (w-r,d-inset)
                    for s in (-1,1):
                        assert tuple(np.float32([s*x,y,end*z])) in joined, (s,end,v,side)


def check(frame):
    check_reveals(frame)
    plan=json.loads((ASSETS/'plan.json').read_bytes())
    rows=[row for row in plan['items'] if row[:4]==['car1',*ANCHOR[:3]]]
    assert rows==[['car1',*ANCHOR]]
    assert [-308.29664,-185.32851,1.59,3.39,0,1.85,2.80259] in plan['walls']
    count=0
    all_positions=[]
    for key,b in frame.batches.items():
        vs=np.array(b.vertices,dtype='f')
        ids=np.asarray(b.indices).reshape(-1,3)
        assert np.isfinite(vs).all()
        assert np.max(np.abs(np.linalg.norm(vs[:,3:6],axis=1)-1.))<.00001
        pos=vs[ids,:3].astype('d')
        normal=np.cross(pos[:,1]-pos[:,0],pos[:,2]-pos[:,0])
        assert (np.sum(normal*vs[ids,3:6].mean(1),axis=1)>0.).all(),key
        points=np.unique(vs[:,:3],axis=0,return_inverse=True)[1].ravel()
        assert len(np.unique(np.sort(points[ids],axis=1),axis=0))==len(ids)
        if FINISH[key][1]:
            uv=vs[ids,6:8].astype('d')
            assert np.abs(np.linalg.det(uv[:,1:]-uv[:,:1])).min()>1.e-12
        all_positions.append(vs[:,:3])
        count+=len(ids)
    x,y,z=np.concatenate(all_positions).T
    # Match the car1 bounding box down to the whip tip. The rebuilt drive
    # is at +11 mm. Settle the original 2 mm gap in rubber alone.
    assert abs(y.min()-FLOOR)<.000001 and y.max()<=1.8431
    assert np.max(abs(x))<=.8855 and np.max(abs(z))<=1.7525
    touch=abs(y-FLOOR)<.000001
    assert (np.abs(abs(z[touch])-AXLE)<.081).all()
    for s in (-1,1):
        for axle in (-AXLE,AXLE):
            which=touch&(s*x>.5)&(abs(z-axle)<.083)
            assert which.sum()>=12 and np.ptp(x[which])>.102 and np.ptp(z[which])>.069
    print(count,'triangles; contact at world Y',round(y.min()+float(ANCHOR[1]),4))
    print('Car1 envelope',x.min(),x.max(),y.min(),y.max(),z.min(),z.max())


def build(check_only=False):
    f=assemble()
    check(f)
    if check_only:return
    glb=GLB()
    glb.house('ParkedMint',list(ANCHOR[:3]),ANCHOR[3],f)
    payload=glb.binary()
    path=ASSETS/'ultra-mint.glb'
    path.write_bytes(payload)
    print(path.name,len(payload),'bytes',hashlib.sha256(payload).hexdigest())


if __name__=='__main__':
    args=argparse.ArgumentParser(description=__doc__)
    args.add_argument('--check',action='store_true')
    build(args.parse_args().check)
