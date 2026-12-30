"""Registered service equipment, garden lanterns and entry posts."""
from craft import *
from thresholds import style,FASCIA
from fittings import heater,condenser
from planters import planter
from ink import preserve


def bell(p,f):
    leaf(p,0,0,0,.126,.217,.051,INK,'enamel',r=.015,bevel=.005)
    leaf(p,0,.014,.028,.111,.165,.012,tone(FASCIA[f.index],1.43),'metal',r=.012)
    for j in range(4):
        p.box(0,.031+j*.013,.035,.068,.006,.006,NICKEL,bevel=.002)
    disk(p,0,-.036,.036,.026,.014,COAL,'metal',16)
    disk(p,0,-.036,.045,.021,.008,BRASS,'satin',16)
    for s in (-1,1):
        disk(p,s*.038,-.085,.026,.005,.006,NICKEL,'metal',7)


def plaque(f):
    p = f.facade
    # New mounting block set in front of the cladding. No jamb or shutter can
    # obscure the family name as the old projecting posts used to.
    q = p.local((.862,1.694,0))
    leaf(q,0,0,.156,.413,.23,.109,f.walnut,'wood',r=.016,bevel=.006)
    # Laminated bronze layer underneath the name; place the raised lettering
    # above it at the exact height of the old enamel glyphs.
    leaf(q,0,0,.196,.409,.219,.018,BRASS,'satin',r=.013,bevel=.004)
    leaf(q,0,0,.211,.389,.208,.016,0x3D3831,'enamel',r=.012)
    q.rim(0,0,.222,.376,.191,.009,.009,BRASS,'satin',.002)
    for s in (-1,1):
        for a in (-1,1):
            disk(q,s*.174,a*.078,.221,.005,.007,BRASS,'satin',8)
    preserve(p,f.key)
    p.box(.85,1.371,.148,.103,.181,.081,f.walnut,'wood',bevel=.01)
    bell(p.local((.85,1.37,.191)),f)


def lantern(q,f):
    c = (0x33434B,0x453931,0x435159,0x283F41)[f.index]
    leaf(q,0,.166,.002,.137,.313,.111,c,'metal',r=.026,bevel=.006,vertical=True)
    for s in (-1,1):
        disk(q,0,.166+s*.112,.058,.008,.007,BRASS,'satin',9)
    path(q,[(0,.171,.041),(0,.245,.136),(0,.275,.197),(0,.269,.235),
            (0,.233,.237)],.016,c,'metal',10)
    q = q.local((0,0,.237))
    n = (18,8,24,12)[f.index]
    lathe(q,[(.049,.089),(.064,.093),(.164,.109),(.207,.106)],LIGHT,'light',n,True)
    lathe(q,[(.183,.136),(.186,.156),(.199,.156),(.206,.144),
             (.252,.057),(.261,.048),(.274,.025)],c,'metal',n,True)
    lathe(q,[(.025,.061),(.036,.103),(.047,.105),(.062,.098)],c,'metal',n,True)
    column(q,0,.048,0,.104,.007,BRASS,'satin',n)
    lathe(q,[(.192,.155),(.197,.159),(.202,.153)],tone(c,1.358),'metal',n)
    column(q,0,.25,0,.05,.013,COPPER,'satin',n)
    oval(q,0,.281,0,.027,.029,.027,c,'metal',12,6)
    if f.index in (1,3):
        for y in (.099,.158):
            r = .102+(y-.099)*.161
            lathe(q,[(y,r),(y+.007,r+.003)],c,'metal',n)
    for j in range(4 if f.index!=1 else 8):
        a = pi*(j+.5)/(2 if f.index!=1 else 4)
        q.pipe((.097*cos(a),.047,.097*sin(a)),(.117*cos(a),.191,.117*sin(a)),
               .005,c,n=6)


