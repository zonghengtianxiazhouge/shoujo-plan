"""Sakurayu forecourt. Wheel centres, stove-enamel colours and bench feet
follow the original cityCycle and bench drawings in aoniwa/bicycle.py and
aoniwa/details.py. Both bicycles point along their local positive X axis.
"""
from math import sin,cos,pi,tau,atan2
from model import tone, add, sub, mul, unit, cross, dot, Y, Z, X

PAD=.118
STEEL=0xA6AEAC
DARK=0x344045
IVORY=0xDFCEAA
IRON=0x35484B
RUBBER=0x302F30
BRASS=0xB49B73


def tube(p,points,r,c,mat='metal',n=8,closed=False):
    """Transport a round section along a bent steel tube, without exposed caps."""
    pts=list(points)
    grid=[]
    normal=None
    for i,v in enumerate(pts):
        a=pts[i-1] if i else pts[-2] if closed else v
        b=pts[i+1] if i+1<len(pts) else pts[1] if closed else v
        t=unit(add(unit(sub(v,a)),unit(sub(b,v)))) if a!=v and b!=v else unit(sub(b,a))
        if normal is None:
            normal=min((X,Y,Z),key=lambda axis:abs(dot(t,axis)))
        normal=unit(sub(normal,mul(t,dot(normal,t))))
        vaxis=cross(t,normal)
        pts_i=[]
        for j in range(n+1):
            dx=add(mul(normal,r*cos(tau*j/n)),mul(vaxis,r*sin(tau*j/n)))
            pts_i.append((add(v,dx),1))
        grid.append(pts_i)
    p.patch(grid,c,mat)
    if not closed:
        p.face([q[0] for q in grid[0][:-1]][::-1],c,mat)
        p.face([q[0] for q in grid[-1][:-1]],c,mat)


def loop(p,radius,wire,z,c,mat,segments=48,n=6):
    # Annular tyre, cream pinstripe and rolled wheel rim.
    rows=[]
    for j in range(n+1):
        t=j*tau/n
        r=radius+wire*cos(t)
        rows.append([((r*cos(tau*i/segments),r*sin(tau*i/segments),z+wire*sin(t)),1)
                     for i in range(segments+1)])
    p.patch(rows,c,mat,uv=lambda u:(atan2(u[1],u[0])*.509,u[2]*5))


def rim_and_guard(p,front,paint):
    loop(p,.305,.022,0,RUBBER,'fabric',56,10)
    loop(p,.278,.011,0,STEEL,'satin')
    for s in (-1,1):
        loop(p,.293,.0027,.018*s,0xBBA686,'enamel',48,4)
        p.pipe((0,0,.018*s),(0,0,.041*s),.032,STEEL,'satin',n=12)
        p.pipe((0,0,.052*s),(0,0,.068*s),.021,DARK,n=10)
        p.pipe((0,0,.065*s),(0,0,.078*s),.014,BRASS,'satin',n=6)
    p.pipe((0,0,-.063),(0,0,.063),.024,STEEL,'satin',n=16)
    for j in range(28):
        a=tau*j/28
        s=1 if j%2 else -1
        b=a+.743*(1 if j%4<2 else -1)
        p.pipe((.029*cos(b),.029*sin(b),s*.028),(.279*cos(a),.279*sin(a),0),
               .0017,0x929D9B,'metal',n=4,caps=False)
    for side in (-1,1):
        # Rim-mounted amber reflector with a chromed frame.
        m=p.roll((side*.201,side*.092,0),.432)
        m.box(0,0,0,.029,.063,.011,STEEL,'satin',bevel=.005)
        for sign in (-1,1):
            m.box(0,0,sign*.006,.023,.056,.006,0xD3893D,'enamel',bevel=.004)
    a,b=(-.173,2.733) if front else (.12,3.555)
    arc=[a+(b-a)*i/29 for i in range(30)]
    # Shallow rolled fenders in body colour. The reverse has its own clearances.
    for s in (-1,1):
        rows=[]
        for z,r in ((-.034,.333),(-.027,.337),(-.014,.3385),(.014,.3385),(.027,.337),(.034,.333)):
            rows.append([(((r+s*.0017)*cos(t),(r+s*.0017)*sin(t),z),1) for t in arc])
        p.patch(rows if s>0 else rows[::-1],paint if s>0 else tone(paint,.483),'enamel')
        tube(p,[(.333*cos(t),.333*sin(t),s*.034) for t in arc],.0035,STEEL,'satin',5)
        p.pipe((0,0,s*.058),((.324 if front else -.332),.072,s*.033),.004,STEEL,n=7)
    for t in (a,b):
        tube(p,[(.333*cos(t),.333*sin(t),-.034),(.34*cos(t),.34*sin(t),0),
                (.333*cos(t),.333*sin(t),.034)],.004,STEEL,n=6)


