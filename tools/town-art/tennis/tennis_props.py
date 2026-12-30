"""Measured benches, high chairs, two club rackets and felt practice balls."""
from math import pi,tau,sin,cos
from tennis_stock import (MID,BED,COURTS,BENCHES,Frame,X,Y,Z,axes,mul,pin,pipe,
                          turn,rail,box,screw,IVORY,CREAM,JADE,POLY,PINE,ZINC,NICKEL,
                          IRON,INK,RUBBER,GOLD)
from campus_seating import bench

RADIUS=.0342


def ball(m,f,x,y,z,n):
    """A gently flattened felt sphere with a curved, continuous recessed seam."""
    q=axes(f,x,y+RADIUS-.0005,z,n*2.399)
    c=('e6ee58','d5e249','d8ec55','e1eb54')[n%4]
    def normal(a,b):
        return cos(a)*cos(b),sin(b),sin(a)*cos(b)
    def point(a,b):
        u,v,w=normal(a,b)
        return q(RADIUS*u,max(-RADIUS+.0005,v*RADIUS),w*RADIUS)
    levels=13
    sides=22
    b=[(j/levels-.5)*(pi-.102) for j in range(levels+1)]
    for j in range(sides):
        a,r=j*tau/sides,(j+1)*tau/sides
        for i in range(levels):
            row=((a,b[i]),(r,b[i]),(r,b[i+1]),(a,b[i+1]))
            normals=[tuple(q.x[k]*u+q.y[k]*v+q.z[k]*w for k in range(3))
                     for u,v,w in [normal(*t) for t in row]]
            m.felt.face([point(*t) for t in row],c,normals[0],
                         [(u*.336,-v*.336) for u,v in row],normals,
                         [.295+.705*min(1.,1.+sin(v)) for _,v in row])
    for side,t in ((-1,b[0]),(1,b[-1])):
        m.felt.face([point(j*tau/sides,t) for j in range(sides)],c,mul(q.y,side))
    line=[point(tau*j/64,.736*cos(2*tau*j/64)) for j in range(64)]
    pipe(m.felt,line,.00126,'fff8da',6,True)


def basket(m,f):
    # Hook over the rear cross stay, entirely beneath the seat projection.
    for x in (-.126,.126):
        pipe(m.metal,[f(x,y,z) for y,z in ((1.119,.346),(1.149,.346),
                       (1.16,.357),(1.16,.389),(1.139,.401),(.975,.401))],.0051,ZINC,7)
    for y in (.968,1.009,1.057,1.103):
        pipe(m.paint,[f(x,y,z) for x,z in ((-.17,.408),(-.157,.391),
             (.157,.391),(.17,.408),(.17,.524),(.154,.54),(-.154,.54),(-.17,.524))],
             .005 if y>1.09 else .0036,JADE,7,True)
    for j in range(8):
        x=-.14+.04*j
        pipe(m.metal,[f(x,y,z) for y,z in ((1.107,.393),(.971,.393),
                     (.961,.401),(.961,.531),(.971,.538),(1.107,.538))],.0028,ZINC,6)
    for s in (-1,1):
        for z in (.431,.493):
            pin(m.paint,f(.169*s,.966,z),f(.169*s,1.104,z),.0036,PINE,7)
    for k,(x,z) in enumerate(((-.126,.439),(-.053,.443),(.024,.432),(.108,.448),
                               (.063,.505),(-.013,.505),(-.093,.504))):
        ball(m,f,x,.964,z,k)
    for k,x in enumerate((-.089,-.009,.066)):
        ball(m,f,x,1.017,.465,k+2)


