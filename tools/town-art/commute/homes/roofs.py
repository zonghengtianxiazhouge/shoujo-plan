"""Three built-up roof types. No facade, tile, seam or edge is borrowed from an old mesh."""
from math import cos, sin, tan, pi
from model import tone
from rainworks import gable_trim, trough


def flat(p,style):
    w,d,h=style['width'],style['depth'],style['height']
    c,trim=style['lime'],style['trim']
    p.box(0,h-.055,-d/2,w+.363,.14,d+.361,c,'wall',bevel=.009)
    p.box(0,h-.129,-d/2,w+.341,.042,d+.344,trim)
    p.box(0,h+.003,-d/2,w,.023,d,0x8B9089,'stone')
    for x,z,a,length in ((0,0,0,w), (w/2,-d/2,pi/2,d), (0,-d,pi,w),(-w/2,-d/2,-pi/2,d)):
        edge=p.yaw((x,h,z),a)
        # The side caps stop at the inner face of each full-width end cap;
        # no overlapping horizontal metal faces at the four return corners.
        end = x == 0
        edge.box(0,.224,.014,length+(.244 if end else -.188),.448,.216,c,'wall',bevel=.006)
        edge.box(0,.391,.022,length+(.265 if end else -.177),.063,.221,0xAAAFA9,'slate')
        edge.box(0,.458,.022,length+(.323 if end else -.235),.049,.279,trim,bevel=.005)
        edge.box(0,.437,.151,length+(.333 if end else .271),.045,.031,tone(trim,1.29),bevel=.003)
        edge.box(0,-.039,.174,length+(.44 if end else .256),.081,.092,trim,bevel=.009)
        edge.box(0,-.079,.207,length+(.455 if end else .375),.016,.044,tone(trim,.736),bevel=.003)
        for s in (-1, 1):
            u = s*(length/2-.121)
            edge.box(u, .448, .161, .076, .078, .041, tone(trim, 1.238), bevel=.004)
            edge.pipe((u, .449, .179), (u, .449, .189), .009, 0xADAFA5, 'satin', n=7)
        for j in range(1,6):
            edge.box((.5-j/6)*length,.479,.022,.032,.019,.293,tone(trim,1.22))
    # Retain the original roof service volume beside the flue.
    m=p.local((w*.29,h+.021,-d*.793))
    m.box(0,.068,0,1.171,.133,1.04,style['base'],'stone',bevel=.012)
    m.box(0,.478,0,1.077,.762,.958,0xABA89A,bevel=.024)
    m.box(0,.886,0,1.138,.088,1.001,0x888C87,bevel=.018)
    m.box(0,.516,.482,.926,.421,.013,0x344443)
    for j in range(8):
        m.tilt((0,.345+.046*j,.494),-.33).box(0,0,0,.927,.021,.046,0x798582)
    for j in (-1,1):
        x=j*.303
        m.pipe((x,.056,.664),(x,.056,1.395),.033,trim,n=8)
        m.pipe((x,.052,.664),(x,.238,.664),.033,trim,n=8)
        m.pipe((x,.238,.664),(x,.238,.461),.033,trim,n=8)
    p.box(-w*.299,h+.152,-d+.578,.484,.304,.48,0x7C7F79,bevel=.013)
    p.box(-w*.299,h+.334,-d+.578,.53,.062,.51,trim,bevel=.007)


