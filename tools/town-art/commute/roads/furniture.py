"""Lamp standards, service poles and the live street mirror housing."""
from math import atan2, cos, pi, sin, tau

from mesh import Frame, Y, add, box, mul, pin, pipe, sub, turn, unit

GREEN='2e504c'
JADE='416661'
BLACK='303a3e'
BRONZE='b3905b'
STEEL='929992'
ZINC='798383'
PORCELAIN='d9dfce'

# The glass remains the town's dynamic junctionLens. Its centre of curvature
# is 1.36 m behind this point on the optical axis (see commute-layout.ts).
MIRROR=Frame((-213.810,2.731,-154.065),-1.095,.182)


def badge(m,f,index,y,r,w):
    d=r+.038
    for h in (y-1.44*w,y+1.44*w):
        turn(m.steel,f(0,h,0),Y,[(-.011,r+.008),(.011,r+.008)],STEEL,20,False)
        box(m.steel,f,ZINC,(0,h,r+.012),(.084,.032,.036),.004)
    box(m.steel,f,'98a39c',(0,y,d-.006),(w+.008,4*w+.008,.011),.003)
    x=w*.5;h=2*w
    points=[f(-x,y+h,d+.0007),f(x,y+h,d+.0007),f(x,y-h,d+.0007),f(-x,y-h,d+.0007)]
    m.marker.face(points,'ffffff',f.z,[(index*.25+.001,.002),((index+1)*.25-.001,.002),
                                      ((index+1)*.25-.001,.998),(index*.25+.001,.998)])
    for v in (-1,1):
        pin(m.steel,f(0,y+v*(h-.009),d),f(0,y+v*(h-.009),d+.003),.0047,STEEL,6)


def lamp(m,f,corner):
    # Fluted cast-iron plinth, pegged base and raised rings. Keep the silhouette,
    # mounting height and luminous centre of the town's old octagonal lantern.
    p=f.origin
    turn(m.cast,p,Y,[(-.044,.209),(.021,.209),(.034,.196)],'afaea6',20,tex=1.38)
    turn(m.paint,p,Y,[(.032,.168),(.056,.168),(.066,.156),(.068,.139),
         (.119,.129),(.126,.133),(.143,.133),(.149,.122),(.401,.114),
         (.411,.123),(.442,.123),(.458,.104),(.474,.091),(.508,.081),
         (.531,.081),(.563,.07),(3.404,.053),(3.432,.085),(3.49,.088),
         (3.605,.063),(3.68,.111),(3.733,.156),(3.804,.181)],GREEN,20)
    for y,r,h,c in ((.102,.139,.021,BLACK),(.406,.126,.023,JADE),(.512,.084,.011,BRONZE),
                    (3.406,.087,.018,BRONZE),(3.513,.084,.014,JADE),(3.734,.161,.016,BRONZE)):
        turn(m.paint,p,Y,[(y,r-.039),(y,r),(y+h*.18,r+.004),(y+h*.82,r+.004),(y+h,r),(y+h,r-.039)],c,20,False)
    for j in range(12):
        a=j*tau/12
        x,z=cos(a),sin(a)
        pin(m.paint,f(.119*x,.135,.119*z),f(.110*x,.423,.110*z),.011,JADE,7)
        if j%3==0:
            pin(m.steel,f(.153*x,.063,.153*z),f(.153*x,.077,.153*z),.012,ZINC,6,smooth=False)
    if corner: badge(m,f,0,1.72,.075,.145)
    turn(m.paint,p,Y,[(3.775,.168),(3.803,.204),(3.819,.247),(3.829,.27),
                      (3.850,.27),(3.865,.262),(3.876,.26)],GREEN,8,True,False)
    turn(m.paint,p,Y,[(3.848,.272),(3.858,.272)],BRONZE,8,False,False)
    ring=lambda i,y,r:f(r*cos(i*tau/8),y,r*sin(i*tau/8))
    for i in range(8):
        a,b=ring(i,3.862,.249),ring(i,4.31,.293)
        c,d=ring(i+1,4.31,.293),ring(i+1,3.862,.249)
        n=unit(sub(ring(i+.5,0,1),p))
        m.opal.face([a,b,c,d],'fff7d7',n,shades=[.85,1.,1.,.85])
        pin(m.paint,a,b,.014,GREEN,8)
        pin(m.paint,ring(i,4.206,.285),ring(i+1,4.206,.285),.009,JADE,8)
        # Each corner has a brass collar and a raised cap tab.
        pin(m.steel,ring(i,3.872,.25),ring(i,3.904,.253),.018,BRONZE,8)
        pin(m.paint,b,ring(i,4.324,.365),.017,GREEN,8)
    turn(m.paint,p,Y,[(4.301,.301),(4.318,.309),(4.325,.378),(4.337,.397),
         (4.350,.397),(4.365,.381),(4.383,.312),(4.429,.215),
         (4.496,.123),(4.529,.101),(4.54,.091)],JADE,8,True,False)
    turn(m.paint,p,Y,[(4.335,.399),(4.348,.399)],GREEN,8,False,False)
    for i in range(8):
        pipe(m.paint,[ring(i,h,r) for h,r in [(4.354,.387),(4.387,.312),(4.434,.215),
                                              (4.501,.123),(4.531,.095)]],.008,GREEN,6)
    turn(m.paint,p,Y,[(4.533,.098),(4.546,.098),(4.559,.055),(4.597,.043),
                       (4.627,.009)],BRONZE,12)


