"""Physical parts of the riverbank crossing. +Z faces approaching traffic."""
from math import cos,sin,pi,tau,hypot
from model import add,unit,tone,FINISH


YELLOW=0xf2b233
AMBER=0xd28e1f
REFLECT=0xffc434
DARK=0x2d3439
INK=0x25292c
IRON=0x4e5e60
RIDGE=0x748281
ZINC=0xa5b0b1
RUBBER=0x24282a


def roll(p,section,c,key,cover='both',n=32,optic=False):
    """Lathed Z section with rounded shoulders. Keep normals across the seam."""
    rows=[]
    for z,r in section:
        rows.append([((r*cos(tau*(i%n)/n),r*sin(tau*(i%n)/n),z),1.) for i in range(n+1)])
    if optic:
        p.patch(rows,c,key,uv=lambda q:(.5+q[0]/.244,.5-q[1]/.244))
    else:
        st=iter([(i/n*2,(z+r*.493)/FINISH[key][4]) for z,r in section for i in range(n+1)])
        p.patch(rows,c,key,uv=lambda _:next(st))
    out=p.batches[key].vertices
    for j in range(len(rows)):
        a=(j-len(rows))*(n+1)
        normal=unit(add(out[a][3:6],out[a+n][3:6]))
        for i in (a,a+n):
            out[i]=(*out[i][:3],*normal,*out[i][6:])
    if cover=='both':
        p.face([q for q,_ in rows[0][:-1]][::-1],c,key)
    if cover in ('both','top'):
        pts=[q for q,_ in rows[-1][:-1]]
        uv=[(.5+x/.244,.5-y/.244) for x,y,z in pts] if optic else None
        p.face(pts,c,key,uv=uv)


def ring(p,z,back,inner,outer,c,key='cast',n=32):
    step=min((outer-inner)*.26,(z-back)*.25)
    roll(p,[(back,outer-step),(back+step,outer),(z-step,outer),
            (z,outer-step),(z,inner+step),(z-step,inner),(back,inner)],c,key,None,n)


def rounded(p,pos,w,h,d,r,c,key='coat',edge=.005,n=4):
    """Press a rectangular drawn shell. Corners and both lips are rounded."""
    f=p.local(pos)
    edge=min(edge,r*.718,d*.376)
    rows=[]
    for z,t,l in ((-d*.5,edge,.891),(-d*.5+edge,0,.931),
                  (d*.5-edge,0,.978),(d*.5-.187*edge,.431*edge,1.021),(d*.5,edge,1.)):
        row=[]
        for j,(sx,sy) in enumerate(((1,1),(-1,1),(-1,-1),(1,-1))):
            for i in range(n+1):
                a=(j+i/n)*pi*.5
                row.append(((sx*(w*.5-r)+(r-t)*cos(a),sy*(h*.5-r)+(r-t)*sin(a),z),l))
        row.append(row[0])
        rows.append(row)
    # Each section uses the arc-length UV of its perimeter.
    def unwrap():
        for row in rows:
            u=0
            previous=row[0][0]
            for pt,_ in row:
                u+=hypot(pt[0]-previous[0],pt[1]-previous[1])
                yield u/FINISH[key][4],pt[2]/FINISH[key][4]
                previous=pt
    uv=unwrap()
    f.patch(rows,c,key,uv=lambda _:next(uv))
    f.face([pt for pt,_ in rows[0][:-1]][::-1],c,key)
    f.face([pt for pt,_ in rows[-1][:-1]],c,key)


def bolt(p,x,y,z,r=.011):
    p.pipe((x,y,z-.002),(x,y,z+r*.242),r*1.319,ZINC,'alloy',n=12)
    p.pipe((x,y,z+r*.208),(x,y,z+r*.956),r,0xb5bbba,'alloy',n=6)


