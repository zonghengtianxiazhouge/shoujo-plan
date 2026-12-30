"""Garden approaches and service strips at the six existing plots. Metres, Y up.

Use the measured road boundary and the plan's original doorstep frames.
All walkable detail fits within the height of the existing threshold and
dropped kerb. Existing hedge boxes, passages and turning space stay clear.
"""
import json
from math import cos, sin, tau
from pathlib import Path
from random import Random

import cv2
import numpy as np
import shapely as sg
from PIL import Image

from finishes import encode
from mesh import Frame, Y, add, box, mul, pin, tint, turn
from pavement import Edge, read_lane

ROOT = Path(__file__).resolve().parents[4]
STOPS = ('house1', 'house7', 'house10')
RETURNS = ('house3', 'house5', 'house11')
# Surface colours are linear multipliers for the aggregate and leaf litter.
SAND = ('d8cab4','e4d8c2','e4ddce','c4baaa','dacea9')
STONE = ('9d9b91','999789','9d9a96','a69f8f','908e87')


def tile(turf,sources):
    """Periodic, brushed sod or washed pea gravel. Derive normals from grain."""
    size = 1344 if turf else 768
    rng = np.random.default_rng(237 if turf else 511)

    def noise(n):
        a = rng.standard_normal((n,n), dtype=np.float32)
        coord = np.arange(size,dtype='f')*(n/size)
        return cv2.remap(a,*np.meshgrid(coord,coord),cv2.INTER_CUBIC,borderMode=cv2.BORDER_WRAP)

    def raw(a):
        return np.clip(np.rint(a),0,255).astype('u1')

    if turf:
        # Wind-laid, clipped turf over a darker granular mat. Neighbouring
        # leaves share their heading and age. A narrow occluded side, raised
        # ridge and lighter clipped ends remain visible on the bare patches.
        label = 'Short grass'
        lay = .68+.49*noise(5)+.28*noise(11)
        drybank = noise(4)*.65 + noise(14)*.35
        pad = 96
        pigment = np.zeros((size+pad*2,size+pad*2,3),dtype='u1')
        r = Random(7193)
        for _ in range(3940):
            cx,cy=r.randrange(size),r.randrange(size)
            bearing=lay[cy,cx].item()+r.gauss(0,.27)
            mature=drybank[cy,cx].item()
            straw = r.random()<.068+.057*mature
            n=r.randrange(5,10)
            for j in range(n):
                a=bearing+r.gauss(0.,.23)+.19*(j-n*.5)
                length=r.uniform(14.,44.)*(1.24 if straw else 1.)
                dx,dy=cos(a)*length,sin(a)*length
                x,y=cx+round(r.gauss(0.,8.)),cy+round(r.gauss(0.,8.))
                bend=r.uniform(-.103,.103)
                u,v=round(dx*.46-bend*dy),round(dy*.46+bend*dx)
                width=r.choice((2,2,3,3,4))
                tint=round(r.uniform(71,218))
                for ox in (0,size,-size):
                    px=x+ox+pad
                    if not 0<=px<size+2*pad:continue
                    for oy in (0,size,-size):
                        py=y+oy+pad
                        if not 0<=py<size+2*pad:continue
                        base,mid,end=(px,py),(px+u,py+v),(px+round(dx),py+round(dy))
                        h=182 if straw else 0
                        cv2.line(pigment,(px+1,py+2),(end[0]+1,end[1]+2),(0,180,0),width+2)
                        cv2.line(pigment,base,mid,(int(tint*.62),70,h),width)
                        cv2.line(pigment,mid,end,(tint,0,h),width-1)
                        cv2.line(pigment,mid,end,(int(tint*1.14),0,h),1)
        def blur(radius):
            tile = cv2.GaussianBlur(pigment,(0,0),radius)
            return tile[pad:-pad,pad:-pad].astype('f').transpose(2,0,1)/255.
        ridges,groove,straw = blur(.84)
        body,overlap,_ = blur(3.45)
        flock = noise(27)
        dry = 1.4*flock+4.9*drybank+22.*straw+6.*body
        height = .061*noise(54)+.053*noise(132)+.60*ridges-.25*groove+.41*body
        value = 207.+3.4*flock+2.4*noise(9)+43.*ridges-18.*groove+15.*body-11.*overlap+17.*straw
        roughness = raw(236.-47.*ridges+18.*groove+23.*straw-6.*flock)
    else:
        label = 'Washed gravel'
        # Repeatable Voronoi aggregate, shadowed mortar between chips.
        n = 73
        x,z = np.meshgrid(*(np.arange(size,dtype='f')*n/size,)*2)
        iu,iv = x.astype(int),z.astype(int)
        grain = rng.uniform(.12,.88,(n,n,2)).astype('f')
        tone = rng.standard_normal((n,n),dtype='f')
        d,e = x*0+20.,x*0+20.
        fleck = x*0
        for j in (-1,0,1):
            for k in (-1,0,1):
                i,l = (iu+j)%n,(iv+k)%n
                u,v = grain[i,l].transpose(2,0,1)
                r = (iu+j+u-x)**2+(iv+k+v-z)**2
                e = np.minimum(e,np.maximum(d,r))
                fleck = np.where(r<d,tone[i,l],fleck)
                d = np.minimum(d,r)
        edge = np.minimum(1.,np.sqrt(e-d)*2.55)
        height = .76*edge-.44*np.sqrt(d)+.079*noise(size)
        value = 166.+65.*height+fleck*12.+7.*noise(size)+noise(27)*2.
        dry = fleck*4.
    color = np.dstack([raw(value+dry),raw(value),raw(value-dry)])
    dx = np.roll(height,1,1)-np.roll(height,-1,1)
    dz = np.roll(height,-1,0)-np.roll(height,1,0)
    k = 127.5/np.sqrt(1.+dx*dx+dz*dz)
    normal = raw(np.dstack([127.5+dx*k,127.5+dz*k,127.5+k]))
    sources[turf]=(color,normal)
    maps={'baseColor':encode(label,Image.fromarray(color)),
          'normal':encode(label+' relief',Image.fromarray(normal))}
    if turf:
        sources['cuticle']=roughness
        maps['metallicRoughness']=encode('Lawn cuticle',Image.fromarray(roughness))
    return maps


