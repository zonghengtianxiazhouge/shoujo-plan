"""Genkan, washroom, linen doors and the player's ledges. No live door geometry."""
from craft import *


def loafer(p, colour):
    """Asymmetric leather last. The upper rolls down inside the open collar."""
    slab(p, 0, .014, 0, .102, .022, .237, 0x3F3332, 'enamel', r=.049, bevel=.004)
    slab(p, 0, .009, .067, .091, .018, .099, 0x29282A, 'enamel', r=.022)
    ring = []
    for rx, rz, z0, h, rise in ((.048,.112,0,.021,0), (.05,.115,0,.032,.002),
            (.045,.105,.002,.05,.01), (.04,.075,.026,.07,.002),
            (.036,.058,.05,.085,-.002), (.03,.05,.05,.087,-.002),
            (.029,.048,.05,.047,-.002)):
        row = []
        for i in range(25):
            t = -2*pi*i/24
            row.append(((rx*cos(t)*(1-.079*sin(t)), h+rise*sin(t), rz*sin(t)+z0), .96+.04*cos(t)))
        ring.append(row)
    p.patch(ring, colour, 'enamel')
    p.face([pt for pt,_ in ring[-1][:-1]], 0x634533, 'fabric')
    path(p, [pt for pt,_ in ring[4][:-1]], .002, tone(colour, 1.324), 'fabric', 5, True)
    path(p, [(x, y+.001, z) for (x, y, z), _ in ring[2][:13]], .0012, 0xBA9168, 'fabric', 5)
    path(p, [(-.043,.052,-.034), (-.035,.062,-.034), (-.025,.07,-.034),
             (0,.076,-.034), (.025,.07,-.034), (.035,.062,-.034), (.043,.052,-.034)],
         .007, tone(colour,.81), 'enamel', 7)
    p.box(0,.082,-.034,.022,.004,.005,BRASS,'satin',bevel=.001)


def closet(p, f, w, y, h, side=False):
    """Door pair centred on the front surface. The carcass lives behind the reveal."""
    oak, trim = f.oak, f.walnut
    p.box(0, y, -.006, w, h, .031, tone(trim,.512), 'wood')
    p.rim(0, y, .008, w, h, .041, .061, trim, 'wood', .005)
    dw, dh = w*.5-.048, h-.092
    for s in (-1,1):
        q = p.local((s*(dw+.006)/2, y, .013))
        leaf(q,0,0,.009,dw,dh,.025,oak,'wood',vertical=True)
        q.rim(0,0,.024,dw-.026,dh-.044,.033,.017,oak,'wood',.004)
        if f.index == 1 or side:
            for i in range(11):
                q.box((i-5)*(dw-.121)/11,.508,.026,.014,.641,.015,trim,'wood',bevel=.002)
            for v in (.189,.831):
                q.box(0,v,.027,dw-.093,.027,.016,trim,'wood',bevel=.003)
        elif f.index == 2:
            leaf(q,0,.327,.023,dw-.138,dh-.819,.012,0xE8C3A1,'reed',r=.124,sides=8)
            leaf(q,0,-.568,.023,dw-.138,.471,.012,0xDAAC8F,'reed',r=.089,sides=8)
        else:
            q.box(0,.143,.023,dw-.102,dh-.451,.009,0xB58759,'reed',bevel=.004)
            q.box(0,-.627,.025,dw-.102,.03,.019,trim,'wood',bevel=.003)
        rail(q.roll((-s*(dw/2-.081),-.072,.027), pi/2), .231, BRASS, .031, .008)