def machine(p):
    """Socket and split gearbox leave the rotating arm a 126 mm clear slot."""
    up=p.tilt((0,0,0),-pi/2)
    rounded(up,(0,0,.022),.379,.437,.086,.023,0x938e81,'foot',.011)
    rounded(up,(0,0,.081),.369,.424,.038,.019,DARK,'cast',.006)
    rounded(up,(0,0,.104),.335,.374,.027,.017,0xb7751d,'coat')
    for s in (-1,1):
        for t in (-1,1):
            bolt(up,s*.148,t*.17,.118,.012)
    # Service cabinet, dark identification bands, door seal and a flanged lid.
    rounded(p,(0,.429,0),.326,.637,.338,.028,AMBER,'coat',.013,6)
    for y in (.173,.662):
        rounded(p,(0,y,0),.337,.069,.349,.014,DARK,'coat',.005)
    rounded(p,(0,.739,0),.352,.069,.368,.021,YELLOW,'coat',.007)
    for sign in (-1,1):
        f=p.yaw((0,.416,0),0 if sign>0 else pi)
        rounded(f,(0,0,.171),.302,.398,.022,.024,RUBBER,'gasket')
        rounded(f,(0,0,.186),.289,.386,.026,.018,YELLOW,'coat',.006)
        rounded(f,(0,.009,.199),.231,.311,.009,.015,tone(YELLOW,.909),'coat')
        for t in (-1,1):
            y=.132*t
            f.pipe((-.144,y-.032,.189),(-.144,y+.032,.189),.011,RIDGE,'alloy',n=10)
            f.box(-.13,y,.199,.029,.04,.008,YELLOW,'coat',bevel=.003)
            bolt(f,-.121,y,.204,.005)
        # Keyed quarter-turn catch and guard.
        lock=f.local((.107,-.062,.202))
        roll(lock,[(-.002,.024),(.006,.026),(.011,.022)],DARK,'cast',n=18)
        lock.pipe((0,0,.01),(0,0,.016),.015,ZINC,'alloy',n=16)
        lock.box(0,0,.017,.004,.017,.003,RUBBER,'gasket')
        # Downturned rain louvres, with a dark airspace under each fold.
        for i in range(4):
            y=-.026+.042*i
            rounded(f,(-.019,y,.203),.137,.019,.007,.008,0x544834,'gasket',.002,2)
            f.tilt((-.019,y+.007,.21),-.43).box(0,0,0,.148,.016,.019,
                                                  YELLOW,'coat',bevel=.005)
        rounded(f,(-.021,-.112,.204),.153,.049,.011,.006,DARK,'cast',.003)
        for j in (-1,1):
            bolt(f,-.021+.065*j,-.112,.21,.004)
        for j,L in enumerate((.09,.068,.078)):
            f.box(-.064+L*.5,-.101-j*.01,.21,L,.003,.0016,ZINC,'alloy')
    # Drainage intakes on the two exposed flanks. Each cover remains wholly
    # inside the original 381 mm collision envelope.
    for sign in (-1,1):
        q=p.yaw((0,.406,0),sign*pi/2)
        rounded(q,(0,0,.166),.224,.275,.013,.02,tone(AMBER,.786),'coat')
        rounded(q,(0,0,.174),.209,.26,.008,.014,YELLOW,'coat',.003)
        for sx in (-1,1):
            for sy in (-1,1):
                bolt(q,.083*sx,.111*sy,.178,.006)
        for j in range(6):
            y=.076-j*.031
            q.box(0,y,.178,.131,.012,.005,0x6c5129,'cast',bevel=.002)
            q.box(0,y+.007,.182,.146,.008,.012,AMBER,'coat',bevel=.003)

    # Drive flange and bearing pass through the boom's hub only. All other
    # fixed machinery clears the full sweep of the existing game arm.
    g=p.local((0,.935,0))
    g.pipe((0,0,-.083),(0,0,.082),.046,0x889294,'alloy',n=20)
    for side in (-1,1):
        f=g if side>0 else g.yaw((0,0,0),pi)
        if side<0:
            rounded(f,(0,-.107,.112),.312,.154,.104,.026,DARK,'cast')
            rounded(f,(0,0,.103),.375,.316,.082,.053,IRON,'cast',.009,5)
            rounded(f,(0,0,.147),.352,.302,.014,.039,RUBBER,'gasket')
            rounded(f,(0,0,.157),.346,.293,.014,.038,0x5a6a69,'cast')
            for sx in (-1,1):
                for sy in (-1,1):
                    bolt(f,sx*.137,sy*.114,.164)
            roll(f,[(.162,.117),(.171,.119),(.182,.11),(.196,.08),
                    (.2,.066)],0x415254,'cast',n=32)
            ring(f,.206,.199,.04,.063,ZINC,'alloy',n=24)
            f.pipe((0,0,.198),(0,0,.216),.036,IRON,'cast',n=8)
            continue
        rounded(f,(0,-.114,.128),.315,.141,.128,.025,DARK,'cast')
        rounded(f,(0,0,.137),.458,.329,.137,.059,IRON,'cast',.014,6)
        rounded(f,(0,0,.207),.446,.31,.018,.056,INK,'gasket')
        rounded(f,(0,0,.228),.438,.301,.03,.054,0x617071,'cast',.007,6)
        for sx in (-1,1):
            for sy in (-1,1):
                bolt(f,sx*.175,sy*.113,.243)
        roll(f,[(.236,.118),(.248,.131),(.258,.131),(.263,.128),
                (.267,.107),(.275,.101),(.282,.098)],0x46565a,'cast',n=40)
        ring(f,.287,.277,.081,.096,ZINC,'alloy',32)
        for j in range(6):
            a=tau*(j+.5)/6
            bolt(f,.115*cos(a),.115*sin(a),.265,.0087)
        roll(f,[(.274,.079),(.291,.075),(.298,.069),(.306,.047),
                (.308,.037)],IRON,'cast',n=32)
        f.pipe((0,0,.306),(0,0,.317),.027,ZINC,'alloy',n=6)
        f.pipe((0,0,.315),(0,0,.32),.013,IRON,'cast',n=12)
