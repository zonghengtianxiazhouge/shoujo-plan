"""Author the three hard-landscaped infills without rebuilding the road or homes.

Run from the repository root using python -B tools/town-art/commute/roads/courts.py.
The GLB uses world coordinates. Its collision companion follows plan.walls.
"""
import json
from math import cos, pi, sin, tau
from pathlib import Path

import shapely as sg

import carport
from court_stock import (ASH, GASKET, INK, RIM, SILVER, SLATE, SMOKED,
                         WALNUT, Court, axes, base, beacon, pier, screen, segment, stick)
from mesh import Frame, Y, box, pin, pipe, turn
from planters import Timber

HERE=Path(__file__).resolve().parent
ASSETS=HERE.parents[3]/'assets/life3d'
EAST_GATE=Frame((-195.75,0.,-152.42),-.10)


def shed(m,f):
    """A vented, two-leaf sliding store with a standing-seam backfall roof."""
    p=axes(f,1.705,0.,3.022,pi)
    # z faces the gate in this frame. Allow for a narrow perimeter all around.
    half,depth=1.159,.531
    m.tile(p,-1.219,-.593,1.219,.594,.091,'b3afa3',.009)
    m.wall(p,0.,0.,2.438,1.187,0.,.091)
    for u in (-.986,0.,.986):
        for v in (-.421,.417):
            box(m.trim,p,'727874',(u,.142,v),(.241,.124,.137),.008)
    box(m.trim,p,'485451',(0.,1.007,-.034),(2.271,1.648,.973),.009)
    for y in (.216,1.798):
        box(m.steel,p,'475654',(0.,y,0.),(2.317,.086,1.047),.008)
        box(m.paint,p,'6b7670',(0.,y+.027,.531),(2.268,.016,.027),.003)
    for side in (-1.,1.):
        u=side*(half-.034)
        for v in (-.493,.493):
            box(m.steel,p,'4e5b59',(u,1.039,v),(.07,1.707,.069),.004)
            for y in (.271,1.719):
                pin(m.steel,p(u-.042,y,v),p(u+.042,y,v),.011,SILVER,8)
        box(m.paint,p,'a2aaa0',(side*(half-.023),1.013,0.),(.039,1.529,.933),.003)
        for j in range(6):
            box(m.paint,p,'98a094',(side*half,1.011,(j-2.5)*.157),
                (.018,1.519,.029),.004)
        # The overlapping leaves run on distinct rails and have offset catches.
        u=side*.543
        v=.497 if side==1. else .456
        color='c7cbbd' if side==1. else 'c0c5b8'
        box(m.paint,p,color,(u,1.009,v),(1.111,1.488,.029),.005)
        for k in range(7):
            x=u+(k-3)*.149
            box(m.paint,p,'adb4aa',(x,.918,v+.022),(.018,1.219,.017),.003)
        for k in (-1.,1.):
            x=u+k*.547
            box(m.paint,p,'818b83',(x,1.011,v+.018),(.027,1.503,.034),.004)
        box(m.trim,p,'505f5d',(u,1.648,v+.019),(.749,.125,.013),.004)
        for i in range(4):
            box(m.paint,p,'b4bdaf',(u,1.612+i*.027,v+.034),(.761,.018,.032),.003)
        x=side*.109
        box(m.steel,p,'596767',(x,.982,v+.04),(.074,.232,.037),.008)
        pipe(m.steel,[p(x,y,z+v) for y,z in ((.901,.054),(.921,.091),
             (1.054,.091),(1.072,.054))],.011,'b4bcb5')
    turn(m.steel,p(.108,.924,.558),p.z,[(0.,.021),(.009,.022),(.013,.016)],'b9b595',12)
    box(m.trim,p,GASKET,(.108,.924,.572),(.004,.019,.003))
    for i in range(11):
        box(m.paint,p,'909d94',((i-5)*.203,1.012,-.525),(.029,1.54,.019),.004)
    box(m.paint,p,'9ca79c',(0.,1.009,-.513),(2.211,1.536,.023),.003)
    m.wall(p,0.,.009,2.335,1.091,.091,1.859)
    # A shallow asymmetrical roof, crisp folded drip and captured sheet edges.
    r=axes(p,0.,1.899,.033,pitch=-.079)
    box(m.paint,r,'4c5c59',(0.,0.,0.),(2.489,.098,1.367),.009)
    box(m.steel,r,'61716d',(0.,.051,0.),(2.511,.027,1.389),.004)
    for i in range(7):
        box(m.steel,r,'556764',((i-3)*.393,.074,0.),(.029,.027,1.384),.004)
    for side in (-1.,1.):
        box(m.steel,r,INK,(0.,-.011,.693*side),(2.526,.116,.035),.005)
        box(m.steel,r,RIM,(side*1.248,-.008,0.),(.041,.109,1.386),.005)
    m.wall(p,0.,.033,2.541,1.43,1.773,2.05)