def station(f,x,z):
    a,b = x-f.origin[0],z-f.origin[2]
    return a*f.x[0]+b*f.x[2],a*f.z[0]+b*f.z[2]


def grass(m,poly,houses,sources,beds):
    """The field's surveyed surface can fade onto this layer at -11 mm."""
    # Extend the same sod grid to the two lots at the bend. Keep existing
    # vertex positions (and both court UV islands) at their original pitch.
    west, north, south = -241., -173., -133.4
    xs = west + np.arange(262)*(44.5/148)
    east = xs[203]
    zs = np.linspace(north,south,133)
    x,z = np.meshgrid(xs,zs)
    edge = np.minimum.reduce([x-west,east-x,z-north,south-z])
    # Stay within the last house's front and rear garden. This narrow return
    # joins the bend at the old telegraph pole and ends before the next lot.
    east_lot = np.minimum.reduce([x+184.,xs[-1]-x,z+164.6,-147.26-z])
    edge = np.maximum(edge,east_lot)
    # Preserve Shiori's playable compound, its planted path, and gate.
    edge = np.minimum(edge, np.maximum(x+228.45,z+160.18))
    t = np.clip(edge/1.67,0,1)
    a = t*t*(3.-2.*t)
    distance = sg.distance(sg.points(x,z),poly)
    warm = .5+.16*np.sin(.74*x+.23*z)+.19*np.cos(z*1.063-.52*x)+.13*np.cos(x*2.44-z*.633)
    # Mown path at the back of the crossing, cream at exposed soil edges.
    cut = np.exp(-((x+208.25+.071*(z+152))/.74)**2)*np.clip((z+158)*.5,0,1)
    grit = np.maximum(np.exp(-np.abs(distance-.2)/.49),.61*cut)
    # Shaded, moist sward behind the verge, faded spring tips on the shoulders.
    color = np.stack([.126+.126*warm,.281+.103*warm,.144-.049*warm],axis=-1)
    color += grit[:,:,None]*[.117,.033,.022]
    y = -.011 + x*0.
    keep = (distance<.001)&(sg.distance(sg.points(x,z),poly.boundary)>.57)
    for f,w,d in houses.values():
        u,v = station(f,x,z)
        du,dv = np.abs(u)-w*.5,np.abs(v+d*.5)-d*.5
        # Replace the old flat sand rectangle including its outer edge.
        gap = np.hypot(np.maximum(du,0.),np.maximum(dv,0.))
        y = np.maximum(y,-.002- .009*np.clip((gap-1.92)/.78,0.,1.))
        keep |= (du<-.49)&(dv<-.49)
        color *= (1.-.18*np.exp(-gap*1.26))[:,:,None]
    lay = np.sin(2.51*x+.84*z+.57*np.sin(2.34*z))
    value = 1.+.036*np.sin(.51*x+z*.63)+.043*lay+.025*np.cos(4.87*z-x*3.03)
    color *= value[:,:,None]
    u = (x+.093*np.sin(1.65*z+x*.31))/2.87
    v = (z+.041*np.cos(1.82*x-z*.55))/2.5
    # Shared vertices across dry turf, season variation and the feather.
    grid = np.stack([x,y,z,x*0.,x*0.+1.,x*0.,u,v,*np.moveaxis(color,2,0),a],-1).reshape(-1,12)
    faces = np.arange(x.size).reshape(x.shape)[:-1,:-1].reshape(-1,1,1)
    n = len(xs)
    faces = (faces+[[0,n,1],[1,n,n+1]]).reshape(-1,3)
    faces = faces[~keep.ravel()[faces].all(1)&(a.ravel()[faces].max(1)>.001)]
    inner = a.ravel()[faces].min(1)>=1.
    from garden import courts
    main = courts(m,grid,faces[inner],n,houses,sources,poly,beds)
    for batch,tri in ((m.turf,main),(m.fade,faces[~inner])):
        ids,local = np.unique(tri.ravel(),return_inverse=True)
        batch.v = grid[ids]
        batch.f = local.tolist()


