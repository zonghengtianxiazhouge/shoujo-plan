"""Flush fittings for the five west dooryards, 2026-12-29. All original geometry."""
from math import atan2, cos, hypot, pi, sin, tau
from mesh import Y, add, box, mul, pin, tint, turn
from court_stock import axes


def tile(stock,f,x0,z0,x1,z1,h,c,r=.004,base=-.014):
    """Dressed stone set on a hidden back, with eight arrises and no bottom decal."""
    assert min(x1-x0,z1-z0)>4.1*r and base<h-r*.54
    def row(inset,y,corner):
        l,b,u,t=x0+inset,z0+inset,x1-inset,z1-inset
        return [f(x,y,z) for x,z in [(l,b+corner),(l,t-corner),(l+corner,t),(u-corner,t),
                                      (u,t-corner),(u,b+corner),(u-corner,b),(l+corner,b)]]
    root=row(0.,base,r*1.37)
    side=row(0.,h-.53*r,r*1.37)
    cap=row(r,h,r*.765)
    stock.face(cap,c,Y)
    for j in range(8):
        k=(j+1)%8
        # Each cap winds upwards. Walk the edge in reverse on its bevel.
        stock.face([side[j],side[k],cap[k],cap[j]],tint(c,.966))
        stock.face([root[j],root[k],side[k],side[j]],tint(c,.76))


def channel(m,f,w,d,h,count):
    """Recessed storm inlet. Slots go through the grating to a dark collector."""
    box(m.iron,f,'424746',(0.,h-.011,0.),(w-.005,.006,d-.005),.0015)
    for side in (-1.,1.):
        box(m.iron,f,'828780',(0.,h-.003,side*(d*.5-.005)),(w,.012,.01),.0014)
        box(m.iron,f,'646966',(side*(w*.5-.007),h-.004,0.),(.014,.013,d-.021),.0014)
        if w>.157:
            for t in (-1.,1.):
                pin(m.iron,f(side*(w*.5-.007),h+.001,t*(d*.5-.028)),
                    f(side*(w*.5-.007),h+.0038,t*(d*.5-.028)),.0048,'b4b5a7',6)
    for k in range(count):
        pitch=(w-.029)/count
        x=(k-(count-1)*.5)*pitch
        box(m.iron,f,'909189',(x,h-.004,0.),(pitch*.456,.011,d-.018),.0016)
    if d>.12:
        box(m.iron,f,'6e726d',(0.,h-.006,.0),(w-.024,.007,.007),.0008)


def service(m,x,z,yaw):
    """Domestic water meter. Cobalt enamel, a cast 水 impression and two hinges."""
    f=axes(m.f,x,0.,z,yaw)
    tile(m.cast,f,-.203,-.152,.203,.152,.009,'aea896',.0055)
    tile(m.iron,f,-.182,-.129,.182,.129,.0124,'474d4a',.0024,.006)
    tile(m.iron,f,-.176,-.123,.176,.123,.015,'648086',.003,.010)
    tile(m.iron,f,-.166,-.113,.166,.113,.0164,'36454b',.002,.013)
    tile(m.iron,f,-.161,-.108,.161,.108,.019,'436c80',.0027,.014)
    for i in (-1.,1.):
        pin(m.iron,f(.096*i-.026,.018,-.104),f(.096*i+.026,.018,-.104),.0087,'718f98',12)
        for j in (-1.,1.):
            box(m.iron,f,'395564',(.096*i+.02*j,.017,-.102),(.007,.015,.034),.0014)
            pin(m.iron,f(.142*i,.018,j*.079),f(.142*i,.0205,j*.079),.0051,'80999e',6)
        for col in range(3):
            u=(.082+.019*col)*i
            for j in range(3):
                box(m.iron,f,'648897',(u,.0195,(j-1)*.038),(.005,.0031,.029),.0009)
    # The four raised strokes are built into the lid, no font texture or offset.
    strokes=(((0.,-.0575),(0.,.048),(-.007,.055),(-.024,.045)),
             ((-.055,-.018),(-.021,-.018),(-.028,.005),(-.039,.022),(-.057,.037)),
             ((.049,-.035),(.016,-.006)),
             ((.004,-.025),(.016,.002),(.036,.023),(.059,.037)))
    for chain in strokes:
        for (a,b),(c,d) in zip(chain,chain[1:]):
            q=axes(f,.5*(c+a),.0193,(b+d)*.5,atan2(b-d,c-a))
            box(m.iron,q,'809eab',(0.,0.,0.),(hypot(d-b,c-a)+.004,.0043,.0078),.0011)
    box(m.iron,f,'293b41',(0.,.0197,.086),(.071,.003,.014),.001)
    for i in (-1.,1.):
        pin(m.iron,f(i*.028,.0204,.086),f(i*.028,.022,.086),.0045,'b09a72',8)


