"""Family-specific handmade objects on the two gameplay-facing walls.

All crests, fabric swatches and the painting are original geometry. There
are no new captions, dates, missions, people or diary entries.
"""
from craft import *
from foliage import plant
from maison import perfume, CREAM, ROSE


def silk(q):
    """Kakejiku. Brocade, paper, turned wooden ends and silken hanging cord."""
    q.box(0,0,.009,.821,1.478,.018,0x425F63,'reed',bevel=.004)
    q.box(0,.007,.022,.743,1.243,.011,0xBD9C63,'fabric',bevel=.003)
    p = q.local((0,.016,.032))
    p.plane(0,0,0,.662,1.076,0xF6E1BD,'fabric',shade=[.702,.771,1,.972])
    for s in (-1,1):
        q.box(0,.73*s,.028,.831,.039,.041,0x5B3B26,'wood',bevel=.004)
        q.pipe((-.431,.734*s,.037),(.431,.734*s,.037),.029,0x6F4130,'wood',n=12)
        q.box(0,.581*s+.009,.029,.74,.014,.007,0xE4CF94,'fabric')
        q.box(.379*s,0,.02,.012,1.391,.009,0xAC905B,'fabric')
        q.pipe((0,.923,.036),(.281*s,.749,.036),.006,0x886344,'fabric',n=7)
        q.pipe((s*.424,-.733,.037),(s*.467,-.733,.037),.036,BRASS,'satin',n=12)
        q.pipe((s*.466,-.733,.037),(s*.483,-.733,.037),.041,WALNUT,'wood',n=12)
    disk(q,0,.922,.029,.016,.062,BRASS,'satin')
    disk(p,.121,.201,.0025,.114,.004,0xD1764D,'fabric',36)
    # Ridges in haze, lake and reflected strokes. Every contour is continuous.
    for k,c in enumerate((0xA7A48D,0x71887A,0x436967,0x294D54)):
        a = .19-.112*k
        z = .008+.004*k
        def ridge(t):
            return a + .072*cos(3.2*t+1.456*k)+.034*sin(11*t+.261*k)+.013*cos(24.746*t+.771*k)
        for j in range(36):
            x = -.323+j*.646/36
            b = x+.646/36
            p.face([(x,-.317,z),(b,-.317,z),(b,ridge((j+1)/36),z),(x,ridge(j/36),z)],c,
                   'fabric',shade=[.699,.713,1,.931])
    p.plane(0,-.412,.024,.647,.196,0x719995,'fabric',shade=[.714,.691,.988,.979])
    for j in range(9):
        p.plane(.111+.023*sin(j*1.83),-.322-.02*j,.028,.049+.062*(j%3),.006,
                0xF3CE89,'fabric')
    # Spring plum spray entering the image from the lower left.
    for nodes,r in ((((-.316,-.487),(-.267,-.267),(-.197,-.063),(-.039,.024)),.013),
                    (((-.251,-.247),(-.143,-.221),(-.069,-.123),(.028,-.09)),.007),
                    (((-.205,-.086),(-.248,.171),(-.19,.293)),.007),
                    (((-.108,-.019),(-.073,.093),(.018,.132)),.005)):
        for a,b in zip(nodes,nodes[1:]):
            p.pipe((*a,.038),(*b,.038),r,0x593C31,'wood',n=7)
    for k,(x,y) in enumerate(((-.245,-.221),(-.123,-.202),(-.086,-.133),(.016,-.094),
                                (-.192,-.066),(-.103,-.003),(-.037,.021),(-.072,.085),
                                (.011,.128),(-.233,.114),(-.237,.185),(-.196,.283))):
        r = (.026,.016,.022)[k%3]
        for j in range(5):
            a = j*2*pi/5+1.76*k
            disk(p,x+.603*r*cos(a),y+.602*r*sin(a),.052+.0009*j,
                 .568*r,.002,0xFFE7CE if k%3 else 0xAC4F42,'fabric',8)
        disk(p,x,y,.058,.294*r,.003,0xDC9D4C,'enamel',8)
    p.plane(.251,-.436,.034,.061,.069,0xAC4932,'fabric')
    p.rim(.251,-.436,.036,.049,.058,.003,.002,0xF4D6A4,'fabric')


