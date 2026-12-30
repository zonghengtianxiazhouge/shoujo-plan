"""Original lettering from the town's signed bathhouse, new joinery and cloth.

Only the relief of the signs is reused. Keep authored price, name and wording
without a dependency on an installed Japanese font or an exported font asset.
"""
from collections import Counter
import json
from math import sin,cos,pi
from pathlib import Path
import struct

import numpy as np
from model import tone

TOWN=Path(__file__).resolve().parents[4]/'assets'/'life3d'/'town.glb'
CHIMNEY=(-3.884,-6.25)
INDIGO=0x2D4463
BRASS=0xBD9556
OAK=0x956347
WALNUT=0x654134
PATINA=0x354747


def letters(p):
    """Read just the signed prototype's two accessors, retaining glyph relief."""
    with TOWN.open('rb') as f:
        magic,rev,_,size,chunk=struct.unpack('<5I',f.read(20))
        assert magic==0x46546c67 and rev==2 and chunk==0x4e4f534a
        doc=json.loads(f.read(size))
        f.read(8)
        start=f.tell()

        def view(k,channels):
            attr=doc['accessors'][k]
            v=doc['bufferViews'][attr['bufferView']]
            dt=np.dtype({5126:'<f4',5123:'<u2',5125:'<u4'}[attr['componentType']])
            width=channels*dt.itemsize
            assert v.get('byteStride',width)==width
            f.seek(start+v.get('byteOffset',0)+attr.get('byteOffset',0))
            return np.frombuffer(f.read(width*attr['count']),dt).reshape(-1,channels)

        primitive=next(m for m in doc['meshes'] if m['name']=='houseSento')['primitives'][0]
        pts=view(primitive['attributes']['POSITION'],3).astype('f8')
        tri=pts[view(primitive['indices'],1).reshape(-1,3)]
    count=Counter()

    def emboss(k,t,ink,mat):
        count[k]+=len(t)
        for face in t.tolist():
            p.face(face,ink,mat)

    def sign(x,y,z,w,h):
        mask=(np.abs(tri-(x,y,z))<np.array([w,h,.0122])*.5).all((1,2))
        return tri[mask].copy()

    for x,y,z,w,h,key,col in ((0,3.342,2.082,1.246,.316,'house',0xFEE9C4),
                             (-3.622,2.619,.327,1.56,.209,'price',0x423533),
                             (3.62,2.623,.289,.829,.213,'bath',0xFFF1CF)):
        glyph=sign(x,y,z,w,h)
        emboss(key,glyph,col,'enamel')
    for j in range(4):
        x=(j-1.5)*.771
        glyph=sign(x,1.935,1.915,.428,.419)
        glyph[:,:,2]=1.898+(glyph[:,:,2]-1.915)*.254
        emboss('noren',glyph,0xF4ECCD,'fabric')
    for s in (-1,1):
        x=s*.896*2.736
        glyph=sign(x,1.982,1.092,.311,.343)
        # Wrap the lamp ink onto the paper instead of suspending a flat mark.
        u=glyph[:,:,0]-x
        radius=.237+(glyph[:,:,2]-1.092)*.628
        glyph[:,:,0]=x+radius*np.sin(u/.237)
        glyph[:,:,2]=.83+radius*np.cos(u/.237)
        emboss('lamp',glyph,0xFFF4D3,'enamel')
    x,z=CHIMNEY
    # The two kanji are already wrapped round the wall of the original stack.
    r=np.hypot(tri[:,:,0]-x,tri[:,:,2]-z)
    mask=((r>.805)&(r<.823)&(tri[:,:,1]>15.184)&(tri[:,:,1]<17.219)&(tri[:,:,2]>z+.646)).all(1)
    emboss('stack',tri[mask],0x253E57,'enamel')
    assert count==dict(house=1656,price=1028,bath=2084,noren=1680,lamp=824,stack=1656),count


def plaque(p,x,y,z,w,h,wood,price=False):
    q=p.local((x,y,z))
    q.box(0,0,-.051,w+.083,h+.083,.144,tone(wood,.694),'wood',bevel=.016)
    q.box(0,0,.022,w,h,.055,wood,'wood',bevel=.013)
    q.rim(0,0,.045,w-.043,h-.046,.017,.022,BRASS,'satin',.003)
    q.rim(0,0,.04,w+.068,h+.068,.033,.045,tone(WALNUT,1.114),'wood',.006)
    for s in (-1,1):
        u=s*(w/2-.079)
        for t in (-1,1):
            v=t*(h/2-.059)
            q.pipe((u,v,.046),(u,v,.057),.009,BRASS,'satin',n=7)
        if price:
            q.box(s*(w/2-.187),0,-.167,.077,.192,.239,WALNUT,'wood',bevel=.006)


