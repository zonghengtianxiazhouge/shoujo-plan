"""Regulation-height cloth at centre and posts. The whole hard assembly fits
inside the existing 12.891 x .092 x 1.15 m collision strip."""
from math import cos,pi,sin,tau
from tennis_stock import (BED,MID,COURTS,Frame,Y,Z,add,mul,axes,roll,rail,box,
                          screw,pin,pipe,turn,JADE,PINE,BOTTLE,GOLD,IVORY,CREAM,
                          ZINC,NICKEL,IRON,INK,POLY,RUBBER)

POST=6.398
WIDTH=6.194


def tape(x):
    return BED+.915+.153*(x/POST)**2


def lead(x):
    return .042+.004*sin(2.212*x)+.002*sin(8.2*x)


def ripple(x,v):
    # Tensioned at both rods and at the centre strap. A gentle curl to the
    # weighted hem gives depth from the ends without dipping below ground.
    return sin(x*pi/WIDTH)*(.006*sin(6.17*x+v*.92)+.007*sin(2.5*x-1.63*v)+.002)*(1.-v*v)


def twine(m,f):
    count=164
    xx=[(j*2/count-1.)*WIDTH for j in range(count+1)]
    def knot(i,j):
        x=xx[i]
        v=j/9.
        y=(tape(x)-.048)*v+lead(x)*(1.-v)
        return f(x,y,ripple(x,v))
    for i in range(count):
        for j in range(9):
            ij=((i,j),(i+1,j),(i+1,j+1),(i,j+1))
            uv=[(u*306./count/8.,(9.-v)*21./9./8.) for u,v in ij]
            m.net.face([knot(u,v) for u,v in ij],'233235',f.z,uv)
    # Cross section of folded ivory webbing sewn over a steel cable.
    profile=[(-.054,-.006),(-.014,-.007),(-.008,-.008),(-.003,-.006),(0.,0.),
             (-.003,.006),(-.008,.008),(-.014,.007),(-.054,.006),(-.058,.004),(-.058,-.004)]
    def edge(x,j):
        h,z=profile[j]
        return f(x,tape(x)+h,z)
    for i,(a,b) in enumerate(zip(xx,xx[1:])):
        for j,(h,z) in enumerate(profile):
            k=(j+1)%len(profile)
            points=[edge(a,j),edge(b,j),edge(b,k),edge(a,k)]
            dh,dz=profile[k][0]-h,profile[k][1]-z
            n=add(mul(f.y,dz),mul(f.z,-dh))
            span=max(abs(dh),abs(dz))/.19
            uv=[(a/.19,.0),(b/.19,.0),(b/.19,span),(a/.19,span)]
            m.cloth.face(points,IVORY if j not in (8,9,10) else 'c8c3b1',n,uv)
    for s in (-1,1):
        center=f(s*WIDTH,tape(WIDTH)-.031,0.)
        for j in range(len(profile)):
            m.cloth.face([center,edge(s*WIDTH,j),edge(s*WIDTH,(j+1)%len(profile))],
                         CREAM,mul(f.x,s))
        # A narrow stitched hem rather than a second co-planar net.
        pipe(m.cloth,[f(x,tape(x)-.047,.0067*s) for x in xx],.00123,'b5b5a6',5)
    pipe(m.trim,[knot(i,0) for i in range(count+1)],.0051,'283b39',7)
    for s in (-1,1):
        x=s*WIDTH
        hi=tape(x)-.012
        rail(m.cloth,f,'2a4545',(x,(hi+.04)/2,0.),(.027,hi-.04,.012),.002)
        pin(m.metal,f(x+s*.013,.035,0.),f(x+s*.013,hi,0.),.0068,IRON,9)
        for j in range(6):
            y=.091+j*.115
            # The paired cords feed through a crimp sleeve on the side rod.
            pin(m.metal,f(x,y,-.009),f(x,y,.009),.0083,ZINC,12)
            pin(m.trim,f(x,y,-.01),f(x,y,.01),.0053,INK,10)
            rail(m.paint,f,PINE,(6.358*s,y,.0),(.042,.024,.021),.003)
            turn(m.metal,f(6.342*s,y,0.),f.z,
                 [(-.014,.012),(-.011,.015),(-.008,.012),(.008,.012),(.011,.015),(.014,.012)],
                 IRON,12)
            pin(m.metal,f(6.342*s,y,-.015),f(6.342*s,y,.015),.007,NICKEL,6,smooth=False)
            for r in (-1,1):
                pipe(m.trim,[f(x,y,.009*r),f(x+.026*s,y,.008*r),
                     f(6.33*s,y+.010*r,.009*r),f(6.343*s,y+.012*r,.008*r)],.0026,'334742',6)
    # A central white strap crosses both faces and loops under a recessed ring.
    for s in (-1,1):
        rail(m.cloth,f,IVORY,(0.,(tape(0)+.047)*.5,s*.011),(.049,tape(0)-.037,.006),.0019)
        for x in (-.019,.019):
            pin(m.cloth,f(x,.058,s*.014),f(x,tape(0)-.005,s*.014),.00091,'bcbbaa',5)
        for y in (.128,.169):
            pin(m.metal,f(-.029,y,s*.016),f(.029,y,s*.016),.0032,NICKEL,8)
        for x in (-.029,.029):
            pin(m.metal,f(x,.128,s*.016),f(x,.169,s*.016),.0032,ZINC,8)
    rail(m.cloth,f,IVORY,(0.,tape(0)+.003,0.),(.049,.007,.027),.0024)
    rail(m.metal,f,IRON,(0.,.023,0.),(.123,.008,.079),.0021)
    pipe(m.metal,[f(x,y,0.) for x,y in ((-.029,.023),(-.027,.051),(-.017,.061),
                       (.017,.061),(.027,.051),(.029,.023))],.0051,ZINC,9)