def mailbox(q,f):
    c = (0xAC4535,0x8F4134,0x397578,0x9A423B)[f.index]
    leaf(q,0,0,0,.35,.214,.182,tone(c,.71),'enamel',r=.024,bevel=.006)
    leaf(q,0,0,.092,.337,.191,.013,c,'enamel',r=.018)
    leaf(q,0,.031,.1,.269,.03,.006,COAL,'metal',r=.009)
    q.tilt((0,.049,.096),.297).box(0,0,.018,.294,.014,.057,tone(c,1.18),'enamel',bevel=.004)
    leaf(q,-.022,-.045,.105,.131,.033,.008,BRASS,'satin',r=.005)
    q.box(-.022,-.045,.109,.122,.026,.004,IVORY,'enamel')
    disk(q,.11,-.044,.102,.018,.012,NICKEL,'metal')
    q.box(.11,-.044,.109,.003,.013,.004,INK)
    for s in (-1,1):
        q.pipe((s*.072,.104,.066),(s*.135,.104,.066),.009,c,n=8)


def gate(f):
    (x,y,z,a), = f.outer['gate'+str(f.index) if f.index else 'streetGate']
    p = f.facade.yaw((x,y,z),a)
    for s in (-1,1):
        q = p.local((s*1.133,0,0))
        if not f.index:
            # Two precise roost planes. A landing bird stands at 1.606 / 1.352.
            q.box(0,.644,0,.344,1.287,.353,0x847F73,'stone',bevel=.011)
            for j in range(6):
                q.box(0,.111+j*.211,0,.353,.205,.374,0xB3AFA1,'stone',bevel=.007)
                q.box(0,.206+j*.211,.191,.354,.014,.014,0x847E6C,'slate',bevel=.003)
            slab(q,0,1.315,0,.412,.074,.452,0x455666,'slate',r=.018)
            if s<0:
                leaf(q,0,.885,.194,.212,.358,.04,0x37484E,'metal',r=.013)
                q.box(0,1.442,0,.167,.184,.171,0xFFE7B6,'light',bevel=.005)
                for k in (-1,1):
                    for t in (-1,1):
                        q.box(k*.088,1.445,t*.089,.013,.192,.013,TEAL)
                slab(q,0,1.57,0,.241,.072,.243,TEAL,'metal',r=.017)
                bell(q.local((0,.883,.239)),f)
            else:
                bell(q.local((0,.749,.212)),f)
        elif f.index==1:
            lathe(q,[(0,.176),(.048,.181),(.271,.164),(.307,.157)],0x999A93,'stone',12,True)
            q.box(0,.874,0,.224,1.253,.256,0x815239,'wood',bevel=.008)
            for y in (.334,1.399):
                q.box(0,y,0,.241,.044,.271,FASCIA[1],bevel=.005)
            q.box(0,1.51,0,.359,.06,.404,0x5B392A,'wood',bevel=.007)
            for end in (-1,1):
                peak = q.yaw((0,1.524,end*.178),0 if end>0 else pi)
                peak.face([(-.172,0,0),(.172,0,0),(0,.097,0)],0x6F4430,'wood')
                peak.box(0,.031,.009,.057,.077,.031,0x583629,'wood',bevel=.003)
                disk(peak,0,.042,.024,.011,.006,BRASS,'satin',8)
            for k in (-1,1):
                r = q.roll((k*.094,1.587,0),-k*.482)
                r.box(0,0,0,.227,.054,.427,0x48595B,'clay',bevel=.005)
                r.box(k*.109,0,0,.027,.081,.439,0x455256,'clay')
            q.pipe((0,1.648,-.233),(0,1.648,.233),.034,0x4A5659,'clay',n=10)
            disk(q,0,1.648,.234,.023,.006,BRASS,'satin')
        elif f.index==2:
            slab(q,0,.578,0,.331,1.156,.336,0xEFE2CB,'wall',r=.037,bevel=.012)
            for y in (.26,1.12):
                slab(q,0,y,0,.377,.076,.381,0xB76759,'clay',r=.028,bevel=.009)
                slab(q,0,y-.045,0,.354,.027,.357,0xB87D66,'clay',r=.023)
            lathe(q,[(1.148,.091),(1.177,.094),(1.19,.079),(1.266,.073),
                     (1.28,.098)],FASCIA[2],'metal',16,True)
            oval(q,0,1.373,0,.121,.128,.121,LIGHT,'light',20,10)
            column(q,0,1.274,0,.096,.008,BRASS,'satin')
        else:
            q.box(0,.677,0,.337,1.352,.325,0xC2A998,'stone')
            for j in range(12):
                h = .057+j*.112
                q.box(0,h,0,.354,.106,.347,tone(0x885948,1+.086*sin(j*3.8)),'clay',bevel=.005)
                q.box((.053 if j%2 else -.053),h,.174,.006,.102,.002,0xBFA287,'stone')
            slab(q,0,1.362,0,.414,.06,.428,0xF2DFBF,'stone',r=.017)
            slab(q,0,1.425,0,.446,.083,.457,0x304A4E,'metal',r=.021)
        if s>0:
            mailbox(q.local((0,1.107 if not f.index else .971,.247 if f.index!=1 else .217)),f)
        elif f.index:
            bell(q.local((0,1.016,.194 if f.index!=1 else .146)),f)