def lantern(p):
    """Ribbed red paper with dark lacquered hoops, hanger and top and foot."""
    p.pipe((0,.446,0),(0,.812,0),.013,PATINA,n=8)
    p.pipe((0,.656,0),(0,.713,0),.036,BRASS,'satin',n=12)
    # Rounded paper bellies meet the fixed text at a constant 232 mm radius.
    profile=[(-.419,.129),(-.392,.177),(-.343,.212),(-.282,.23),(-.241,.232),
             (.242,.232),(.294,.226),(.346,.206),(.39,.176),(.421,.126)]
    grid=[]
    for y,r in profile:
        grid.append([((sin(i*pi/16)*r,y,cos(i*pi/16)*r),.927+.076*cos(i*pi/17)-.34*abs(y))
                     for i in range(33)])
    p.patch(grid,0xC83D31,'light',uv=lambda _: (.319,.831))
    for s in (-1,1):
        p.pipe((0,s*.408,0),(0,s*.462,0),.143,PATINA,'enamel',n=24)
        p.pipe((0,s*.421,0),(0,s*.434,0),.146,BRASS,'satin',n=24)
        p.pipe((0,s*.448,0),(0,s*.478,0),.106,0x333936,'wood',n=20)
    for j in range(17):
        y=(j-8)*.0414
        r=float(np.interp(y,[v[0] for v in profile],[v[1] for v in profile]))
        depth=.018 if j in (0,16) else .0039
        for k in range(24):
            a,b=k*pi/12,(k+1)*pi/12
            p.face([((r+.001)*sin(t),Y,(r+.001)*cos(t)) for t,Y in
                    ((a,y-depth/2),(b,y-depth/2),(b,y+depth/2),(a,y+depth/2))],
                    0x673A2B if depth>.01 else 0x8B4133,'fabric')


def noren(p):
    """Four hemmed indigo drops, brass-collared rod, actual hanging tabs."""
    p.pipe((-1.796,2.391,1.779),(1.796,2.391,1.779),.035,0xC79960,'wood',n=14)
    for s in (-1,1):
        x=s*1.791
        p.pipe((x-s*.024,2.391,1.779),(x+s*.051,2.391,1.779),.051,BRASS,'satin',n=12)
    for j in range(4):
        q=p.local(((j-1.5)*.771,0,0))
        pigment=tone(INDIGO,.996+.062*cos(j*1.31))

        def point(u,y,dz):
            # The fine ripples relax over the printed central motif.
            edge=max(0,abs(u)-.555)*2.247
            lower=max(0,1.698-y)*3.442
            upper=max(0,y-2.161)*4.513
            end=lower+upper
            f=sin(u*10.6+j*.721+end*.68)
            g=cos(u*6.71+j*.72)
            z=1.89664-(.024+.019*g)*max(edge,end)-.011*end*f
            x=.375*u-.0021*edge*u*g+.002*sin(j*1.631)*end
            return (x,y+.0041*lower*g,z+dz),.953+.137*g*max(edge,end)-.162*upper
        xs=[i/9-1 for i in range(19)]
        ys=[1.414,1.443,1.487,1.562,1.636,1.689,1.698,1.756,1.871,1.994,2.116,
            2.161,2.193,2.257,2.297,2.335,2.376]
        q.patch([[point(u,y,0) for u in xs] for y in ys],pigment,'fabric')
        q.patch([[point(u,y,-.006) for u in xs[::-1]] for y in ys],
                tone(pigment,.759),'fabric')
        for y in (1.451,1.518,2.304):
            # Use the same cloth coordinates and a borrowed warp for the selvage.
            q.patch([[point(u,v,.0024) for u in xs] for v in (y-.009,y+.009)],
                    0xE4E5C6,'fabric')
        q.patch([[point(u,v,.0017) for u in xs] for v in (1.419,1.433)],
                tone(pigment,1.243),'fabric')
        for s in (-1,1):
            q.patch([[point(u,y,.001) for u in sorted((s*.961,s))] for y in ys],
                    tone(pigment,.764),'fabric')
        for i in (-1,0,1):
            x=i*.221
            # A flat fabric loop around the rail, turned under into the seam.
            loop=[(2.323,1.842),(2.355,1.773),(2.377,1.743),(2.41,1.739),
                  (2.431,1.764),(2.43,1.796),(2.399,1.835),(2.356,1.881),(2.319,1.887)]
            for s in (-1,1):
                q.patch([[((x+a*s,y,z+s*.002),.92) for a in (-.036,.036)] for y,z in loop],
                        pigment,'fabric')


def highlights(p):
    plaque(p,0,3.342,2.021,1.742,.564,0x774933)
    plaque(p,-3.622,2.619,.266,1.859,.369,0xE7DAB9,True)
    plaque(p,3.62,2.623,.228,1.019,.366,0x774632,True)
    for s in (-1,1):
        lantern(p.local((s*.896*2.736,1.982,.83)))
    noren(p)
    letters(p)