def post(m,f,s):
    """Enamel sleeve, draw bolt, cast collars and a grooved wheel at the head."""
    x=s*POST
    turn(m.paint,f(x,0.,0.),Y,[(BED,.044),(.146,.043),(.169,.039),
         (1.027,.039),(1.04,.036),(1.084,.036)],JADE,28,tex=.52)
    rail(m.metal,f,IRON,(s*6.344,.03,0.),(.198,.022,.091),.004)
    rail(m.paint,f,PINE,(s*6.35,.047,0.),(.183,.014,.085),.003)
    for v in (-.027,.027):
        turn(m.metal,f(s*6.286,.051,v),Y,[(0.,.013),(.006,.013),(.012,.0081)],ZINC,6,smooth=False)
    for y,h in ((.054,.052),(.683,.036),(.927,.034),(1.03,.041)):
        turn(m.paint,f(x,y,0.),Y,[(0.,.041),(.003,.044),(h-.003,.044),(h,.041)],PINE,24)
        for r in (-1,1):
            pin(m.metal,f(x,y+h*.5,.04*r),f(x,y+h*.5,.045*r),.0062,NICKEL,6,smooth=False)
    for y in (.13,1.014):
        turn(m.paint,f(x,y,0.),Y,[(0.,.04),(.007,.04)],GOLD,24)
    turn(m.metal,f(x,1.07,0.),Y,[(0.,.043),(.017,.043),(.022,.037),(.025,.016)],ZINC,28)
    # Cable sheave held in a fork on the inner side of the post.
    u=s*6.336
    for r in (-1,1):
        rail(m.paint,f,PINE,(6.355*s,1.052,.021*r),(.099,.066,.009),.0035)
        pin(m.metal,f(u,1.054,.022*r),f(u,1.054,.029*r),.012,NICKEL,6,smooth=False)
    turn(m.brass,f(u,1.054,0.),f.z,[(-.016,.03),(-.011,.03),(-.007,.026),
                  (.007,.026),(.011,.03),(.016,.03)],GOLD,24)
    pipe(m.metal,[f(s*u,y,0.) for u,y in ((6.18,tape(WIDTH)-.009),
        (6.306,1.081),(6.338,1.084),(6.357,1.076),(6.369,1.051))],.0042,IRON,8)
    if s<0:
        pipe(m.metal,[f(-6.369,1.051,0.),f(-6.35,1.017,.007),
             f(-6.308,.923,.0),f(-6.308,.853,.0)],.0041,ZINC,8)
        turn(m.brass,f(-6.308,.859,.0),Y,[(0.,.008),(.008,.011),(.053,.009)],GOLD,12)
        rail(m.metal,f,IRON,(-6.335,.841,.0),(.109,.029,.039),.006)
        turn(m.metal,f(-6.308,.778,.0),Y,[(0.,.011),(.069,.011),(.071,.016),(.079,.016)],ZINC,10)
    else:
        winch(m,f)