def open_leaf(m,f):
    """An open timber latch leaf folded back against the east pier."""
    p=axes(f,2.724,0.,.106,yaw=-1.558)
    w=1.309
    upright=Timber(m.wood,p,True)
    for y in (.246,.955):
        box(m.steel,p,INK,(w*.5,y,0.),(w,.06,.052),.004)
        turn(m.steel,p(.022,y-.066,.022),Y,[(0,.02),(.119,.02),(.139,.013)],RIM,9)
    for i in range(11):
        u=(i+.5)*w/11
        box(upright,p,m.rng.choice(SMOKED),(u,.598,-.038),(.083,.936,.028),.004)
    for u in (.012,w-.013):
        box(m.steel,p,RIM,(u,.603,.0),(.036,.961,.061),.004)
    pipe(m.steel,[p(w-.077,y,z) for y,z in ((.665,-.049),(.671,-.124),
         (.818,-.124),(.822,-.049))],.011,SILVER)
    m.wall(p,w*.5,-.013,w+.031,.092,.11,1.092)


def seven(m):
    """Low sandstone entrance court and cedar service lane east of house 7."""
    f=EAST_GATE
    def at(x,z):return f(x,0.,z)[::2]
    # Continue the service strip. A second side entrance remains behind the store.
    screen(m,at(0.,0.),at(0.,2.471),2,1.142,'vertical',SMOKED)
    screen(m,at(0.,2.473),at(0.,4.768),3,1.483,'vertical',SMOKED)
    screen(m,at(0.,6.128),at(0.,8.327),2,1.164,'vertical',SMOKED)
    screen(m,at(0.,8.33),at(0.,9.742),2,0.)
    screen(m,at(.085,0.),at(.844,0.),2,.954,'vertical',SMOKED)
    screen(m,at(2.843,0.),at(3.67,0.),3,0.)
    for u,h in ((.965,1.271),(2.726,1.079)):
        x,z=at(u,0.)
        p=pier(m,x,z,-.1,h,.286,.263,'dbccb2')
        if u<1.:
            beacon(m,p,h,.14)
            # A small, inlaid three-petal mark, without inventing a street number.
            box(m.steel,p,'595a50',(0.,.929,-.135),(.139,.199,.022),.005)
            for k in range(3):
                t=tau*k/3
                pin(m.steel,p(sin(t)*.022,.934+cos(t)*.022,-.146),
                    p(sin(t)*.022,.934+cos(t)*.022,-.151),.018,'c1aa73',12)
    open_leaf(m,f)
    # Leave the public lawn visible at either side of the threshold.
    m.pad(f,1.105,-.337,2.584,2.39,.0087,'9f9782')
    for j in range(4):
        v=-.331+j*.664
        m.tile(f,1.169,v,2.517,v+.649,.025,m.rng.choice(ASH))
    m.pad(f,.233,1.63,1.105,3.894,.0087,'beb19b')
    m.pad(f,2.584,1.63,3.188,3.894,.0087,'beb19b')
    m.pad(f,1.105,2.39,2.584,3.894,.0087,'beb19b')
    for k in range(2):
        m.tile(f,-.149,4.941+k*.501,.623,5.406+k*.501,.018,'c6c2b8')
    shed(m,f)

