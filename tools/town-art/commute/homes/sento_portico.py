"""Karahafu, lantern eaves, cedar brackets and slate genkan at the Sakurayu."""
from math import sin,cos,pi,exp,atan2,hypot
from model import tone
from sento_signs import OAK, WALNUT, PATINA, BRASS

CLAY=0x475866
DAWN=0xDEBC83


def wave(x):
    # Preserve the old stamp's silhouette and the two wooden bearing lines.
    u=abs(x/2.441)
    return 3.172+1.21*exp(-4.84*u*u)+.215*u**7


def lip(p,xs,ys,dz,depth,color,mat):
    """Continuous cut timber or ceramic moulding along the double scroll."""
    def chain(y,z,light):
        return [((x,wave(x)+y,z),light) for x in xs]
    y0,y1=ys
    p.patch([chain(y0,dz,1),chain(y1,dz,1)],color,mat)
    p.patch([chain(y1,dz,.9),chain(y1,dz-depth,1)],color,mat)
    p.patch([chain(y0,dz-depth,.61),chain(y0,dz,.852)],color,mat)
    for s in (-1,1):
        x=xs[-1 if s>0 else 0]
        pts=[(x,wave(x)+y,z) for y,z in ((y0,dz),(y1,dz),(y1,dz-depth),(y0,dz-depth))]
        p.face(pts[::-1] if s>0 else pts,color,mat)


def tiled(p, left, right, high, low, count, courses, base, rise, roof):
    """Tapered course nose, overlapping curved surface and end crest on each roll."""
    width=(right-left)/count
    step=(high-low)/courses
    profile=((0,.027),(.106,.054),(.216,.046),(.361,.017),(.608,.006),(.851,.012),(1,.027))
    for i in range(count):
        x=left+i*width
        for j in range(courses):
            z=high-step*j
            c=tone(roof,.98+.083*cos(j*2.274+i*.632))
            edge=[]
            for u,h in profile:
                x0=x+u*width
                h0=base(x0)+h+j*step*rise
                edge.append((x0,h0,z))
            # Rounded tile, turned up at the lip. Far edge under the preceding course.
            p.patch([[((x0,h0+.022,z),1.047) for x0,h0,_ in edge],
                     [((x0,h0+rise*(step+.022),z-step-.022),.785) for x0,h0,_ in edge]],
                    c,'clay',uv=lambda t:(t[0],t[2]))
            p.patch([[((x0,h0-.008,z),.606) for x0,h0,_ in edge],
                     [((x0,h0+.022,z),1.09) for x0,h0,_ in edge]],c,'clay')
        x0=x+.106*width
        q=p.local((x0,base(x0)+.009,high))
        q.pipe((0,0,-.047),(0,0,.017),.056,roof,'clay',n=12)
        q.pipe((0,0,.016),(0,0,.029),.042,tone(roof,1.32),'clay',n=12)
        q.pipe((0,0,.028),(0,0,.035),.021,BRASS,'satin',n=10)
    for x in (left,right):
        q=p.local((x,base(x)+.067,high))
        q.pipe((0,0,.029),(0,(high-low)*rise,low-high),.064,roof,'clay',n=14)
        for j in range(courses):
            z=-step*(.22+j)
            q.pipe((0,-z*rise,z+.015),(0,-z*rise,z-.015),.07,tone(roof,1.22),'clay',n=12)


def ornament(p, r):
    """Turned brass washer with a ring of five hollowed relief petals."""
    p.pipe((0,0,-.031),(0,0,.015),r,0x784B2D,'wood',n=20)
    p.pipe((0,0,.014),(0,0,.019),r*.93,BRASS,'satin',n=24)
    p.pipe((0,0,.018),(0,0,.024),r*.808,PATINA,'enamel',n=20)
    for j in range(5):
        m=p.roll((0,0,.021),j*2*pi/5)
        m.face([(0,r*.117,.009),(.231*r,r*.38,.011),(.269*r,r*.61,.013),
                (0,r*.79,.008),(-.269*r,r*.61,.013),(-.231*r,r*.38,.011)],
               BRASS,'satin',shade=(.688,.902,1.138,1.027,.79,.662))
    p.pipe((0,0,.022),(0,0,.044),r*.261,0xD69D52,'satin',n=10)