def saddle(q,leather):
    # A long sprung saddle with a rolled seam and riveted back edge.
    profile=[(-.136,.007,.006),(-.124,.059,.014),(-.096,.087,.026),(-.051,.091,.033),
             (-.004,.081,.034),(.046,.064,.028),(.088,.047,.022),(.156,.038,.021),
             (.182,.031,.017),(.193,.01,.007)]
    form=[]
    for x,z,h in profile:
        offset=.033*x+.007*cos(29*x)
        form.append([((x,offset+h*cos(tau*i/16),z*sin(tau*i/16)),.832+.151*cos(tau*i/16))
                     for i in range(17)])
    q.patch(form,leather,'fabric')
    q.face([pt for pt,_ in form[0][:-1]][::-1],leather,'fabric')
    q.face([pt for pt,_ in form[-1][:-1]],leather,'fabric')
    for s in (-1,1):
        tube(q,[(x,.033*x+.007*cos(29*x),z*s) for x,z,_ in profile],
             .002,tone(leather,1.52),'fabric',5)
        for x in (-.088,-.057):
            q.pipe((x,0,s*.082),(x,0,s*.093),.005,BRASS,'satin',n=8)
        # A real spring under each rear bearing.
        tube(q,[(-.062+.014*cos(j*pi/4),-.064+j*.0016,s*.047+.014*sin(j*pi/4))
                for j in range(25)],.0027,STEEL,'satin',5)
        tube(q,[(-.085,-.066,s*.046),(-.027,-.066,s*.044),(.041,-.052,s*.026),
                (.112,-.019,s*.024)],.005,DARK,n=7)


def turned(p,profile,c,material='satin',n=24):
    """Turn a single rounded shell about local Y, with continuous rim normals."""
    rows=[[((r*sin(tau*i/n),y,r*cos(tau*i/n)),1) for i in range(n+1)]
          for y,r in profile]
    p.patch(rows,c,material)
    verts=p.batches[material].vertices
    for j in range(0,len(rows)*(n+1),n+1):
        a=j-len(rows)*(n+1)
        avg=unit(add(verts[a][3:6],verts[a+n][3:6]))
        for index in (a,a+n):
            v=verts[index]
            verts[index]=(*v[:3],*avg,*v[6:])
    p.face([v for v,_ in rows[0][:-1]][::-1],c,material)
    p.face([v for v,_ in rows[-1][:-1]],c,material)