def limewall(m,a,b,height,vents=True):
    """Lime roughcast, occasional open breeze blocks and a folded tile coping."""
    f,L=segment(a,b)
    d=.121
    low=base(m,f,L,d,1,SLATE)
    high=height-.099
    sill=high-.211 if vents else high
    m.brick(f,0.,L,-d*.5,d*.5,low-.003,sill,'efe3cd',.006,height)
    if vents:
        holes=max(1,round((L-.29)/.363))
        pitch=(L-.286)/holes
        for x in (.0715,L-.0715):
            m.brick(f,x-.0715,x+.0715,-d*.5,d*.5,sill-.003,high,'e6d8c2',.005,height)
        for i in range(holes):
            x=.143+i*pitch
            c='dbccb5' if i%2 else 'e4d6bc'
            # Alternating diagonal inserts create true openwork from both sides.
            for y in (sill+.018,high-.018):
                box(m.masonry,f,c,(x+.5*pitch,y,0.),(pitch-.004,.036,.118),.003)
            box(m.masonry,f,c,(x+.013,sill+.104,0.),(.026,.154,.112),.003)
            v1,v2=sill+.032,high-.032
            if i%2:v1,v2=v2,v1
            stick(m.masonry,f(x+.028,v1,0.),f(x+pitch-.009,v2,0.),.033,.102,c,.003)
    box(m.trim,f,'535e59',(L*.5,high+.008,0.),(L+.01,.023,.143),.003)
    n=max(1,round(L/.422))
    for i in range(n):
        x=L*(i+.5)/n
        w=L/n-.004
        box(m.steel,f,'626e6c',(x,high+.047,0.),(w,.052,.171),.006)
        box(m.steel,f,'70807a',(x,high+.083,0.),(w,.03,.136),.005)
    m.wall(f,L*.5,0.,L,.171,0.,height)


def water(m,p):
    """Rear tap, weathered reel, centre fixing, shut-off and flush drain."""
    f=axes(p,-2.824,0.,-.011,pi)
    # A retained length of hose wound over a shallow wall bracket.
    box(m.steel,f,'667671',(0.,.697,.077),(.126,.311,.037),.006)
    pin(m.steel,f(0.,.72,.086),f(0.,.72,.211),.081,INK,14)
    for v in (.104,.203):
        pin(m.steel,f(0.,.72,v-.01),f(0.,.72,v+.009),.169,RIM,20)
    for i in range(3):
        for radius in (.158,.18,.203):
            pts=[f(radius*cos(tau*k/22),.72+radius*sin(tau*k/22),.123+i*.031)
                 for k in range(22)]
            pipe(m.trim,pts,.0147,'477468',7,closed=True)
    turn(m.paint,f(0.,.72,.212),f.z,[(0.,.066),(.016,.066),(.022,.052)],'91a19a',14)
    for k in range(5):
        t=tau*k/5.
        pin(m.paint,f(.061*cos(t),.72+.061*sin(t),.215),
            f(.134*cos(t),.72+.134*sin(t),.215),.009,'909d95',7)
    pipe(m.trim,[f(x,h,v) for x,h,v in ((.182,.81,.172),(.237,.715,.166),
         (.291,.648,.144),(.354,.675,.141),(.383,.743,.16),(.383,.845,.195))],
         .014,'447467')
    pipe(m.steel,[f(.383,.934,.057),f(.383,.934,.197),
         f(.383,.897,.205),f(.383,.836,.19)],.016,'adad9d',10)
    pin(m.steel,f(.383,.928,.144),f(.383,.994,.144),.012,SILVER)
    pin(m.steel,f(.322,.995,.144),f(.448,.995,.144),.013,'b28456')
    m.tile(f,.182,.085,.583,.321,.017,'a9a89b',.004)
    turn(m.steel,f(.382,.017,.201),Y,[(0.,.088),(.008,.081)],'63706f',16)
    for i in (-2,-1,0,1,2):
        box(m.trim,f,GASKET,(.382,.026,.201+i*.022),(.117-.018*abs(i),.002,.009))
    m.wall(f,.112,.146,.674,.161,.467,1.02)