def strip(batch,pts,y,color,period=1.,shades=None):
    batch.face([(x,y,z) for x,z in pts],color,Y,[(x/period,z/period) for x,z in pts],shades=shades)


def planar(f,x,z):
    u,_,v = f(x,0,z)
    return u,v


def slab(m,f,x0,z0,x1,z1,h,c,bed=-.012,bev=.006,end=None):
    """Local top and bevels on actual entrance stones; narrow joints stay open."""
    left,right = (end(x0),end(x1)) if end else (z1,z1)
    a = [(x0,z0),(x0,left),(x1,right),(x1,z0)]
    b = [(x0+bev,z0+bev),(x0+bev,left-bev),(x1-bev,right-bev),(x1-bev,z0+bev)]
    strip(m.cast,[planar(f,*q) for q in b],h,c,1.53)
    for i,j in ((0,1),(1,2),(2,3),(3,0)):
        coords=[f(x,y,z) for (x,z),y in ((a[i],bed),(a[j],bed),(a[j],h-bev),(a[i],h-bev))]
        face=mul(f.x,-1) if i==0 else f.z if i==1 else f.x if i==2 else mul(f.z,-1)
        m.cast.face(coords,c,face,shades=[.38,.38,.87,.87])
        rim = coords[3:1:-1]+[f(p[0],h,p[1]) for p in (b[j],b[i])]
        m.cast.face(rim,c,Y,shades=[.9,.9,1.,1.])


def pad(m,f,x0,z0,x1,z1,h,c):
    strip(m.pebble,[planar(f,x,z) for x,z in ((x0,z0),(x0,z1),(x1,z1),(x1,z0))],h,c,1.41)


