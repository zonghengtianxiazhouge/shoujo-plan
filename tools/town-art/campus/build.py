"""Author Aoniwa High in the existing town coordinate system. No renderer required."""
import argparse
import hashlib
import json
import os
from pathlib import Path

for variable in ('OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','OMP_NUM_THREADS'):
    os.environ[variable]='1'
import numpy as np
from campus_stock import Campus,DATA,parts
from campus_gate import entrance,lights
from campus_mail import pillar_box
from campus_facade import elevation
from campus_front import canopy,tower
from campus_roof import deck
from campus_ground import survey
from campus_canopy import shelters
from campus_planting import SchoolAsset,gardens
from campus_seating import rest
from campus_beds import edging,shrubs
from campus_lawn import blanket,cover
from campus_trees import grove
from campus_clear import check_plantings


def check(m):
    plan=json.loads((DATA/'plan.json').read_bytes())
    glass=sorted(tuple(v[1:4]) for v in plan['items'] if v[0]=='Glass3762x1780')
    assert len(glass)==len(m.windows)==77 and np.allclose(glass,sorted(m.windows))
    assert len(m.glass.f)==77*6
    assert m.layout['facade'].sum()+m.layout['roof'].sum()==28476
    assert m.layout['inside'].sum()==74464
    # Exact walk-through prisms from the original survey. Ignore floor finishes
    # below the soles. Only include triangles actually spanning each core.
    clear={
        'gate':(52.01,.09,-38.501,59.299,2.224,-36.331),
        'west':(5.561,.089,-78.517,7.301,1.799,-75.483),
        'entry':(52.002,.087,-84.33,59.998,2.245,-79.18),
        'gym sliders':(84.776,.087,-98.428,87.224,2.278,-97.66),
        'cloister':(84.361,.087,-125.292,87.709,2.526,-98.334),
        'roof opening':(85.501,7.184,-94.999,88.499,7.364,-87.001),
        'stair exit':(85.502,7.258,-86.849,88.498,9.689,-85.464),
    }
    # Original sliding doors retract behind the north jambs. Their handles
    # project further than the frame; check every swept component separately.
    sliders=[r for r in plan['doors'] if r[0]=='classSlider' and r[3]==-97.861]
    assert len(sliders)==2
    shape=parts('classSlider')
    pockets=[]
    for _,x,y,z,yaw,travel in sliders:
        sign=1 if yaw==0 else -1
        for a,b in zip(shape['lo'],shape['hi']):
            lo,hi=np.sort(np.array([a,b])*(sign,1,sign),axis=0)+[x,y,z]
            lo[0]+=min(0,sign*travel)
            hi[0]+=max(0,sign*travel)
            lo[1]=max(.035,lo[1])
            pockets.append((lo,hi))
    for b in m.batches:
        assert len(b.f),b.name
        vertices=np.asarray(b.v,dtype='f')
        pts=vertices[np.asarray(b.f),:3].reshape(-1,3,3)
        low=pts.min(axis=1)
        high=pts.max(axis=1)
        for label,bounds in clear.items():
            hits=np.flatnonzero(((high>bounds[:3])&(low<bounds[3:])).all(1))
            assert not len(hits),(label,b.name,len(hits),low[hits[:2]],high[hits[:2]])
        near=((high>[83.81,.035,-97.94])&(low<[88.19,2.32,-97.78])).all(1)
        for lo,hi in pockets:
            assert not ((low[near]<hi)&(high[near]>lo)).all(1).any(),(b.name,lo,hi)
        dx,dy,z=vertices[:,:3].T
        radius=np.hypot(dx-56.,dy-8.134)
        assert not ((radius>.132)&(radius<1.205)&(z>-82.516)&(z<-82.327)).any(),b.name
    print(f'{len(m.windows)} windows, {len(clear)} passages, both sliders and clock pivots checked.')


def school(draft=False):
    m=Campus(draft)
    m.sites=gardens()
    for section in (entrance,lights,pillar_box,elevation,canopy,tower,survey,shelters,deck,rest,edging,blanket):
        section(m)
    check(m)
    asset=SchoolAsset(m)
    grove(asset,m.sites)
    shrubs(asset,m.sites)
    cover(asset,m)
    check_plantings(asset)
    return asset


def build():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--output',type=Path,default=DATA/'ultra-campus.glb')
    p.add_argument('--check',action='store_true',help='Geometry and clearances only. No output file.')
    args=p.parse_args()
    m=school(args.check)
    if not args.check:
        m.save(args.output)
        print(hashlib.sha256(args.output.read_bytes()).hexdigest())


if __name__=='__main__':build()