def basket(p,ink):
    c=DARK if ink else 0x5D6866
    q=p.local((.592,.698,0))
    for j in range(6):
        t=j/5
        x,z=.128+.058*t,.114+.065*t
        path=[]
        for a,b,angle in ((1,-1,-pi/2),(1,1,0),(-1,1,pi/2),(-1,-1,pi)):
            for k in range(4):
                v=angle+k*pi/6
                path.append((a*(x-.029)+.029*cos(v),t*.24,b*(z-.029)+.029*sin(v)))
        tube(q,path+[path[0]],.007 if j in (0,5) else .0032,c,n=6,closed=True)
    for i in range(9):
        v=(i-4)/5
        tube(q,[(.186*v,.24,-.179),(.128*v,0,-.114),(.128*v,0,.114),(.186*v,.24,.179)],
             .0028,c,n=5)
        tube(q,[(-.186,.24,.179*v),(-.128,.001,.114*v),(.128,.001,.114*v),(.186,.24,.179*v)],
             .0028,c,n=5)
    q.box(0,.008,0,.232,.012,.206,0x594B3D if ink else 0x455C61,'enamel',bevel=.005)
    for s in (-1,1):
        q.box(0,.077,.142*s,.121,.049,.013,IVORY,'enamel',bevel=.005)
        q.box(0,.077,.15*s,.098,.026,.007,c,'enamel',bevel=.003)
        for j in range(3):
            q.box((j-1)*.021,.077,.154*s,.012,.012,.004,BRASS,'satin')
        p.pipe((.534,.33,.054*s),(.661,.697,.103*s),.008,STEEL,n=8)
        p.pipe((.307,.847,0),(.425,.884,.058*s),.007,c,n=8)
    # Dynamo headlamp. Recessed amber lens in a turned, flared bezel.
    tube(p,[(.666,.696,0),(.714,.682,0),(.758,.655,0)],.011,DARK,n=9)
    q=p.roll((0,.637,0),-pi/2)
    turned(q,((.744,.027),(.753,.036),(.769,.05),(.791,.057),
              (.83,.058),(.851,.056)),DARK,'enamel')
    turned(q,((.838,.056),(.841,.059),(.853,.059),(.858,.056),
              (.859,.049)),STEEL)
    turned(q,((.855,.052),(.861,.049),(.865,.042),(.87,.027),
              (.872,.007)),0xF5E6B8,'enamel')