def can(q,f):
    # The base and angled sprinkler head both follow the old collider.
    c = (0x40776D,0x728479,0x478582,0x477179)[f.index]
    lathe(q,[(0,.137),(.014,.145),(.039,.142),(.268,.154),
             (.291,.157),(.296,.151),(.293,.14),(.246,.136)],c,'enamel',24,True)
    column(q,0,.019,0,.149,.016,tone(c,.65),'enamel',24)
    lathe(q,[(.289,.155),(.295,.159),(.3,.153),(.295,.145)],tone(c,1.28),'enamel',24)
    for y in (.077,.203):
        lathe(q,[(y,.144),(y+.006,.155),(y+.012,.147)],tone(c,1.18),'enamel',20)
    path(q,[(.127*cos(t),.283+.178*sin(t),0) for t in
            (j*pi/18 for j in range(19))],.014,c,'enamel',8)
    for s in (-1,1):
        column(q,s*.127,.257,0,.024,.055,tone(c,.61),'enamel')
    spout = q.roll((.099,.112,0),-.805)
    lathe(spout,[(0,.056),(.079,.05),(.302,.027),(.334,.03)],c,'enamel',14)
    lathe(spout,[(.324,.031),(.333,.038),(.358,.045),(.375,.061),
                 (.388,.062)],NICKEL,'metal',16,True)
    for j in range(8):
        a = pi*j/4
        column(spout,.037*cos(a),.388,.037*sin(a),.004,.002,INK,'metal',6)


def equipment(f):
    p = f.facade
    st = style(f)
    for x,y,z,a in f.outer['gardenLight']:
        lantern(p.yaw((x,y,z),a),f)
    for x,y,z,a in f.outer['watering']:
        can(p.yaw((x,y,z),a),f)
    for x,y,z,a in f.outer['wallAc']:
        # Cancel the old service component's building offset. The rear action
        # terrace has a notch to accommodate its original 886 mm cabinet.
        ext = p.yaw((x,y,z),a)
        condenser(ext.local((0,.03-.003,-.377)),dict(st,id=1,width=0))
    for x,y,z,a in f.outer['airCabinet']:
        ext = p.yaw((x,y,z),a)
        heater(ext.local((0,-.612,-.201)),dict(st,width=0))


