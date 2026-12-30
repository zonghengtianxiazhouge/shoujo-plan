"""Four west street lots. One measured structure feeds the base and detailed views."""
from functools import lru_cache
from math import atan2, cos, hypot, pi, sin
from random import Random

from court_stock import axes
from mesh import Batch, Frame, Y, add, box, cross, dot, mul, pin, pipe, sub, tint, turn, unit
from planters import Timber
from hardware import fix


# Local +Z faces the street. The last frame is House 2's apron, not the car
# itself: its wheels sit on the original drive with their slight steering angle.
ANNEX=Frame((-265.87,0.,-150.62),3.12)
EAST=Frame((-266.79,0.,-162.75),.01274)
WEST=Frame((-325.91,0.,-150.87),3.12557)
HOME2=Frame((-311.54443,0.,-183.8642),2.80259)
NORTH=axes(HOME2,-2.565,0.,2.761)
PINE=('a7724c','a06a47','975f3d','b88057','a26940','a96d4a')
SHOU=('6f4a36','7c543f','79513e','805846','694634','76513d')
ZINC='9ca5a1'
SEAL='313b3e'
BRONZE='ab8959'
JADE='305355'
SLATE='415659'
BONE='eae3d5'
PEARL=('beb9aa','c2bfb2','bbb9ac','c6c0b2','b7b3a8')
BUCKETS=[('east',EAST,3.054,5.234,'63787c'),('west',WEST,3.111,5.195,'424b4b'),
         ('north',NORTH,2.792,3.931,'345660')]


def wheel_broom():
    """One continuous concrete pour, scuffed along two common tyre paths."""
    import numpy as np
    from court_finish import Surface
    a=Surface(1088,2112,23549)
    fine=a.grain(a.w,a.h)
    chip=a.grain(322,629)
    sweep=.51*a.grain(11,701)+.52*a.grain(32,1387)
    cloud=a.grain(8,16)
    wear=a.grain(59,82)
    pits=np.clip(-.571*fine-.433*chip-.23*wear-1.28,0.,1.)
    x=(a.x-.5)*3.35
    # As the driver turns into the bay the two tracks drift in unison.
    z=a.y*6.58-2.76
    u=x-.136*(a.y-.32)**2+.038*np.sin(z*1.162)-.009*wear
    radial=np.abs(u)-.684
    tire=np.exp(-np.square(radial/.152))
    imprint=np.exp(-np.square(radial/.083))
    marks=.58*tire+.23*imprint+.13*np.exp(-np.square(radial/.29))
    groove=(.5+.5*np.sin(163.*radial))**4
    contrast=np.clip(.78+.16*cloud+.091*wear+.149*a.grain(34,32),.22,1.1)
    ending=np.clip((z+2.08+.067*cloud)*2.3,0.,1.)*np.clip((3.81-z)*4.86,0.,1.)
    burn=contrast*marks*(1.-.21*groove)*ending
    # Small dark arcs where wheels regularly stop. No painted symbols.
    burn+=.288*imprint*(np.exp(-np.square((z+1.36)/.191))+
                        .762*np.exp(-np.square((z-1.177)/.22)))
    light=228.+5.96*fine+6.5*sweep+5.68*cloud+5.92*chip+4.6*wear-41.*pits-17.*burn
    height=(.053*fine+.075*sweep+.084*chip+.059*wear-.231*pits)*(1.-.209*burn)
    rough=209.+12.*sweep+10.1*cloud-29.*burn+21.*pits
    return a.maps('Parking approach',(light+1.9,light,light-3.8+2.6*burn),height,rough)


class Pad:
    """Tie the surface wear across every expansion gap without stacked decals."""
    def __init__(self,batch,frame):
        self.batch,self.frame=batch,frame

    def face(self,coords,color,outward):
        f=self.frame
        uv=None
        if outward[1]>.5:
            sign=1. if f is EAST else -1.
            uv=[(.5+sign*dot(sub(p,f.origin),f.x)/3.35,
                 (2.76+dot(sub(p,f.origin),f.z))/6.58) for p in coords]
        self.batch.face(coords,color,outward,uv)


class Kit:
    def __init__(self,out,detailed,draft=False):
        self.detail=detailed
        self.walls=[]
        self.rng=Random(62717)
        if not detailed:
            self.cast=out.paving
            self.stone=self.wood=self.steel=self.paint=self.trim=out.stone
            self.cover=self.lens=out.glass
            self.soil=out.garden
            return
        import court_finish
        def stock(name,rough,metal=0.,tex=None,scale=.796):
            q=Batch(name,rough,metal,tex,scale)
            out.batches.append(q)
            return q
        self.steel=stock('YardAnnexZinc',.519,.64,out.metal.maps)
        self.wood=stock('YardAnnexCedar',.804,0.,out.wood.maps)
        self.stone=stock('YardAnnexStone',.942,0.,out.stone.maps)
        self.soil=stock('YardAnnexGrit',.95,0.,out.soil.maps)
        self.cast=stock('YardAnnexPaving',.912,0.,{} if draft else wheel_broom(),.91)
        self.paint=stock('YardAnnexPaint',.62,.176,{} if draft else court_finish.powder(False))
        self.trim=stock('YardAnnexSeal',.812)
        self.cover=stock('YardPolycarbonate',.391,0.,{} if draft else court_finish.awning(),.54)
        self.lens=stock('YardAcrylic',.253,0.)
        for mat,alpha in ((self.cover,.44),(self.lens,.28)):
            mat.material.update(alphaMode='BLEND',doubleSided=True)
            mat.material['pbrMetallicRoughness']['baseColorFactor']=[1.,1.,1.,alpha]

    def wall(self,f,x,z,w,d,low,high):
        a,_,b=f(x,0.,z)
        assert min(w,d)>.001 and -.1<low<high<6. and abs(f.y[1]-1.)<1.e-6
        self.walls.append([round(j,6) for j in (a,b,w,d,low,high,atan2(-f.x[2],f.x[0]))])

    def rect(self,b,f,c,position,size,r=.0):
        box(b,f,c,position,size,r if self.detail else .0)

    def timber(self,f,c,position,size,upright=False,r=.003):
        self.rect(Timber(self.wood,f,upright) if self.detail else self.wood,
                  f,c,position,size,r)

    def member(self,b,f,c,x0,y0,x1,y1,z,w,d,r=.002):
        axis=unit(sub(f(x1,y1,z),f(x0,y0,z)))
        q=Frame(f(.5*(x0+x1),.5*(y0+y1),z),axes=(cross(axis,f.z),axis,f.z))
        self.rect(b,q,c,(0,0,0),(w,hypot(x1-x0,y1-y0),d),r)


