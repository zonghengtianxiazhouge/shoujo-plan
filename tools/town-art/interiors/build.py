"""Rebuild the physical interiors, shell and fittings of the four playable homes."""
import argparse
import gc
import hashlib
import json
import os

for option in ('OMP_NUM_THREADS', 'OPENBLAS_NUM_THREADS', 'NUMEXPR_NUM_THREADS',
               'VECLIB_MAXIMUM_THREADS', 'MKL_NUM_THREADS'):
    os.environ[option] = '1'

from layout import ART, ROOT, SOURCE, TARGET, read_flats, registration
from model import GLB
from entry import entry
from galley import galley
from hinoki import hinoki
from library import library
from living import living
from maison import maison
from rest import rest
from writing import study
from dressings import dressings
from foliage import foliage
from voile import drapery
from wallpieces import wallpieces
from thresholds import envelope
from housewares import housewares
from engawa import engawa
from attics import attics
from portico import treads, apartment, machiya, service_return
from shopfronts import stucco, kobayashi


def exterior(f):
    envelope(f)
    engawa(f)
    attics(f)
    treads(f)
    service_return(f)
    (apartment, machiya, stucco, kobayashi)[f.index](f)
    housewares(f)
    # The player flat is narrower than any of the non-playable houses. Catch
    # a detached purlin by checking the actual vertices against its own eaves.
    if f.index==0:
        max_x = max(abs(v[0]) for batch in f.root.batches.values() for v in batch.vertices)
        assert max_x < f.width/2+.699, max_x


# Reuse the cotton normal, albedo and roughness maps but allow independent
# back-lighting through the eight gathered curtains in the client.
class InteriorGLB(GLB):
    def material(self,key):
        idx = super().material(key)
        if key=='voile':
            self.doc['materials'][idx]['doubleSided']=True
        if key=='floor':
            self.doc['materials'][idx]['pbrMetallicRoughness']['roughnessFactor']=.655
        return idx


DRAFT = ROOT/'dist'/'r46'/'homes'/TARGET.name
BUILDERS = (entry,study,rest,galley,living,hinoki,maison,library,drapery,foliage,dressings,wallpieces,exterior)


def validate(flats):
    registered = {r for f in flats for r in f.removed}
    plan = json.loads((ART/'plan.json').read_bytes())
    found = [row for row in plan['items'] if (row[0],row[1],row[3],row[2]) in registered]
    assert len(registered)==len(found)==167
    for f in flats:
        assert len(f.removed)==(28,37,33,69)[f.index]
        assert len(f.outer['wallAc'])==(3,2,2,2)[f.index]
        assert len(f.outer['gardenLight'])==2 and len(f.outer['potBlue'])==2
        assert len(f.outer['terraceHerbs'])==(3,4,3,4)[f.index]
        assert len(f.outer['airCabinet'])==1 and len(f.outer['watering'])==1
        assert len(f.items['potBlue'])==(0,5,2,9)[f.index]
        assert len(f.items['backpack'])==int(f.index>0)
        assert len(f.items['sheer'])==2
        assert len(f.items['teaSeat'])==(2,4,5,4)[f.index]
        assert len(f.items['entryShoes'])==(1,1,2,1)[f.index]
        assert len(f.items['smallLamp'])==(2,1,1,2)[f.index]
        f.assert_footprint('washitsu',1.995,.142,2.744)
        for x,y,z,yaw in f.items['teaSeat']:
            assert any(abs(x-u)<.002 and abs(z-v)<.002 and
                       abs(a-yaw)<.0002 and w==.43 and d==.45 and top==.86
                       for u,v,w,d,_,top,a in f.walls)
        if f.index:
            assert any(abs(u-1.883)<.001 and abs(v-1.14)<.001 and w==1.846 and d==.758
                       for u,v,w,d,*_ in f.walls)
        assert 'longHandBed' in f.items and 'shortHandBed' in f.items
        assert 'linen'+f.key in f.items
        assert 'deskFile'+str(f.index) in f.items
    print('Registered',len(found),'of',len(plan['items']),'fittings')


def run():
    cli = argparse.ArgumentParser(description=__doc__)
    flags = cli.add_mutually_exclusive_group()
    flags.add_argument('--geometry',action='store_true',help='Verify meshes without generating maps')
    flags.add_argument('--check',action='store_true',help='Compare both exports byte for byte')
    flags.add_argument('--publish',action='store_true',help='Publish the GLB and the exact plan filter')
    args = cli.parse_args()
    flats = read_flats()
    validate(flats)
    ts = registration(flats)
    g = InteriorGLB()
    count = 0
    if args.geometry:
        g.material = lambda key: 0
    for f in flats:
        for build in BUILDERS:
            build(f)
        for obj in f.root.batches.values():
            obj.ids.clear()
        total = sum(len(obj.indices)//3 for obj in f.root.batches.values())
        count += total
        print(f.name,len(f.root.batches),'batches',total,'triangles',flush=True)
        g.house(f.name,list(f.xyz),f.yaw,f.root)
        f.root.batches.clear()
        del obj
        gc.collect()
    print('Total',count,'triangles')
    if args.geometry:
        return
    data = g.binary()
    print('%.2f MiB'%(len(data)/1048576),len(g.doc['materials']),'materials',
          len(g.doc['images']),'maps',hashlib.sha256(data).hexdigest())
    if args.check:
        assert data==TARGET.read_bytes() and SOURCE.read_text(encoding='utf8')==ts
        return
    DRAFT.parent.mkdir(parents=True,exist_ok=True)
    DRAFT.write_bytes(data)
    if args.publish:
        if not SOURCE.exists() or SOURCE.read_text(encoding='utf8')!=ts:
            SOURCE.write_text(ts,encoding='utf8',newline='\n')
        DRAFT.replace(TARGET)


if __name__=='__main__':
    run()
