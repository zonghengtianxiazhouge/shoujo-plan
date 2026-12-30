"""Rebuild the route homes in their existing plan positions. Run with python -B."""
import argparse
import json
import math
from pathlib import Path

from bend import HOUSES as END_HOUSES, bend_home
from district import registry, append_district
from envelope import skin, foot, wrap, juliet
from model import Frame, GLB
from frontage import picture_frame, amado, timber_oriel
from fittings import cistern, condenser
from roofs import flat, gable, hip
from street_end import STYLES, layout
from van import append_van


ROOT = Path(__file__).resolve().parents[4]
ART = ROOT / 'assets' / 'life3d'
DRAFT = ROOT / 'dist' / 'r46' / 'homes'
DISTRICT = ROOT / 'src' / 'life3d' / 'walk' / 'district-layout.ts'
ANCHORS = {
    1: (-234.75862,0,-152.00049,3.19159),
    7: (-201.18017,0,-152.04057,3.02359),
    10: (-201.1101,0,-164.27299,-.108),
    3: (-206.53952,0,-184.39086,3.35859),
    5: (-221.14172,0,-181.60984,3.40159),
    11: (-186.81452,0,-162.29233,-.258),
}
HOMES = (
    dict(id=1, width=7.93, depth=8.02, height=5.920,
         lime=0xEAE7DE, upper=0xF4EFE4, frame=0x405458, trim=0x465B5E, wood=0xAC7450,
         base=0xB0ABA0, roof=0x596B69, glass=0x7CABB7, crest=0x436B68,
         cloth=(0x96AAA6,0xBFB9AB,0x9DABAF), blades=(0xCABB9F,0xE1DACC,0xB5C2BE)),
    dict(id=7, width=7.72, depth=7.63, height=3.039,
         lime=0xEADFCB, upper=0xE8D8BC, frame=0x644636, trim=0x514941, wood=0x906246,
         base=0xA49D8F, roof=0x485967, glass=0x809FA4, crest=0x935B45,
         cloth=(0xC8C0A8,0x94A196,0xBEB1A0), blades=(0xCBA375,0xD0B286,0xB68457)),
    dict(id=10, width=7.81, depth=7.96, height=5.920,
         lime=0xE6D5AF, upper=0xF3E1BD, frame=0x725140, trim=0x555850, wood=0xA66E47,
         base=0xB9A68E, roof=0x4C6766, glass=0x86A8AA, crest=0x536C77,
         cloth=(0xB7BBB0,0xBCAF9D,0x9EAFAA), blades=(0xD0BF9F,0xC69366,0xDDC8A3)),
)