def washroom(f):
    m = f.mount('washitsu')
    p = m.yaw((0,0,0),pi)
    paint = (0xE8DCC8,0xEBD9B9,0xF6DED5,0xE4D7BF)[f.index]
    trim = f.walnut
    # The sealed washroom is a collision solid, the front door is fixed.
    p.box(0,2.451,0,1.995,.587,.142,paint,'wall')
    for s in (-1,1):
        x = s*.728
        p.box(x,1.079,0,.539,2.158,.142,paint,'wall')
        p.box(x,.061,.077,.538,.122,.024,trim,'wood',bevel=.004)
        p.box(x,.126,.08,.538,.015,.024,f.oak,'wood',bevel=.003)
        leaf(p,x,1.584,.08,.108,.178,.022,0xE7DAC2,'enamel',r=.009)
        for a in (1.55,1.615):
            p.tilt((x,a,.095),-.061).box(0,0,0,.073,.061,.012,IVORY,'enamel',bevel=.004)
        p.box(x,1.623,.102,.016,.004,.004,TEAL,'enamel')
        for v in (1.512,1.654):
            disk(p,x,v,.091,.004,.002,NICKEL,'satin',7)
    for s in (-1,1):
        p.box(s*.462,1.064,.068,.068,2.128,.208,trim,'wood',bevel=.005)
        p.box(s*.427,1.061,.136,.018,2.122,.047,f.oak,'wood',bevel=.003)
        for y in (.331,1.775):
            if s>0:
                column(p,.429,y,.152,.01,.102,NICKEL,'metal',9)
    p.box(0,2.129,.068,1.018,.086,.213,trim,'wood',bevel=.007)
    p.box(0,.016,.043,.869,.032,.214,trim,'wood',bevel=.004)
    # Through opening filled with ribbed privacy glazing and a vented kickboard.
    p.box(0,1.052,.068,.856,2.083,.074,tone(trim,.47),'wood')
    for s in (-1,1):
        p.box(s*.379,1.061,.12,.086,2.047,.039,f.oak,'wood',bevel=.005)
    for y,h in ((.104,.142),(.72,.598),(2.021,.13)):
        p.box(0,y,.12,.676,h,.038,f.oak,'wood',bevel=.003)
    p.box(0,1.484,.108,.677,.946,.014,0x7F9494,'clay')
    for j in range(29):
        p.box((j-14)*.0229,1.484,.116,.022,.928,.014,0xA0B3B0,'clay',bevel=.005)
    p.rim(0,1.487,.139,.696,.984,.034,.033,trim,'wood',.003)
    for j in range(3):
        p.box(0,1.26+.232*j,.139,.637,.018,.025,f.oak,'wood',bevel=.002)
    for j in range(8):
        p.tilt((0,.187+.031*j,.129),-.418).box(0,0,0,.66,.026,.032,f.oak,'wood',bevel=.003)
    p.rim(0,.294,.14,.699,.291,.026,.03,trim,'wood',.004)
    disk(p,-.35,.902,.139,.047,.008,trim,'wood',20)
    disk(p,-.35,.902,.146,.04,.009,BRASS,'satin',20)
    path(p,[(-.35,.902,.155),(-.35,.902,.195),(-.345,.902,.205),
            (-.336,.902,.209),(-.224,.902,.209),(-.212,.904,.206)],.012,BRASS,'satin',12)
    dz, d, x, w = (1.098,2.147,.932,.141) if f.index else (.773,1.72,.954,.111)
    b = m.yaw((x,0,dz),pi/2)
    b.box(0,1.373,0,d,2.746,w,paint,'wall')
    b.box(0,.061,w/2,d,.122,.037,trim,'wood',bevel=.004)
    b.box(0,2.664,w/2,d,.065,.056,trim,'wood',bevel=.006)
    if not f.index:
        closet(b.local((-.097,0,.061)),f,.984,1.071,2.059,True)


def ledges(f):
    p = f.root
    # Entrance chest. The retained daisies and the journals share a stepped top.
    q = p.yaw((-2.244,0,.664),pi/2)
    slab(q,0,.059,0,.797,.118,.54,f.walnut,r=.027)
    slab(q,0,.554,-.013,.862,.902,.597,f.walnut,r=.022)
    for j in range(3):
        y = .239+j*.304
        leaf(q,0,y,.306,.809,.293,.036,tone(f.oak,.916+j*.083),r=.015)
        rail(q.local((0,y+.038,.323)),.143,BRASS,.029,.006)
        q.rim(0,y,.325,.756,.232,.009,.009,f.oak,'wood',.002)
    slab(q,0,1.021,0,.888,.038,.645,f.oak,r=.028)
    q.yaw((.214,1.042,-.114),-.03).box(0,0,0,.24,.004,.24,f.paint,'fabric')
    # Wall pegs match the existing canvas tote, brass key and straw hat.
    k = p.yaw((1.364,1.629,2.99),pi)
    leaf(k,0,0,0,1.012,.112,.058,f.walnut,r=.029)
    for x in (.352,.026,-.34):
        disk(k,x,0,.027,.026,.009,BRASS,'satin',12)
        k.pipe((x,0,.034),(x,.011,.123),.01,BRASS,'satin',n=10)
        oval(k,x,.016,.129,.019,.021,.019,BRASS,'satin',12,6)
    for s in (-1,1):
        disk(k,s*.461,0,.029,.006,.004,BRASS,'satin',10)
    q = p.yaw((2.478,0,-1.443),-pi/2)
    slab(q,0,1.646,-.014,1.619,.048,.271,f.walnut,r=.014)
    for x in (-.686,.696):
        q.box(x,1.51,-.134,.043,.227,.032,f.walnut,'wood',bevel=.003)
        q.box(x,1.608,-.019,.043,.028,.248,f.walnut,'wood',bevel=.003)
        path(q,[(x,1.453,-.127),(x,1.469,-.088),(x,1.563,.063),
                (x,1.603,.077)],.009,BRASS,'satin',8)
    for j,col in enumerate((0xC5964D,TEAL,IVORY,0x63899A,0xA15748)):
        x = -.443-j*.046
        h = (.21,.214,.195,.207,.231)[j]
        q.box(x,1.67+h/2,-.012,.044,h,.171,col,'fabric',bevel=.002)
        q.box(x,1.67+h,-.023,.035,.002,.142,IVORY,'fabric')
        q.box(x,1.7,.074,.042,.008,.003,BRASS,'satin')
        q.box(x,1.74,.074,.029,.035,.003,PAPER,'fabric')
    # The small night-light stands beside the moving entrance leaf.
    b = p.local((-.614,0,2.848))
    slab(b,0,.048,0,.119,.096,.187,f.walnut,r=.021)
    b.box(0,.612,0,.106,1.088,.161,f.oak,'wood',bevel=.012)
    slab(b,0,1.158,0,.123,.042,.22,f.walnut,r=.025)
    # Outlet at the original end of the cable channel.
    o = p.yaw((-2.602,.311,-2.352),pi/2)
    leaf(o,0,0,0,.139,.153,.046,IVORY,'enamel')
    for x in (-.016,.016):
        o.box(x,.032,.024,.005,.021,.003,INK,'enamel')
    disk(o,0,-.036,.021,.025,.047,INK,'enamel')
    path(o,[(0,-.036,.065),(0,-.036,.096),(-.009,-.046,.131),
            (-.018,-.064,.276),(-.018,-.07,.373)],.006,INK,'enamel',6)