def hood(p):
    xs=[(j/36-1)*2.441 for j in range(73)]
    for j in range(14):
        z=j*.151+.01
        q=p.local((0,0,z))
        strip=[[( (x,wave(x)+.102*(2.24-z-v)-.109,v),.763+.117*cos(j)) for x in xs]
               for v in (0,.147)]
        q.patch(strip,OAK,'wood',uv=lambda t:(t[0],t[2]+z))
    for j in range(17):
        x=(j/8-1)*2.377
        p.tilt((x,wave(x)+.002,1.111),.101).box(0,0,0,.072,.088,2.206,
                  WALNUT,'wood',grain='z',bevel=.005)
    # Recessed golden cedar infill. A carved, double-stepped face sits proud
    # of the pediment, not in the same plane as the brass and chestnut bands.
    p.patch([[((x,3.012,1.883),.951) for x in xs],
             [((x,wave(x)-.156,1.883),.619) for x in xs]],DAWN,'wood')
    for i in range(-12,13):
        x=i*.18
        top=wave(x)-.209
        if top>3.084:
            p.box(x,(top+3.027)/2,1.893,.013,top-3.027,.021,tone(OAK,1.284),'wood')
    lip(p,xs,(-.195,-.016),2.222,.361,WALNUT,'wood')
    lip(p,xs,(-.219,-.19),2.237,.183,BRASS,'satin')
    lip(p,xs,(-.174,-.133),2.241,.033,tone(OAK,1.189),'wood')
    lip(p,xs,(-.059,.035),2.267,.102,CLAY,'clay')
    tiled(p,-2.441,2.441,2.279,.029,22,9,wave,.102,CLAY)
    p.box(0,2.889,1.765,4.532,.258,.248,WALNUT,'wood',bevel=.011)
    p.box(0,2.922,1.895,4.619,.049,.039,tone(OAK,1.245),'wood',bevel=.007)
    p.box(0,2.993,1.899,4.688,.058,.103,0x724429,'wood',bevel=.005)
    for s in (-1,1):
        x=s*1.079
        p.box(x,3.216,1.924,.086,.409,.105,OAK,'wood',bevel=.004)
        p.pipe((x,3.359,1.948),(s*1.631,3.02,1.948),.041,WALNUT,'wood',n=8)
        p.box(s*.604,3.333,1.907,.121,.593,.102,WALNUT,'wood')
        ornament(p.local((s*1.761,2.824,1.902)),.061)
    ornament(p.local((0,3.937,1.941)),.178)
    p.box(0,3.911,1.917,.089,.592,.109,WALNUT,'wood',bevel=.008)
    for s in (-1,1):
        # A secondary lower roof over each lantern and seated weaving bay.
        m=p.local((s*3.733,0,0))
        r=m.tilt((0,2.962,.534),.149)
        r.box(0,-.034,0,3.538,.139,1.308,WALNUT,'wood',bevel=.009)
        for j in range(13):
            x=(j-6)*.28
            r.box(x,-.119,.027,.071,.071,1.263,OAK,'wood',grain='z',bevel=.005)
        m.box(0,2.797,1.143,3.573,.106,.12,OAK,'wood',bevel=.007)
        m.box(0,2.768,1.208,3.588,.023,.041,PATINA,bevel=.003)
        tiled(m,-1.781,1.781,1.213,.035,14,5,lambda _:2.929,.15,CLAY)
        for k in (-1,1):
            x=k*1.368
            m.box(x,2.695,.146,.114,.308,.196,OAK,'wood',bevel=.007)
            m.pipe((x,2.631,.192),(x,2.814,.942),.052,WALNUT,'wood',n=8)
        m.box(0,2.749,.833,3.41,.077,.081,PATINA,bevel=.007)


def gate(p):
    # The original porch pad, moving clearances, curtain and pillar locations.
    p.box(0,.056,1.051,3.765,.151,2.132,0x888678,'stone',bevel=.012)
    p.box(0,.131,1.069,3.756,.046,2.101,0x6B6A61,'slate',bevel=.006)
    for i in range(7):
        for j in range(4):
            p.box((i-3)*.536,.165,.268+j*.527,.531,.042,.522,
                  tone(0xB6AD97,.949+.066*sin(i*2.479+j*4.25)),'slate',bevel=.006)
    p.box(0,.146,2.112,3.764,.041,.037,WALNUT,'wood',bevel=.004)
    for j in range(3):
        p.box(0,.186,2.011+j*.021,3.711,.004,.009,PATINA,'satin')
    for s in (-1,1):
        q=p.local((s*.896*1.932,0,1.761))
        q.pipe((0,.182,0),(0,.463,0),.124,0x897E6B,'slate',n=16)
        q.pipe((0,.451,0),(0,.512,0),.121,0xADA18B,'stone',n=16)
        q.pipe((0,.49,0),(0,2.699,0),.094,WALNUT,'wood',n=20)
        q.pipe((0,.502,0),(0,.597,0),.101,PATINA,'enamel',n=20)
        for y in (.543,.611,2.453,2.534):
            q.pipe((0,y-.009,0),(0,y+.009,0),.105,BRASS,'satin',n=16)
        for y,w,depth in ((2.569,.247,.239),(2.676,.434,.337),(2.763,.619,.434)):
            q.box(0,y,0,w,.107,depth,tone(OAK,.829+.112*sin(y*18.3)),'wood',bevel=.009)
        for a in (-1,1):
            q.pipe((a*.056,2.583,0),(a*.224,2.739,0),.031,WALNUT,'wood',n=8)
        q.box(0,2.621,-.731,.14,.126,1.642,WALNUT,'wood',bevel=.008,grain='z')
