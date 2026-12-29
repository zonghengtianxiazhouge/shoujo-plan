"""Window and rail planters. Dimensions in aperture coordinates, no loose leaf cards."""
from math import cos, pi, sin
from random import Random
from model import O, add, mul, tone

# Vessel, lip, leaf base, leaf tips, blossom. Pigment changes with the household,
# while a shared leaf shader keeps all the plants under the same sky.
GARDENS={
    1:(0xB6BAB2,0xD0D0C4,0x447D61,0x91A952,0xFFF0CC),
    3:(0x789997,0xC3CFBA,0x3B765C,0x8EB56C,0xE8AF87),
    5:(0xBD8A60,0xD19C73,0x427462,0x809B63,0xD4BBDD),
    7:(0xB46E4D,0xD8926D,0x3B7046,0x92A84C,0xF0906A),
    10:(0xAE7455,0xD49672,0x456E4B,0x9CB154,0xF5C293),
    11:(0xAAB7BC,0xD0D6D3,0x397355,0x8AB663,0xF1BDC6),
}


def outline(width,depth,y,r):
    ring=[]
    for i,(sx,sz) in enumerate(((1,1),(-1,1),(-1,-1),(1,-1))):
        x,z=sx*(width*.5-r),sz*(depth*.5-r)
        for j in range(3):
            a=i*pi/2+j*pi/4
            ring.append((x+r*cos(a),y,z+r*sin(a)))
    return ring


def vessel(p,profile,mat):
    """Follow a section up the outer shell, over the lip and down the return."""
    prev=None
    for w,d,y,r,c in profile:
        ring=outline(w,d,y,r)
        if prev is None:
            p.face(ring,tone(c,.61),mat)
        else:
            for j in range(len(ring)):
                p.face([prev[j-1],ring[j-1],ring[j],prev[j]],c,mat,shade=[.849,1,1,.849])
        prev=ring
    return ring


def soil(p,w,level,rng):
    rim=outline(w-.054,.218,level,.024)
    center=(0,level+.012,0)
    for j in range(len(rim)):
        p.face([center,rim[j],rim[j-1]],0x67513B,'stone',shade=[.94,.53,.53])
    for j in range(8):
        a=2.4*j
        x=w*(rng.random()-.5)*.831
        z=.087*sin(a)
        radius=rng.uniform(.008,.018)
        crown=(x,level+.014+rng.random()*.007,z)
        ring=[(x+radius*cos(i*pi/2+a),level+.007,z+.74*radius*sin(i*pi/2+a)) for i in range(4)]
        for i in range(4):
            p.face([crown,ring[i],ring[i-1]],0x887052 if j%3 else 0xAF9676,'stone')


def pot(p,w,style,rail,rng):
    body,edge,*_=GARDENS[style['id']]
    if w<.8 and p.at[0]>.01:
        body,edge=0x748F8B,0x91AAA5
    body=tone(body,rng.uniform(.87,1.08))
    glazed=style['id'] in (1,3,11)
    mat='enamel' if glazed else 'clay'
    trim=style['trim']
    # Two arched bearers bridge the folded sill. The collector pan clears its
    # highest point even at the narrow wooden sliding shutter.
    lift=.023 if rail else .091
    for s in (-1,1):
        x=s*w*.351
        p.box(x,lift/2,.041,.073,lift,.144,trim,bevel=.004)
        p.box(x,lift-.009,.016,.098,.018,.222,tone(trim,1.34),bevel=.003)
    tray=tone(trim,1.21)
    vessel(p,[(w-.026,.242,lift,.024,trim),
              (w,.264,lift+.008,.029,tray),
              (w+.006,.271,lift+.034,.033,tray),
              (w-.013,.253,lift+.038,.026,tone(tray,1.4)),
              (w-.021,.244,lift+.012,.021,tray)],'metal')
    p.box(0,lift+.009,0,w-.044,.009,.23,trim,back=False)
    b=lift+.013
    top=.244 if rail else .258
    vessel(p,[(w-.102,.189,b,.023,body),
              (w-.081,.196,b+.025,.026,tone(body,.92)),
              (w-.039,.243,top-.042,.031,body),
              (w-.014,.267,top-.034,.038,edge),
              (w-.009,.271,top-.009,.038,edge),
              (w-.016,.264,top,.035,tone(edge,1.15)),
              (w-.051,.224,top-.002,.025,edge),
              (w-.061,.213,top-.036,.023,tone(body,.55))],mat)
    soil(p,w,top-.024,rng)
    # One shallow maker's stamp, drain slots and two low tabs securing the pan.
    if not glazed:
        p.box(-w*.341,top-.079,.117,.067,.048,.013,tone(body,.77),mat,bevel=.005)
        p.box(-w*.341,top-.079,.124,.041,.011,.003,edge,mat)
    for s in (-1,1):
        p.plane(w*s*.373,lift+.022,.135,.061,.008,tone(trim,.43))
        p.box(w*s*.334,lift+.013,.138,.026,.047,.011,trim,bevel=.003)
    return top


