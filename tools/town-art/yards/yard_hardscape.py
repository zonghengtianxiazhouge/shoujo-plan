"""Fixed footprint border, cedar screens, pottery and narrow gravel drips."""
from yard_stock import Frame, Timber, Y, add, box, cos, mul, pin, pi, rail, sin, tau, tint, turn
from planters import block, course

# The raised part fits inside the paired hedge walls. The old planter's
# remaining width becomes flush paving on the street side and a gravel drip.
WIDTH=1.818
DEPTH=.322
LEVEL=(.119,.098,.122,.051)
LINERS=(
    ('b98463','c38a69','c9946c','b57959','ba896e','af785e'),
    ('aea99b','b5b5a6','a7a699','b4ad9e','a6a39a'),
    ('d3a78a','e1c1a4','cfab91','d4b395','dfbba1'),
    ('ad7f66','ba8d70','aa7862','a78166','b28265'),
)
CAP=(
    ('8c867a','938c80','877f71','8c867a','958877'),
    ('c2bbaa','bfb4a0','b1a995','b3a893'),
    ('e3d4bf','efe1cc','e4d5c0','e8d7c6'),
    ('767d7c','6b7778','798583','75807e'),
)
TRIMS=('4c5852','584c41','8e6956','3d5458')
WASHES=(
    ('4a7775','c28260','d9c6a0'),
    ('826a56','7b9b8d','995937'),
    ('78a19d','c67d6b','efddbd'),
    ('658288','c39366','5a726f'),
)


def pebbles(m,f,x0,x1,z0,z1,y,n,shade):
    # Irregular flattened river stones with a thin bottom ring buried
    # in screenings. A handful catches sunlight at the base of the bushes.
    rng=m.rng
    for _ in range(n):
        x=rng.uniform(x0,x1);z=rng.uniform(z0,z1)
        if abs(abs(x)-1.423)<.113 and .323<z<.546:continue
        a=rng.uniform(0,tau)
        u=rng.uniform(.009,.031)
        v=u*rng.uniform(.57,.942)
        height=min(.00735,u*rng.uniform(.292,.532))
        c=tint(rng.choice(shade),rng.uniform(.883,1.11))
        outline=[(u*cos(a+j*tau/7)*rng.uniform(.83,1.06),v*sin(a+j*tau/7)*rng.uniform(.83,1.06)) for j in range(7)]
        def ring(size,dy,dx=0.):
            return [f(x+du*size+dx,y+dy,z+dv*size) for du,dv in outline]
        bottom=ring(.793,-.008)
        lower=ring(1.,.001)
        upper=ring(.653,height*.766,u*.076)
        top=f(x+.139*u,y+height,z-.078*v)
        for i in range(7):
            k=(i+1)%7
            for r,s,q in ((bottom,lower,.738),(lower,upper,.944)):
                m.stone.face((r[i],s[i],s[k],r[k]),tint(c,q))
            m.stone.face((upper[i],top,upper[k]),c)