def bicycle(p,ink):
    paint,leather=(0x364952,0x463128) if ink else (0x6BACAE,0x865A39)
    for s in (-1,1):
        rim_and_guard(p.local((s*.534,.327,0)),s>0,paint)
    hub=p.local((-.123,.315,0))
    tube(p,[(-.189,.763,0),(-.124,.329,0),(-.072,.333,0),(.037,.349,0),
            (.118,.381,0),(.173,.426,0),(.236,.501,0),(.347,.716,0)],.022,paint,'enamel',10)
    tube(p,[(-.151,.522,0),(-.039,.491,0),(.03,.486,0),(.096,.501,0),
            (.179,.526,0),(.27,.644,0),(.305,.754,0)],.013,paint,'enamel',10)
    p.pipe((.277,.855,0),(.383,.578,0),.023,paint,'enamel',n=14)
    for i in range(2):
        p.pipe((.302+i*.009,.789-i*.023,0),(.304+i*.009,.783-i*.023,0),.0238,IVORY,'enamel',n=12)
    hub.pipe((0,0,-.078),(0,0,.081),.041,DARK,n=12)
    hub.pipe((0,0,.033),(0,0,.067),.103,paint,'enamel',n=28)
    loop(hub,.087,.005,.068,STEEL,'satin',28,5)
    p.box(-.346,.356,.054,.45,.084,.033,paint,'enamel',bevel=.014)
    p.box(-.352,.371,.072,.424,.011,.007,IVORY,'enamel',bevel=.003)
    for s in (-1,1):
        rear=(-.534,.327,s*.052)
        p.pipe(rear,(-.124,.329,s*.043),.011,paint,'enamel',n=8)
        p.pipe(rear,(-.187,.686,s*.029),.012,paint,'enamel',n=8)
        tube(p,[(.361,.641,0),(.397,.538,.035*s),(.426,.455,.049*s),
                (.47,.387,.055*s),(.534,.327,.055*s)],.015,paint,'enamel',10)
        hub.pipe((0,0,.075*s),(-.061*s,.134*s,.082*s),.014,STEEL,'satin',n=9)
        ped=hub.local((-.061*s,.134*s,.132*s))
        ped.box(0,0,0,.082,.029,.097,RUBBER,'fabric',bevel=.008)
        ped.box(0,0,.048*s,.061,.012,.006,0xDA9339,'enamel',bevel=.002)
        for k in (-1,1):
            ped.box(.027*k,.014*s,0,.009,.005,.081,0x51483F,'fabric')
        tube(p,[(-.532,.328,.066*s),(-.612,.134,.094*s),(-.655,.026,.146*s),
                (-.666,.009,.149*s),(-.69,.009,.143*s)],.009,DARK,n=8)
        # Carrier, rack clamp and rear dynamo reflector.
        p.pipe(rear,(-.669,.727,.073*s),.008,STEEL,n=8)
        p.pipe(rear,(-.419,.727,.073*s),.006,STEEL,n=8)
        tube(p,[(-.817,.728,.073*s),(-.753,.731,.073*s),(-.226,.73,.073*s),
                (-.175,.722,.023*s)],.009,STEEL,'satin',n=8)
    p.pipe((-.669,.011,.147),(-.669,.011,-.147),.008,DARK,n=8)
    for j in range(9):
        x=-.817+j*.071
        p.pipe((x,.731,-.075),(x,.731,.075),.0067,STEEL,'satin',n=7)
    # Reflector secured to the rear arc instead of floating behind it.
    p.pipe((-.851,.452,0),(-.845,.45,0),.012,DARK,n=8)
    q=p.yaw((-.854,.452,0),-pi/2)
    q.box(0,0,0,.071,.087,.026,0x483B31,'enamel',bevel=.009)
    q.box(0,0,.012,.059,.068,.015,0xC23734,'enamel',bevel=.007)
    for s in (-1,1):
        tube(p,[(-.629,.737,.077*s),(-.629,.764,.061*s),(-.499,.764,.058*s),
                (-.477,.74,.047*s)],.008,0x363C43 if ink else 0x704A38,'fabric',n=7)
    p.pipe((-.181,.703,0),(-.197,.811,0),.017,STEEL,'satin',n=10)
    p.pipe((-.196,.742,0),(-.199,.764,0),.026,DARK,n=10)
    saddle(p.local((-.219,.84,0)),leather)
    tube(p,[(.277,.839,0),(.256,.951,0),(.261,.973,0),(.295,.992,0),
            (.33,.992,0)],.018,STEEL,'satin',n=10)
    for s in (-1,1):
        tube(p,[(.327,.992,0),(.327,1.001,.098*s),(.307,1.023,.136*s),
                (.258,1.059,.181*s),(.106,1.073,.2*s)],.012,STEEL,'satin',n=10)
        p.pipe((.231,1.063,.185*s),(.092,1.074,.199*s),.018,leather,'fabric',n=12)
        p.pipe((.107,1.073,.198*s),(.092,1.074,.199*s),.019,DARK,n=12)
        tube(p,[(.227,1.063,.188*s),(.216,1.026,.19*s),(.182,1.015,.193*s),
                (.103,1.016,.203*s)],.007,DARK,n=8)
        tube(p,[(.229,1.035,.187*s),(.286,1.005,.187*s),(.341,.954,.148*s),
                (.367,.847,.097*s),(.392,.721,.057*s),(.346,.679,.015*s)],.004,RUBBER,'fabric',6)
        p.pipe((.356,.688,.024*s),(.346,.679,.015*s),.007,STEEL,'satin',n=8)
    # The pivot under the skirt carries the thumb lever and striker.
    q=p.local((.272,0,.166))
    q.pipe((0,1.039,0),(0,1.074,0),.014,DARK,n=14)
    tube(q,[(0,1.064,0),(-.015,1.064,-.019),(-.046,1.072,-.036)],
         .005,STEEL,'satin')
    q.box(-.05,1.071,-.037,.025,.014,.016,DARK,'enamel',bevel=.004)
    turned(q,((1.067,.028),(1.071,.035),(1.074,.036),(1.081,.036),
              (1.091,.033),(1.101,.025),(1.107,.015),(1.109,.008)),BRASS)
    q.pipe((0,1.108,0),(0,1.114,0),.008,STEEL,'satin',n=12)
    basket(p,ink)


