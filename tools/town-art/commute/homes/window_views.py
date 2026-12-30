"""The two existing houses seen through Shiori's and Chinatsu's windows."""
from math import cos, pi, sin, tan

from bend import EAST, eyebrow
from envelope import juliet
from model import Frame, tone
from portals import steps


def finishes(i,original):
    # White plaster with a cool zinc parapet, then pale straw with blue eaves.
    if i==1:
        return EAST,((.937,.993,1.066),(.754,.881,1.097))
    assert i==10
    return original,((1.086,1.011,.907),(.882,.978,1.037))


def step_return(glb,kit,label):
    """Adapt just the stone steps to the survey's left-hand garden bed.

    Identify their actual vertices using the common step pattern. The remainder
    of both master meshes, including the wall plinth, must stay where it was.
    """
    import numpy as np
    stamp=Frame()
    steps(stamp,EAST)
    stamps={glb.materials[k]:b for k,b in stamp.batches.items()}
    doc=glb.doc
    result=[]
    for mesh in kit:
        prim,=doc['meshes'][mesh]['primitives']
        part=stamps.pop(prim['material'],None)
        if part is None:
            result.append(mesh)
            continue
        attr=prim['attributes']
        ac=doc['accessors'][attr['POSITION']]
        view=doc['bufferViews'][ac['bufferView']]
        xyz=np.frombuffer(glb.blob,dtype='<f4',offset=view['byteOffset'],
                          count=ac['count']*3).copy().reshape(-1,3)
        authored=set(map(tuple,np.asarray(part.vertices,dtype='f')[:,:3]))
        take=np.array([tuple(v) in authored for v in xyz])
        assert take.sum()==len(part.vertices) and set(map(tuple,xyz[take]))==authored
        # Move the left cheek in 192 mm. Taper the change toward the opposite
        # side, retaining both nosing profiles and the original top landing.
        xyz[take,0]+=.192*np.clip((.745-xyz[take,0])/1.49,0,1)
        assert -.669<xyz[take,0].min()<-.60
        attrs=dict(attr,POSITION=glb.attr(xyz,bounds=True))
        name=doc['materials'][prim['material']]['name']
        result.append(glb.append('meshes',dict(name=label+'_'+name,
                          primitives=[dict(prim,attributes=attrs)])))
    assert not stamps
    return result


def aerial(i,w,d):
    """Same mast axis and head height as the existing flat or gabled roof."""
    if i==1:return -w*.312,5.941,-d*.682
    return w*.184,6.904,-d*.749


def tv_aerial(p,i,st):
    # The original guy rods stopped above the terrace or inside the pitched
    # roof. Give all three supports shoes on the real planes of the sheet.
    w,d=st['width'],st['depth']
    x,y,z=aerial(i,w,d)
    span=w*.5+.441
    pitch=min(.366,1.53/span) if i==10 else 0
    spacing=(d+1.024)/round((d+1.024)/.386)
    def height(u):
        if i==1:return 5.9395
        return st['height']+(span-u)*tan(pitch)+.0255/cos(pitch)
    alloy,trim=0xa9b2af,st['trim']
    base=height(x)
    for side in (-1,0,1):
        u,v=x+.722*side,z+spacing*side
        h=height(u)
        shoe=p.roll((u,h,v),-pitch)
        shoe.box(0,.009,0,.174,.035,.146,trim,bevel=.005)
        shoe.box(0,.029,0,.138,.014,.129,alloy,bevel=.002)
        if side:
            p.pipe((u,h+.031,v),(x,y+1.523,z),.009,trim,n=6)
            p.pipe((u,h+.018,v),(u,h+.072,v),.032,trim,n=8)
    p.pipe((x,base+.025,z),(x,y+2.372,z),.023,alloy,n=12)
    for level in (base+.045,y+1.495,y+2.197):
        p.pipe((x,level-.017,z),(x,level+.047,z),.036,trim,n=10)
    q=p.local((x,y+2.221,z))
    q.box(0,0,0,1.367,.029,.029,trim,bevel=.003)
    for j in range(9):
        u=j*.147-.584
        half=.44-j*.0245
        q.pipe((u,.013,-half),(u,.013,half),.009,alloy,n=6)
        q.box(u,.012,0,.035,.034,.044,trim,bevel=.003)