def access(m,f,x,z,h,r=.129):
    """Domestic water inspection port seated in a bed of fine gravel."""
    c = f(x,h,z)
    turn(m.iron,c,Y,[(0,r),(.012,r),(.016,r-.006),(.016,r-.013),(.011,r-.016)],'777a73',20)
    turn(m.dark,c,Y,[(.006,r-.019),(.014,r-.02)],'4e524f',20)
    for j in range(-3,4):
        w = (r-.032)*(.92-.17*abs(j))
        box(m.iron,f,'777e79',(x,h+.015,z+j*.018),(2*w,.003,.005))
    for j in [-1,1]:
        pin(m.iron,f(x+.08*j,h+.012,z),f(x+.08*j,h+.018,z),.007,'93958d',6)

def entry(m,f,w,d,key,rng,poly):
    """Sawn approach, side service ribbon and water box in the original local frame."""
    # Scribe the outer edge to the measured back of the kerb. The road is
    # skew to all three doorways; the last run of flags is not rectangular.
    def threshold(u):
        origin = planar(f,u,0)
        edge = sg.LineString([origin,planar(f,u,7)])
        return edge.intersection(poly).distance(sg.Point(origin))-.204
    reach = threshold(0)
    assert 3.45 < reach < 4.42
    # A narrow light band against the dark stone plinth, mounted outside it.
    for s in (-1,1):
        half = .5*w
        inner, outer = s*(half-.021),s*(half+1.059)
        pad(m,f,inner,-d-.73,outer,.856,.002,'d8cfbe')
        # Shallow, flush steel divider at the edge of the maintenance access.
        for k in range(6):
            a = (d+1.586)/6
            slab(m,f,min(outer,outer+s*.098),-d-.73+k*a+.004,
                 max(outer,outer+s*.098),-d-.73+(k+1)*a-.004,.022,'bcbab0',bev=.004)
        # Stepping stones cut to different lengths rather than a tiled skirt.
        n = 7 if s==-1 else 8
        for j in range(n):
            l = (d-1.48)/n
            t = -d+.67+l*j
            span = rng.choice((.43,.47,.53))
            u = s*(half+.532+rng.uniform(-.073,.073))
            slab(m,f,u-.5*span,t+.041,u+.5*span,t+l-.048,
                 .013+rng.uniform(-.002,.002),rng.choice(SAND),bev=.004)
        access(m,f,s*(half+.56),-.365,.003)
        # Discrete aggregate along the outside rim.
        for _ in range(64):
            u,t = outer-s*rng.uniform(.059,.308),rng.uniform(-d-.61,.73)
            r = rng.uniform(.011,.043)
            cobble(m,f(u,.002,t),r,rng)
    pad(m,f,-half,-d-.72,half,-d+.044,.001,'ccc5b4')
    if key=='house1':
        cistern_base(m,f,w,d)
    pad(m,f,-half,-.031,half,.869,.001,'d1c6b3')

    # The portal ends 1.197 m from the front. Retain the old walkable height.
    strip(m.pebble,[planar(f,u,v) for u,v in ((-.918,.869),(-.918,threshold(-.918)),
          (.918,threshold(.918)),(.918,.869))],.0042,'ad9f89',1.41)
    pad(m,f,-.916,.51,.916,.869,.0042,'ad9f89')
    count = 5 if key=='house7' else 6
    palette = ('d6d2c8','ebe4d0','d9d5cd') if key=='house1' else ('ccbcab','e3cfb0','d6c1a1')
    for i in range(count):
        a,b = 1.14+(reach-1.14)*i/count,1.14+(reach-1.14)*(i+1)/count
        split = .198*(-1)**i if key!='house7' else .0
        end = threshold if i==count-1 else None
        for l,r in ((-.762,split-.004),(split+.004,.762)):
            slab(m,f,l,a+.006,r,b-.006,.032,rng.choice(palette),bev=.0045,end=end)
        for sign in (-1,1):
            s = sign*.829
            slab(m,f,s-.057,a+.004,s+.057,b-.004,.029,'9b9485',bev=.004,end=end)
    # House seven keeps its parking apron. Rebuild it with sawn expansion
    # joints and a runner of chips; leave the existing road fully traversable.
    if key=='house7':
        # The lane continues 11 cm past the survey crop at the east end.
        def parking(u):
            return threshold(u) if u>=-2.37 else 3.53646+.06836*(u+2.3708)
        strip(m.pebble,[planar(f,u,v) for u,v in ((-4.053,.87),(-4.053,parking(-4.053)),
              (-.918,parking(-.918)),(-.918,.87))],.0025,'b4a792',1.41)
        for l,r in ((-3.917,-2.674),(-2.553,-1.157)):
            for i in range(2):
                a = .876+(reach-.998)*.5*i
                slab(m,f,l,a+.011,r,a+.5*(reach-.998)-.011,.011,'d2cfbf',bev=.003,end=parking if i else None)
        access(m,f,-1.038,2.63,.003,.081)
    # A low retaining lip ties existing flower boxes into the approach.
    if key!='house7':
        pad(m,f,-4.543,.86,-.931,2.37,.0018,'caba9d')
        if key=='house10':
            strip(m.pebble,[planar(f,u,v) for u,v in ((-4.543,2.37),(-4.543,3.044),
                  (-.931,3.117),(-.931,2.37))],.0018,'caba9d',1.41)
        for i in range(6):
            u = -4.53+i*.602
            slab(m,f,u+.007,2.199,u+.598,2.364,.048,'bca38c',bev=.007)
    # A subtle ceramic threshold and wet-stone gutter under the sill.
    pad(m,f,.924,.858,3.721,1.935,.002,'cfc6b8')
    for i in range(5):
        x = 1.+i*.527
        slab(m,f,x,.967,x+.512,1.381,.016,rng.choice(STONE),bev=.004)
    # Local wiring cover, restrained non-interactive basalt accents.
    access(m,f,3.27,1.643,.003,.151)
    for s in (-1,1):
        for _ in range(17):
            x = s*rng.uniform(1.,3.94)
            cobble(m,f(x,.003,rng.uniform(.18,.853)),rng.uniform(.012,.044),rng)