def leaf(p,base,a,length,width,rise,arch,c,rng):
    # A simple convex eight-point outline follows the curved midrib. A shared
    # vertex fan gives a single silken surface instead of two flat triangles.
    forward=(cos(a),0,sin(a))
    side=(-sin(a),0,cos(a))
    if forward[2]<-.5:
        length=min(length,max(.045,(base[2]+.139)/-forward[2]))
    twist=rng.uniform(-.4,.4)
    skew=rng.uniform(-.082,.082)
    samples=[(0,.483),(0,0),(.728,.247),(1,.527),(.645,.793),(0,1),
             (-.595,.819),(-.965,.561),(-.783,.254)]
    pts=[]
    for lateral,t in samples:
        lift=rise*t+arch*sin(pi*t)+width*(twist*lateral-.189*abs(lateral))
        v=add(mul(forward,length*t),mul(side,width*lateral+skew*length*sin(pi*t)))
        pts.append(add(base,add(v,(0,lift,0))))
    p.blade(pts,c,[1.19,.604,.73,.898,1.041,1.207,.922,.856,.758],
            [(.5+.458*u,.032+.931*t) for u,t in samples])


def bloom(p,tip,color,rng):
    m=p.yaw(tip,rng.uniform(-.88,.88)).tilt(O,rng.uniform(-.84,-.25))
    r=rng.uniform(.024,.038)
    phase=rng.random()*pi
    for j in range(5):
        petal=m.roll(O,phase+j*2*pi/5)
        outline2=((-0.17,.07),(.25,.157),(.427,.664),(.193,.983),(-.144,1),(-.435,.682))
        petal.face([(x*r,y*r,.103*r*y) for x,y in outline2],color,'foliage',
                   shade=[.721,.766,1.01,1.151,1.081,.942],
                   uv=[(.5+.71*x,y*.918) for x,y in outline2])
    m.face([(.276*r*cos(j*pi/4),.276*r*sin(j*pi/4),.003) for j in range(8)],
           0xF2B961,'foliage',uv=[(.5,.5)]*8)


def sprig(p,root,height,angle,colors,star,rng):
    dark,lime,petal=colors
    stem=tone(dark,.748)
    prev=root
    radius=rng.uniform(.018,.049)
    pitch=rng.uniform(.77,1.394)
    for j,t in enumerate((.277,.544,.761,.962)):
        node=add(root,(radius*t*cos(angle+.03*j),height*t,radius*t*sin(angle-.15)))
        p.pipe(prev,node,.0041-.00045*j,stem,'fabric',n=3,caps=False)
        for sign in (0,1):
            a=angle+pitch*j+sign*pi+rng.uniform(-.238,.238)
            length=rng.uniform(.083,.138)*(1.071-.091*j)
            width=length*rng.uniform(.283,.426)
            tone0=lime if (j>=2 and rng.random()<.451) else dark
            leaf(p,node,a,length,width,length*(-.017+.186*j+rng.uniform(-.092,.13)),
                 length*(.25-.041*j),tone(tone0,rng.uniform(.65,1.124)),rng)
        prev=node
    if star:
        tip=add(prev,(.031*cos(angle),.064,.015+.033*sin(angle)))
        p.pipe(prev,tip,.0029,stem,'fabric',n=3,caps=False)
        bloom(p,tip,petal if rng.random()<.79 else 0xF9E5C1,rng)


