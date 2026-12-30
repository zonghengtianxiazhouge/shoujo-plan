"""School satchels stay within the three original static floor surveys."""
from craft import *


def band(p,knots,w,col):
    v = list(knots)
    for s in (-1,1):
        path(p,[(x+s*(w-.006)*.5,y,z) for x,y,z in v],.0031,col,'fabric',6)
    for a,b in zip(v,v[1:]):
        n = unit(sub(b,a))
        d = unit(cross(X,n))
        m = p.local(mul(add(a,b),.5),X,n,d)
        m.box(0,0,0,w,dot(sub(b,a),n)+.001,.005,col,'fabric')


def satchel(p,f):
    navy = (0x283B4C,0x2D445C,0x3E465F,0x2F415D)[f.index]
    leather = (0x794838,0x855139,0x8F5654,0x60433A)[f.index]
    piping = tone(navy,1.582)
    slab(p,0,.064,-.006,.299,.118,.164,navy,'fabric',r=.039,bevel=.009)
    cushion(p.local((0,.239,-.009)),.308,.166,.402,navy,piping,
            radius=.061,side=True,bow=.011)
    # Protective leather base and gussets.
    slab(p,0,.034,-.008,.311,.058,.178,leather,'enamel',r=.036,bevel=.007)
    slab(p,0,.057,-.008,.313,.006,.18,tone(leather,1.293),'enamel',r=.037)
    for s in (-1,1):
        for t in (-1,1):
            column(p,s*.109,0,t*.057,.011,.008,NICKEL,'metal',8)
        q = p.yaw((s*.142,.138,-.019),s*pi/2)
        leaf(q,0,0,0,.123,.192,.019,navy,'fabric',r=.027)
        leaf(q,0,.073,.009,.122,.019,.011,leather,'enamel',r=.006)
        # Padded back, shoulder straps and lower adjustment buckle.
        knots = bezier((s*.073,.388,-.069),(s*.074,.388,-.191),
                       (s*.122,.095,-.176),(s*.094,.064,-.073),12)
        band(p,knots,.037,navy)
        p.box(s*.108,.133,-.141,.049,.019,.013,NICKEL,'metal',bevel=.004)
    # Top zip, brass pull, riveted leather strap.
    knots = [(.146*cos(j*pi/20),.311+.113*sin(j*pi/20),.034) for j in range(21)]
    path(p,knots,.0076,tone(navy,.379),'fabric',9)
    path(p,[(x,y+.003,z+.005) for x,y,z in knots],.0034,BRASS,'metal',7)
    disk(p,-.109,.391,.037,.009,.014,BRASS,'satin')
    p.roll((-.109,.385,.049),-.278).box(0,-.021,0,.014,.051,.008,leather,'enamel',bevel=.004)
    handle = list(bezier((-.069,.418,-.032),(-.074,.477,-.032),
                         (.073,.477,-.032),(.069,.418,-.032),15))
    path(p,handle,.011,leather,'enamel',9)
    # Bound front flap, two stitched harness tabs and brass latches.
    leaf(p,0,.163,.082,.269,.199,.056,navy,'fabric',r=.029,bevel=.009,sides=5)
    leaf(p,0,.229,.106,.273,.092,.028,tone(navy,1.262),'fabric',r=.027)
    for s in (-1,1):
        leaf(p,s*.087,.182,.121,.024,.146,.009,leather,'enamel',r=.011)
        p.rim(s*.087,.171,.128,.035,.031,.005,.009,BRASS,'satin',.001)
        disk(p,s*.087,.122,.126,.004,.003,BRASS,'satin',9)
    leaf(p,0,.347,.076,.113,.054,.009,leather,'enamel',r=.012)
    leaf(p,0,.347,.082,.097,.037,.005,PAPER,'fabric',r=.006)
    for j in range(5):
        angle = 2*pi*j/5
        x,z=.008*sin(angle),.008*cos(angle)
        disk(p,x,.347+z,.084,.004,.002,f.hue,'fabric',7)
    disk(p,0,.347,.085,.004,.003,BRASS,'satin',9)
    # Each family has a different thread charm.
    cord = list(bezier((.112,.365,.041),(.181,.397,.119),
                        (.144,.291,.137),(.119,.29,.135)))
    path(p,cord,.002,BRASS,'satin',6)
    oval(p,.119,.29,.135,.007,.007,.007,BRASS,'satin',10,5)
    if f.index==3:
        q = p.roll((.116,.268,.136),-.263)
        for s in (-1,1):
            q.box(s*.01,0,0,.02,.027,.006,f.hue,'enamel',bevel=.002)
            q.box(s*.01,0,.004,.017,.023,.004,PAPER,'fabric')
            q.box(s*.01,.004,.006,.012,.004,.002,BRASS,'metal')
    elif f.index==2:
        for j in range(5):
            a=j*2*pi/5
            oval(p,.119+.012*cos(a),.271+.012*sin(a),.136,.008,.008,.006,
                 0xEAA694,'enamel',9,5)
        disk(p,.119,.271,.138,.007,.007,BRASS,'satin')
    else:
        oval(p,.119,.272,.136,.016,.014,.014,0xD98B33,'clay',11,6)
        oval(p,.105,.282,.137,.01,.004,.005,0x538555,'fabric',9,5)


def dressings(f):
    if not f.index:
        return
    x,y,z,yaw = f.item('backpack')
    assert any(abs(x-a)<.001 and abs(z-b)<.001 and w==.334 and d==.368 and t==.477
               for a,b,w,d,_,t,_ in f.walls)
    satchel(f.mount('backpack'),f)