def slab(m,f,x0,x1,z0,z1,h,c,r=.006):
    paving=m.stone if f is ANNEX else Pad(m.cast,f) if m.detail else m.cast
    m.rect(paving,f,c,((x0+x1)*.5,(h-.027)*.5,(z0+z1)*.5),(x1-x0,h+.027,z1-z0),r)


def parking(m,key,f,w,d):
    # The north canopy is on an existing driveway with an existing car.
    # Leave the old wheels and the slab untouched.
    if key=='north':return
    half=w*.5+.048
    aft=-d*.5-.008
    front=d*.5+(.994 if key=='east' else .492)
    m.rect(m.soil,f,'968974',(0.,-.011,(aft+front)/2),(2*half,.056,front-aft),.006)
    n=3 if key=='east' else 4
    for j in range(n):
        a=aft+j*(front-aft)/n
        b=aft+(j+1)*(front-aft)/n
        for s in (-1.,1.):
            l,r=(.018,half-.021) if key=='east' else (.279,half-.029)
            x0,x1=sorted((l*s,r*s))
            slab(m,f,x0,x1,a+.008,b-.008,.036,PEARL[(j+(1 if s>0. else 0))%5])
        if key=='west':
            slab(m,f,-.204,.204,a+.149,b-.147,.031,'928e80')
    for s in (-1.,1.):
        # Low, bevelled dampers delineate the parking limit on the rear slab.
        m.rect(m.stone,f,'918f82',(s*.694,.039,aft+.961),(.553,.094,.112),.019)
        if m.detail:
            for k in (-1.,1.):
                turn(m.steel,f(s*.694+k*.173,.086,aft+.961),Y,
                     [(-.004,.023),(.001,.022),(.002,.017)],'9a9a8d',10)
                pin(m.trim,f(s*.694+k*.173,.087,aft+.961),f(s*.694+k*.173,.089,aft+.961),
                    .009,'575953',6,smooth=False)
    for x in (-.699,.699):
        # A slotted channel set into the apron, beneath the front wheel tracks.
        q=axes(f,x,0.,front-.147)
        m.rect(m.trim,q,'45484a',(0.,.036,0.),(1.328,.006,.069))
        if not m.detail:continue
        for s in (-1.,1.):
            m.rect(m.steel,q,'676966',(0.,.039,s*.034),(1.329,.007,.008),.0014)
        for j in range(32):
            m.rect(m.steel,q,'8c8e86',((j-15.5)*.041,.039,0.),(.018,.007,.062),.0014)


def post(m,f,c,x,z,top,cantilever):
    q=axes(f,x,0.,z)
    col=.172 if cantilever else .123
    m.rect(m.stone,q,'9d9e93',(0.,.021,0.),(.266,.104,.28),.011)
    m.rect(m.steel,q,'5d6d71',(0.,.09,0.),(.232,.034,.249),.006)
    m.rect(m.steel,q,c,(0.,(top+.093)*.5,0.),(col,top-.093,col),.004)
    m.wall(q,0.,0.,col+.016,col+.018,.074,top)
    m.wall(q,0.,0.,.266,.28,0.,.108)
    if not m.detail:return
    m.rect(m.paint,q,'596e72',(0.,.164,0.),(col+.011,.116,col+.011),.004)
    for s in (-1.,1.):
        for k in (-1.,1.):
            fix(m,q(s*.095,.107,k*.102),Y,.012)
            m.rect(m.paint,q,'738584',(s*(col*.5-.017),(top+.209)*.5,k*col*.5),
                   (.007,top-.246,.008),.0016)
        m.rect(m.paint,q,'7f8c8b',(0.,top-.064,s*.5*col),(col+.007,.123,.009),.002)
        for k in (-1.,1.):
            fix(m,q(k*.037,top-.064,s*(.5*col+.005)),mul(f.z,s),.011)
        fix(m,q(0.,.172,s*(.5*col+.005)),mul(f.z,s),.009)


def leaders(m,f,x,z,top,finish):
    # A rainwater shoe folds back onto each support and returns into a drain.
    q=axes(f,x,0.,z)
    p=1. if x>0. else -1.
    pin(m.paint,q(0.,.043,0.),q(0.,top,.0),.032,finish,12)
    m.wall(q,0.,0.,.074,.077,0.,top)
    if not m.detail:return
    for y in (.061,.208,top-.117):
        turn(m.paint,q.origin,Y,[(y-.028,.032),(y-.021,.038),(y+.009,.038),(y+.017,.034)],ZINC,16,False)
    for y in (.39,1.426,top-.29):
        turn(m.steel,q.origin,Y,[(y,.035),(y+.023,.035)],SLATE,18,False)
        m.rect(m.steel,q,SLATE,(-.051*p,y+.012,0.),(.056,.023,.024),.0023)
        fix(m,q(.0,y+.012,.034),q.z,.0047)
    turn(m.steel,q.origin,Y,[(-.024,.063),(.038,.063),(.046,.038)],'616867',16)



