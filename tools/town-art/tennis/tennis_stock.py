"""Aoniwa High tennis courts. Surveyed metres, Y up. Original work 2026-12-30."""
import json
import os
from pathlib import Path
from random import Random
import sys

for key in ('OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','NUMEXPR_NUM_THREADS','OMP_NUM_THREADS'):
    os.environ[key]='1'
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parent/'campus'))

from campus_stock import (Stock,Model,Frame,DATA,parts,add,box,pin,rail,turn,
                          cross,dot,unit,mul,pipe,sub,axes,roll,screw,rgb,tint,X,Y,Z)
from campus_planting import SchoolAsset
import cv2
import numpy as np
import court_finish
import campus_finish
from tennis_mats import acrylic,canvas,weave,drain_finish

cv2.setNumThreads(1)
PLAN=json.loads((DATA/'plan.json').read_bytes())
ROWS=PLAN['items']
MID=-142.42
COURTS=(16.42,36.42)
BED=.019
PITS=[(11.471,-156.161),(11.471,-149.789)]
TREES=[r for r in ROWS if r[0].startswith('tree') and r[1]==11.471 and -164<r[3]<-149]
BENCHES=[r for r in ROWS if r[0]=='bench' and r[2]==.016 and r[3]==-140.379]
JADE='28605a'
PINE='22504e'
BOTTLE='224343'
GOLD='d5a053'
IVORY='f8f3e2'
CREAM='e3e2d4'
ZINC='a5b2b2'
NICKEL='ced4cc'
IRON='536569'
INK='29373c'
POLY='347e76'
RUBBER='242d2f'


def balls():
    # Recover the original ball centres by their two poles. The old seven-
    # sided equatorial ring does not have a symmetric bounding box.
    d=parts('tennisCourt')
    x,y,z=d['centre'].T
    idx=np.flatnonzero((x>6.1)&(abs(y-.059)<.0001))
    assert len(idx)==6
    locations=[]
    for i in idx:
        v=d['p'][d['tri'][d['piece']==i]].reshape(-1,3)
        p=v[np.abs(v[:,1]-.059)>.0369]
        assert np.ptp(p[:,0])<1.e-5 and np.ptp(p[:,2])<1.e-5
        locations.append((float(p[0,0]),float(p[0,2])))
    return locations


class Site(Model):
    def __init__(self,check=False):
        super().__init__()
        self.rng=Random(782145)
        self.balls=balls()
        assert len(TREES)==3 and len(BENCHES)==4
        def finish(fn,*args):
            return {} if check else fn(*args)
        dye=finish(court_finish.powder,False)
        bright=finish(court_finish.powder,True)
        self.acrylic=self.stock('Acrylic',.965,0.,finish(acrylic),.83)
        self.acrylic.name='UltraTennis'
        self.cast=self.stock('Cast',.934,0.,finish(campus_finish.cast),.78,scale=(1.29,1.29))
        self.drain=self.stock('Drain',.856,.36,finish(drain_finish),.814)
        self.paint=self.stock('Enamel',.63,.178,dye,.744)
        self.metal=self.stock('Steel',.584,.683,bright,.618)
        self.brass=self.stock('Brass',.49,.727,bright,.549)
        self.trim=self.stock('Rubber',.828,0.)
        self.wood=self.stock('Cedar',.795,0.,finish(court_finish.cedar),.82)
        self.cloth=self.stock('Canvas',.924,0.,finish(canvas),.591,scale=(.19,.19))
        self.felt=self.stock('Felt',.957,0.,self.cloth.maps,.97,scale=(.139,.139))
        self.net=self.stock('Net',.935,0.,finish(weave,False))
        self.fence=self.stock('Fence',.741,0.,finish(weave,True))
        for b in (self.net,self.fence):
            b.material.update(alphaMode='BLEND',doubleSided=True)

    def stock(self,name,*a,**kw):
        b=Stock('Tennis'+name,*a,**kw)
        self.batches.append(b)
        return b


class Courts(SchoolAsset):
    """Reuse campus geometry and leaf materials without the unrelated school assets."""
    def __init__(self,m):
        self.doc={k:[] for k in ('nodes','meshes','materials','images','textures','bufferViews','accessors')}
        self.doc.update(asset={'version':'2.0','generator':'Aoniwa High / Tennis Club'},
                        scene=0,scenes=[{'nodes':[],'extras':{'courts':[16.42,36.42],
                         'survey':'schoolSports.py','netZ':MID}}],
                        samplers=[dict(magFilter=9729,minFilter=9987,wrapS=10497,wrapT=10497)])
        self.blob=bytearray()
        self.textures={}
        self.triangles=0
        for b in m.batches:self.built(b)
        self.scans()
        self.petals=self.material('CampusPetals',rough=.724)