def trailer(p,x,y,colors,rng):
    """A cascade over the outer edge, with every leaf borne on the same stem."""
    prev=(x,y-.032,.054)
    for j,(dy,z) in enumerate(((.053,.129),(.025,.17),(-.062,.188),(-.126,.181))):
        node=(x+.042*sin(j*1.2),y+dy,z)
        p.pipe(prev,node,.0036,colors[0],'fabric',n=3,caps=False)
        for s in (-1,1):
            a=pi*.5+s*1.123+rng.uniform(-.25,.25)
            leaf(p,node,a,.079,.027,rng.uniform(-.062,-.021),.019,
                 tone(colors[0],rng.uniform(.861,1.192)),rng)
        prev=node


def planter(p,style,w,rail=False):
    if rail and style['id']==11 and w>1:
        # Two separately drained ceramic tubs break up the broad upper guard.
        for s in (-1,1):
            planter(p.local((s*w/4,0,0)),style,w/2-.043,rail=True)
        return
    seed=style['id']*91313+round(p.at[0]*173)+round(p.at[1]*71)+round(p.at[2]*331)
    rng=Random(seed)
    y=pot(p,w,style,rail,rng)
    colors=GARDENS[style['id']][2:]
    count=round(8.7*w)
    groups=3 if count>9 else 2
    bloom_ids=[rng.randrange(i*count//groups,(i+1)*count//groups) for i in range(groups)]
    for i in range(count):
        x=(w-.223)*(i/(count-1)-.5)+rng.uniform(-.012,.012)
        z=(-.047 if i%2==0 else .048)+rng.uniform(-.014,.014)
        height=rng.uniform(.142,.243)*(1 if i%2==0 else .814)
        sprig(p,(x,y-.032,z),height,rng.uniform(0,2*pi),colors,i in bloom_ids,rng)
    if not rail or style['id']==3:
        trailer(p,w*rng.choice((-.27,.206,.319)),y,colors,rng)


def shelf(p,style,kind):
    """Top of the existing sill support is local Y=0, exterior wall is Z=0."""
    trim,wood=style['trim'],style['wood']
    w,d,pot_width=1.435,.426,1.291
    z=.246 if abs(p.z[0])>.5 else .227
    if kind=='beside_ac':
        # Home10: shift the box with the narrower support, including the rim.
        p=p.local((-.073,0,0))
        w,pot_width=1.34,1.196
    elif kind=='compact':
        # Home1's old planter occupied the condenser. Keep the floor and locate
        # a compact planter to its left, just ahead of the raised window sill.
        w,d,pot_width,z=1.054,.501,.943,.327
    p.box(0,-.017,d/2-.006,w,.034,d,wood,'wood',bevel=.005)
    p.box(0,-.01,d-.011,w+.023,.054,.027,trim,bevel=.004)
    for s in (-1,1):
        x=s*w*.388
        p.box(x,-.15,.026,.043,.293,.053,trim)
        p.box(x,-.059,d/2-.002,.043,.047,d-.012,trim)
        p.pipe((x,-.24,.043),(x,-.065,d-.08),.014,trim,n=6)
        p.pipe((x,-.274,.052),(x,-.274,.062),.011,0xA59E89,n=6)
    planter(p.local((0,0,z)),style,pot_width)
