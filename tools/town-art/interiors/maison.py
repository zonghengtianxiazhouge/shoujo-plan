"""Rina. A pair of plaster vaults, the illuminated dressing screen and clothes rail."""
from craft import *


CREAM = 0xF8E6CA
ROSE = 0xCC867E


def vault(q,x,r,h,col):
    def pt(j,z):
        t = pi*j/42
        return x+r*cos(t),1.862+h*sin(t),z
    for j in range(42):
        a,b,c,d = pt(j,.101),pt(j+1,.101),pt(j,-.101),pt(j+1,-.101)
        q.face([a,b,d,c],tone(col,.918),'wall')
        for u,v in ((b,a),(c,d)):
            q.face([u,v,(v[0],2.747,v[2]),(u[0],2.747,u[2])],col,'wall')
    for s in (-1,1):
        path(q,[pt(j,s*.101) for j in range(43)],.042,CREAM,'wall',12)
        path(q,[pt(j,s*.142) for j in range(43)],.006,BRASS,'satin',7)
        path(q,[(x+(r+.042*sin(pi*j/42))*cos(pi*j/42),1.862+(h+.068)*sin(pi*j/42),s*.101)
                for j in range(43)],.012,CREAM,'wall',8)
        q.box(x,1.862+h+.019,s*.109,.079,.112,.087,CREAM,'wall',bevel=.009)
        disk(q.yaw((x,1.862+h+.01,s*.152),0 if s>0 else pi),0,0,0,.014,.004,BRASS,'satin')


def arches(p):
    q = p.local((0,0,.38))
    vault(q,.063,1.46,.718,ROSE)
    vault(q,2.539,.931,.619,CREAM)
    q.box(-2.542,2.45,0,2.29,.594,.202,ROSE,'wall')
    q.box(1.5655,2.302,0,.085,.888,.202,ROSE,'wall')
    q.box(-2.559,2.148,0,2.28,.067,.247,CREAM,'wall',bevel=.008)
    q.box(-2.559,2.188,0,2.278,.009,.218,BRASS,'satin')
    # The two survey jambs share one centre pier, including the capital.
    for x,w,col in ((-1.397,.132,ROSE),(1.5655,.217,ROSE),(3.47,.132,CREAM)):
        q.box(x,.931,0,w,1.862,.243,col,'wall')
        for s in (-1,1):
            for i in range(3):
                column(q,x+(i-1)*w*.262,.153,s*.121,.014,1.613,CREAM,'wall',10)
        for y,h,d,k in ((.051,.102,.319,CREAM),(.111,.02,.337,BRASS),(.14,.036,.29,CREAM),
                        (1.762,.018,.29,BRASS),(1.807,.072,.312,CREAM),(1.857,.032,.333,BRASS)):
            q.box(x,y,0,w+d-.255,h,d,k,'wall' if k==CREAM else 'satin',bevel=.003)
    q.box(3.577,2.301,0,.214,.891,.202,CREAM,'wall')
    for s in (-1,1):
        x = s*3.635
        p.box(x,.45,0,.026,.877,7.996,0xDFB4A9,'wall')
        for i in range(17):
            p.box(x-s*.017,.476,(i-8)*.457,.026,.73,.031,0xE8C1AC,'wood',bevel=.004)
        for y in (.082,.829,.898,2.612):
            p.box(x-.028*s,y,0,.072,.051,7.996,CREAM,'wall',bevel=.004)
        p.box(x-s*.035,.867,0,.041,.006,7.989,BRASS,'satin')