def tea_wall(f):
    p = f.root
    east = p.yaw((f.width/2-.136,0,1.585),-pi/2)
    silk(east.local((0,1.507,0)))
    # Flush wall display touching the back of the return, outside seating and
    # the three seat actions. A paper-lined recess under the turned shelves.
    q = p.yaw((2.853,0,f.depth/2-.064),pi)
    q.box(0,1.576,.013,1.648,1.227,.035,0xCFB287,'reed',bevel=.005)
    q.rim(0,1.576,.034,1.672,1.251,.047,.079,f.walnut,'wood',.006)
    q.rim(0,1.576,.069,1.578,1.157,.014,.023,f.oak,'wood',.003)
    for x in (-.709,.176,.71):
        q.box(x,1.536,.02,.034,1.017,.066,tone(f.oak,.93),'wood')
    for x,y,w in ((0,1.022,1.577),(-.312,1.534,.95),(.469,1.817,.612)):
        q.box(x,y,.128,w,.045,.218,f.walnut,'wood',bevel=.004)
        q.box(x,y+.016,.236,w+.012,.012,.024,f.oak,'wood',bevel=.002)
        for s in (-1,1):
            q.pipe((x+w*.39*s,y-.128,.037),(x+w*.39*s,y-.017,.197),.009,
                   BRASS,'satin',n=7)
    q.box(.162,1.572,.119,.044,1.134,.194,f.walnut,'wood',bevel=.003)
    # Incised tea bowl, small yunomi, glazed vase, folded textile stack.
    for j in range(3):
        m = q.local((-.595+.268*j,1.5565,.141))
        lathe(m,[(0,.046),(.018,.047),(.036,.069),(.067,.088),(.105,.096),
                 (.113,.092),(.104,.083),(.065,.076),(.031,.046)],
              (0x557C73,0xEBDBB9,0x784C46)[j],'clay',22,True)
        column(m,0,.084,0,.092,.008,0xD2A879,'enamel',20)
    for j in range(3):
        m = q.local((.283+.159*j,1.8395,.126))
        lathe(m,[(0,.041),(.013,.041),(.016,.051),(.12,.059),(.136,.054),
                 (.136,.047),(.025,.042)],(0x436360,0x5A7976,0x648882)[j],'clay',17,True)
    for j in range(3):
        cushion(q.yaw((-.312,1.084+.077*j,.137),.056*sin(j*2)),.419,.077,.192,
                (0x396468,0xCA9961,0x7C9494)[j],PAPER,radius=.026,stitches=False)
    m = q.local((.471,1.0445,.132))
    lathe(m,[(0,.061),(.027,.072),(.103,.093),(.149,.087),(.229,.043),(.257,.029),
             (.296,.027),(.303,.038),(.31,.032),(.305,.02),(.172,.022)],TEAL,'clay',24,True)
    for j in range(6):
        a = j*2*pi/6
        stem = (.106*cos(a),.56+.097*sin(j*2.229),.036*sin(a))
        m.pipe((0,.211,0),stem,.003,0x678147,'wood',n=5)
        for k in range(6):
            t = k*pi/3
            oval(m,stem[0]+.022*cos(t),stem[1]+.022*sin(t),stem[2],.018,.021,.007,
                 0xF2DDC1 if j%3 else 0xE18F6B,'fabric',9,4)
        oval(m,*stem,.015,.014,.012,0xCC9650,'fabric',9,5)


def illustration(p,c,f):
    # A pinned dress pattern. Little turned seams, waist darts and swatches.
    p.box(0,0,.003,.321,.477,.009,0xF1DDC3,'fabric',bevel=.004)
    for s in (-1,1):
        p.box(s*.142,0,.009,.003,.441,.002,f.hue,'fabric')
        p.box(0,s*.221,.009,.282,.003,.002,f.hue,'fabric')
    verts = [(-.046,.169),(-.112,.136),(-.136,.061),(-.073,.046),(-.057,.016),
             (-.124,-.129),(.124,-.129),(.057,.016),(.073,.046),(.136,.061),(.112,.136),(.046,.169)]
    for j in range(len(verts)):
        a,b = verts[j-1],verts[j]
        p.face([(0,.073,.013),(*a,.013),(*b,.013)],c,'fabric')
        p.pipe((*a,.014),(*b,.014),.0024,0x6B4640,'fabric',n=5)
    for s in (-1,1):
        p.pipe((s*.046,.169,.014),(0,.106,.014),.003,IVORY,'fabric',n=6)
        p.pipe((s*.022,.019,.014),(s*.061,-.125,.014),.002,IVORY,'fabric',n=6)
    p.box(0,.021,.017,.125,.014,.008,IVORY,'fabric')
    for j in range(4):
        p.box((j-1.5)*.052,-.178,.017,.046,.037,.008,
              (c,f.rug,f.oak,PAPER)[j],'fabric',bevel=.002)
    disk(p,0,.207,.016,.013,.012,BRASS,'satin',10)