def plank(p,w,h,d,wood):
    # The glancing edges of a worn cedar section read against the darker rails.
    profile=[]
    r=.008
    for sy,sz,a in ((1,-1,-pi/2),(1,1,0),(-1,1,pi/2),(-1,-1,pi)):
        for j in range(4):
            t=a+j*pi/6
            profile.append((sy*(h/2-r)+r*cos(t),sz*(d/2-r)+r*sin(t)))
    p.section(0,0,0,w,profile,wood,'wood')


def bench(p, right):
    timber=0xA26D47 if right else 0x996745
    # Cast iron brackets are flush to the 118 mm stone apron. Hold the
    # original seating datum, width and the three sloping back boards.
    for s in (-1,1):
        m=p.local((s*.764,0,0))
        for z in (-.183,.151):
            m.box(0,.016,z,.128,.032,.123,tone(IRON,.75),'metal',bevel=.009)
            m.box(0,.043,z,.079,.031,.076,IRON,'enamel',bevel=.009)
            for x in (-.049,.049):
                m.pipe((x,.03,z),(x,.039,z),.012,BRASS,'satin',n=6)
            m.pipe((0,.049,z),(0,.354,z-.037),.033,IRON,'enamel',n=12)
            for y1 in (.075,.305):
                v=z-.037*(y1-.049)/.305
                m.pipe((0,y1-.009,v+.001),(0,y1+.009,v-.001),.039,IRON,'enamel',n=12)
        tube(m,[(0,.145,-.192),(0,.234,-.136),(0,.267,-.077),(0,.27,-.016),
                (0,.244,.036),(0,.151,.139)],.019,IRON,'enamel',10)
        m.box(0,.355,-.033,.079,.063,.461,IRON,'enamel',bevel=.009)
        m.box(0,.386,-.033,.101,.014,.444,tone(IRON,.637),'enamel',bevel=.004)
        # The rear bearing bends upward behind the ends of the shadow grooves.
        tube(m,[(0,.344,-.176),(0,.363,-.238),(0,.394,-.259),
                (0,.49,-.271),(0,.878,-.292)],.024,IRON,'enamel',12)
        m.box(0,.869,-.288,.064,.039,.063,IRON,'enamel',bevel=.01)
        for y in (.348,.867):
            z=-.223 if y<.5 else -.293
            m.pipe((s*.022,y,z),(s*.047,y,z),.013,BRASS,'satin',n=8)
    for i in range(5):
        z=-.204+i*.088
        q=p.local((0,.414,z))
        plank(q,1.931,.048,.081,tone(timber,1.042+.084*sin(i*3.52)))
        for s in (-1,1):
            x=s*.764
            q.pipe((x,.022,0),(x,.025,0),.009,0xB9AF91,'satin',n=8)
            q.box(x,.0251,0,.011,.001,.002,0x574C43,'metal')
    for i in range(3):
        q=p.tilt((0,.61+i*.121,-.22-.017*i),-.142)
        plank(q,1.931,.105,.043,tone(0xB27D54,.982+.079*sin(i*2.65+right)))
        for s in (-1,1):
            q.box(s*.764,0,-.025,.052,.061,.019,IRON,'enamel',bevel=.005)
            q.pipe((s*.764,0,.019),(s*.764,0,.025),.011,BRASS,'satin',n=9)
    p.pipe((-.772,.287,-.207),(.772,.287,-.207),.016,IRON,'enamel',n=10)


def forecourt(p):
    for s in (-1,1):
        bench(p.local((s*.896*3.943,PAD,1.209)),s>0)
    bicycle(p.yaw((-3.689,PAD,3.766),-.239),False)
    bicycle(p.yaw((3.304,PAD,3.637),.219),True)