def roof(m,key,f,w,d,c):
    half=d*.5
    radius=w*.5
    clear=key!='west'
    panels=5 if key=='east' else 6 if key=='west' else 4
    def rise(z):
        t=(z+half)/d
        if key=='east':return 2.487+.158*t+.468*t*(1.-t)
        if key=='north':return 2.43+.096*t+.231*t*(1.-t)
        return 2.474+.144*t
    def normal(z):
        slope=(rise(z+.001)-rise(z-.001))*500.
        return unit(sub(Y,mul(f.z,slope)))
    sections=12 if clear else 3
    knots=[-half+d*j/sections for j in range(sections+1)]
    for j,(u,v) in enumerate(zip(knots,knots[1:])):
        a,b=rise(u),rise(v)
        length=hypot(v-u,b-a)
        q=axes(f,0.,(a+b)*.5,(u+v)*.5,pitch=atan2(a-b,v-u))
        for i in range(panels):
            l,r=w*i/panels-radius,w*(i+1)/panels-radius
            if clear:
                pigment='94b0b7' if key=='east' else '81a7b3'
                m.cover.face([f(l,a,u),f(l,b,v),f(r,b,v),f(r,a,u)],pigment,Y,
                       [(0.,u*.467),(0.,v*.467),(1.,v*.467),(1.,u*.467)],
                       normals=[normal(u),normal(v),normal(v),normal(u)],
                       shades=(.881,.893,.983,1.))
            else:
                m.rect(m.paint,q,tint(c,.936+.061*(i%2)),((l+r)/2,-.018,0.),
                       (r-l-.005,.042,length-.0008),.003)
        for i in range(panels+1):
            x=w*i/panels-radius
            rim=i in (0,panels)
            if rim or m.detail:
                W=.074 if rim else .032 if clear else .021
                m.rect(m.steel,q,c,(x,-.041 if rim else -.018,0.),
                       (W,.116 if rim else .066,length+.00048))
                if not m.detail:continue
                m.rect(m.paint,q,'718183' if clear else '647171',
                       (x,.019,0.),(W+.012,.018,length+.00063),.0024)
                m.rect(m.trim,q,SEAL,(x,-.005,0.),(W+.017,.008,length+.00041))
                if j%3==1:fix(m,q(x,.028,0.),q.y,.0066)
                if rim:
                    s=-1. if i==0 else 1.
                    m.rect(m.steel,q,'879695',(x+s*.037,-.048,0.),(.009,.024,length+.00011))
        if j%(sections//3)==0:
            end=knots[j+sections//3]
            top=max(rise(z) for z in knots[j:j+sections//3+1])
            m.wall(f,0.,(u+end)*.5,w+.086,end-u,min(rise(u),rise(end))-.11,top+.031)
    for s in (-1.,1.):
        z=half*s
        y=rise(z)-.056
        m.rect(m.steel,f,c,(0.,y,z),(w+.088,.155,.079),.007)
        m.wall(f,0,z,w+.088,.082,y-.079,y+.081)
        if m.detail:
            m.rect(m.paint,f,'8d9998',(0.,y-.022,z+s*.041),(w+.074,.021,.009),.002)
            for i in range(panels+1):
                x=w*i/panels-radius
                m.rect(m.paint,f,'647575',(x,y+.016,z+s*.041),(.053,.112,.009),.002)
                for dy in (-.016,.04):
                    fix(m,f(x,y+dy,z+s*.046),mul(f.z,s),.0073)
    for n in (-2,-1,0,1,2):
        z=d*n/6.
        if key=='west':
            m.timber(f,'946141',(0.,rise(z)-.071,z),(w-.068,.067,.057),r=.005)
        else:
            m.rect(m.steel,f,'778e95',(0.,rise(z)-.048,z),(w-.053,.053,.027),.002)
    return rise


def drainage(m,f,w,d,rise,x,z,finish):
    back=-d*.5
    y=rise(back)-.089
    m.rect(m.paint,f,finish,(0.,y-.038,back-.082),(w+.067,.018,.116),.003)
    m.rect(m.paint,f,finish,(0.,y+.015,back-.139),(w+.067,.109,.016),.003)
    for s in (-1.,1.):
        m.rect(m.steel,f,ZINC,(s*(w*.5+.024),y+.007,back-.081),(.015,.104,.117),.002)
    m.wall(f,0.,back-.082,w+.069,.131,y-.048,y+.074)
    sx=1. if x>0 else -1.
    u=x+sx*.131
    leaders(m,f,u,z,y-.224,finish)
    if not m.detail:
        pin(m.paint,f(u,y-.028,back-.074),f(u,y-.224,z),.032,finish,7)
    else:
        pipe(m.paint,[f(u,t,q) for q,t in [(back-.074,y-.035),(back-.074,y-.112),
             (back-.039,y-.153),(back+.041,y-.166),(z-.114,y-.166),
             (z-.046,y-.176),(z,y-.224),(z,y-.259)]],.032,finish,13)
        for j in (-2,-1,0,1,2):
            m.rect(m.steel,f,finish,(w*j*.217,y-.049,back-.068),(.032,.011,.121),.002)


def carport(m,key,f,w,d,c):
    cantilever=key=='east'
    wood=key=='west'
    rise=roof(m,key,f,w,d,c)
    parking(m,key,f,w,d)
    span=(w*.5-.207 if cantilever else w*.5-.146)
    axis=.323*d
    for s in (-1.,1.):
        z=s*axis
        y=rise(z)-.157
        # Deep tapered outer beam web, with two flange strips picking up
        # the loads of the purlins. The east apron has just two posts.
        m.rect(m.steel,f,c,(0.,y,z),(w-.018,.142,.105),.005)
        for k in (-1.,1.):
            m.rect(m.paint,f,'66777a',(0.,y+.068*k,z),(w-.024,.018,.157),.003)
        m.wall(f,0.,z,w-.018,.16,y-.077,y+.078)
        for side in ((1.,) if cantilever else (-1.,1.)):
            u=span*side
            post(m,f,c,u,z,y-.033,cantilever)
            run=.879 if cantilever else .366
            drop=.329 if cantilever else .248
            m.member(m.steel,f,c,u,y-drop-.078,u-run*side,y-.046,z,.074,.083,.006)
            m.wall(f,u-.5*run*side,z,run+.064,.106,y-drop-.119,y-.016)
            if not m.detail:continue
            for t in (-1.,1.):
                for x,mid in ((u,y-drop-.041),(u-side*run,y-.007)):
                    depth=.082 if mid==y-.007 else .09 if cantilever else .068
                    m.rect(m.steel,f,'879491',(x,mid,z+t*depth),(.129,.142,.011),.002)
                    for k in (-1.,1.):
                        fix(m,f(x+k*.031,mid+.031*k,z+t*(depth+.006)),mul(f.z,t),.01)
    drainage(m,f,w,d,rise,span,-axis,c)
    if key=='west':
        # On the western property line, partly screen the neighbour's
        # sightline while leaving both ends open for daylight and walking.
        side=axes(f,span,.0,0.,-pi*.5)
        for y in (.322,1.129,1.782):
            m.rect(m.steel,side,c,(0.,y,0.),(2*axis-.114,.056,.044),.004)
        for j in range(23):
            x=(j-11)*.139
            m.timber(side,SHOU[(j*7+2)%len(SHOU)],(x,1.074,-.035),
                     (.091 if j%4 else .046,1.655,.034),True,.005)
            if m.detail:
                for y in (.321,1.785):
                    fix(m,side(x,y,-.052),mul(side.z,-1.),.0059)
        m.wall(side,0.,-.015,2*axis-.113,.087,.242,1.91)
        for s in (-1.,1.):
            m.timber(f,SHOU[2],(span*s,2.023,0.),(.065,.116,2*axis-.1),False,.005)
            m.wall(f,span*s,0.,.069,2*axis-.1,1.961,2.087)
        if m.detail:
            # Capped top rail and two short upright keepers at the slats.
            m.rect(m.steel,side,c,(0.,1.891,-.026),(2*axis-.106,.03,.071),.003)
            for x in (-1.531,1.531):
                m.rect(m.steel,side,'74817a',(x,1.847,-.009),(.042,.122,.036),.003)
            for s in (-1.,1.):
                for j in (-1.,1.):
                    for y in (.323,1.129,1.782):
                        m.rect(m.steel,side,c,(s*(axis-.077),y,.024*j),(.072,.093,.009),.002)
                        fix(m,side(s*(axis-.077),y,.029*j),mul(side.z,j),.008)
    if key=='east':
        # Ventilated privacy strip against the rear adjoining yard.
        back=-d*.5+.207
        for x in (-1.257,1.257):
            m.rect(m.steel,f,c,(x,.781,back),(.064,1.597,.086),.004)
        m.rect(m.stone,f,'919488',(0.,.087,back),(2.65,.22,.172),.007)
        for j in range(9):
            y=.271+j*.147
            m.timber(f,PINE[(j+2)%len(PINE)],(0.,y,back+.043),(2.584,.108,.041),False,.006)
            if m.detail:
                for x in (-1.257,1.257):fix(m,f(x,y,back+.064),f.z,.0064)
        m.wall(f,0.,back,2.65,.172,.0,.204)
        m.wall(f,0.,back+.009,2.591,.119,.193,1.588)



def annex_roof(m):
    f=ANNEX
    # A shallow unequal-pitch gable. Fascia, boxed soffit and standing
    # seams meet the ridge at the same datum even on the short rear pitch.
    for edge in (-2.121,2.251):
        high=3.794
        ridge=-.417
        length=hypot(edge-ridge,.826)
        angle=atan2(.826,edge-ridge) if edge>0 else atan2(-.826,ridge-edge)
        q=axes(f,0.,3.381,(edge+ridge)*.5,pitch=angle)
        m.rect(m.paint,q,'44555a',(0.,0.,0.),(7.124,.108,length),.007)
        m.rect(m.steel,q,'657476',(0.,-.054,0.),(7.054,.032,length-.021),.004)
        for s in (-1.,1.):
            m.rect(m.paint,q,JADE,(s*3.546,.019,0.),(.097,.189,length+.021),.005)
            m.rect(m.steel,q,'92a29b',(s*3.586,.032,0.),(.031,.056,length+.022),.003)
            # The triangular infill at either gable is properly closed.
            m.stone.face([f(3.17*s,2.941,ridge),f(3.17*s,high-.037,ridge),
                          f(3.17*s,2.941,edge)],'d9cec0',mul(f.x,s))
            if m.detail:
                m.timber(q,'80573b',(s*3.297,-.104,0.),(.089,.086,length-.122),False,.005)
        for k in range(3):
            z0=ridge+(edge-ridge)*k/3
            z1=ridge+(edge-ridge)*(k+1)/3
            m.wall(f,0.,(z0+z1)*.5,7.202,abs(z1-z0)+.036,
                   3.63-.826*(k+1)/3,3.94-.826*k/3)
        m.rect(m.paint,f,JADE,(0.,2.946,edge),(7.166,.169,.083),.007)
        m.wall(f,0.,edge,7.176,.111,2.851,3.041)
        if m.detail:
            for k in range(-8,9):
                x=.403*k
                m.rect(m.steel,q,'52696b',(x,.074,0.),(.03,.056,length-.022),.003)
                m.rect(m.steel,q,'758889',(x,.096,0.),(.036,.017,length-.017),.003)
                m.timber(q,'79543e',(x,-.111,0.),(.057,.092,length-.119),False,.004)
            for j in range(22):
                x=(j-10.5)*.312
                m.timber(q,PINE[j%6],(x,-.077,0.),(.307,.026,length-.091),False,.002)
    m.rect(m.steel,f,'466466',(0.,3.853,-.417),(7.211,.137,.238),.023)
    # A folded gutter under the street-facing eaves and a short return
    # elbow from each outlet to its vertical stack.
    m.rect(m.paint,f,'668082',(0.,2.927,2.32),(7.098,.048,.118),.006)
    m.rect(m.paint,f,'52696c',(0.,2.968,2.379),(7.094,.118,.018),.004)
    m.wall(f,0.,2.327,7.11,.149,2.883,3.043)
    for s in (-1.,1.):
        x=s*3.048
        pin(m.paint,f(x,-.016,1.862),f(x,2.638,1.862),.041,'607476',14)
        m.wall(f,x,1.862,.096,.097,.0,2.656)
        if not m.detail:continue
        pipe(m.paint,[f(x,y,z) for y,z in [(2.919,2.325),(2.798,2.325),
            (2.753,2.294),(2.708,1.919),(2.674,1.862),(2.592,1.862)]],.041,'6a7c7c',14)
        for y in (.213,1.47,2.487):
            turn(m.steel,f(x,0.,1.862),Y,[(y,.041),(y+.005,.046),
                 (y+.029,.046),(y+.034,.041)],ZINC,16,False)
            m.rect(m.steel,f,ZINC,(x,y+.016,1.826),(.044,.028,.051),.003)
            fix(m,f(x,y+.016,1.908),f.z,.0066)


def verticals(m,f,x0,x1,y0,y1,z,colors,pitch=.119):
    count=max(2,round((x1-x0)/pitch))
    if not m.detail:
        m.rect(m.wood,f,colors[0],((x0+x1)*.5,(y0+y1)*.5,z),(x1-x0,y1-y0,.044))
        return
    w=(x1-x0)/count
    for i in range(count):
        x=x0+(i+.5)*w
        m.timber(f,m.rng.choice(colors),(x,(y0+y1)*.5,z),(w-.005,y1-y0,.043),True,.003)


def workshop_face(m):
    f=ANNEX
    m.rect(m.stone,f,'8c9085',(0.,.082,0.),(6.401,.238,3.533),.018)
    m.rect(m.stone,f,'e7dcca',(0.,1.574,0.),(6.338,2.822,3.446),.011)
    m.wall(f,0.,0.,6.423,3.572,.0,2.986)
    # The service door is closed. Hardware and glazing sit proud of the
    # solid core with a recessed shadow board behind each glazed panel.
    m.rect(m.stone,f,'b7ac96',(0.,.235,1.742),(6.35,.09,.086),.007)
    for a,b in ((-3.173,-1.267),(.819,3.174)):
        verticals(m,f,a,b,.276,1.065,1.739,PINE)
        m.timber(f,'74462d',((a+b)*.5,1.079,1.757),(b-a,.051,.061),r=.005)
    for x in (-3.136,-1.287,.843,3.136):
        m.timber(f,'784f34',(x,1.562,1.749),(.096,2.746,.084),True,.007)
    for side in (-1.,1.):
        t=axes(f,3.17*side,0.,.0,side*pi*.5)
        verticals(m,t,-1.709,1.709,.229,1.138,.017,SHOU)
        m.timber(t,'84543b',(0.,1.164,.024),(3.429,.054,.081),r=.004)
        for x in (-1.664,1.664):
            m.timber(t,'704933',(x,1.553,.021),(.082,2.728,.072),True,.005)
        for i in range(2):
            clerestory(m,axes(t,(i-.5)*1.398,1.919,0.),1.126,.71,2)
        # Narrow, tilted aluminium extraction louvers near the ridge.
        vent=axes(t,.417*side,3.19,0.)
        m.rect(m.trim,vent,'344341',(0.,0.,.018),(.791,.294,.037),.006)
        for i in range(5):
            q=axes(vent,0.,(i-2)*.054,.053,pitch=.352)
            m.rect(m.paint,q,JADE,(0.,0.,0.),(.758,.023,.067),.003)
        m.wall(t,0.,.042,3.44,.09,1.41,2.375)
    for x in (-2.167,1.925):
        clerestory(m,axes(f,x,1.696,1.721),1.472 if x<0 else 1.789,1.077,4)
    # Split stained oak leaves with opaque lower panels and milk-glass
    # uppers. Each sliding rail has its own depth and recessed reveal.
    m.rect(m.trim,f,'383e39',(-.223,1.362,1.738),(2.023,2.373,.029),.004)
    # A recessed stone threshold carries the two sliding channels down to
    # the step. From the street there must be no sky-lit slot under the door.
    m.rect(m.stone,f,'878477',(-.223,.152,1.804),(2.126,.093,.183),.007)
    m.rect(m.steel,f,'705d4e',(-.223,.209,1.799),(2.096,.039,.147),.003)
    if m.detail:
        for v in (1.793,1.844):
            m.rect(m.steel,f,'aa946e',(-.223,.236,v),(2.042,.018,.013),.002)
        m.rect(m.paint,f,SEAL,(-.223,1.374,1.762),(.045,2.306,.031),.004)
        for u in (-1.238,.794):
            m.timber(f,SHOU[2],(u,1.369,1.798),(.049,2.371,.132),True,.004)
        m.rect(m.trim,f,'696a61',(-.223,.123,2.144),(2.131,.007,.041),.002)
        # Concealed door rollers sit in a metal header. The return catches
        # light along the visible lower lip of the cedar drip cap.
        m.timber(f,PINE[2],(-.223,2.505,1.799),(2.17,.076,.154),False,.005)
        m.rect(m.steel,f,ZINC,(-.223,2.484,1.883),(2.168,.024,.022),.002)
    for i,x in enumerate((-.719,.269)):
        q=axes(f,x,.0,1.77+i*.037)
        m.rect(m.paint,q,'495b58',(0.,1.362,0.),(.972,2.241,.028),.003)
        verticals(m,q,-.461,.461,.308,.856,.029,SHOU,.077)
        for z in (-1.,1.):
            m.timber(q,'7a4f37',(z*.45,1.36,.047),(.071,2.25,.062),True,.004)
        for y in (.281,.891,2.193,2.459):
            m.timber(q,'805537',(0.,y,.049),(.864,.061,.062),r=.005)
        for j in range(3):
            u=(j-1)*.274
            for low,top in ((.893,2.192),(2.201,2.452)):
                m.lens.face([q(u+a*.135,b,.031) for a,b in [(-1.,low),(1.,low),(1.,top),(-1.,top)]],
                            'a9c9c8',q.z)
            if j<2:m.timber(q,'a2764d',(u+.137,1.668,.058),(.028,1.532,.033),True,.002)
        if m.detail:
            for j in range(3):
                m.timber(q,'8d5f3d',(0.,1.222+j*.337,.061),(.848,.028,.031),r=.002)
            # Back plates for pulls. The fasteners seat on a stile between
            # two pieces of glass rather than piercing a transparent face.
            u=(1-2*i)*.347
            m.timber(q,'7b5438',(u,1.553,.057),(.077,1.278,.057),True,.003)
            m.rect(m.steel,q,'625648',(u,1.167,.088),(.053,.396,.012),.003)
            for y in (1.02,1.313):
                pin(m.steel,q(u,y,.087),q(u,y,.133),.014,BRONZE,12)
                turn(m.steel,q(u,y,0.),q.z,[(.091,.026),(.098,.026),(.104,.019)],BRONZE,15)
            pin(m.steel,q(u,.989,.133),q(u,1.341,.133),.017,'c2a467',14)
    m.wall(f,-.223,1.851,2.124,.201,.0,2.551)
    m.rect(m.stone,f,'9c9888',(-.223,.051,1.956),(2.203,.142,.498),.017)
    m.wall(f,-.223,1.956,2.203,.498,.0,.127)
    # Shallow slatted brow with projecting corner stays, clear of the gutter.
    brow=axes(f,-.223,2.548,2.147,pitch=.149)
    m.rect(m.steel,brow,JADE,(0.,0.,0.),(2.551,.058,.838),.005)
    m.rect(m.paint,brow,'3c6a66',(0.,-.041,.415),(2.596,.119,.046),.004)
    m.wall(f,-.223,2.157,2.608,.863,2.382,2.654)
    for k in range(10):
        m.timber(brow,PINE[k%6],((k-4.5)*.259,-.058,0.),(.047,.061,.751),r=.0035)
    for s in (-1.,1.):
        x=-.223+1.071*s
        pin(m.steel,f(x,2.123,1.821),f(x,2.446,2.414),.024,JADE,9)
        m.wall(f,x,2.112,.059,.627,2.093,2.476)
        if m.detail:
            m.rect(m.steel,f,JADE,(x,2.156,1.813),(.065,.141,.044),.004)
            for y in (2.104,2.211):fix(m,f(x,y,1.836),f.z,.009)


def clerestory(m,f,w,h,n):
    # Layered muntins, a true metal return, and dark timber blades behind.
    m.rect(m.trim,f,'3d4846',(0.,0.,.012),(w,h,.033),.003)
    if m.detail:
        for j in range(5):
            q=axes(f,0.,(j-2)*h*.17,.032,pitch=.617)
            m.rect(m.wood,q,'77604a',(0.,0.,0.),(w-.063,.012,.047),.0023)
    m.lens.face([f(u*w*.5,v*h*.5,.064) for u,v in ((-1,-1),(1,-1),(1,1),(-1,1))],
                '93b6bf',f.z)
    for j in range(n+1):
        x=(j/n-.5)*w
        m.rect(m.paint,f,JADE,(x,0.,.077),(.046 if j in (0,n) else .029,h,.049),.003)
    for s in (-1.,1.):
        m.rect(m.paint,f,JADE,(0.,h*s*.5,.073),(w+.049,.045,.082),.003)
    m.rect(m.steel,f,'758781',(0.,-.5*h-.018,.082),(w+.109,.035,.141),.004)
    m.rect(m.paint,f,'536664',(0.,.204*h,.083),(w,.028,.038),.003)



TROUGHS=((-2.182,.962), (1.901,1.536))


def strips(m,f,width,high,wood):
    # Jointed wall with a timber privacy lattice. No unsupported panels.
    m.rect(m.stone,f,'8f8b81',(0.,.269,0.),(width-.022,.595,.124),.004)
    n=max(1,round(width/.402))
    for row in range(3):
        for i in range(n):
            x=width*((i+.5)/n-.5)
            color=PEARL[(row+3*i)%len(PEARL)]
            m.rect(m.stone,f,color,(x,.099+.182*row,0.),(width/n-.006,.175,.143),.005)
    m.rect(m.stone,f,'807e74',(0.,.573,0.),(width,.053,.177),.005)
    if wood:
        for t in (-1.,1.):
            m.rect(m.steel,f,JADE,(t*(width*.5-.067),(.569+high)*.5,0.),
                   (.052,high-.57,.052),.004)
        for i in range(5):
            y=.689+(high-.751)*i/4.
            m.timber(f,SHOU[i],(0.,y,.041),(width-.045,.089,.037),r=.004)
            if m.detail:
                for t in (-1.,1.):
                    fix(m,f((width*.5-.067)*t,y,.059),f.z,.006)
    m.wall(f,0.,0.,width,.177,.0,high if wood else .602)


def courtyard(m):
    f=ANNEX
    # A short screen turns the corner without closing the side passage.
    strips(m,axes(f,4.214,0.,2.109),1.541,1.37,True)
    strips(m,axes(f,4.891,0.,.926,pi*.5),2.155,1.16,False)
    strips(m,axes(f,-4.179,0.,2.109),1.411,1.18,True)
    for j in range(3):
        for k in range(2):
            a=-1.391+j*.778
            b=2.208+k*.456
            slab(m,f,a,a+.768,b,b+.445,.036,PEARL[(3*k+j)%5])
    # Recessed planter boxes at the base of the two sills.
    for x,w in TROUGHS:
        q=axes(f,x,0.,2.108)
        m.rect(m.stone,q,'746a5c',(0.,.068,0.),(w-.069,.17,.352),.009)
        m.rect(m.soil,q,'655042',(0.,.167,0.),(w-.093,.219,.337),.006)
        for side in (-1.,1.):
            m.timber(q,PINE[2],(side*(w*.5-.024),.217,0.),(.047,.286,.428),True,.004)
            for j in range(3):
                m.timber(q,PINE[(j+1)%len(PINE)],(0.,.122+.095*j,.192*side),
                         (w-.091,.089,.041),r=.004)
            if not m.detail:continue
            x0=(w*.5-.079)*side
            m.rect(m.steel,q,JADE,(x0,.213,.218),(.041,.278,.014),.002)
            for y in (.105,.32):fix(m,q(x0,y,.225),q.z,.008)
        m.wall(q,0.,0.,w,.445,.0,.372)
    q=axes(f,3.192,.0,.0,pi*.5)
    m.rect(m.paint,q,'93a19d',(-.789,1.461,.188),(.273,.391,.173),.021)
    if m.detail:
        for y in (1.353,1.578):
            m.rect(m.steel,q,'64716f',(-.789,y,.029),(.245,.061,.166),.006)
        # Exterior meter in a powder-coated rain hood. Metal strap and
        # swept conduit fasten to the side facing the crossing.
        m.rect(m.trim,q,'2f4341',(-.789,1.51,.276),(.196,.123,.016),.006)
        m.rect(m.steel,q,'727e7b',(-.789,1.68,.183),(.324,.046,.232),.005)
        for j in range(3):
            m.rect(m.paint,q,'899f99',(-.789,1.361-.025*j,.277),(.192,.011,.017),.002)
        for side in (-1.,1.):
            x=-.789+side*.079
            pipe(m.steel,[q(x,1.281,.139),q(x,1.18,.139),q(x,.993,.091),
                 q(x,.145,.091),q(x,.113,.051),q(x,.106,.001)],.017,'656e68',9)
    m.wall(f,3.342,.789,.298,.334,.092,1.71)


def lane_joints(f,left,right):
    """The outside edge of the actual SideKerb, measured from this property."""
    import shapely as sg
    bank=shoulder()
    def distance(x):
        pts=[f(x,0.,z) for z in (0.,6.)]
        line=sg.LineString([(x,z) for x,_,z in pts])
        hits=line.intersection(bank)
        assert not hits.is_empty,(f.origin,x)
        v=sg.Point(line.coords[0]).distance(hits)
        assert .1<v<5.99,(f.origin,x,v)
        return v
    # Keep the individual road mitres through the Chinatsu bend.
    vals={left,right}
    for x,z in sg.get_coordinates(bank.intersection(sg.box(f.origin[0]-8,f.origin[2]-8,
                                                           f.origin[0]+8,f.origin[2]+8))):
        p=sub((x,0.,z),f.origin)
        u,v=dot(p,f.x),dot(p,f.z)
        if left+.01<u<right-.01 and .0<v<6 and abs(v-distance(u))<.0001:
            vals.add(u)
    return sorted(vals),distance


@lru_cache(1)
def shoulder():
    from network import survey
    import shapely as sg
    outer=sg.union_all(sg.polygons(survey()['lane'][1]))
    # residential.home_edges rolls off 142 mm from the native lane edge.
    return outer.buffer(.142,join_style='mitre').boundary


def fall(m,f,surface,pigment,x0,x1,v0,v1,z0,z1,start,end,bevel):
    """Trapezoid with a real shallow fall, four dressed edges and a darker reveal."""
    if x1-x0<.0004:return
    b=min(bevel,(x1-x0)*.173,min(z0-v0,z1-v1)*.121)
    assert b>0.,(x0,x1,v0,v1,z0,z1)
    def ring(gap,y0,y1):
        a=gap/(x1-x0)
        return [f(x0+gap,y0,v0+(v1-v0)*a+gap),f(x0+gap,y1,z0+(z1-z0)*a-gap),
                f(x1-gap,y1,z1+(z0-z1)*a-gap),f(x1-gap,y0,v1+(v0-v1)*a+gap)]
    cap=ring(b,start,end)
    surface.face(cap,pigment,Y)
    lip=ring(0.,start-b*.67,end-b*.67)
    base=ring(0.,-.023,-.023)
    for j in range(4):
        k=(j+1)%4
        outward=[mul(f.x,-1.),f.z,f.x,mul(f.z,-1.)][j]
        surface.face([lip[j],lip[k],cap[k],cap[j]],tint(pigment,.976),outward)
        surface.face([base[j],base[k],lip[k],lip[j]],tint(pigment,.717),outward)


def threshold_ramp(m,f,left,right,start,count,colors,first=.034,stone=None):
    # A dropped apron is walkable. Keep the original roll, its drains and
    # all street geometry in place, to within 2 mm of the outside face.
    cuts,edge=lane_joints(f,left,right)
    if stone is None:stone=m.stone
    rulings=sorted(set(cuts+[left+(right-left)*i/count for i in range(1,count)]))
    rulings=[u for i,u in enumerate(rulings) if not i or u-rulings[i-1]>.009 or u in cuts]
    for j,(a,b) in enumerate(zip(rulings,rulings[1:])):
        lo=a+.0018
        hi=b-.0018
        front0=edge(lo)-.002
        front1=edge(hi)-.002
        pigment=colors[j%len(colors)]
        if front0-start>1.25:
            # Last bay has an existing tiled parking strip. Repeat its module
            # before the final fan of cut stones against the curved curb.
            for k in range(2):
                v=start+.582*k
                fall(m,f,stone,tint(pigment,.998-.059*k),lo,hi,v,v,
                     v+.577,v+.577,first+.003*k,first+.003*k+.002,.004)
            start0=start+1.164
            h=first+.006
        else:
            start0=start
            h=first
        fall(m,f,stone,pigment,lo,hi,start0,start0,front0,front1,h,.021,.004)


def arrivals(m):
    if not m.detail:return
    threshold_ramp(m,EAST,-1.573,1.573,3.615,6,('bab4a7','b5b0a5','bfbbae','bbb5a7'))
    threshold_ramp(m,WEST,-1.601,1.601,3.093,7,('a39e91','b7b2a3','ada899'))
    threshold_ramp(m,ANNEX,-1.391,.933,3.113,3,('c3bbac','bab5a8','c3bdae'))
    threshold_ramp(m,NORTH,-1.375,1.399,2.047,4,('bcb3a0','b2ac9f','ada89c','bcb7a9'),.014)
    # Stop the centre groove at the western drain so neither grille hangs
    # over the void between the tread slabs.
    slab(m,WEST,-.276,.276,2.946,3.082,.035,'a79d8d',.004)
    # Grit drainage and a bullnose border sit beneath each rainwater outlet.
    for f,half,back,front in ((EAST,1.575,-2.61,3.606),(WEST,1.604,-2.592,3.084)):
        for side in (-1.,1.):
            x=(half+.084)*side
            m.rect(m.soil,f,'a5937b',(x,-.004,(front+back)/2),(.166,.037,front-back),.004)
            for j in range(6):
                z=back+(j+.5)*(front-back)/6.
                m.rect(m.stone,f,PEARL[j%5],((half+.194)*side,-.005,z),
                       (.051,.051,(front-back)/6.-.006),.004)
    # Narrow mineral footing beside the annex, returning into the two side
    # entrances. The clear route in front of each window remains walkable.
    f=ANNEX
    for side in (-1.,1.):
        a,b=(-3.388,-1.396) if side<0 else (.938,3.397)
        m.rect(m.soil,f,'a89981',((a+b)*.5,-.004,2.158),(b-a,.04,.754),.005)
        for j in range(5):
            x=a+(j+.5)*(b-a)/5.
            m.rect(m.stone,f,PEARL[j],(x,-.006,2.564),((b-a)/5.-.004,.061,.063),.004)
        m.rect(m.soil,f,'968775',(side*3.412,-.006,-.012),(.411,.039,3.595),.004)
        # Two staggered stepping pads at each gate, inside its built edge.
        for j,v in enumerate((1.667,2.33,2.891)):
            q=axes(f,side*(3.303-.076*j),0.,v)
            m.rect(m.stone,q,PEARL[j],(0.,-.013,0.),(.254+j*.097,.068,.383),.008)
    for side in (-1.,1.):
        x=side*3.048
        for i in range(8):
            a=.024*(i-3.5)
            m.rect(m.steel,f,'626a64',(x+a,.015,1.991),(.014,.008,.116),.0015)
        m.rect(m.trim,f,'2f3633',(x,.014,1.991),(.211,.007,.121),.001)


def compose(m):
    for bay in BUCKETS:carport(m,*bay)
    workshop_face(m)
    annex_roof(m)
    courtyard(m)
    arrivals(m)
    return m.walls


def basic(out,rows):
    """Append a light, open, visible version to the common block mesh."""
    measured=compose(Kit(out,False))
    assert measured==rows,'Regenerate the outbuilding survey with yards/build.py --layout'


def detailed(out,draft=False):
    """Use the exact same frames, clearances, beams, roof slopes and walls."""
    return compose(Kit(out,True,draft))