def rear_box(q, st, index):
    """Shiori's two rear rail baskets, measured from the metal arm at y=.892."""
    from random import Random
    from planters import surface, mix, leaf as small_leaf
    rng = Random(94729+index)
    trim = st['trim']
    clay = 0xD7D4BF if index else 0xCDD2C6
    for s in (-1,1):
        slab(q,.35802*s,.011,0,.079,.022,.211,trim,'metal',r=.009,bevel=.003)
    slab(q,0,.033,0,1.024,.022,.263,trim,'metal',r=.041,bevel=.004,sides=6)
    # Follow the ceramic wall over a rolled lip into the shaded inner face.
    # Each arm of the unchanged bracket has a real foot under the pan.
    def section(lo,hi,colour,mat='enamel'):
        top,bottom = [],[]
        for h,w,d,r,shade,row in ((*lo,bottom),(*hi,top)):
            curve = list(edge(w,d,r,6))
            for x,z in curve+[curve[0]]:
                row.append(((x,h,z),shade))
        q.patch([bottom,top],colour,mat)
    profile = [
        (.044,.915,.187,.032,.69,clay),(.050,.934,.193,.038,.82,clay),
        (.067,.943,.197,.038,.87,clay),(.072,.938,.197,.038,.95,clay),
        (.184,.978,.239,.037,1.,clay),(.187,.983,.244,.037,1.04,0x66847B),
        (.194,.985,.245,.036,.97,clay),(.205,.988,.246,.036,1.,clay),
        (.208,1.003,.258,.038,.84,clay),(.213,1.009,.264,.039,1.,clay),
        (.235,1.009,.264,.039,1.,clay),(.241,1.005,.261,.038,1.04,clay),
        (.244,.995,.254,.037,1.08,clay),(.244,.970,.229,.026,1.,clay),
        (.239,.963,.222,.024,.82,clay),(.203,.956,.215,.024,.59,clay),
    ]
    for a,b in zip(profile,profile[1:]):
        section(a[:5],b[:5],a[-1])
    cap(q,list(edge(.958,.217,.024,6)),.211,0x65503A,'stone')
    for i in range(34):
        x,z = rng.uniform(-.441,.441),rng.uniform(-.081,.081)
        r = rng.uniform(.0036,.012)
        h = rng.uniform(.002,.008)
        apex = (x,.211+h,z)
        circle = [(x+r*cos(a),.210,z+r*.74*sin(a)) for a in (0,1.23,2.58,3.64,4.93)]
        col = rng.choice((0x514234,0x80644C,0x766354,0x9D8C6F))
        for j in range(5):
            q.face((circle[j],circle[j-1],apex),col,'stone',shade=[.67,.69,1.09])
    for x in (-.421,-.371,.371,.421):
        q.plane(x,.032,.1319,.031,.006,0x243D3D,'metal')

    def lamina(root,angle,length,rise,tone0):
        # Scalloped pelargonium with a rolled rim and a paler centre vein.
        a = unit((cos(angle),rise,sin(angle)))
        s = unit(cross(a,Y))
        normal = cross(s,a)
        rows = []
        tilt = rng.uniform(-.46,.41)
        width = length*rng.uniform(.394,.511)
        shape = (0.,.561,.698,.916,.864,1.,.957,.984,.764,.792,.469,.313,0.)
        for j,r in enumerate(shape):
            t = j/(len(shape)-1)
            wave = sin(pi*t)
            forward = add(root,mul(a,length*t))
            mid = add(forward,mul(normal,length*(.215*wave-.116*t*t)))
            row = []
            for k in ((-1.,-.41,-.023,.023,.41,1.) if r else (0.,)):
                roll = width*r*(tilt*k*(t-.34)-.229*k*k+.093*sin(7.9*t)*abs(k))
                pos = add(mid,add(mul(s,k*r*width),mul(normal,roll)))
                stripe = max(0.,1.-abs(.31*t+.23*abs(k)-.294)*28.)
                light = (.783+.274*t-.131*stripe)*(1.217 if abs(k)<.04 else .925+.053*k)
                row.append((pos,(.5+.466*k*r,.02+.956*t),tone(tone0,light)))
            rows.append(row)
        surface(q,rows)

    def blossom(o,theta,radius,hue):
        lean = rng.uniform(.166,.793)
        up = (cos(theta)*sin(lean),cos(lean),sin(theta)*sin(lean))
        side = (-sin(theta),0.,cos(theta))
        across = cross(up,side)
        for k in range(5):
            a = theta+2*pi*k/5
            d = add(mul(side,cos(a)),mul(across,sin(a)))
            w = cross(d,up)
            rows = []
            l = radius*rng.uniform(.811,1.091)
            for t,r in ((.024,0),(.27,.483),(.592,.94),(.807,1.),(.951,.612),(1.,0)):
                mid = add(o,mul(d,t*l))
                row = []
                for j in ((-1.,-.437,.0,.437,1.) if r else (0.,)):
                    lip = (.199*t*t+.119*j*j*r-.05*t*float(j==0))
                    p = add(mid,add(mul(w,.554*l*j*r),mul(up,l*lip)))
                    pigment = mix(0xDE7358,hue,.317+.68*t)
                    row.append((p,(.5+.47*j*r,.019+.962*t),tone(pigment,.94+.087*t)))
                rows.append(row)
            surface(q,rows)
        q.pipe(o,add(o,mul(up,.0043)),.0031,0xEABE51,'foliage',n=7)

    for k in range(7):
        u = (k-3)*.132+rng.uniform(-.022,.022)
        root = (u,.201,rng.uniform(-.044,.051))
        main = (u+rng.uniform(-.035,.025),rng.uniform(.326,.427),rng.uniform(.003,.056))
        d = sub(main,root)
        q.pipe(root,main,.0039,0x4B6E38,'foliage',n=8)
        for j in range(10):
            t = .512+.045*j
            start = add(root,mul(d,t))
            a = 2.399963*j+1.411*k
            length = rng.uniform(.073,.129)*(1.05-.178*t)
            h = rng.uniform(-.39,.278)+t*.13
            if j<4:
                h = max(.071, h)
            point = add(start,mul((cos(a),.233,sin(a)),.021))
            q.pipe(start,point,.0019,0x55743F,'foliage',n=6)
            col = rng.choice((0x48763F,0x537C4A,0x496F4B,0x658840,0x47785B))
            if j%3:
                lamina(point,a,length,h,col)
            else:
                small_leaf(q,point,a,length*.93,h,col,rng,True)
        if k in ((0,2,5) if index else (1,4,6)):
            hue = (0xF3AF9A,0xF4CDB4,0xECAB91)[k%3] if index else 0xF6DDC4
            heart = add(main,(.021,rng.uniform(.068,.091),.027))
            q.pipe(main,heart,.0027,0x52763B,'foliage',n=7)
            for j in range(9):
                a = 2.39996*j+1.6*k
                reach = .047*sqrt(j/8.)
                bud = add(heart,(reach*cos(a),.049-.031*(j/8.),reach*sin(a)))
                q.pipe(heart,bud,.00131,0x648041,'foliage',n=5)
                blossom(bud,a,rng.uniform(.021,.032),hue)


