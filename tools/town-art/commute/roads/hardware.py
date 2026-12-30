"""Receivers, tapered door stampings, captive screws and utility gauges."""
from math import cos, pi, sin, tau

from mesh import Y, add, box, mul, pin, pipe, turn, unit
from court_stock import GASKET, INK, RIM, axes


def fix(m,p,n,r=.006):
    """A short washer, a dull hex head and its recessed drive."""
    turn(m.steel,p,n,[(-.13*r,r),(.155*r,r),(.24*r,.85*r)],'798382',10)
    turn(m.steel,p,n,[(.19*r,.718*r),(.49*r,.718*r),(.57*r,.57*r)],'bac0b5',6,True,False)
    pin(m.trim,add(p,mul(n,r*.559)),add(p,mul(n,r*.592)),r*.241,'3e4744',6,smooth=False)


def print_plate(m,f,index,x,y,z,w,h):
    """Rectangular lacquered plate on the +z side of a fixture."""
    box(m.steel,f,'5b6764',(x,y,z-.0015),(w+.004,.004+h,.003),.0007)
    u=(index%2)*.5
    v=(index//2)*.5
    q=[(-1,1),(1,1),(1,-1),(-1,-1)]
    m.labels.face([f(x+i*w*.5,y+j*h*.5,z+.00043) for i,j in q],'ffffff',f.z,
                  [(u+.25+i*.245,v+.25-j*.245) for i,j in q])


def dial(m,p):
    """A dark annular bezel, gasket, painted scale and a convex clear front."""
    y=.884
    c=p(0.,y,.313)
    turn(m.steel,c,p.z,[(.005,.095),(.020,.098),(.023,.088),(.05,.082),
                        (.056,.078),(.056,.071),(.049,.068)],INK,40,False)
    turn(m.paint,c,p.z,[(.049,.077),(.052,.075),(.053,.071)],RIM,40,False)
    turn(m.trim,c,p.z,[(.016,.073),(.042,.073),(.044,.070)],GASKET,40)
    # Consistent image orientation, also in reflected views.
    for i in range(40):
        def point(j):
            a=tau*j/40.
            return p(.069*cos(a),y+.069*sin(a),.3575),(.25+.249*cos(a),.25-.249*sin(a))
        q,uv=point(i)
        r,st=point(i+1)
        m.labels.face([p(0.,y,.3575),q,r],'ffffff',p.z,[(.25,.25),uv,st])
    pin(m.steel,p(0.,y,.358),p(0.,y,.366),.006,'967951',16)
    pin(m.paint,p(-.010,y-.008,.361),p(.041,y+.032,.361),.0026,'ad452f',8,end=.0013)
    for x in (-.091,.091):fix(m,p(x,y,.346),p.z,.006)
    for k in range(4):
        for i in range(32):
            def sample(j,l):
                t=tau*j/32
                a=.070*l/4
                q=add(mul(p.x,cos(t)),mul(Y,sin(t)))
                return add(p(0.,y,.377-.0069*(l/4)**2),mul(q,a)),unit(add(p.z,mul(q,.049*l)))
            keys=[(i,k),(i,k+1),(i+1,k+1)]+([(i+1,k)] if k else [])
            coords,normals=zip(*(sample(j,l) for j,l in keys))
            m.lens.face(coords,'c2d8db',p.z,normals=normals)


def stamping(m,f,x,y,z,h,w,color):
    """A single swept pressed-steel rib with drawn ends, no exposed open box."""
    # A continuous trapezoidal transition replaces the square sticks.
    rings=[]
    for dy,width,depth in ((-.5,.52,.0002),(-.495,.846,.0039),(-.482,1.,.010),
                           (.482,1.,.010),(.495,.846,.0039),(.5,.52,.0002)):
        def point(scale,lift):
            return f(x+scale*w*width,y+h*dy,z+lift*depth)
        rings.append([point(u,v) for u,v in ((-.5,0.),(-.312,.782),(-.196,1.),
                                             (.196,1.),(.312,.782),(.5,0.))])
    for j,(a,b) in enumerate(zip(rings,rings[1:])):
        for i in range(5):
            m.paint.face([a[i],a[i+1],b[i+1],b[i]],color,f.z,
                         shades=((.837,.96,1.,1.) if j==0 else
                                 (.963,.962,.921,.918) if j==4 else
                                 (1.,1.,1.,1.)))


def louvre(m,f,x,z):
    """Folded vent vanes project over a recessed dark insect screen."""
    y=1.646
    box(m.trim,f,'2e3d39',(x,y,z+.004),(.756,.117,.011),.004)
    for v in (-1,1):
        box(m.paint,f,'8d998e',(x+.379*v,y,z+.008),(.012,.134,.019),.0018)
        box(m.paint,f,'9ca99d',(x,y+.062*v,z+.009),(.768,.011,.019),.002)
        fix(m,f(x+.379*v,y-.041,z+.018),f.z,.0043)
    for j in range(9):
        box(m.steel,f,INK,(x+(j-4)*.081,y,z+.01),(.004,.116,.004))
    for j in range(4):
        h=y+(j-1.5)*.028
        g=axes(f,x,h,z+.018,pitch=.497)
        box(m.paint,g,'b4bdaf',(0.,0.,0.),(.744,.0086,.025),.00165)
        box(m.paint,g,'9caa9e',(0.,-.003,.012),(.743,.008,.003),.0009)


def pull(m,f,x,z,lock):
    """Pocket pull with a brushed lip, two captive screws and a warded barrel."""
    box(m.trim,f,GASKET,(x,.992,z+.004),(.079,.263,.012),.0048)
    box(m.steel,f,'78817c',(x,.992,z+.012),(.069,.253,.009),.0036)
    box(m.trim,f,'263232',(x,1.014,z+.018),(.051,.164,.006),.002)
    for y in (.873,1.109):
        fix(m,f(x,y,z+.016),f.z,.0042)
    for y in (.942,1.086):
        box(m.steel,f,'a3aba0',(x,y,z+.025),(.035,.018,.022),.003)
    pipe(m.steel,[f(x,y,z+v) for y,v in ((.942,.026),(.942,.032),
         (.950,.038),(1.079,.038),(1.086,.033),(1.086,.026))],.0081,'bec6bb',12)
    if lock:
        c=f(x,.905,z+.015)
        turn(m.steel,c,f.z,[(0.,.019),(.006,.019),(.009,.015),
                           (.01,.013)],'c9b994',20)
        box(m.trim,f,GASKET,(x,.905,z+.0257),(.0037,.016,.0021))
        pin(m.trim,f(x,.909,z+.024),f(x,.909,z+.0269),.0036,'283632',10)
    else:
        box(m.paint,f,'a5b0a7',(x,.907,z+.018),(.041,.024,.0064),.0018)


def sliding(m,p,side):
    """Pressed leaves, overlapping stiles and outer bottom guide."""
    u=side*.543
    v=.490 if side==1. else .449
    front=v+.0145
    color='c7cbbd' if side==1. else 'c0c5b8'
    box(m.paint,p,color,(u,1.009,v),(1.111,1.488,.029),.0049)
    for k in range(7):
        stamping(m,p,u+(k-3)*.148,.934,front-.0013,1.193,.041,color)
    for k in (-1.,1.):
        x=u+k*.541
        box(m.paint,p,'8c978d',(x,1.011,front+.004),(.023,1.502,.023),.004)
        box(m.trim,p,'53615a',(x-.012*k,1.009,front+.007),(.004,1.474,.004))
        for h in (.313,1.712):
            fix(m,p(x,h,front+.0155),p.z,.0046)
    for y in (.288,1.553):
        box(m.paint,p,'b5bdb2',(u,y,front+.004), (1.051,.014,.012),.002)
    louvre(m,p,u,front)
    pull(m,p,side*.112,front,side==1.)
    if side>0:
        print_plate(m,p,1,u+.457,1.68,front+.0031,.104,.057)
    else:
        print_plate(m,p,2,u+.375,1.223,front+.0031,.052,.077)


def header(m,p):
    """Folded head flashing and roller guides above a double track."""
    for y in (.241,1.768):
        for z in (.438,.479,.524):
            box(m.steel,p,'849288',(0.,y,z),(2.207,.031,.012),.002)
    for x in (-1.031,-.245,.227,1.033):
        box(m.steel,p,'757d72',(x,.226,.529),(.074,.039,.011),.003)
        fix(m,p(x,.227,.534),p.z,.0065)
    for h,depth,width,c in ((1.771,.539,.018,'65716d'),(1.797,.543,.009,'72827a'),
                            (1.826,.541,.029,'71807c')):
        box(m.steel,p,c,(0.,h,depth),(2.329,width,.018),.002)
    for x in (-1.094,-.692,0.,.692,1.094):
        fix(m,p(x,1.827,.55),p.z,.0054)



def hinge(m,p,y):
    """An open service gate bears on the return of the masonry pier."""
    for j in (-1,0,1):
        a=y+j*.042
        turn(m.steel,p(.022,a-.019,.022),Y,[(0.,.0195),(.003,.021),
             (.034,.021),(.038,.018)],'89968e' if j else '606f69',18)
    turn(m.steel,p(.022,y-.069,.022),Y,[(0,.009),(.136,.009),(.141,.012),
                                      (.144,.011)],'b39a6c',14)
    box(m.steel,p,'646f69',(.089,y,.035),(.103,.062,.009),.002)
    for u in (.063,.118):fix(m,p(u,y,.0395),p.z,.0062)


def call_panel(m,f):
    """Brass leaf relief over a slotted voice grille and ivory bell button."""
    p=axes(f,0.,.926,-.132,pi)
    box(m.trim,p,'373b35',(0.,0.,.002),(.148,.263,.008),.003)
    box(m.steel,p,'605e4e',(0.,0.,.007),(.143,.257,.009),.0036)
    box(m.steel,p,'474a42',(0.,.036,.0115),(.122,.164,.005),.0019)
    for i in (-1,1):
        fix(m,p(.059*i,-.115,.0115),p.z,.0039)
        fix(m,p(.059*i,.115,.0115),p.z,.0039)
    for i in range(4):
        box(m.trim,p,'2f3835',(0.,-.027+.011*i,.0146),(.077,.005,.002),.0006)
    for i in range(5):
        def vertex(t):
            a=i*tau/5
            r=.026+.016*cos(t)
            w=.0094*sin(t)
            return p(r*sin(a)+w*cos(a),.06+r*cos(a)-w*sin(a),.0162)
        m.steel.face([vertex(j*tau/10) for j in range(10)],'c5ab71',p.z)
    pin(m.steel,p(0.,.060,.014),p(0.,.060,.017),.0066,'b6a16c',10)
    turn(m.steel,p(0.,-.081,.011),p.z,[(0.,.027),(.003,.027),
             (.005,.024),(.006,.021)],'a9926d',20)
    pin(m.paint,p(0.,-.081,.016),p(0.,-.081,.019),.018,'dcd5ba',20)



def coping(m,p):
    """Pressed front fascia, end joints, downturned lip and covered rear seam."""
    box(m.paint,p,'748379',(0.,1.854,.495),(2.251,.072,.056),.004)
    box(m.trim,p,GASKET,(0.,1.872,.52),(2.295,.018,.027),.002)
    r=axes(p,0.,1.899,.033,pitch=-.079)
    for side in (-1.,1.):
        n=mul(r.z,side)
        box(m.paint,r,'63766e',(0.,.013,.708*side),(2.514,.024,.01),.0017)
        box(m.steel,r,'7a8a82',(0.,-.052,.708*side),(2.514,.009,.011),.0013)
        for j in range(-3,4):
            fix(m,r(j*.393,-.021,.7104*side),n,.0067)
        for k in (-1.,1.):
            box(m.paint,r,'6e7f79',(k*1.224,-.012,.710*side),(.057,.109,.009),.002)
            fix(m,r(k*1.224,-.009,.714*side),n,.0061)
            box(m.trim,r,GASKET,(k*1.188,-.017,.7104*side),(.006,.095,.0045))
        for j in range(-2,3):
            fix(m,r(side*1.268,-.008,.26*j),mul(r.x,side),.0063)
    for side in (-1.,1.):
        # Seal the exposed gap between the shed jamb and its foundation.
        x=side*1.127
        box(m.paint,p,'76817b',(x,.348,.532),(.061,.152,.015),.003)
        fix(m,p(x,.32,.539),p.z,.007)
        fix(m,p(x,.391,.539),p.z,.007)
        for v in (-.438,.443):
            box(m.steel,p,'65726c',(x,.176,v),(.061,.106,.077),.003)
            box(m.steel,p,'899286',(x,.112,v),(.073,.014,.101),.002)
            fix(m,p(x,.158,v+.038),p.z,.0058)


def airbrick(m,f,x,y,w,h,c):
    """One hollow cast breeze block, with rolled lips and a flower-shaped vent."""
    # The eight outer facets terminate at exact corners of the wall. Interior
    # rings form a throat, not a flat pattern over a solid wall.
    n=32
    def loop(z,inside,offset):
        pts=[]
        for i in range(n):
            t=i*tau/n
            a,b=cos(t),sin(t)
            if inside:
                r=.869+.131*cos(4*t)
                dx=a*r*(w*.397+offset)
                dy=b*r*(h*.365+offset)
            else:
                scale=max(abs(a),abs(b))
                dx=a/scale*(w*.5-offset)
                dy=b/scale*(h*.5-offset)
            pts.append(f(x+dx,y+dy,z))
        return pts
    sections=((-0.054,False,0.),(-.059,False,.005),
              (-.059,True,.006),(-.052,True,0.),(.052,True,0.),
              (.059,True,.006),(.059,False,.005),(.054,False,0.))
    rings=[loop(*q) for q in sections]
    for i in range(n):
        j=(i+1)%n
        t=(i+.5)*tau/n
        radial=add(mul(f.x,cos(t)),mul(Y,sin(t)))
        for k,(l,q) in enumerate(zip(rings,rings[1:]+rings[:1])):
            direction=mul(f.z,-1) if k<3 else mul(f.z,1) if 4<=k<=6 else mul(
                radial,-1 if k==3 else 1)
            shades=(.89,.955,.971,.651,.678,.947,.995,.918)
            a=shades[k]
            b=shades[(k+1)%len(shades)]
            m.masonry.face([l[i],l[j],q[j],q[i]],c,direction,shades=(a,a,b,b))


def stop(m,p,w):
    """Strike, release catch and retaining latch on the folded service gate."""
    box(m.steel,p,'61716d',(w-.076,.747,-.056),(.075,.19,.017),.003)
    for y in (.67,.815):
        box(m.paint,p,'4a5c5a',(w-.076,y,-.068),(.048,.047,.014),.004)
        for dx in (-.016,.016):
            fix(m,p(w-.076+dx,y,-.075),mul(p.z,-1.),.0046)
    box(m.steel,p,'727c74',(w-.045,.745,.029),(.096,.049,.009),.002)
    pin(m.steel,p(w-.064,.746,.033),p(w-.013,.746,.033),.008,'b5aa86',9)
    for x in (.033,w-.033):
        for y in (.246,.955):fix(m,p(x,y,-.055),mul(p.z,-1.),.0066)