def protective_band(m,f):
    # A continuous, tapered wrap. The warning stripes are painted onto the
    # jacket, never floating geometry. Mipmaps preserve their average at range.
    turn(m.dark,f.origin,Y,[(.252,.150),(.272,.167),(.315,.167),(.338,.165)],'363b3e',32,False)
    turn(m.dark,f.origin,Y,[(1.218,.162),(1.284,.164),(1.316,.144)],'363b3e',32,False)
    for h,r in ((.255,.168),(.316,.168),(1.217,.165),(1.284,.165)):
        turn(m.steel,f.origin,Y,[(h,r-.02),(h,r),(h+.015,r),(h+.015,r-.02)],'777a72',32,False)
    for i in range(32):
        a=i*tau/32;b=(i+1)*tau/32
        def point(q,h,r):
            return f(r*cos(q),h,r*sin(q))
        def normal(q):return unit(sub(f(cos(q),.0034,sin(q)),f.origin))
        u=.75+(.0625+.875*i/32)*.25;v=u+.875/128
        m.marker.face([point(a,.338,.165),point(b,.338,.165),point(b,1.218,.162),
                       point(a,1.218,.162)],'ffffff',normal(a),
                      [(u,.984375),(v,.984375),(v,.015625),(u,.015625)],
                      normals=[normal(a),normal(b),normal(b),normal(a)])
    box(m.dark,f,BLACK,(.164,.787,0),(.013,.932,.037),.003)
    for h in (.391,.733,1.143):
        pin(m.steel,f(.169,h,0),f(.177,h,0),.006,STEEL,6)


def insulator(m,p):
    turn(m.steel,p,Y,[(-.224,.036),(-.13,.033),(-.004,.03),(.017,.037)],ZINC,10)
    turn(m.paint,p,Y,[(-.182,.046),(-.153,.062),(-.14,.064),(-.126,.046),
         (-.111,.067),(-.098,.067),(-.084,.042),(-.070,.062),(-.055,.062),
         (-.038,.044),(-.021,.045)],PORCELAIN,12)