def inlet(m,x,z,yaw=0.):
    """Iron inspection lid with a pressed cherry blossom and tangential grips."""
    f=axes(m.f,x,0.,z,yaw)
    o=f(0.,0.,0.)
    turn(m.cast,o,Y,[(-.016,.233),(.005,.233),(.011,.226),(.011,.201),
                      (.009,.198),(-.007,.198)],'a8a799',48,cap=False)
    turn(m.iron,o,Y,[(-.013,.2),(.011,.2),(.015,.196),(.015,.178),
                    (.013,.176),(.008,.176)],'767871',48,cap=False)
    turn(m.iron,o,Y,[(-.014,.179),(.009,.179)],'313734',48,tex=.67)
    turn(m.iron,o,Y,[(.008,.171),(.013,.171),(.016,.168)],'565b59',48,tex=.67)
    for r in (.056,.152):
        turn(m.iron,o,Y,[(.015,r+.003),(.018,r+.002),(.019,r-.002),
                        (.015,r-.003)],'899087',40,cap=False)
    for side in (-1.,1.):
        tile(m.iron,f,-.029,.098*side-.013,.029,.098*side+.013,.0176,'858b86',.0018,.014)
        tile(m.iron,f,-.023,.098*side-.009,.023,.098*side+.009,.0184,'202827',.0015,.016)
    for n,r in ((13,.076),(17,.104),(21,.132)):
        for k in range(n):
            a=tau*(k+.32)/n
            if abs(cos(a))<.45 and r<.125:continue
            q=axes(f,r*cos(a),0.,r*sin(a),pi*.5-a+.24)
            box(m.iron,q,'81857f',(0.,.0168,0.),(.026,.0046,.0088),.0012)
    for i in range(5):
        q=axes(f,0.,0.,0.,i*tau/5.)
        ring=[(-.003,-.009),(-.013,-.031),(-.008,-.045),(0.,-.039),(.008,-.045),(.013,-.031),(.003,-.009)]
        for j,(u,v) in enumerate(ring):
            a,b=ring[(j+1)%len(ring)]
            m.iron.face((q(0.,.0201,-.027),q(u,.018,v),q(a,.018,b)),'9da096',Y)
            m.iron.face((q(u,.018,v),q(a,.018,b),q(a,.015,b),q(u,.015,v)),'737b75')
    pin(m.iron,f(0.,.015,0.),f(0.,.0205,0.),.0092,'a99870',12)
    for k in range(4):
        ang=pi*(.25+k*.5)
        u,v=.187*cos(ang),.187*sin(ang)
        pin(m.iron,f(u,.014,v),f(u,.017,v),.0058,'a7a69a',6)


def bedding(m,x,z,a,b,yaw,height,pale):
    """A smooth, half-buried cobble. The lower contact ring sits in the screenings."""
    rng=m.rng
    c=tint(rng.choice(('afa494','918f83','cdc6b5','9d9e96','b5aea4','837e72') if pale
                      else ('6d7572','777972','89877e','9b9994','737574','747c7c')),rng.uniform(.89,1.11))
    # Non-coplanar egg crown, outward rounded normals on the larger stones.
    count=7
    co,si=cos(yaw),sin(yaw)
    outline=[]
    for j in range(count):
        r=rng.uniform(.872,1.036)
        theta=(j+rng.uniform(-.117,.117))*tau/count
        xx,zz=a*cos(theta)*r,b*sin(theta)*r
        outline.append((co*xx-si*zz,si*xx+co*zz))
    def ring(scale,y,drift):
        return [m.f(x+u*scale+drift,y,z+v*scale) for u,v in outline]
    foot=ring(.93,-.003,0.)
    shoulder=ring(1.,.004,0.)
    crown=ring(.67,.77*height,a*.086)
    tip=m.f(x+a*.133,height,z-.04*b)
    for j in range(count):
        k=(j+1)%count
        for s,t,q in ((foot,shoulder,.708),(shoulder,crown,.936)):
            m.stone.face((s[j],t[j],t[k],s[k]),tint(c,q))
        m.stone.face((crown[j],tip,crown[k]),c,Y)