def ladder(m,x,index):
    f=Frame((x-7.796,0.,MID))
    def support(y):
        h=(y-.054)/1.699
        return .428-.176*h,.518-.243*h
    for s in (-1,1):
        for t in (-1,1):
            u,v=support(.054)
            # Splayed legs carry the seat into four bolted rubber feet.
            rail(m.trim,f,RUBBER,(s*u,.033,t*v),(.105,.028,.098),.006)
            rail(m.metal,f,ZINC,(s*u,.049,t*v),(.094,.01,.093),.004)
            for a,b in ((.024,.026),(-.024,-.026)):
                pin(m.metal,f(s*u+a,.054,t*v+b),f(s*u+a,.061,t*v+b),.008,IRON,6,smooth=False)
            pin(m.paint,f(s*u,.051,t*v),f(.252*s,1.756,.275*t),.026,IVORY,14)
            for y,h,col in ((.054,.096,JADE),(.152,.017,PINE),(1.573,.042,JADE)):
                a,b=support(y);c,d=support(y+h)
                pin(m.paint,f(s*a,y,t*b),f(s*c,y+h,t*d),.031,col,14)
        # V braces lock the climb frame to the rear, with a clevis bolt at
        # the apex. Keep the front open for the six aluminium steps.
        y=1.397
        u,v=support(y)
        x0,z0=support(.404)
        pin(m.paint,f(s*x0,.404,.0),f(s*u,y,v),.014,CREAM,11)
        pin(m.paint,f(s*x0,.404,.0),f(s*u,y,-v),.014,CREAM,11)
        pin(m.paint,f(s*x0,.404,-z0),f(s*x0,.404,z0),.017,CREAM,12)
        turn(m.metal,f(s*x0,.404,0.),mul(f.x,s),[(.01,.023),(.017,.023),(.021,.014)],ZINC,12)
        pin(m.metal,f(s*x0,.404,.0),f(s*x0,.404,.001),.004,IRON,6)
    for k in range(6):
        y=.227+k*.261
        u,v=support(y)
        rail(m.metal,f,'b8c5be',(0.,y,-v),(2.*u-.004,.044,.077),.006)
        rail(m.trim,f,IRON,(0.,y+.023,-v),(2.*u-.072,.004,.063),.001)
        for offset in (-.02,0.,.02):
            rail(m.trim,f,'77837f',(0.,y+.026,-v+offset),(2.*u-.079,.004,.006),.001)
        for s in (-1,1):
            rail(m.paint,f,JADE,(s*(u-.021),y,-v),(.057,.053,.069),.004)
            pin(m.metal,f(s*u,y,-v),f(s*u,y,-v-.041),.0101,'c3c9c2',6,smooth=False)
    for y in (.404,1.135,1.609):
        u,v=support(y)
        pin(m.paint,f(-u,y,v),f(u,y,v),.016,CREAM,12)
    # Crew footboard and curved powder coated back/arms.
    for s in (-1,1):
        x0,z0=support(1.2)
        pin(m.metal,f(x0,1.2,s*.29),f(.46,1.356,s*.253),.013,ZINC,9)
        pin(m.paint,f(.268,1.639,s*.284),f(.46,1.355,s*.253),.017,CREAM,10)
    rail(m.metal,f,ZINC,(.377,1.357,0.),(.199,.031,.573),.005)
    for i in range(5):
        rail(m.trim,f,IRON,(.312+i*.033,1.378,0.),(.028,.013,.554),.004)
    rail(m.paint,f,GOLD,(.475,1.359,0.),(.009,.028,.565),.003)
    rail(m.paint,f,CREAM,(0.,1.723,0.),(.579,.061,.609),.009)
    rail(m.paint,f,PINE,(0.,1.758,0.),(.559,.033,.59),.008)
    # Moulded seat and back. These sections meet both tubular arm rails.
    rail(m.paint,f,POLY,(.002,1.797,.0),(.512,.066,.56),.021)
    rail(m.paint,f,JADE,(-.241,1.946,0.),(.052,.426,.549),.013)
    for j in range(5):
        rail(m.paint,f,'41897e',(-.216,1.945+(j-2)*.081,.0),(.02,.068,.495),.009)
    for s in (-1,1):
        path=[(-.236,1.748),(-.253,2.008),(-.241,2.036),(-.217,2.048),
              (.199,2.048),(.224,2.041),(.24,2.018),(.247,1.734)]
        pipe(m.paint,[f(a,b,.289*s) for a,b in path],.017,IVORY,12)
        rail(m.paint,f,POLY,(.027,2.064,s*.289),(.315,.033,.061),.009)
        for u in (-.23,.235):
            pin(m.metal,f(u,1.784,.255*s),f(u,1.784,.309*s),.012,ZINC,8)
    if index==1:basket(m,f)
    # Two spring-bound blank scoreboard cards. A match is not in progress.
    rail(m.paint,f,JADE,(0.,1.626,-.304),(.417,.128,.032),.006)
    for s in (-1,1):
        u=.091*s
        rail(m.trim,f,INK,(u,1.621,-.328),(.169,.105,.015),.004)
        rail(m.paint,f,IVORY,(u,1.622,-.338),(.166,.101,.009),.003)
        rail(m.paint,f,'c46c42' if s<0 else JADE,(u,1.628,-.344),(.068,.009,.003),.001)
        for x in (u-.049,u+.049):
            pipe(m.metal,[f(x,1.667+.026*sin(a),-.316+.035*cos(a))
                        for a in [j*pi/12 for j in range(13)]],.0028,NICKEL,7)
        pin(m.metal,f(s*.184,1.642,-.302),f(s*.226,1.71,-.289),.009,ZINC,10)