def elevation(p,style,face,w,h):
    """Face 0 front / 1 local +X / 2 rear / 3 local -X; sill heights are explicit."""
    f=style['id']
    holes=[]
    guards=[]
    details=[]
    def glazing(x,b,a,t,seed,coverage=0,guard=False,detail=None,**kw):
        holes.append((x,(b+t)/2,a,t-b,'window',dict(seed=seed,cover=coverage,**kw)))
        if guard:
            guards.append((x,b,a))
        if detail:
            details.append((detail,x,(b+t)/2,a,t-b))
    if f in (3,5,11):
        layout(f,face,w,holes,glazing)
    elif face==0:
        x=w*.287
        holes.append((0,1.278,1.28,2.20,'door',{}))
        if f==1:
            glazing(-x,.814,2.186,2.409,0,.344,outside=True,pull=.298,light=True,transom=True)
            glazing(x,.874,1.935,2.424,4,.215,pull=.434)
            glazing(-x,3.218,2.36,5.458,7,pull=.518,light=True,transom=True)
            glazing(x,3.834,2.02,5.457,8,.536,pull=.078)
        elif f==7:
            glazing(-x,.961,2.088,2.467,1,pots=True,paper=True,light=True,transom=True)
            glazing(x,.959,1.827,2.43,2,.377,outside=True,pull=.211,hood=True)
        else:
            glazing(-x,.873,2.124,2.414,1,.522,pull=.145,transom=True)
            glazing(x,.961,1.882,2.426,0,pots=True,mullions=True,pull=.275,light=True)
            glazing(-x,3.626,2.072,5.464,3,.213,pots='beside_ac',pull=.182,transom=True)
            glazing(x,3.526,1.954,5.417,5,.312,guard=True,pull=.26,light=True,mullions=True)
    elif face==2:
        x=w*.287
        if f==1:
            holes.append((.713,1.162,1.068,2.083,'back',{}))
            glazing(-x,1.028,1.81,2.323,6,.242,pull=.12)
            glazing(x,1.183,1.574,2.332,2,.663,pull=.212)
            glazing(-x,3.715,2.113,5.257,2,pull=.377,hood=True)
            glazing(x,4.043,1.917,5.211,6,.418,pull=.038)
        elif f==7:
            glazing(-x,.995,1.734,2.412,3,.583,pull=.077,hood=True)
            glazing(x,1.225,1.811,2.411,1,paper=True,hood=True)
        else:
            glazing(-x,1.023,1.893,2.311,4,.314,outside=True,pull=.174)
            glazing(x,1.074,1.866,2.385,2,.477,pull=.355)
            glazing(-x,3.918,1.992,5.32,1,pull=.157,hood=True)
            glazing(x,3.811,1.715,5.305,3,.582,pull=.214,hood=True)
    else:
        side=1 if face==1 else -1
        a,b=-w*.24*side,w*.214*side
        # These street-facing sides have their own frontage, reveals and scale.
        if f==1 and face==3:
            glazing(a,.878,2.225,2.472,5,.395,outside=True,pull=.227,hood=True,light=True)
            glazing(b,1.134,1.843,2.427,6,pots=True,pull=.31,transom=True)
            glazing(a,3.534,2.251,5.389,7,pull=.372,transom=True,guard=True,detail=picture_frame)
            glazing(b,3.932,1.879,5.382,8,.626,pull=.061,hood=True)
        elif f==1:
            glazing(a,1.224,1.652,2.317,3,.376,pull=.124)
            glazing(b,1.134,1.832,2.362,1,.254,pots=True,pull=.262,hood=True)
            glazing(a,3.873,1.734,5.269,5,.704,pull=.115)
            glazing(b,3.656,2.031,5.278,0,pull=.333,transom=True)
        elif f==7 and face==1:
            glazing(a,.964,2.091,2.391,3,.593,outside=True,pull=.356,hood=True,light=True)
            glazing(b,1.134,1.835,2.391,4,.297,pots=True,paper=True,light=True,detail=amado)
        elif f==7:
            glazing(a,1.157,1.732,2.368,2,paper=True,transom=True)
            glazing(b,1.074,1.826,2.395,4,.436,outside=True,pull=.26)
        elif f==10 and face==3:
            glazing(a,1.134,1.883,2.413,5,.295,pots=True,pull=.277,light=True)
            glazing(b,.943,2.132,2.419,1,.511,outside=True,pull=.162,hood=True)
            glazing(a,3.578,1.934,5.331,1,pull=.387,transom=True,mullions=True,guard=True,detail=timber_oriel)
            glazing(b,3.936,1.936,5.351,2,.421,outside=True,pull=.143,hood=True)
        elif f==10:
            glazing(a,1.027,1.827,2.412,4,.308,pull=.218,transom=True)
            glazing(b,1.143,1.954,2.368,5,.606,pull=.145)
            glazing(a,3.864,1.751,5.277,2,.574,pull=.286)
            glazing(b,3.695,1.915,5.279,0,pull=.174,mullions=True)
    skin(p, w, h, holes, dict(style, face=face), face)
    foot(p,w,style,face)
    wrap(p,style,face,w,h)
    for accent,x,y,a,b in details:
        accent(p.local((x,y,0)),a,b,style)
    for x,b,a in guards:
        juliet(p.local((x,b-.092,0)),a,style['frame'],style['wood'],f in (5,7,10))


def house(style):
    w,d,h=style['width'],style['depth'],style['height']
    p=Frame()
    for face,(x,z,width) in enumerate(((0,0,w),(w/2,-d/2,d),(0,-d,w),(-w/2,-d/2,d))):
        elevation(p.yaw((x,0,z),face*math.pi/2),style,face,width,h)
    if style['id'] in (1,11):
        flat(p,style)
    elif style['id']==3:
        hip(p,style)
    else:
        gable(p,style)
    if style['id'] in (1,5,11):
        cistern(p,style)
    if style['id'] in (3,7):
        condenser(p,style)
    return p