def drip(m,f,i):
    # Rain wash at both faces. At 28–35 mm above the scene datum these
    # sit just above the lane (.012) and its drain returns (up to .025).
    rng=m.rng
    for side in (-1.,1.):
        depth=.671 if side==1. else .639
        edge=.079 if side==1. else .055
        box(m.soil,f,'887962' if side<0 else '9e927e',
            (0.,.001,side*(depth-edge+.306)*.5),(3.632,.054,depth-edge-.296),.005)
        for t in (-1.,1.):
            rail(m.stone,f,'7e7b70',(t*1.8,.006,side*(depth-edge+.313)*.5),
                 (.036,.051,depth-edge-.313),.0035)
        lo,hi=sorted((side*.358,side*(depth-edge-.031)))
        pebbles(m,f,-1.734,1.734,lo,hi,.0275,38 if side==1. else 19,
                ('8a8172','a99983','bda789','817d72','ada18a'))
        n=(14,9,12,11)[i] if side>0 else 8
        length=2*WIDTH/n
        rail(m.stone,f,'554f45',(0.,.0015,side*(depth-.5*edge)),
             (2*WIDTH-.008,.054,edge-.008),.003)
        for k in range(n):
            coord=-WIDTH+(k+.5)*length
            col=tint(rng.choice(LINERS[i] if side>0 and i!=1 else CAP[i]),.81)
            rail(m.stone,f,col,(coord,.002,side*(depth-.5*edge)),
                 (length-.004,.064,edge),.004)
        if side<0:continue
        # A small pair of removable weed stops with real slots. They sit
        # in the drip outside the stone border, far from the walk line.
        for x in (-1.423,1.423):
            z=.429
            rail(m.stone,f,'3b413b',(x,.0279,z),(.165,.0042,.127),.001)
            for s in (-1.,1.):
                rail(m.metal,f,'575b56',(x,.031,z+s*.061),(.164,.007,.009),.0013)
                rail(m.metal,f,'555c58',(x+s*.077,.031,z),(.011,.007,.113),.0013)
            for k in range(-4,5):
                rail(m.metal,f,'75786f',(x+k*.0165,.031,z),(.008,.006,.116),.001)
            for s in (-1.,1.):
                pin(m.metal,f(x+s*.077,.034,z),f(x+s*.077,.035,z),.0039,'938f7d',8)


def border(m,h,side):
    i=h.index
    f=Frame(h.f(side*3.219,0.,3.018),h.yaw)
    top=(.172,.159,.19,.119)[i]
    trim=(.034,.033,.041,.026)[i]
    half=WIDTH-.013
    # Cast backing is visible in the recessed joints. Two soil sides
    # cannot lift the already planted Kobayashi roots out of the substrate.
    for sign in (-1.,1.):
        box(m.stone,f,'686356',(0.,top*.5-.023,sign*(DEPTH-.043)),
            (2*half,top+.025,.061),.005)
        box(m.stone,f,'686356',(sign*(WIDTH-.043),top*.5-.023,0.),
            (.061,top+.025,.504),.005)
    course(m,f,-half-.005,half+.005,DEPTH-.006,-.019,.064,.073,LINERS[i],0,m.rng)
    course(m,f,-half-.005,half+.005,DEPTH-.006,.068,top-trim-.003,.073,LINERS[i],1,m.rng,.0033)
    course(m,f,-WIDTH,WIDTH,DEPTH,top-trim,top,.082,CAP[i],3,m.rng,.004)
    rail(m.soil,f,'735842',(0.,.5*LEVEL[i]-.011,0.),(3.487,LEVEL[i]+.022,.496),.004)
    pebbles(m,f,-1.661,1.661,-.201,.201,LEVEL[i]-.001,17,('856446','77543b','82664f'))
    for x in (-1.32,-.451,.481,1.393):
        s=.052
        pin(m.metal,f(x,s,DEPTH-.009),f(x,s,DEPTH+.001),.0151,'8c7859',12)
        pin(m.metal,f(x,s,DEPTH+.0008),f(x,s,DEPTH+.002),.0107,'423d34',12)
    drip(m,f,i)