def cistern_base(m,f,w,d):
    """Match the two bearers of the collector and keep the tap accessible."""
    x = w*.447
    slab(m,f,x-.496,-d-1.018,x+.496,-d-.041,.024,'a6a194')
    pad(m,f,x-.6,-d-1.15,x+.644,-d-.706,.0027,'c4bca8')
    access(m,f,x-.742,-d-.435,.003,.103)


def service(m,f,w,d,key,rng):
    """Rear facades visible from the T. Keep the path on the far side."""
    half = w*.5
    pad(m,f,-half-.926,-d-.943,half+.926,-d+.016,.002,'c9c0ac')
    for s in (-1,1):
        pad(m,f,s*(half-.017),-d+.016,s*(half+.926),-.014,.002,'cfc6b6')
        for i in range(7):
            z = -d+.026+(d-.043)*i/7
            x = s*(half+.49)
            slab(m,f,x-.317,z,x+.317,z+(d-.132)/7,.014,rng.choice(SAND),bev=.004)
    end = w*.447-.968 if key!='house3' else half
    for i in range(6):
        u = -half+.082+(end+half-.102)*i/6
        slab(m,f,u,-d-.674,u+(end+half-.183)/6,-d-.213,.012,rng.choice(STONE),bev=.004)
    if key!='house3':
        cistern_base(m,f,w,d)
    for _ in range(61):
        p = f(rng.uniform(-half-.85,half+.85),.002,-d-rng.uniform(.713,.897))
        cobble(m,p,rng.uniform(.008,.039),rng)


def cobble(m,p,r,rng):
    a = rng.random()*tau
    b = rng.uniform(.24,.58)*r
    apex = add(p,(r*.142,b,0.))
    base = [add(p,(r*cos(a+tau*i/5),-.003,.71*r*sin(a+tau*i/5))) for i in range(5)]
    col = rng.choice(STONE)
    for i in range(5):
        m.trim.face([base[i-1],base[i],apex],col,Y,shades=[.69,.72,1.])