def placement(plans,style):
    """Protect the registered footprint and separate accessories from a stale export."""
    i=style['id']
    anchor=style.get('anchor',ANCHORS[i])
    entries=[(x,y,z,yaw) for name,x,y,z,yaw,*_ in plans if name=='house'+str(i)
             and math.hypot(x-anchor[0],z-anchor[2])<.005]
    if len(entries)!=1 or any(abs(a-b)>.00001 for a,b in zip(entries[0],anchor)):
        raise ValueError(f'house{i} changed position in plan.json')
    x,y,z,yaw=entries[0]
    lot=Frame().yaw((x,y,z),yaw)
    w,d=style['width'],style['depth']
    attachments=[('gardenLight',.777,1.903,.165),('airCabinet',w*.446,.612,.201),
                 ('wallAc',-w*.347,.003,.377)]
    if i in (1,5,11):
        attachments.append(('rainTank',w*.447,0,-d-.529))
    if i in (3,11):
        attachments += [('towels',.68,3.745,.719),
                        ('terraceHerbs',0,3.964 if i==3 else 6.845,1.13)]
    if i in (5,11):
        attachments.append(('towels',0,5.092,.761))
    if i in (1,5):
        attachments.append(('terraceHerbs',w*.287,3.545,.227))
    if i in (3,7,11):
        attachments.append(('terraceHerbs',-w*.287,.88,.227))
    if i==3:
        attachments.append(('wallAc',w*.21,.031,-d-.258))
    if i==10:
        attachments.extend([('terraceHerbs',w*.287,.88,.227),('terraceHerbs',-w*.287,3.545,.227)])
    for s,q in {1:((-1,.714),(1,.714)),3:((-1,.26),),5:((-1,.714),(1,.26)),
                7:((1,.714),),10:((-1,.26),),11:((-1,.714),(1,.714))}[i]:
        attachments.append(('terraceHerbs',s*(w*.5+.246),1.053,-d*q))
    if 'anchor' in style:
        attachments.extend([('wallAc',2.489,3.11,.403),('climber',-w*.183,0,-d-.187),
                            ('tvMast',-w*.312,5.941,-d*.682),('flue',-w*.299,6.283,-d+.578)])
        if style['name']=='Home1Bend':
            attachments.append(('towels',.68,3.745,.719))
    for name,u,v,r in attachments:
        expected=lot.point((u,v,r))
        if not any(a[0]==name and math.dist(expected,a[1:4])<.002 for a in plans):
            raise ValueError(f'{name} no longer aligns with house{i}')
    return entries[0]


def main():
    cli=argparse.ArgumentParser(description=__doc__)
    action=cli.add_mutually_exclusive_group()
    action.add_argument('--check',action='store_true',help='compare a fresh build with the shipped GLB')
    action.add_argument('--publish',action='store_true',help='write the commute-homes GLB and exact district registry')
    args=cli.parse_args()
    plan=json.loads((ART/'plan.json').read_text(encoding='utf-8'))
    plans=plan['items']
    district=registry(plan)
    glb=GLB()
    for style in HOMES+STYLES+END_HOUSES:
        label=style.get('name','Home%d'%style['id'])
        x,y,z,yaw=placement(plans,style)
        p=bend_home(style) if 'anchor' in style else house(style)
        # No more geometry is appended to this house. Release deduplication
        # dictionaries before constructing the packed GPU buffers.
        for batch in p.batches.values():
            batch.ids.clear()
        print(label,len(p.batches),'batches',sum(len(b.indices)//3 for b in p.batches.values()),'triangles')
        glb.house(label,[x,y,z],yaw,p)
        del p
    append_van(glb,plans)
    append_district(glb,HOMES+STYLES)
    data=glb.binary()
    target=ART/'commute-homes.glb'
    if args.check:
        if target.read_bytes()!=data:
            raise SystemExit('commute-homes.glb differs from the authoring source')
        if DISTRICT.read_text(encoding='utf-8')!=district:
            raise SystemExit('district-layout.ts differs from the surveyed plan')
        print('Rebuilt asset and district survey match')
    else:
        DRAFT.mkdir(exist_ok=True,parents=True)
        draft=DRAFT/target.name
        draft.write_bytes(data)
        record=DRAFT/DISTRICT.name
        record.write_text(district,encoding='utf-8',newline='\n')
        if args.publish:
            draft.replace(target)
            record.replace(DISTRICT)
    print('%.2f MiB'% (len(data)/1048576),len(glb.doc['materials']),'materials',len(glb.doc['images']),'maps')


if __name__=='__main__':
    main()