def tile_field(q,s,run,length,c):
    # Japanese interlocking clay profile. A shallow pan, high roll and cut nose
    # overlap the preceding course without coplanar surfaces.
    cols=round(length/.283)
    rows=round(run/.244)
    k=length/cols
    dx=run/rows
    profile=((0,.044),(.074,.063),(.168,.054),(.27,.023),(.49,.011),(.79,.015),(1,.044))
    for i in range(rows):
        start=s*(i*dx-.02)
        end=s*((i+1)*dx+.008)
        for j in range(cols):
            z=j*k-length/2
            col=tone(c,.971+.057*cos(j*4.12+i*.61)+.037*sin(j*.57+i*1.79))
            for v,((u0,a),(u1,b)) in enumerate(zip(profile,profile[1:])):
                z0=z+k*u0
                z1=z+k*u1
                face=[(start,a,z0),(start,b,z1),(end,b+.024,z1),(end,a+.024,z0)]
                lip=[(end,a+.024,z0),(end,b+.024,z1),(end,b-.005,z1),(end,a-.005,z0)]
                q.face(face if s>0 else face[::-1],col,'clay',shade=[.73,.76,1,1] if s>0 else [1,1,.76,.73])
                q.face(lip if s>0 else lip[::-1],tone(col,.79),'clay')
            if i==rows-1:
                zc=z+k*.095
                q.pipe((end-s*.027,.016,zc),(end+s*.008,.016,zc),.055,col,'clay',n=10)
                q.pipe((end+s*.008,.016,zc),(end+s*.015,.016,zc),.037,tone(col,1.28),'clay',n=10)


def seam_field(q,s,run,length,c):
    cols=round(length/.386)
    gap=length/cols
    for j in range(cols):
        z=-length/2+j*gap
        col=tone(c,.984+.029*sin(j*.77))
        q.box(s*run/2,.014,z+gap/2,run+.031,.023,gap-.001,col)
        q.box(s*run/2,.041,z,run+.036,.052,.024,tone(col,1.22),bevel=.005)
        q.box(s*run/2,.067,z,run+.039,.014,.036,tone(col,1.08),bevel=.003)
    q.box(s*run/2,.033,length/2,run+.046,.061,.046,tone(c,1.13))
    q.box(s*run,.01,0,.062,.049,length+.028,tone(c,.92))


def attic(p,style):
    # Vertical slats inside a vented timber oculus. Air gap and an inset dark
    # baffle keep the roundel readable from the opposite side of the street.
    wood,c,trim=style['wood'],style['frame'],style['trim']
    for z,d,r,k in ((.022,.038,.386,c),(.059,.022,.376,wood),(.08,.024,.338,trim),
                    (.104,.013,.323,0x323431)):
        p.pipe((0,0,z),(0,0,z+d),r,k,'wood' if k in (c,wood) else 'metal',n=36)
    for j in range(-4,5):
        x=.065*j
        ht=2*(.323**2-x*x)**.5
        p.box(x,0,.146,.031,ht,.061,wood,'wood',bevel=.004)
    # The circular hood is hollow, its underside darker than the outer ring.
    for j in range(36):
        a=j*2*pi/36
        b=(j+1)*2*pi/36
        for z0,z1,r0,r1,k in ((.086,.193,.357,.357,c),(.193,.205,.357,.345,tone(wood,1.17)),
                               (.205,.205,.345,.315,wood),(.205,.117,.315,.315,c)):
            p.face([(r0*cos(a),r0*sin(a),z0),(r0*cos(b),r0*sin(b),z0),
                    (r1*cos(b),r1*sin(b),z1),(r1*cos(a),r1*sin(a),z1)],k,'wood')
    p.box(0,-.361,.126,.698,.064,.284,c,'wood',bevel=.008)