def pottery(m,h):
    for k,x,ground,z,r,high,_ in h.pottery():
        c=WASHES[h.index][k-1]
        foot=tint(c,.584)
        base=h.f(x,ground,z)
        if ground>.04:
            # Three small individual plinths. Keep the gaps and the rear
            # threshold clear rather than bridging the three old pot boxes.
            turn(m.stone,h.f(x,0.,z),Y,[(-.023,.193),(.061,.193),(.074,.184)],
                 ('a9a497','bbb3a3','a39c8d')[k-1],20,tex=.64)
        line=('f4d8aa','e1bc96','51483f')[k-1]
        shoulder=(.809,.931,.927)[k-1]
        # The saucer, wheel-thrown ridges and unglazed interior are
        # individual surfaces. There is a real return and a soil well.
        turn(m.glaze,base,Y,[
            (-.014,.749*r),(.011,.838*r),(.021,.883*r),(.028,.914*r),
            (.034,.906*r),(.035,.855*r),(.021,.752*r),(.018,.717*r)],foot,36,tex=.68)
        profile=[(.017,.56*r,foot),(.022,.595*r,foot),(.033,.604*r),
            (.039,.598*r),(.057,.631*r),(.40*high,.729*r),(.55*high,shoulder*r),
            (.688*high,.888*r),(.727*high,.878*r,line),(.74*high,.885*r),
            (.772*high,.901*r),(.813*high,.908*r,line),(.826*high,.912*r),
            (.877*high,.923*r),(.89*high,.977*r),(.918*high,r),
            (.975*high,.993*r),(high,.962*r,line),(high+.001,.891*r),
            (.979*high,.852*r,foot),(.909*high,.846*r,foot),(.78*high,.799*r)]
        turn(m.glaze,base,Y,profile,c,40,tex=.64)
        turn(m.soil,base,Y,[(.838*high,.812*r),(.907*high,.846*r),
                           (.923*high,.511*r)],'65503e',32,tex=.63)
        f=Frame(base,h.yaw)
        pebbles(m,f,-.39*r,.39*r,-.361*r,.361*r,.92*high-.001,5,
                ('946a4b','74563b','8b714e','70543e'))



def screen(m,h,side):
    """Slatted screens along the two legal wall axes. Entry stays entirely open."""
    i=h.index
    f=Frame(h.f(5.196*side,0.,1.45),h.yaw-side*pi*.5)
    metal=TRIMS[i]
    rng=m.rng
    if i==0:
        # Staggered cream blockwork under open transoms and a stone drip cap.
        rail(m.stone,f,'978d7e',(0.,.256,0.),(3.474,.564,.111),.009)
        for j in range(3):
            marks=[-1.747]+[-1.747+3.494*(k-.5*(j%2))/8 for k in range(1,8+j%2)]+[1.747]
            for a,b in zip(marks,marks[1:]):
                color=rng.choice(('e7ddc8','d8ceba','e5d9c3','e2d6bf'))
                box(m.stone,f,color,((a+b)*.5,.079+j*.19,0.),(b-a-.006,.184,.138),.005)
        for j in range(9):
            rail(m.stone,f,'e4dac4',((j-4)*.393,.634,0.),(.345 if j in (0,8) else .236,.154,.134),.005)
            if j<8:
                rail(m.metal,f,metal,((j-3.5)*.393,.631,0.),(.019,.15,.09),.002)
        for j in range(7):
            box(m.stone,f,rng.choice(CAP[i]),((j-3)*.501,.728,0.),(.496,.046,.157),.005)
        # Two low cedar runners reference the recessed balcony timbers.
        for j in range(5):
            u=(j-2)*.849
            rail(m.metal,f,'56615c',(u,.856,0.),(.036,.238,.036),.004)
            rail(m.metal,f,'797869',(u,.758,0.),(.081,.018,.082),.003)
            rail(m.metal,f,'425053',(u,.978,0.),(.042,.013,.042),.002)
        for y in (.827,.947):
            rail(Timber(m.wood,f,False),f,'9f714d',(0.,y,.036),(3.452,.074,.042),.004)
            for k in range(-2,3):
                pin(m.metal,f(.849*k,y,.055),f(.849*k,y,.061),.009,'bca37d',12)
                pin(m.metal,f(.849*k,y,.06),f(.849*k,y,.063),.005,'766b58',6)
    else:
        rail(m.stone,f,'887c6b',(0.,.101,0.),(3.532,.257,.161),.007)
        for j in range(8):
            box(m.stone,f,rng.choice(CAP[i]),((j-3.5)*.444,.095,0.),(.438,.25,.198),.006)
            box(m.stone,f,rng.choice(CAP[i]),((j-3.5)*.444,.233,0.),(.441,.03,.209),.004)
        # Houses retain individual rhythms. Chinatsu gets long narrow
        # horizontal cedar. Rina alternates wide and slender upright battens,
        # and Shiori's darker screen opens up at its two ends.
        colors=((),('925633','a16541','af7651','8b5638'),
                ('cf9572','d19871','d1a075','c78f65'),
                ('8c614c','87563d','996545','864f34'))[i]
        for j in range(5):
            u=(j-2)*.85
            rail(m.metal,f,metal,(u,.787,-.012),(.068,1.08,.063),.004)
            rail(m.metal,f,'78786b',(u,.286,-.012),(.078,.085,.079),.005)
            rail(m.metal,f,'777970',(u,1.316,-.012),(.076,.025,.075),.004)
        if i==1:
            for j in range(9):
                y=.343+j*.113
                rail(Timber(m.wood,f,False),f,rng.choice(colors),(0.,y,.037),
                     (3.488,.088,.041),.004)
                for k in range(-2,3):
                    pin(m.metal,f(k*.85,y,.055),f(k*.85,y,.061),.006,'bdac92',8)
        else:
            for y in (.354,1.19):
                for j in range(4):
                    rail(m.metal,f,metal,((j-1.5)*.85,y,.001),(.782,.039,.031),.003)
            for j in range(30):
                u=(j-14.5)*.115
                w=(.095 if j%3<2 else .046) if i==2 else (.081 if abs(u)<1.114 else .048)
                rail(Timber(m.wood,f,True),f,rng.choice(colors),(u,.794,.036),
                     (w,1.017,.038),.0045)
                for y in (.354,1.19):
                    pin(m.metal,f(u,y,.052),f(u,y,.058),.0048,'ab957c',7)
        rail(Timber(m.wood,f,False),f,rng.choice(colors),(0.,1.321,0.),
             (3.526,.041,.133),.006)
    # Foliate trellis. It is supported from the existing thin wall, within
    # the old climber's volume, with no new foot at floor level.
    for j in (-1.,1.):
        u=side*(-1.325)+j*.192
        for v in (.39,.667):
            rail(m.metal,f,'7f8377',(u,v,.135),(.036,.031,.151),.003)
            pin(m.metal,f(u,v,.207),f(u,v,.224),.009,'827c69',10)
        pin(m.metal,f(u,.316,.201),f(u,2.082,.201),.009,'6d7669',9)
    for j in range(8):
        t=side*(-1.325)
        y=.421+j*.235
        pin(m.metal,f(t-.205,y,.211),f(t+.205,y,.211),.0065,'687066',8)