def fabric_wall(f):
    # The closet back and the new frame have the same return plane. Position
    # the two narrow dress samples and display shelves *between* surveyed edges.
    p = f.root.yaw((f.width/2-.136,0,0),-pi/2)
    art = next(z for x,y,z,a in f.items['northScreen'] if x>3)
    left = art+.516
    right = -.879-.613
    u = (left+right)/2
    assert u-.375>left and u+.375<right
    m = p.local((u,1.491,0))
    leaf(m,0,0,.019,.75,.824,.048,f.walnut,'wood',r=.024)
    m.box(0,0,.044,.708,.744,.012,0xC29773,'reed')
    m.rim(0,0,.054,.749,.824,.033,.028,f.oak,'wood',.004)
    m.rim(0,0,.069,.695,.779,.007,.009,BRASS,'satin',.002)
    for s in (-1,1):
        illustration(m.roll((s*.167,.037,.056),.021*s),ROSE if s<0 else 0x508085,f)
    for j in range(7):
        q = m.roll(((j-3)*.092,-.266,.061),.053*cos(j*2.213))
        q.box(0,0,0,.082,.104,.012,
              (0x9E6058,0xA0636B,0xCC9E92,0xE2BA91,0x608186,0x345669,0x394964)[j],
              'fabric',bevel=.006)
        q.box(0,-.041,.009,.075,.004,.004,IVORY,'fabric')
        disk(q,0,.037,.009,.008,.01,BRASS,'satin',8)
    q = p.local((-.044,0,0))
    for s in (-1,1):
        q.box(.171*s,1.531,.04,.026,1.117,.061,f.oak,'wood',bevel=.006)
        for y in (1.038,2.011):
            disk(q,.171*s,y,.074,.008,.009,BRASS,'satin',8)
    for j in range(3):
        y = 1.072+j*.339
        slab(q,0,y,.104,.417,.031,.211,CREAM,'enamel',r=.023)
        q.pipe((-.171,y+.063,.182),(.171,y+.063,.182),.005,BRASS,'satin',n=8)
        for s in (-1,1):
            q.pipe((s*.171,y+.063,.182),(s*.171,y+.062,.022),.005,BRASS,'satin',n=7)
            q.pipe((s*.171,y-.071,.026),(s*.171,y-.014,.176),.009,BRASS,'satin',n=7)
        if j==2:
            plant(q.local((0,y+.0155,.108)),34,True)
        else:
            for k in range(2):
                perfume(q.local(((k-.5)*.144,y+.0155,.104)),2*j+k)
    # Handmade lidded hat boxes sit exactly on the existing 2026 mm shelf.
    top = p.local((-.879,2.026,.269))
    for j in range(2):
        u = -.278+j*.485
        r = .174 if j else .193
        h = .279 if j else .213
        lathe(top.local((u,0,0)),[(0,r-.006),(.023,r),(h-.029,r),(h,r-.004)],
              (0xCE9886,0xC5BCA3)[j],'fabric',24,True)
        column(top,u,h-.049,0,r+.008,.046,CREAM,'fabric',27)
        column(top,u,h-.071,0,r+.003,.012,f.hue,'fabric',27)
        leaf(top,u,.082,r,.104,.044,.012,BRASS,'satin',r=.009)
        top.box(u,.082,r+.006,.091,.031,.007,PAPER,'fabric')
    # A paired colour study framed beyond the arch, visible above the sofa.
    q = p.local((1.503,1.53,0))
    for s in (-1,1):
        r = q.local((s*.266,.065*s,0))
        r.box(0,0,.013,.474,.728,.031,CREAM,'fabric')
        r.rim(0,0,.031,.484,.738,.018,.047,f.walnut,'wood',.004)
        r.rim(0,0,.041,.444,.699,.009,.022,BRASS,'satin')
        r.plane(0,0,.031,.338,.573,0xEAC9A1 if s<0 else 0x83A7A0,'fabric')
        disk(r,.043*s,.111,.037,.109,.008,0xAE635C if s<0 else 0xF0D7AE,'fabric',24)
        for j in range(5):
            t = .026*j-.041
            p1 = (-.138,-.238,.047)
            p2 = (t,.021*j-.009,.047)
            r.pipe(p1,p2,.0034,0x335D59,'fabric',n=6)
            oval(r,*p2,.018,.032,.004,0x366B5E,'fabric',12,5)


def wallpieces(f):
    if f.index==1:
        tea_wall(f)
    if f.index==2:
        fabric_wall(f)