def racket(m,f,x,y,z,index):
    """Open throat, rim tape and frame resting on the timber. The string bed
    uses the same filtered cord as the rally net at a much tighter pitch."""
    g=axes(f,x,y,z,.092 if index else -.075)
    shell='bd684f' if index else '346d8d'
    def point(a,r=1.,h=0.):
        u=.17*r*cos(a)
        return g(u,.439+.011*u+h,.128*r*sin(a)*(1.-.046*cos(a)))
    angles=[j*tau/56 for j in range(56)]
    pipe(m.paint,[point(a) for a in angles],.0107,shell,10,True)
    pipe(m.trim,[point(a,1.059) for a in angles],.0039,INK,6,True)
    pipe(m.paint,[point(a,.974,.008) for a in angles],.0032,IVORY,6,True)
    m.net.face([point(a,.971) for a in angles],'c4d3c6',Y,
               [(.17*.971*cos(a)/.108,.128*.971*sin(a)/.108) for a in angles])
    for s in (-1,1):
        pipe(m.paint,[g(u,.439+.011*u,s*v) for u,v in
               ((.118,.089),(.212,.046),(.282,.012),(.343,.006))],.0094,shell,9)
        # Keep the paint stripe on the shaft's true axis and taper it at
        # each end. The previous approximate direction clipped the stripe.
        def stop(t):
            x=.212+.07*t
            return g(x,.439+.011*x,(.046-.034*t)*s)
        pin(m.paint,stop(.084),stop(.663),.0106,'f5efe0',12)
        pin(m.paint,stop(.668),stop(.747),.0104,'e1b368',12)
    turn(m.trim,g(.295,.445,0.),g.x,[(0.,.013),(.038,.014),(.187,.014),
         (.194,.018),(.204,.018)],RUBBER,10,smooth=False)
    turn(m.cloth,g(.315,.444,0.),g.x,[(0.,.017),(.155,.017)],CREAM,9,smooth=False)
    pipe(m.cloth,[g(.318+j*.15/144.,.444+.0172*sin(j*tau/12),.0172*cos(j*tau/12))
                  for j in range(145)],.00082,'b2b7a9',5)
    pin(m.paint,g(.304,.4435,0.),g(.315,.4435,0.),.0178,JADE,10)
    # Butt cap and hoop settle separately onto two different slats.
    pin(m.paint,g(.498,.445,0.),g(.502,.445,0.),.0147,shell,10)


def flask(m,f,x,z,tint):
    g=axes(f,x,.427,z)
    turn(m.trim,g.origin,g.y,[(0.,.038),(.006,.041),(.028,.041)],INK,20)
    turn(m.paint,g.origin,g.y,[(.018,.041),(.025,.044),(.176,.044),
         (.192,.042),(.202,.034),(.229,.032)],tint,24)
    turn(m.metal,g.origin,g.y,[(.198,.037),(.205,.037),(.209,.035)],NICKEL,24)
    turn(m.trim,g.origin,g.y,[(.21,.034),(.232,.034),(.24,.03),(.244,.018)],INK,20)
    turn(m.paint,g.origin,g.y,[(.24,.016),(.258,.016),(.263,.013)],IVORY,16)
    for y in (.053,.064):
        turn(m.paint,g.origin,g.y,[(y,.0444),(y+.004,.0444)],CREAM,24)
    pipe(m.trim,[g(.0,y,z) for y,z in ((.222,-.028),(.234,-.057),(.252,-.068),
         (.277,-.071),(.284,-.055),(.265,-.031),(.234,-.012))],.0046,INK,7)


def seating(m):
    for index,(name,x,y,z,yaw) in enumerate(BENCHES):
        # The cast feet are recessed. Re-centre the 648 mm nominal depth
        # including its rear maker's plate, clear of the aisle on both sides.
        q=Frame((x,BED,z),yaw)
        f=axes(q,0.,0.,.05)
        begin=len(m.wood.v)
        bench(m,[name,*f.origin,yaw],m.rng)
        # Each sawn board has its own registration along and across the
        # grain. Do not line the same knot up across four separate boards.
        stride,rem=divmod(len(m.wood.v)-begin,9)
        assert not rem and stride>0
        for i in range(9):
            a=begin+i*stride
            u=(i*.4219+index*.745)%1.
            v=(i*.771+index*.362)%1.
            for j in range(a,a+stride):
                p=m.wood.v[j]
                m.wood.v[j]=(*p[:6],p[6]+u,p[7]+v,*p[8:])
        back=axes(f,0.,.675,-.241,pitch=-.157)
        for s in (-1,1):
            for j in (0,1,2,3):
                u,v=s*.69,(j-1.5)*.109
                turn(m.metal,back(u,v,-.042),mul(back.z,-1),
                     [(0.,.009),(.028,.009),(.029,.014),(.033,.014),(.034,.011)],IRON,12)
                pin(m.brass,back(u,v,-.075),back(u,v,-.08),.009,'ad8753',6,smooth=False)
        if index in (0,3):
            racket(m,f,-.755,0.,-.014,index)
            flask(m,f,.793,-.031,'326c77' if index else 'bd6f4a')
        if index==1:flask(m,f,-.813,-.035,'759879')
    for index,x in enumerate(COURTS):
        ladder(m,x,index)
        f=Frame((x,0.,MID))
        for j,(u,v) in enumerate(m.balls):ball(m,f,u,BED,v,j+6*index)