def transformer(m,f):
    p=f(.355,0,0)
    for h in (6.857,7.363):
        box(m.steel,f,ZINC,(.209,h,0),(.266,.064,.436),.01)
        turn(m.steel,f.origin,Y,[(h-.036,.126),(h+.036,.126)],STEEL,16,False)
    turn(m.steel,p,Y,[(6.68,.235),(6.700,.264),(6.75,.264),(6.769,.251),
         (7.418,.251),(7.44,.274),(7.483,.274),(7.499,.256)],'9ba39b',20)
    for j in range(15):
        a=(j-7)*.26+pi/2
        g=Frame(p,axes=(sub(f(cos(a),0,-sin(a)),f.origin),Y,sub(f(sin(a),0,cos(a)),f.origin)))
        box(m.steel,g,'8a9690',(0,7.088,.262),(.021,.50,.046),.004)
    for v in (-1,1):
        insulator(m,f(.354,7.675,v*.139))
        pipe(m.dark,[f(x,y,v*z) for x,y,z in [(.354,7.674,.139),(.4,7.789,.219),
            (.414,7.812,.354),(.377,7.854,.566),(.213,7.973,.863),(.09,8.10,.97),
            (.031,8.301,.997),(.012,8.534,.968),(.0,8.558,.920)]],.012,BLACK)
    # Fused cut-out, cable drop and broad service loop on the opposite side.
    box(m.paint,f,'7b867f',(-.246,5.939,.03),(.19,.471,.303),.018)
    box(m.paint,f,'8d9892',(-.253,5.938,.186),(.179,.420,.031),.008)
    pipe(m.dark,[f(x,y,.03) for x,y in [(-.228,5.752),(-.224,5.586),(-.285,5.536),
        (-.436,5.554),(-.484,5.698),(-.442,5.932),(-.390,6.269),(-.19,6.378),
        (-.06,6.301)]],.016,BLACK)
    for h in (5.802,6.086):
        box(m.steel,f,STEEL,(-.155,h,0),(.197,.032,.286),.003)


def wirepole(m,f,kind):
    p=f.origin
    turn(m.cast,p,Y,[(-.05,.154),(.16,.154),(1.85,.143),(6.3,.114),(9.392,.094),
                    (9.414,.080)],'b9b9b4',24,tex=1.57)
    if kind!='west':
        turn(m.cast,p,Y,[(-.041,.217),(.014,.217),(.037,.199),(.038,.159)],
             'a4a59c',24,tex=1.57)
    protective_band(m,f)
    # Climbing pins alternate sides. Their angular base and all conductors
    # use the registered plan yaw and the original span heights.
    for j in range(15):
        v=(-1)**j;h=2.09+.311*j
        if kind=='elbow' and h<3.18: continue
        if j>10 and v==1:continue
        pin(m.steel,f(v*.11,h,0),f(v*.265,h+.006,0),.013,ZINC,8)
        pin(m.steel,f(v*.245,h,0),f(v*.265,h+.007,0),.023,STEEL,6,smooth=False)
    badge(m,Frame(p,-2.11 if kind=='elbow' else atan2(f.z[0],f.z[2])),
          1 if kind=='elbow' else 2,1.795,.149,.16 if kind=='elbow' else .091)
    for h in (2.039,3.518,5.519,6.212,6.452,7.972,8.276,9.034):
        r=.164-.0064*h
        turn(m.steel,p,Y,[(h,r-.011),(h+.003,r),(h+.036,r),
                               (h+.039,r-.011)],ZINC,20,False)
        box(m.steel,f,STEEL,(.022,h+.019,-r),(.043,.033,.019),.003)
    for h,w in ((6.263,.632),(8.306,1.096),(8.992,.371)):
        box(m.steel,f,'72807e',(0,h,0),(.10,.087,w*2),.006)
        for v in (-1,1):
            pin(m.steel,f(0,h-.39,0),f(0,h-.042,v*w*.77),.022,ZINC,8)
            pin(m.steel,f(-.056,h,v*w*.90),f(.056,h,v*w*.90),.019,STEEL,6,smooth=False)
    for v in (-1,1):
        p0=f(0,8.55,v*.92)
        insulator(m,p0)
        # Real wire spans fan out toward adjacent poles, especially at the
        # eastern bend. Clamp both incoming tips without moving a span.
        offsets={'west':[(.06154,.91794),(.01026,.91994)],
                 'east':[(.01027,.91993),(-.26354,.88145)],'elbow':[(-.91635,.08192)],
                 'bend':[(-.26354,.88145)]}
        for dx,dz in offsets[kind]:
            q=add(p,(v*dx,8.558,v*dz))
            pin(m.dark,add(p0,(0,.009,0)),q,.021,BLACK,8)
    for h,z in ((6.32,0),(6.48,-.07),(9.24,0)):
        pin(m.dark,f(-.208,h,z),f(.208,h,z),.022,BLACK,10)
    # Modest service cable with drawn metal clips.
    pipe(m.dark,[f(.018,h,-r) for h,r in [(1.44,.146),(2.16,.151),(3.64,.144),(5.57,.141),
                                          (5.998,.199),(6.234,.242),(6.338,.073)]],.017,BLACK)
    transformer(m,f)