def one(m):
    """Offset the wall behind the original azaleas. Preserve the maintenance walk."""
    a=(-229.875,-151.6)
    b=(-229.875,-150.244)
    limewall(m,a,b,1.214)
    screen(m,(-229.875,-150.242),(-229.875,-148.803),1,.917,'open',WALNUT,SLATE,.119)
    screen(m,(-229.689,-147.278),(-229.60,-145.716),1,.971,'open',WALNUT,SLATE,.118)
    limewall(m,(-229.598,-145.707),(-229.47,-143.15),1.341)
    # These short jambs are set back at the only opening between the two beds.
    for x,z,h in ((-229.875,-148.799,1.135),(-229.689,-147.283,1.157)):
        f=Frame((x,0.,z),0.)
        box(Timber(m.wood,f,True),f,'83583c',(0.,h*.5,0.),(.108,h,.113),.004)
        box(m.steel,f,INK,(0.,.089,0.),(.131,.216,.135),.004)
        box(m.steel,f,RIM,(0.,h+.005,0.),(.13,.029,.134),.004)
        m.wall(f,0.,0.,.131,.135,0.,h+.02)
    # Crossing flush with the old raised metal edge, stopping short of turf roots.
    f=Frame((-229.813,0.,-148.049))
    m.tile(f,-.383,-.167,.266,.167,.031,'ada898',.004)
    p=Frame((-229.47,0.,-143.15))
    limewall(m,(-232.926,-143.15),(-229.53,-143.15),1.187,False)
    screen(m,(-233.677,-143.15),(-232.93,-143.15),1,.856,'open',WALNUT,SLATE,.126)
    water(m,p)


def footprint(w):
    x,z,b,d,_,_,yaw=w
    f=Frame((x,0.,z),yaw)
    return sg.Polygon([f(a*b/2,0.,s*d/2)[::2] for a,s in ((-1,-1),(1,-1),(1,1),(-1,1))])


def check(m,plan):
    # Validate the original occupancies in 3D. The roof deliberately overhangs the car.
    old=[(w,footprint(w)) for w in plan['walls'] if -240<w[0]<-178 and -180<w[1]<-132]
    occupied=[]
    for i,w in enumerate(m.walls):
        area=footprint(w)
        for v,p in old:
            if v[4]>=w[5] or w[4]>=v[5]:continue
            if p.intersection(area).area>1e-6:occupied.append((i,w,v))
    assert not occupied,occupied

    # Sweep the same 247 mm player radius and height interval as TownPath.elevation.
    # The roof box must not accidentally become a solid car-sized obstruction.
    boxes=old+[(w,footprint(w)) for w in m.walls]
    bodies=sg.union_all([p for w,p in boxes if w[4]<1.515 and w[5]>.165])
    def clear(frame,label,start,end):
        points=[frame(u,0.,v)[::2] for u,v in (start,end)]
        gap=sg.LineString(points).distance(bodies)
        assert gap>=.247,(label,gap)

    clear(carport.APPROACH,'spare bay',(-2.617,3.03),(-2.617,-1.363))
    clear(carport.APPROACH,'driver side',(-1.331,3.152),(-1.331,-1.559))
    clear(carport.APPROACH,'outer posts',(-4.642,2.284),(-4.642,-3.056))
    clear(EAST_GATE,'east gate',(1.85,-2.82),(1.85,1.972))
    clear(EAST_GATE,'back of store',(-.59,5.47),(3.34,5.47))
    clear(Frame((0.,0.,0.)),'garden gate',(-230.19,-148.049),(-228.38,-148.049))
    frames={k:Frame((x,0.,z),a) for k,x,_,z,a in plan['items']
            if k.startswith('house') and -238<x<-181 and -166<z<-149}
    for key,start,end in (('house1',(-4.36,.677),(-4.36,-8.37)),
                          ('house1',(-4.36,-8.38),(1.,-8.38)),
                          ('house7',(-2.412,3.55),(-2.412,.82)),
                          ('house7',(-4.468,2.6),(-4.468,-8.492)),
                          ('house10',(4.51,2.635),(4.51,-8.574)),
                          ('house11',(-4.66,1.852),(-4.66,-7.77)),
                          ('house11',(0.,3.54),(0.,.717))):
        clear(frames[key],key,start,end)


def build():
    m=Court()
    carport.build(m)
    seven(m)
    one(m)
    check(m,json.loads((ASSETS/'plan.json').read_bytes()))
    m.save(ASSETS/'commute-courts.glb')
    text='[\n'+',\n'.join('  '+json.dumps(w,separators=(',',':')) for w in m.walls)+'\n]\n'
    (HERE/'courts-walls.json').write_text(text,encoding='utf-8',newline='\n')
    print(len(m.walls),'wall boxes')


if __name__=='__main__':
    build()