def garment(q,k,col):
    """A complete sewn silhouette, neck, shoulder roll, gathered skirt and hem."""
    h = (.703,.442,.699,.407,.616,.482,.726,.514)[k]
    side = -.011 if k%2 else .008
    rows = []
    for w,d,y,a in ((.217,.062,h+.014,.012),(.225,.067,h,.013),(.227,.068,h+.016,.013),
                    (.213,.064,h+.074,.012),(.169,.058,(h+1.092)/2,.008),
                    (.124,.051,1.07,.004),(.128,.05,1.112,.004),(.157,.061,1.233,.003),
                    (.179,.063,1.44,.003),(.192,.053,1.482,.002),(.12,.046,1.512,.001),
                    (.064,.035,1.543,.001),(.048,.03,1.541,0)):
        row = []
        for i in range(33):
            t = 2*pi*i/32
            pleat = sin(9*t+.36*k)
            pt = (w*cos(t)+side*(1.53-y),y+.65*a*sin(4*t+k),-sin(t)*(d+a*pleat))
            row.append((pt,.959+.066*pleat))
        rows.append(row)
    q.patch(rows,col,'fabric')
    path(q,[pt for pt,_ in rows[2][:-1]],.004,tone(col,.73),'fabric',6,True)
    path(q,[pt for pt,_ in rows[-1][:-1]],.006,PAPER,'fabric',6,True)
    # Hangers meet an actual bent brass hook on the rail.
    for s in (-1,1):
        path(q,[(0,1.557,0),(s*.044,1.53,0),(s*.125,1.478,0),(s*.165,1.45,0)],
             .009,0xAE744B,'wood',8)
    q.pipe((-.165,1.45,0),(.165,1.45,0),.007,0xA67352,'wood',n=8)
    points = [(0,1.548,0),(0,1.614,0),(-.018,1.643,0)]
    points.extend((.028*cos(t),1.679+.028*sin(t),0) for t in
                  (pi*(1.17-j*.112) for j in range(13)))
    path(q,points,.005,BRASS,'satin',7)
    for s in (-1,1):
        if k%3:
            q.pipe((s*.059,1.534,.012),(s*.017,1.449,.058),.012,PAPER,'fabric',n=8)
        # Open cap or gathered lantern sleeve, fluted into a turned cuff.
        span = (.184,.293,.168,.357,.241,.172,.312,.376)[k]
        m = q.roll((s*.155,1.477,0),s*.047/span)
        rings = []
        for v,x,z in ((.925,.024,.029),(.993,.026,.031),(1,.029,.034),
                      (.985,.032,.038),(.923,.032,.039),(.855,.044,.047),
                      (.67,.047,.051),(.43,.045,.053),(.267,.05,.055),
                      (.119,.052,.054),(.027,.045,.046),(-.051,.032,.034),(-.099,.012,.014)):
            row = []
            for j in range(19):
                a = 2*pi*j/18
                p = .0025*sin(6*a+v*2+k)
                xyz = (cos(a)*(x+p)+.007*s*sin(v*pi),-span*v+.0027*cos(a),-sin(a)*(z+p))
                row.append((xyz,.908+.062*sin(6*a+k)))
            rings.append(row)
        m.patch(rings,col,'fabric')
        for j in (3,4):
            path(m,[pt for pt,_ in rings[j][:-1]],.0028,PAPER if k%2 else tone(col,.7),
                 'fabric',5,True)
    if k%2:
        band = q.local((.002,1.092,0))
        oval(band,0,0,0,.14,.026,.058,IVORY,'fabric',20,6)
        band.box(.042,0,.055,.026,.019,.006,BRASS,'satin',bevel=.002)
    else:
        for j in range(4):
            disk(q,0,1.411-.064*j,.053,.006,.014,PAPER,'enamel',8)


def couture(f):
    p = f.root
    x = -3.291
    for z in (-1.731,.018):
        column(p,x,.144,z,.019,1.571,BRASS,'satin')
        oval(p,x,1.715,z,.034,.04,.034,BRASS,'satin')
        column(p,x,.169,z,.049,.027,BRASS,'satin')
        for s in (-1,1):
            column(p,x+s*.157,0,z,.03,.097,BRASS,'satin',12)
    p.pipe((x,1.679,-1.765),(x,1.679,.052),.018,BRASS,'satin',n=12)
    slab(p,x,.107,-.859,.523,.128,1.94,CREAM,'enamel',r=.037,bevel=.008)
    slab(p,x,.106,-.859,.525,.009,1.943,BRASS,'satin',r=.038)
    for j,col in enumerate((0x7E94AD,0xF7DCBD,0xA8524E,0x41526C,
                            0xC5AA9E,0x9D556C,0xD9AE97,0xF5DAB8)):
        z = -1.592+.179*j
        garment(p.yaw((x,0,z),.132*sin(j*2.04)),j,col)


def perfume(p,k,small=False):
    col = (0x678487,0xE4AB8A,0x779788,0xA46359,0x59637B,0xE5D2AC)[k%6]
    radius = .034 if small else .042
    h = (.12,.148,.103,.165,.134,.093)[k%6]
    neck = h-.017
    r = radius
    lathe(p,[(0,r*.79),(.007,r*.97),(.017,r),(h*.57,r),(h*.69,r*.92),
             (neck,r*.417),(h,r*.394)],col,'clay',14,True)
    column(p,0,h-.007,0,r*.473,.019,BRASS,'satin',12)
    if k%3:
        column(p,0,h+.011,0,r*.636,.024,BRASS if k%2 else 0x434257,'metal',12)
    else:
        oval(p,0,h+.022,0,r*.691,.026,r*.691,0xC19176,'metal',12,6)
    p.box(0,h*.33,r*.996,r*1.193,.035,.004,CREAM,'fabric',bevel=.001)
    p.box(0,h*.33,r+.0028,r*.734,.006,.003,col,'enamel')


