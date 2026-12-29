"""Lightweight double bay, tool screen and metering at the blue kei car."""
from math import atan2, cos, hypot, sin, tau

from court_stock import ASH, GASKET, INK, RIM, SILVER, SLATE, WALNUT, axes, screen, stick
from mesh import Frame, Y, box, pin, pipe, tint, turn

# Aligned to the garage approach. The blue car itself has 0.020 radians of steering.
APPROACH=Frame((-189.93318,0.,-160.57004),-.258)
LEFT,RIGHT=-4.112,1.343
REAR,FRONT=-1.928,1.978
POSTS=(-3.881,1.139)
BEAMS=(-1.343,1.382)


def rise(z):
    t=(z-REAR)/(FRONT-REAR)
    return 2.515+.185*t+.384*t*(1.-t)


def glazing(m,f):
    """One light, smoke-coloured skin held between curved aluminium glazing bars."""
    width=RIGHT-LEFT
    spans=8
    stations=[REAR+(FRONT-REAR)*k/12 for k in range(13)]
    for j,(a,b) in enumerate(zip(stations,stations[1:])):
        ya,yb=rise(a),rise(b)
        length=hypot(b-a,yb-ya)
        q=axes(f,0.,(ya+yb)*.5,(a+b)*.5,pitch=atan2(ya-yb,b-a))
        for i in range(spans):
            x0=LEFT+width*i/spans
            x1=LEFT+width*(i+1)/spans
            tinting=.942 if i in (0,7) else .983 if i%2==0 else 1.014
            # Shared endpoints prevent layer stacking at the rain seals.
            m.cover.face([f(x0,ya,a),f(x0,yb,b),f(x1,yb,b),f(x1,ya,a)],
                         tint('96bfcb',tinting),Y,shades=(.93,.952,.989,.963))
        for i in range(spans+1):
            x=LEFT+width*i/spans
            outer=i in (0,spans)
            section=.062 if outer else (.046 if i==spans//2 else .029)
            # Recessed gaskets, raised flange and deeper perimeter extrusion.
            box(m.steel,q,INK,(x,-.041,0.),(section,.091 if outer else .071,length+.001))
            box(m.paint,q,'63787d',(x,.007,0.),(section+.012,.017,length+.0007))
            if outer:
                out=-1. if i==0 else 1.
                box(m.steel,q,RIM,(x+out*.033,-.052,0.),(.012,.029,length+.0003))
        if j%3==0:
            c=stations[j+3]
            low=min(rise(a),rise(c))-.09
            high=max(rise(v) for v in stations[j:j+4])+.016
            m.wall(f,(LEFT+RIGHT)*.5,(a+c)*.5,width+.078,c-a,low,high)
    # Narrow lateral battens, front capping and a folded eaves gutter.
    x=(LEFT+RIGHT)/2
    for z in stations[2:-1:2]:
        box(m.steel,f,'586d71',(x,rise(z)-.046,z),(width,.051,.026),.004)
    for z in (FRONT,REAR):
        y=rise(z)
        back=z==REAR
        box(m.steel,f,INK,(x,y-.042,z),(width+.081,.129,.071),.005)
        box(m.paint,f,'697c7e',(x,y+.012,z),(width+.097,.024,.087),.003)
        box(m.steel,f,'516569',(x,y-.078,z+(-.037 if back else .037)),
            (width+.07,.018,.018),.003)
        for u in (LEFT+.061,RIGHT-.061):
            pin(m.paint,f(u,y-.037,z-.04),f(u,y-.037,z+.04),.009,SILVER,8)
        m.wall(f,x,z,width+.094,.089,y-.11,y+.024)
    box(m.steel,f,'455b60',(x,2.414,REAR-.076),(width+.042,.021,.112),.003)
    box(m.steel,f,'5c7175',(x,2.456,REAR-.131),(width+.042,.094,.019),.003)
    m.wall(f,x,REAR-.085,width+.043,.11,2.401,2.504)
    # A single circular section drop runs behind the far left shoe.
    u=POSTS[0]-.094
    z=BEAMS[0]
    pipe(m.paint,[f(u,h,v) for h,v in ((2.416,REAR-.084),(2.339,REAR-.084),
         (2.30,REAR-.04),(2.203,z-.063),(2.155,z),( .169,z),(.086,z-.113),(.03,z-.113))],
         .029,'728080',12)
    for h in (.331,1.39,2.085):
        turn(m.steel,f(u,h,z),Y,[(0,.034),(.034,.034)],INK,10)
        box(m.steel,f,INK,(u+.039,h+.017,z),(.043,.024,.021))
    m.wall(f,u,z,.073,.087,0.,2.227)


def structure(m,f):
    for z in BEAMS:
        y=rise(z)
        w=RIGHT-LEFT-.068
        c=(LEFT+RIGHT)*.5
        box(m.steel,f,INK,(c,y-.142,z),(w,.136,.132),.006)
        for k in (-1.,1.):
            box(m.paint,f,'576c70',(c,y-.142+k*.063,z),(w+.032,.019,.162),.0025)
            box(m.steel,f,'485b60',(c+k*(w-.002)*.5,y-.142,z),(.023,.138,.156),.004)
        m.wall(f,c,z,w+.032,.162,y-.215,y-.069)
        for u in POSTS:
            left=u<0.
            s=1. if left else -1.
            p=axes(f,u,0.,z)
            box(m.trim,p,'84847c',(0.,.017,0.),(.263,.073,.256),.009)
            box(m.steel,p,'53676c',(0.,.066,0.),(.194,.029,.189),.004)
            box(m.steel,p,INK,(0.,(y-.142)*.5,0.),(.119,y-.276,.127),.004)
            box(m.paint,p,RIM,(0.,.159,0.),(.139,.173,.143),.005)
            for a in (-1.,1.):
                box(m.paint,p,'63767a',(a*.043,(y-.067)*.5,.064),
                    (.009,y-.395,.008),.0015)
                for b in (-1.,1.):
                    turn(m.steel,p(a*.078,.081,b*.075),Y,[(0,.011),(.012,.011)],SILVER,6,smooth=False)
            box(m.steel,p,'536668',(0.,y-.236,0.),(.14,.068,.144),.004)
            stick(m.steel,p(s*.043,y-.495,0.),p(s*.39,y-.208,0.),.056,.091,RIM,.004)
            for x,h in ((s*.024,y-.37),(s*.379,y-.149)):
                pin(m.paint,p(x,h,-.074),p(x,h,.074),.014,SILVER,6)
            m.wall(p,0.,0.,.143,.15,0.,y-.21)
            m.wall(p,0.,0.,.26,.255,0.,.076)
            m.wall(p,s*.226,0.,.382,.093,y-.515,y-.20)
    # One short courtesy light at the back, above the storage box.
    y=rise(BEAMS[0])-.215
    box(m.paint,f,'798680',(-2.891,y-.011,BEAMS[0]),(.739,.033,.097),.005)
    box(m.opal,f,'fff0d2',(-2.891,y-.035,BEAMS[0]),(.68,.024,.066),.007)


def apron(m,f):
    """New slabs sit 8 to 12 mm above the old driveway strips and below the sill."""
    m.pad(f,-4.284,-1.921,1.483,2.394,.0142,'8e9085')
    bounds=(-4.231,-2.806,-1.425,.0,1.447)
    for j,(a,b) in enumerate(zip(bounds,bounds[1:])):
        for k,(c,d) in enumerate(((-1.902,.184),(.198,2.312))):
            m.tile(f,a+.007,c,b-.007,d,.0224,('c6c4b9','ceccc2','ceccc5','c8c7bf')[(j+k)%4])
    # Intercept runoff before the public lane. Break up the slot into cleanout lengths.
    for i in range(6):
        x=-4.245+(i+.5)*5.706/6
        box(m.steel,f,'606663',(x,.013,2.353),(.946,.013,.071),.002)
        box(m.trim,f,GASKET,(x,.0211,2.353),(.912,.005,.021))
        for s in (-1,1):
            pin(m.steel,f(x+s*.411,.022,2.349),f(x+s*.411,.022,2.36),.003,'8e9086',6)
    # Flush cleanout below the pipe. No new barrier across either car bay.
    u,z=POSTS[0]-.094,BEAMS[0]-.113
    turn(m.steel,f(u,.022,z),Y,[(0,.096),(.003,.093),(.004,.084)],RIM,18)
    for i in range(-3,4):
        box(m.trim,f,GASKET,(u,.0263,z+.019*i),(.118-.012*abs(i),.002,.009))


def store(m,f):
    """Low ventilated outdoor storage, on its own plinth behind the left-hand bay."""
    p=axes(f,-3.271,0.,-2.287)
    m.pad(p,-.786,-.473,.786,.36,.008)
    m.tile(p,-.75,-.424,.75,.332,.045,'b1b3a9')
    for u in (-.559,.559):
        for v in (-.265,.183):
            box(m.steel,p,RIM,(u,.087,v),(.097,.083,.094),.005)
    box(m.trim,p,INK,(0.,.434,-.052),(1.326,.633,.608),.013)
    for u in (-.658,.658):
        box(m.paint,p,'8c9892',(u,.438,-.053),(.032,.639,.626),.004)
        for z in (-.351,.239):
            box(m.steel,p,RIM,(u,.445,z),(.058,.665,.046),.005)
    for i in range(9):
        box(m.paint,p,'93a39e',(0.,.158+i*.068,.258),(1.292,.051,.031),.004)
    for u in (-.319,.319):
        top=axes(p,u,.775,-.056,pitch=.054)
        box(m.steel,top,'6b7b7b',(0.,0.,0.),(.627,.043,.694),.007)
        box(m.paint,top,'afbab0',(0.,.019,0.),(.61,.018,.666),.004)
        pipe(m.steel,[top(x,.0,z) for x,z in ((-.09,.34),(-.09,.382),(.09,.382),(.09,.34))],
             .009,INK)
    m.wall(p,0.,-.053,1.37,.709,0.,.824)


def meter(m,f):
    """Service column with a round glass-faced meter, shield and cable riser."""
    p=axes(f,-5.54,0.,.926)
    h=1.228
    m.brick(p,-.269,.269,-.191,.187,-.038,h,'cbbea4',.013,h)
    box(m.steel,p,INK,(0.,h+.021,0.),(.595,.059,.427),.009)
    m.wall(p,0.,0.,.595,.427,0.,h+.051)
    box(m.paint,p,'a8b4ae',(0.,.743,.24),(.359,.424,.146),.015)
    box(m.paint,p,'737f7a',(0.,.878,.325),(.236,.197,.044),.007)
    turn(m.steel,p(0.,.884,.341),p.z,[(0,.08),(.022,.081),(.032,.066)],INK,20)
    pin(m.paint,p(0.,.884,.373),p(0.,.884,.377),.065,'e3e0ca',18)
    for j in range(10):
        t=tau*(.4+j*.077)
        pin(m.trim,p(.052*cos(t),.884+.052*sin(t),.378),
            p(.041*cos(t),.884+.041*sin(t),.378),.002,GASKET,4)
    pin(m.paint,p(0.,.884,.38),p(.031,.907,.38),.003,'b74a36',6)
    box(m.paint,p,'74837e',(0.,.995,.263),(.394,.024,.224),.004)
    for j in range(3):
        box(m.steel,p,'738479',(0.,.576+.026*j,.315),(.248,.011,.019),.002)
    pipe(m.paint,[p(x,y,.256) for x,y in ((-.083,.547),(-.083,.399),(.066,.322),(.066,.007))],
         .019,'555e60')
    m.wall(p,0.,.276,.4,.206,0.,1.02)


def build(m):
    f=APPROACH
    apron(m,f)
    structure(m,f)
    glazing(m,f)
    store(m,f)
    meter(m,f)
    # Keep the near part low so the car and rear house can be seen along the lane.
    screen(m,f(-5.54,0.,-1.35)[::2],f(-5.54,0.,.738)[::2],2,0.,stones=ASH)
    screen(m,(-194.36,-165.6),f(-5.54,0.,-1.35)[::2],2,1.232,'horizontal',WALNUT)
    screen(m,(-194.60,-170.35),(-194.48,-167.933),2,.954,'horizontal',WALNUT,SLATE)