def walk_side(m,edges,rng):
    """Pervious block paving between the road and the trees at the T."""
    from channels import Cast
    from pavement import extrusion

    for j,path in enumerate(edges):
        e = Edge(path)
        if j==1:
            # In the opening between tree and mirror keep a generous strip.
            a,b = 1.38,34.860   # end flush with the house7 approach
        elif j==2:
            a = 5.575   # west side of the house10 approach
            b = sg.LineString(path).project(sg.Point(-228.2,-160.62))
        else:
            continue
        n = round((b-a)/.563)
        # The frame interpolates the two mitres at a station. Cut units on
        # the fillet along the same radial lines as the concrete kerb.
        banks = np.linspace(a,b,n+1)
        banks = [s for s in banks if all(abs(q-s)>.195 or not a<q<b for q in e.mark)]
        banks = sorted(banks+[q for q in e.mark if a<q<b])
        if j==2:
            banks = sorted([s for s in banks if not 9.16<s<9.68]+[9.16,9.68])
        if j==1:
            # Group the underlying 16 fillet chords into four cut flags.
            # Retain all 16 stations inside the extrusion for a smooth radius.
            arc=np.flatnonzero(np.diff(e.mark)<.12)
            assert len(arc)==16 and np.all(np.diff(arc)==1)
        for i,(p,q) in enumerate(zip(banks,banks[1:])):
            if q-p<.038:
                continue
            # Dark bedding between the stones stops at the planting edge.
            # Leave the pole footing in gravel; do not drive pavers into it.
            pole = j==2 and 9.16<=p and q<=9.68
            width = .744 if j==1 else .681 if pole else .816
            ends = (e.frame(p),e.frame(q))
            points = [f(0,.001,t) for f,t in ((ends[0],.187),(ends[0],width),(ends[1],width),(ends[1],.187))]
            m.trim.face(points,'898474',Y)
            cuts = (.199,.633,width) if j==1 else (.199,width) if pole else (.199,.713,width)
            corner=j==1 and e.mark[arc[0]]<=p<e.mark[arc[-1]+1]
            for l,r in zip(cuts,cuts[1:]):
                l+=.0034; r-=.0034
                h = min(.031,.828*e.height((p+q)*.5))
                color = tint('b6b6a9' if r>width-.045 else 'd3cbbc',rng.uniform(.91,1.067))
                u,v=p+.0034,q-.0034
                if corner:
                    k=np.searchsorted(e.mark,p)-arc[0]
                    if k%4:continue
                    u,v=p+.006,e.mark[arc[0]+k+4]-.006
                section=[(l,-.018,.39),(l,h-.005,.68),(l+.004,h,.908),
                         (l+.033,h,.988),(r-.007,h-.001,.996),
                         (r,h-.006,.786),(r,-.018,.444)]
                extrusion(m.curb,e,u,v,section,color,.0034,
                          finish=Cast('slab',i,u,v))
            # A thin gravel seam along the planted side, with intermittent
            # irregular stone chips, not another raised walk surface.
            border = 1.036 if pole else width+.22
            strip(m.pebble,[(x,z) for x,_,z in (ends[0](0,0,width),ends[0](0,0,border),
                  ends[1](0,0,border),ends[1](0,0,width))],.003,'b2ad91',1.42)
            if pole:
                continue
            for _ in range((i%3==0) if corner else 3):
                f=e.frame(rng.uniform(p,q))
                cobble(m,f(0,.002,rng.uniform(width+.021,width+.182)),rng.uniform(.012,.039),rng)