def gable(p,style):
    f,w,d,h=style['id'],style['width'],style['depth'],style['height']
    c,trim,wood,roof=style['frame'],style['trim'],style['wood'],style['roof']
    span=w/2+.441
    pitch=min(.366,1.53/span)
    rise=span*tan(pitch)
    run=span/cos(pitch)
    length=d+1.024
    y=h+rise
    for s in (-1,1):
        q=p.roll((0,y,-d/2),-s*pitch)
        # A boxed fascia, planked soffit and seated rafter tails.
        q.box(s*run/2,-.078,0,run,.153,length-.031,tone(wood,.8),'wood')
        q.box(s*(run-.044),-.107,0,.113,.194,length+.012,c,'wood',bevel=.008)
        q.box(s*(run-.022),-.057,0,.078,.074,length+.053,trim)
        for i in range(3):
            q.box(s*(run-.156-.137*i),-.17,0,.132,.032,length-.076,
                  tone(wood,.92+.076*i),'wood',grain='z')
        for j in range(20):
            z=(j/19-.5)*(length-.291)
            q.box(s*(run-.384),-.198,z,.582,.097,.098,wood,'wood',bevel=.006)
            q.box(s*(run-.091),-.199,z,.029,.105,.118,tone(c,1.28),'wood')
        if f==7:
            tile_field(q,s,run,length,roof)
        else:
            seam_field(q,s,run,length,roof)
        m = p.yaw((s*(w/2+.409), h-.022, -d/2), s*pi/2)
        trough(m, length+.029, style)
    # Gable-end returns and horizontal slatted attic ventilator.
    for s in (-1,1):
        u=p.yaw((0,h,0 if s==1 else -d),0 if s==1 else pi)
        u.face([(-w/2,-.077,0),(w/2,-.077,0),(w/2,rise-tan(pitch)*w/2,0),
                (0,rise,0),(-w/2,rise-tan(pitch)*w/2,0)],style['upper'],'wall',shade=[.74,.74,.61,.48,.61])
        u.box(0,-.043,.081,w+.191,.127,.162,c,'wood',bevel=.005)
        gable_trim(u, pitch, run, rise, style)
        for a in (-1,1):
            v=u.roll((0,rise,0),-a*pitch)
            v.box(a*(run/2-.005),-.089,.487,run+.069,.212,.107,c,'wood',bevel=.01)
            v.box(a*run/2,.024,.512,run+.137,.053,.154,roof,'clay' if f==7 else 'metal',bevel=.007)
            v.box(a*run/2,-.049,.54,run+.066,.069,.046,tone(wood,1.16),'wood')
            for j in range(6):
                v.box(a*(.38+j*.714),-.172,.189,.093,.09,.466,tone(wood,.84),'wood')
            x=a*(1.167 if f==7 else 1.356)
            height=rise-abs(x)*tan(pitch)-.116
            u.box(x,height/2,.039,.098,height+.012,.106,wood,'wood',bevel=.006)
        if f==7:
            u.box(0,rise*.304,.039,.148,rise*.64,.091,wood,'wood')
            u.box(0,rise*.473,.089,1.164,.453,.096,c,'wood',bevel=.015)
            u.box(0,rise*.473,.138,1.025,.333,.022,0x282D2D)
            for j in range(5):
                u.tilt((0,rise*.473+(j-2)*.059,.169),-.27).box(0,0,0,1.036,.033,.093,wood,'wood',bevel=.003)
            u.box(0,rise*.473+.236,.103,1.275,.053,.259,trim,bevel=.006)
            u.box(0,rise*.473-.232,.086,1.241,.044,.224,wood,'wood',bevel=.006)
        elif f==5:
            # Broad horizontal tie, small braces and a triangular cedar air intake.
            u.box(0,rise*.271,.046,w*.736,.086,.105,c,'wood',bevel=.005)
            u.box(0,rise*.417,.05,.103,rise*.853,.121,wood,'wood',bevel=.005)
            for side in (-1,1):
                u.roll((side*.914,rise*.445,.083),side*.511).box(0,0,0,1.152,.075,.101,wood,'wood')
            for j in range(6):
                y0=rise*.524+j*.067
                breadth=1.847-j*.239
                u.box(0,y0,.073,breadth,.062,.106,tone(c,.64),'wood')
                u.tilt((0,y0,.143),-.264).box(0,0,0,breadth+.076,.039,.093,wood,'wood',bevel=.004)
            u.box(0,rise*.478,.113,2.039,.084,.264,c,'wood',bevel=.007)
        else:
            u.box(0,rise*.304,.029,.138,rise*.64,.069,wood,'wood')
            attic(u.local((0,rise*.446,.059)),style)
        u.box(0,rise-.06,.267,.154,.311,.576,c,'wood',bevel=.007)
        if f==7:
            u.pipe((0,rise+.108,.524),(0,rise+.108,.666),.144,roof,'clay',n=14)
            u.pipe((0,rise+.108,.664),(0,rise+.108,.685),.101,tone(roof,1.19),'clay',n=12)
            u.pipe((0,rise+.108,.684),(0,rise+.108,.697),.062,tone(roof,.86),'clay',n=12)
    root=p.local((0,y,-d/2))
    if f==7:
        root.box(0,.048,0,.311,.137,length+.124,roof,'clay',bevel=.014)
        root.pipe((0,.104,-length/2-.091),(0,.104,length/2+.091),.117,roof,'clay',n=14)
        for j in range(24):
            z=(j/23-.5)*(length+.067)
            root.pipe((0,.104,z-.015),(0,.104,z+.015),.129,tone(roof,1.12),'clay',n=12)
    else:
        root.box(0,.055,0,.284,.129,length+.216,roof,bevel=.013)
        root.box(0,.111,0,.316,.043,length+.232,tone(roof,1.14),bevel=.009)