def mirror(m,p):
    f=MIRROR
    t=Frame(p,atan2(f.origin[0]-p[0],f.origin[2]-p[2]))
    # Rear ball socket and two bolted stays occupy the verge above head level.
    socket=f(0,0,-.26)
    for h in (2.423,2.956):
        radius=.143-(h-1.85)*.029/4.45
        turn(m.dark,p,Y,[(h-.006,radius-.003),(h-.003,.145),(h+.067,.145),(h+.07,radius-.003)],BLACK,40,False)
        turn(m.steel,p,Y,[(h,.143),(h+.003,.15),(h+.009,.15),(h+.012,.148),
              (h+.051,.148),(h+.054,.15),(h+.059,.15),(h+.062,.143)],'a1a899',40,False)
        box(m.steel,t,'738277',(0,h+.032,.159),(.184,.061,.04),.006)
        for side in (-1.,1.):
            x=.047*side
            box(m.steel,t,ZINC,(x,h+.032,.203),(.021,.081,.077),.005)
            pin(m.steel,t(x-.010,h+.032,.232),t(x+.010,h+.032,.232),.04,'8e9990',24)
            pin(m.dark,t(side*.057,h+.032,.225),t(side*.061,h+.032,.225),.026,BLACK,20)
            pin(m.steel,t(side*.06,h+.032,.225),t(side*.079,h+.032,.225),.022,'c4c6b9',6,smooth=False)
            box(m.steel,t,ZINC,(.025*side,h+.032,-.162),(.018,.061,.062),.004)
        pin(m.steel,t(-.057,h+.032,-.175),t(.057,h+.032,-.175),.008,'858e84',12)
        pin(m.steel,t(.034,h+.032,-.175),t(.046,h+.032,-.175),.014,ZINC,6,smooth=False)
        start=t(0,h+.032,.225)
        direction=unit(sub(socket,start))
        pin(m.steel,start,socket,.026,ZINC,16)
        turn(m.steel,start,direction,[(-.019,.029),(.041,.037),(.077,.037),(.084,.032),
             (.102,.032),(.105,.026)],'9ba197',20)
        for pos in (.102,.174):
            turn(m.paint,start,direction,[(pos-.002,.026),(pos,.028),(pos+.008,.028),
                 (pos+.01,.026)],'616962',16,False)
        turn(m.steel,socket,mul(direction,-1.),[(.023,.039),(.082,.039),(.089,.036),(.095,.026)],STEEL,16)
    turn(m.steel,f.origin,f.z,[(-.313,.041),(-.287,.085),(-.220,.119),
                                (-.201,.139),(-.192,.141)],ZINC,24)
    orange='db6329';peel='f48339'
    turn(m.paint,f.origin,f.z,[(-.211,.126),(-.19,.218),(-.148,.328),(-.121,.377),
          (-.114,.389),(-.09,.398),(-.056,.398),(-.041,.392),(-.037,.372),
          (-.037,.356),(-.042,.352)],orange,52,False)
    turn(m.dark,f.origin,f.z,[(-.044,.358),(-.036,.352),(-.036,.338),(-.049,.336)],BLACK,52,False)
    turn(m.paint,f.origin,f.z,[(-.043,.394),(-.036,.388),(-.035,.381)],peel,52,False)
    # Moulded lip at the original 341 mm glass aperture.
    turn(m.dark,f.origin,f.z,[(-.041,.349),(-.034,.348),(-.032,.345),
         (-.033,.341),(-.041,.338)],'30383a',104,False)
    turn(m.paint,f.origin,f.z,[(-.057,.393),(-.049,.397),(-.046,.397),(-.041,.392)],peel,104,False)
    turn(m.paint,f.origin,f.z,[(-.154,.327),(-.151,.343),(-.147,.346),(-.141,.351)],'ac4c28',80,False)
    for i in range(12):
        a=i*tau/12
        x,y=.368*cos(a),.368*sin(a)
        turn(m.dark,f(x,y,0),f.z,[(-.040,.012),(-.035,.012)],'4f3c2f',16)
        turn(m.steel,f(x,y,0),f.z,[(-.035,.011),(-.033,.011),(-.032,.009)],'afaa94',16)
        pin(m.steel,f(x,y,-.033),f(x,y,-.028),.0068,'d8cec0',6,smooth=False)
        pin(m.dark,f(x,y,-.0281),f(x,y,-.0276),.0028,'494a44',6,smooth=False)
        x,y=.266*cos(a),.266*sin(a)
        pin(m.paint,f(x,y,-.194),f(x,y,-.16),.012,'bb562b',12)
        pin(m.steel,f(x,y,-.195),f(x,y,-.192),.0064,'a1987d',6,smooth=False)
    def rim(a,r):
        return f(r*cos(a),r*sin(a),.033+.094*sin(a))
    for j in range(32):
        a=j*pi/32;b=(j+1)*pi/32
        n=unit(sub(f(cos(a),sin(a),0),f.origin))
        for r,c,s in ((.401,orange,1),(.391,'853f28',-1)):
            m.paint.face((f(r*cos(a),r*sin(a),-.098),rim(a,r),rim(b,r),
                          f(r*cos(b),r*sin(b),-.098)),c,mul(n,s))
        m.paint.face((rim(a,.401),rim(a,.391),rim(b,.391),rim(b,.401)),peel,f.z)
    pipe(m.paint,[rim(i*pi/32,.396) for i in range(33)],.006,peel,8)
    for a in (.118,.284,pi-.118,pi-.284):
        radial=unit(sub(f(cos(a),sin(a),0),f.origin))
        c=f(.398*cos(a),.398*sin(a),-.013)
        turn(m.paint,c,radial,[(-.009,.013),(.005,.013),(.007,.01)],'e88546',16)
        pin(m.steel,add(c,mul(radial,.006)),add(c,mul(radial,.011)),.0063,'b9aa91',8)


def make(m,plan):
    count={'wirepole':0,'lamp':0}
    for name,x,y,z,yaw,*_ in plan['items']:
        if name not in count or not(-240<x<-200 and -165<z<-140):continue
        count[name]+=1
        f=Frame((x,y,z),yaw)
        if name=='lamp':lamp(m,f,z>-155)
        else:
            kind='elbow' if z>-155 else ('west' if x<-220 else 'east')
            wirepole(m,f,kind)
            if kind=='elbow':mirror(m,f.origin)
    assert count=={'wirepole':3,'lamp':2}
    # Only the two bend fixtures. The terminating wire_104 conductor ends
    # are clamped to the new crossarm; all the original wire spans remain.
    for key,px,pz in (('wirepole',-177.51056,-153.06272),('lamp',-189.6645,-152.72268)):
        (_,x,y,z,yaw),=[v for v in plan['items'] if v[0]==key and v[1]==px and v[3]==pz]
        f=Frame((x,y,z),yaw)
        if key=='wirepole':wirepole(m,f,'bend')
        else:lamp(m,f,False)