def baskets(f):
    st = style(f)
    for x,y,z,a in f.outer['terraceHerbs']:
        q = f.facade.yaw((x,y,z),a)
        if z<0:
            w = 1.02
            # Straps sit under the collector tray and climb the outside of
            # the balustrade, rather than missing the rail by 184 mm.
            for s in (-1,1):
                u = s*w*.351
                q.box(u,-.018,-.019,.049,.036,.324,st['trim'],bevel=.005)
                q.box(u,.047,-.156,.049,.192,.034,st['trim'],bevel=.005)
                q.pipe((u,-.184,-.167),(u,-.023,.089),.013,st['trim'],n=8)
                q.box(u,-.124,-.156,.048,.181,.034,st['trim'])
        elif f.index==0:
            w = .558  # between the upper AC's fan and the laundry.
            assert x-w*.5> -2.004+.443+.02
            slab(q,0,-.037,0,w+.033,.074,.283,0x977861,'wood',r=.013)
        elif f.index==1:
            # Hook over the top rail, with foliage pointing towards the street.
            w = 1.046
            for s in (-1,1):
                q.box(s*w*.351,.017,.01,.059,.037,.268,st['trim'],bevel=.004)
                q.box(s*w*.351,-.064,.003,.061,.147,.032,st['trim'])
            q = q.local((0,.057,.109))
        elif f.index==2:
            w = .984
            slab(q,0,-.023,0,w+.032,.049,.284,0xB47560,'clay',r=.014)
        else:
            w = 1.136
        if f.index==3 and z<0:
            rear_box(q,st,int(x>0))
        else:
            planter(q,st,w,rail=True)


def housewares(f):
    equipment(f)
    gate(f)
    plaque(f)
    baskets(f)