def hip(p,style):
    """A folded-metal yosemune on the registered two storeys, with capped hips."""
    w,d,h=style['width'],style['depth'],style['height']
    a,b=w/2+.521,d/2+.491
    ridge=a*.366
    rise=1.56
    c,trim,roof=style['frame'],style['trim'],style['roof']
    m=p.local((0,h,-d/2))
    m.box(0,-.103,0,a*2-.081,.155,b*2-.081,style['wood'],'wood')
    m.box(0,-.036,0,a*2-.008,.079,b*2-.008,c,'wood')
    for s in (-1,1):
        for side in (False,True):
            if side:
                q=m.yaw((s*a,0,0),s*pi/2)
                half,top,inset=b,0,a-ridge
            else:
                q=m.yaw((0,0,s*b),0 if s>0 else pi)
                half,top,inset=a,ridge,b
            run=(rise**2+inset**2)**.5
            roofplane=q.local((0,.006,0),(1,0,0),(0,inset/run,rise/run),(0,-rise/run,inset/run))
            pts=[(-half,0,0),(half,0,0),(top,0,-run)]
            if top:
                pts.append((-top,0,-run))
            roofplane.face(pts,roof)
            n=round(half*2/.382)
            for j in range(1,n):
                x=half*(2*j/n-1)
                reach=run*min(1,(half-abs(x))/(half-top))
                roofplane.box(x,.024,-reach/2,.027,.055,reach+.012,tone(roof,1.11),bevel=.004)
                roofplane.box(x,.054,-reach/2,.039,.012,reach+.017,tone(roof,1.26))
            q.box(0,-.057,-.018,half*2+.056,.131,.088,c,'wood')
            q.box(0,-.019,.022,half*2+.073,.074,.057,roof,bevel=.006)
            if side:
                trough(q.local((0, -.109, -.089)), half*2+.029, style)
            else:
                q.box(0,-.123,-.017,half*2+.031,.097,.12,trim,bevel=.014)
            q.box(0,-.093,.052,half*2+.06,.026,.031,tone(trim,1.59),bevel=.005)
            for j in range(19):
                x=(half-.242)*(j/9-1)
                q.box(x,-.198,-.312,.063,.063,.516,c,'wood',bevel=.004)
        for t in (-1,1):
            m.pipe((s*a,.012,t*b),(s*ridge,rise+.021,0),.074,roof,n=8)
            for j in range(6):
                u=(j+.146)/6
                m.pipe((s*(a+(ridge-a)*u),.012+u*rise,t*b*(1-u)),
                       (s*(a+(ridge-a)*(u+.014)),.012+(u+.014)*rise,t*b*(1-u-.014)),
                       .083,tone(roof,1.18),n=8)
    m.box(0,rise+.034,0,2*ridge+.17,.141,.217,roof,bevel=.012)
    m.box(0,rise+.116,0,2*ridge+.215,.049,.246,tone(roof,1.18),bevel=.008)