def vanity_top(m):
    """Glazed cosmetics tray, powder compact, brushes and a capped lipstick."""
    # A low tray with rose brass corners. Leave the centre open in front of
    # the reflection, and keep the broad brush tips clear of its lower edge.
    t = m.yaw((-.394,.724,.029),-.073)
    slab(t,0,.009,0,.337,.018,.206,0xB27B65,'metal',r=.051,bevel=.004)
    slab(t,0,.018,0,.316,.005,.184,CREAM,'clay',r=.042,bevel=.001)
    path(t,[(x,.021,z) for x,z in edge(.328,.193,.045,6)],.0048,BRASS,'satin',7,True)
    for x,z,a,k in ((-.096,-.028,.07,1),(.013,-.033,-.211,4),(.092,.032,-.316,2)):
        perfume(t.yaw((x,.0205,z),a),k,True)
    u = t.local((-.052,.0205,.053))
    column(u,0,0,0,.033,.031,0xBE7F78,'clay',18)
    column(u,0,.03,0,.034,.007,BRASS,'satin',18)
    column(u,0,.036,0,.035,.012,CREAM,'enamel',18)
    # Working powder case, hinge, inset mirror and two pressed blush pans.
    q = m.yaw((.064,.724,.118),-.214)
    slab(q,0,.01,0,.139,.02,.096,0x794049,'enamel',r=.026)
    slab(q,0,.022,0,.133,.006,.089,BRASS,'satin',r=.024,bevel=.001)
    for s in (-1,1):
        column(q,.031*s,.023,0,.029,.005,0x342632,'enamel',24)
        column(q,.031*s,.026,0,.027,.003,0xE4A07F if s<0 else 0xCF7776,'fabric',24)
    q.pipe((-.052,.022,-.046),(.052,.022,-.046),.006,BRASS,'satin',n=9)
    lid = q.tilt((0,.022,-.047),1.179)
    slab(lid,0,0,-.046,.138,.014,.093,0x834852,'enamel',r=.022)
    slab(lid,0,.007,-.046,.125,.004,.081,BRASS,'satin',r=.019,bevel=.001)
    slab(lid,0,.009,-.046,.119,.004,.075,0xA4ACAC,'metal',r=.017,bevel=.001)
    # Flared brush cup and three natural bristle profiles, turned in the
    # direction of each handle. All bristle fans originate inside their ferrules.
    q = m.local((.449,.724,.004))
    lathe(q,[(0,.039),(.008,.046),(.087,.052),(.102,.055),(.104,.048),
             (.032,.037)],0x99606B,'clay',21,True)
    lathe(q,[(.094,.055),(.101,.056)],BRASS,'satin',21)
    for j in range(5):
        a = j*2.391
        b = q.yaw((.009*cos(a),.034,.009*sin(a)),-a).roll((0,0,0),-.298-.086*sin(j*2.37))
        y = .119+.023*cos(4.031*j)
        r = (.019,.013,.01,.018,.012)[j]
        column(b,0,0,0,.006,y,0x532C3B if j%2 else 0xC48178,'enamel',9)
        column(b,0,y,0,.007,.028,BRASS,'satin',9)
        lathe(b,[(y+.026,.006),(y+.042,.009),(y+.057,r),(y+.069,r*.89),(y+.077,.003)],
              0x623F37,'fabric',14,True)
        lathe(b,[(y+.061,r),(y+.069,r*.93),(y+.077,.004)],0xBB917D,'fabric',14,True)
    for i in range(2):
        q = m.local((.329+.061*i,.724,.077+.061*i))
        leaf(q,0,.026,0,.031,.052,.029,0x473B4B,'enamel',r=.006)
        column(q,0,.049,0,.014,.009,BRASS,'satin',12)
        if i==1:
            column(q,0,.056,0,.011,.019,BRASS,'satin',12)
            lathe(q,[(.073,.008),(.089,.008),(.095,.006),(.098,.004)],0xA44245,'enamel',11,True)
        else:
            leaf(q,0,.082,0,.031,.05,.029,0x573240,'enamel',r=.006)