def portal(f):
    """Inner casing, latch plate and bound edges of the existing woven doormat."""
    p = f.root.yaw((0,0,f.depth/2),pi)
    c = f.walnut
    for s in (-1,1):
        p.box(s*.548,1.111,.102,.084,2.222,.048,c,'wood',bevel=.004)
        p.box(s*.578,1.111,.126,.014,2.222,.009,f.oak,'wood',bevel=.002)
        p.box(s*.548,.107,.109,.092,.214,.045,tone(c,.653),'wood',bevel=.004)
        # The original sliding door handle clears the reveal by over 7 cm.
        if s>0:
            leaf(p,s*.548,1.054,.127,.041,.163,.006,BRASS,'satin',r=.004)
            for y in (.998,1.111):
                disk(p,s*.548,y,.131,.004,.002,NICKEL,'metal')
        w = f.width/2-.782
        p.box(s*(.619+w/2),.067,.08,w,.134,.041,c,'wood',bevel=.004)
        p.box(s*(.619+w/2),.131,.093,w,.015,.024,f.oak,'wood',bevel=.003)
    p.box(0,2.221,.108,1.224,.089,.067,c,'wood',bevel=.006)
    p.box(0,2.279,.113,1.247,.033,.078,f.oak,'wood',bevel=.003)
    p.box(0,2.208,.147,1.161,.008,.009,BRASS,'satin')
    p.box(0,2.309,.104,1.252,.022,.057,c,'wood',bevel=.003)
    # Recessed woven mat under the four inherited borders, top at y=.0305 m.
    slab(p,0,.015,.92,1.211,.031,.667,0xB18A67,'fabric',r=.026)
    for s in (-1,1):
        for j in range(3):
            p.box(0,.0318,.92+s*(.287-.016*j),1.163,.003,.009,
                  f.hue if j!=1 else PAPER,'fabric')
        for j in range(37):
            u = (j-18)*.03
            p.box(u,.032,.92+s*.219,.012,.003,.006,0xE6C598,'fabric')
    for i in (-1,0,1):
        k = p.yaw((i*.157,.032,.92),pi*.25)
        for s in (-1,1):
            k.box(.048*s,0,0,.011,.003,.107,f.hue,'fabric')
            k.box(0,0,.048*s,.084,.003,.011,f.hue,'fabric')
        k.box(0,0,0,.024,.003,.024,PAPER,'fabric')


def entry(f):
    washroom(f)
    portal(f)
    for x,y,z,a in f.items['entryShoes']:
        shelf = y>.1
        for s in (-1,1):
            colour = (0x673D30,0x73533D,0x813B3B,0x433C3C)[f.index]
            m = f.root.yaw((x,y,z),a)
            u = m.yaw((.062*s,0,(.007*s if shelf else .051+.009*s)),s*.09-.06)
            loafer(u, 0xA77F54 if shelf else colour)
    if f.index:
        q = f.root.yaw((f.width/2-.408,0,-.879),-pi/2)
        slab(q,0,1.019,-.009,1.207,1.904,.424,f.walnut,r=.017)
        slab(q,0,1.99,0,1.226,.072,.477,f.oak,r=.019)
        slab(q,0,.047,0,1.139,.094,.42,f.walnut,r=.011)
        closet(q.local((0,0,.197)),f,1.172,1.017,1.907)
    else:
        ledges(f)