def winch(m,f):
    """Worm drive, cable drum, toothed ratchet and a folded hand crank."""
    f=axes(f,6.286,.807,0.)
    for y in (-.086,.083):
        rail(m.paint,f,PINE,(.046,y,0.),(.146,.027,.053),.005)
        rail(m.metal,f,ZINC,(.023,y,.027),(.072,.011,.009),.002)
    # Cable path from the fairlead, across a small guide and onto the drum.
    pipe(m.metal,[f(x,y,z) for x,y,z in ((.083,.247,.0),(.064,.208,.004),
             (.027,.189,-.004),(.026,.161,-.011),(.082,.071,-.014),(.082,-.036,-.015))],.0033,NICKEL,8)
    turn(m.metal,f(.039,.186,-.018),f.z,[(0.,.015),(.034,.015),(.038,.011)],IRON,16)
    rail(m.paint,f,JADE,(.06,.173,-.019),(.073,.046,.011),.004)
    pin(m.metal,f(.039,.186,.016),f(.039,.186,.021),.0088,NICKEL,6)
    turn(m.metal,f(.056,-.034,0.),f.z,[(-.024,.035),(-.021,.036),(-.016,.024),
          (.017,.024),(.021,.036),(.025,.035)],IRON,24)
    cable=[f(.056+.026*cos(tau*i/18),-.034+.026*sin(tau*i/18),-.015+.03*i/108.) for i in range(109)]
    pipe(m.metal,cable,.00242,'b9b7ab',6)
    for r in (-1,1):
        rail(m.paint,f,JADE,(.013,.015,r*.023),(.085,.131,.008),.003)
        pin(m.metal,f(.048,-.056,r*.02),f(.048,-.056,r*.036),.008,ZINC,6)
    turn(m.brass,f(0.,0.,0.),f.z,[(-.032,.042),(-.026,.047),(.025,.047),
         (.03,.044),(.034,.032)],'bd965c',30)
    for i in range(18):
        a=tau*i/18
        q=roll(f,0.,0.,0.,a)
        box(m.brass,q,'aa8451',(.046,.0,.029),(.009,.008,.009),.001)
    turn(m.paint,f(0.,0.,0.),f.z,[(.03,.032),(.034,.031),(.035,.023)],BOTTLE,24)
    # Fold the crank inside the existing net strip rather than into the lane.
    q=roll(f,0.,0.,0.,-.32)
    rail(m.metal,q,NICKEL,(0.,-.048,.037),(.016,.111,.005),.0018)
    turn(m.metal,q(0.,0.,.035),f.z,[(0.,.013),(.005,.014),(.009,.01)],
         '9daba9',8,smooth=False)
    turn(m.metal,q(0.,0.,-.031),mul(f.z,-1),[(0.,.022),(.006,.022),(.009,.016)],
         '93a69f',12)
    pin(m.metal,q(0.,0.,-.04),q(0.,0.,-.044),.012,IRON,6,smooth=False)
    rail(m.trim,q,RUBBER,(0.,-.101,.037),(.021,.053,.014),.005)
    rail(m.paint,q,GOLD,(0.,-.084,.044),(.016,.006,.002),.0007)


def nets(m):
    for x in COURTS:
        f=Frame((x,0.,MID))
        twine(m,f)
        for s in (-1,1):post(m,f,s)