def vanity(f):
    p = f.root
    # Inactive backing is six millimetres behind the *existing* animated reflector.
    m = p.yaw((.351,1.314,-1.293),pi/2)
    p.box(.244,.981,-1.277,.142,1.962,1.372,f.walnut,'wood',bevel=.01)
    leaf(m,0,0,-.026,1.268,1.088,.037,0xA5B5B9,'metal',r=.023)
    m.rim(0,0,-.008,1.275,1.072,.06,.036,f.oak,'wood',.005)
    m.rim(0,0,.01,1.157,.975,.009,.012,BRASS,'satin',.002)
    for s in (-1,1):
        for j in range(6):
            u,v = .608*s,-.398+.156*j
            disk(m,u,v,.007,.036,.023,BRASS,'satin',14)
            oval(m,u,v,.047,.034,.035,.033,0xFFDA9E,'light',16,8)
    # Back of the screen supports a plant, books and the framed print.
    q = p.yaw((.103,0,-1.277),-pi/2)
    slab(q,0,.368,0,1.281,.736,.217,f.walnut,r=.019)
    slab(q,0,.732,0,1.287,.034,.224,f.oak,r=.016)
    for k in range(3):
        x = (k-1)*.409
        leaf(q,x,.377,.112,.396,.631,.019,f.oak,r=.021,vertical=True)
        leaf(q,x,.377,.124,.332,.571,.011,0xE4C1A0,'reed',r=.027)
        disk(q,x,.572,.128,.015,.018,BRASS,'satin')
    # Carved two-drawer face and splayed legs with clear knee space.
    q = p.yaw((.491,0,-1.251),pi/2)
    slab(q,0,.699,.037,1.277,.05,.482,0xE3B999,r=.066,bevel=.008)
    for s in (-1,1):
        leaf(q,s*.296,.623,.229,.581,.103,.049,f.oak,r=.024)
        rail(q.local((s*.296,.621,.251)),.137,BRASS,.024,.005)
        q.pipe((s*.574,.019,.214),(s*.546,.694,.169),.027,f.walnut,'wood',n=11)
        column(q,s*.574,0,.214,.028,.055,BRASS,'satin',12)
        q.box(s*.549,.603,.013,.031,.152,.397,f.walnut,'wood',bevel=.004)
    vanity_top(q)
    assert all(abs(a-b)<.0001 for a,b in zip(m.at,(.351,1.314,-1.293)))


def bottles(f):
    # Two opposing bays. The inner one opens towards the dressing room, the
    # outer one faces the genkan. Neither cuts through the washroom or switch.
    q = f.root.local((-1.511,0,1.478))
    q.box(0,.043,0,.798,.086,.247,f.walnut,'wood',bevel=.003)
    for x in (-.432,.037,.432):
        q.box(x,.844,0,.043,1.667,.283,f.oak,'wood',bevel=.004)
    for j in range(6):
        y = .076+j*.317
        q.box(0,y,0,.908,.039,.303,f.oak,'wood',bevel=.004)
    for s in (-1,1):
        b = q.yaw((-.197 if s<0 else .234,0,0),pi if s<0 else 0)
        w = .433 if s<0 else .354
        b.box(0,.827,-.125,w,1.64,.033,0xD4A780,'wood',grain='y')
        for j in range(5):
            y = .076+j*.317
            b.pipe((-w/2,y+.055,.115),(w/2,y+.055,.115),.005,BRASS,'satin',n=7)
            n = 3 if s<0 else 2
            for i in range(n):
                x = (i-(n-1)*.5)*.135
                p = b.yaw((x,y+.0195,.045+.013*sin(i*4.991+j)),.109*sin(i+3*j))
                if (j+i+(s==1))%4:
                    perfume(p,j*2+i+(s==1))
                else:
                    for m in range(2):
                        slab(p,0,.044+.089*m,0,.119,.088,.104,(CREAM,ROSE)[(j+m)%2],
                             'fabric',r=.011,bevel=.003,sides=2)
                        p.box(0,.044+.089*m,.052,.054,.031,.003,f.hue,'enamel')
                        p.box(0,.047+.089*m,.054,.037,.007,.002,IVORY,'enamel')


def maison(f):
    if f.index!=2:
        return
    p = f.root
    arches(p)
    couture(f)
    vanity(f)
    bottles(f)
    for x,z in ((-1.598,-.94),(1.81,1.934)):
        slab(p,x,2.721,z,.826,.051,.137,BRASS,'metal',r=.061)
        for j in range(3):
            y,u = 1.979+.227*j,x+(j-1)*.32
            column(p,u,y+.103,z,.006,2.62-y,BRASS,'satin',10)
            m = p.local((u,y,z))
            oval(m,0,0,0,.133,.136,.133,0xF9E7BD,'light',22,10)
            lathe(m,[(.113,.063),(.133,.064),(.147,.042),(.167,.023),(.183,.022)],
                  BRASS,'satin',18,True)