def west_return(p,st):
    # The room seen over the flowers gets a deep cill, an exterior cedar
    # privacy screen on the frosted lower window, and a guard to the bedroom.
    w,d=st['width'],st['depth']
    side=p.yaw((-w/2,0,-d/2),-pi/2)
    frame,wood,trim=st['frame'],st['wood'],0x436376
    q=side.local((1.892,0,0))
    juliet(q.local((0,3.766,0)),1.933,trim,wood)
    eyebrow(q.local((0,2.637,0)),2.556,.456,dict(st,trim=trim,roof=trim))
    eyebrow(side.local((-d*.214,5.62,0)),2.618,.39,dict(st,trim=trim,roof=trim))
    q.box(0,1.113,.103,2.319,.11,.253,st['upper'],'stone',bevel=.009)
    q.box(0,1.164,.118,2.371,.035,.278,trim,bevel=.004)
    for sign in (-1,1):
        q.box(sign*1.116,1.871,.086,.089,1.413,.194,trim,bevel=.006)
        q.box(sign*.793,1.037,.091,.092,.104,.199,frame,bevel=.007)
    for y in (1.276,2.46):
        q.box(.622,y,.16,1.014,.043,.076,frame,'wood',bevel=.004)
    for j in range(10):
        q.yaw((.179+.094*j,1.868,.194),.332).box(0,0,0,.051,1.211,.088,
                       tone(wood,1+.111*cos(j*2.12)),'wood',grain='y',bevel=.004)


def ochre_front(p,st):
    # A domestic drying loggia, with a split bamboo roll on the compressor
    # side. The straps are suspended from a mortised head, clear of the rail.
    w=st['width']
    wood,c,trim=st['wood'],st['frame'],st['trim']
    q=p.local((-w*.278,0,0))
    a=p.local((w*.287,0,0))
    eyebrow(q.local((0,5.657,0)),3.215,1.224,st)
    eyebrow(a.local((0,5.657,0)),2.665,.469,st)
    # The front door canopy already reaches x=1.16 m.
    eyebrow(a.local((.071,2.719,0)),2.18,.372,st)
    for sign in (-1,1):
        x=sign*1.434
        q.box(x,4.807,1.058,.076,1.474,.083,c,'wood',grain='y',bevel=.005)
        q.box(x,4.193,1.058,.088,.184,.091,trim,bevel=.004)
        q.box(x,5.397,1.049,.093,.143,.103,trim,bevel=.004)
    q.box(0,5.424,1.064,2.918,.115,.11,c,'wood',grain='x',bevel=.008)
    for x,n in ((.998,20),(.178,12)):
        f=q.local((x,5.357,1.095))
        for j in range(n):
            f.tilt((0,-j*.037,.008*sin(j*.27)),.213).box(0,0,0,.771,.034,.018,
                      tone(0xbe935c,.996+.097*cos(j*1.135)),'wood',grain='x',bevel=.003)
        length=n*.037
        f.pipe((-.389,-length,0),(.389,-length,0),.033,wood,'wood',n=10)
        for sign in (-1,1):
            u=sign*.254
            f.box(u,.014-length*.5,.021,.021,length+.064,.006,0x65472e,'reed')
            f.box(u,.014-length*.5,-.018,.021,length+.064,.006,0x65472e,'reed')
            f.box(u,-length-.027,0,.023,.013,.05,0x65472e,'reed')


def edge_details(i,st):
    p=Frame()
    tv_aerial(p,i,st)
    (west_return if i==1 else ochre_front)(p,st)
    return p