def planting(m,houses,beds):
    """Blend into the same registered 30 planting beds as the live shrubs."""
    rng = Random(1843)
    for x,z,rx,rz,a,style in beds:
        f = Frame((x,0,z),a)
        n = max(19,int(11*(rx+rz)))
        color = ('8b8057','817456','91835c')[style]
        previous = None
        for j in range(n+1):
            q = tau*j/n
            u,v = cos(q)*rx,sin(q)*rz
            wobble = 1.+.127*sin(3*q)+.065*cos(5*q)+.041*sin(8*q)
            ring = [f(u*t*wobble,h,v*t*wobble) for t,h in ((.52,.012),(.79,.007),(1.14,.003))]
            if previous:
                def face(coords,alpha,tones):
                    uv = [(px/1.24,pz/1.24) for px,_,pz in coords]
                    m.mulch.face(coords,color,Y,uv,shades=tones,alpha=alpha)
                face([f(0,.016,0),previous[0],ring[0]],[.92,.87,.87],[.52,.71,.71])
                face([previous[0],previous[1],ring[1],ring[0]],[.87,.49,.49,.87],[.71,.94,.94,.71])
                face([previous[1],previous[2],ring[2],ring[1]],[.49,0,0,.49],[.94,1.,1.,.94])
            previous = ring
        for i in range(int(3*(rx+rz))):
            q = rng.uniform(0.,tau)
            cobble(m,f(.89*rx*cos(q),.001,.91*rz*sin(q)),rng.uniform(.027,.074),rng)
    # A few fallen leaves live on the gravel edge, away from the road line.
    for f,w,d in houses.values():
        for _ in range(61):
            side = rng.choice((-1,1))
            p = f(side*(w*.5+rng.uniform(.832,1.022)),.0045,-rng.uniform(.44,d))
            a = rng.uniform(0,tau)
            n = (.053*cos(a),.003,.053*sin(a))
            v = (-.019*sin(a),.002,.019*cos(a))
            m.trim.face([add(p,n),add(p,v),add(p,mul(n,-.72)),add(p,mul(v,-.87))],
                        rng.choice(('987c46','aea559','b78f53','738048')),Y,shades=[1.,.87,.91,.71])


def build(m,poly,edges):
    plan = json.loads((ROOT/'assets/life3d/plan.json').read_bytes())
    blocks = {name:(w,d) for name,x,z,w,d,a in plan['blocks'] if name in STOPS and -236<x<-199 and -170<z<-145}
    houses = {k:(Frame((x,0,z),a),*blocks[k]) for k,x,y,z,a in plan['items']
              if k in STOPS and -236<x<-199 and -166<z<-150}
    assert set(houses)==set(STOPS)
    sources = {}
    beds = json.loads((Path(__file__).parents[1]/'beds.json').read_bytes())
    m.turf = m.batch('GardenLawn',.94,0,tile(True,sources),.61)
    m.fade = m.batch('GardenEdge',.94,0,m.turf.maps,.61)
    m.fade.material.update(alphaMode='BLEND')
    m.pebble = m.batch('GardenGravel',.91,0,tile(False,sources),.77)
    m.trim = m.batch('GardenTrim',.83)
    m.foliage = m.batch('GardenFoliage',.81)
    m.foliage.material.update(doubleSided=True)
    m.mulch = m.batch('GardenMulch',.93,0,m.pebble.maps,.58)
    m.mulch.material.update(alphaMode='BLEND')
    # The road itself fades across a perpendicular cut. Sample the full
    # lane beyond that cut, so the last blades never stand on old asphalt.
    lawn_edge,_ = read_lane(ROOT/'assets/life3d/town.glb',east=-167.)
    grounds = houses.copy()
    for k,x,z,w,d,a in plan['blocks']:
        if k in ('house1','house11') and -192.<x<-169. and -170.<z<-139.:
            grounds[k,x] = (Frame((x+sin(a)*d*.5,0,z+cos(a)*d*.5),a),w,d)
    grass(m,lawn_edge,grounds,sources,beds)
    rng = Random(461)
    for key in STOPS:
        entry(m,*houses[key],key,rng,poly)
    walk_side(m,edges,rng)
    planting(m,houses,beds)
    # Keep these three rear strips separate from the main lawn.
    for key in RETURNS:
        (_,x,_,z,a), = [q for q in plan['items'] if q[0]==key and -224<q[1]<-185 and -185<q[3]<-162]
        (_,_,_,w,d,_), = [q for q in plan['blocks'] if q[0]==key and -224<q[1]<-185 and -185<q[2]<-162]
        service(m,Frame((x,0,z),a),w,d,key,rng)