def along_verge(m):
    # Two low weathered timber kerbs sit wholly inside the original 1.842 m
    # by .656 m beds. Pierced stone drainage under their exposed front edges.
    for f,_,_ in m.houses[3].verge:
        rail(m.stone,f,'938373',(0.,.013,0.),(1.821,.101,.647),.008)
        rail(m.soil,f,'645343',(0.,.063,0.),(1.745,.093,.546),.006)
        for s in (-1.,1.):
            rail(Timber(m.wood,f,False),f,'93654b',(0.,.095,s*.294),
                 (1.821,.092,.043),.005)
            q=Frame(f(.885*s,0.,0.),axes=(f.z,f.y,mul(f.x,-1.)))
            rail(Timber(m.wood,q,False),q,'926146',(0.,.094,0.),(.547,.089,.046),.004)
            for u in (-.837,.837):
                rail(m.metal,f,'59635c',(u,.094,s*.311),(.052,.094,.021),.0025)
                pin(m.metal,f(u,.094,s*.32),f(u,.094,s*.325),.008,'b2a688',8)
            for u in (-.631,-.037,.597):
                pin(m.metal,f(u,.032,s*.32),f(u,.032,s*.325),.012,'53564f',9)
        for z in (-.213,.213):
            pebbles(m,f,-.844,.844,z-.019,z+.019,.109,8,('967052','9b795d','827463'))


def hardscape(m):
    for h in m.houses:
        pottery(m,h)
        for side in (-1,1):
            border(m,h,side)
            screen(m,h,side)
    along_verge(m)
