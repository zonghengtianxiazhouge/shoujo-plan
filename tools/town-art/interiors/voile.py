"""Gathered voile on the *existing* curtain rail, clear of the sash, study and hob."""
from craft import *


FINISH['voile'] = ('HomeVoile',*FINISH['fabric'][1:])
SILK = (0xF5F1EB,0xF5E9CD,0xF8E2E1,0xDFE8E5)
TIES = (0xBD9059,0x416383,0xAA6560,0x35645E)


def shape(f,s):
    """Centres and widths refer to the top, gathered waist and bottom hem."""
    if not f.index:
        return (-.012+s*1.635,.519,-.012+s*1.805,.18,-.012+s*1.692,.407,.052,1.013)
    if s<0:
        return ((-1.263,.631,-1.45,.163,-1.325,.479,.063,1.106),
                (-.956,.174,-.981,.095,-.959,.139,.778,1.244),
                (-1.214,.556,-1.359,.161,-1.302,.432,.046,1.068))[f.index-1]
    if f.index==2:
        return (.736,.771,.556,.098,.565,.141,.773,1.148)
    return (.762,.813,.418,.108,.424,.216,.046,1.047)


def fabric(q,f,s):
    top,span,waist,bundle,foot,hem,low,tie = shape(f,s)
    theme = f.index
    high = 2.371
    base = .187 if theme==2 and s>0 else .211 if theme else .262
    folds = 5 if not theme else (3 if theme==2 else 4)
    def point(u,y):
        # The header gathers very early in the family flats, where the cork
        # board reaches head height. In the player room the curtain drapes more.
        upper = y>tie
        t = abs(y-tie)/(high-tie if upper else tie-low)
        if upper:
            a = t*t*(3-2*t) if not theme else t**5.5
            # The right curtain must gather *before* the old pinboard.
            if theme and s>0:
                a = min(a, max(0,(y-1.865)/(high-1.865))**2)
            center = waist+(top-waist)*a
            w = bundle+(span-bundle)*a
        else:
            a = t**1.42
            center = waist+(foot-waist)*a
            w = bundle+(hem-bundle)*a
        x = center+(u-.5)*w
        phase = 2*pi*folds*u+.41*sin(3.4*y+.42*s)*min(t*1.4,1)
        amp = min(.051,.083*w+.012)
        if theme==2 and s>0:
            amp = min(amp,.014)
        z = base+amp*(.859*sin(phase)+.141*sin(2*phase+.5))
        z += (0 if theme else .031)*sin(4.2*y)*t+.006*(u-.5)
        # A compact heading hides inside the walnut rail. Shiori has a teal pelmet.
        if y>2.067:
            k = min(1,(y-2.067)/(.108 if theme==3 else .304))
            z = z*(1-k)+k*((.169 if theme==3 else .201)+.011*sin(phase))
        if theme==2 and s>0:
            z -= .019*min(1,max(0,(1.739-y)/.223))
        depth = y+.0091*cos(phase-.233)*max(0,1-(y-low)*4)
        return (x,depth,z), .894+.102*sin(phase-.338)
    U = 12*folds
    levels = sorted({low+(high-low)*j/32 for j in range(33)}|{tie,low+.061,high-.052})
    grid = [[point(i/U,y) for i in range(U+1)] for y in levels]
    # The UV follows the actual cloth before gathering. The glTF material is
    # double-sided to avoid duplicating nearly coplanar faces in mirrors.
    q.patch(grid,SILK[theme],'voile',lambda a: (a[0]/.351,(a[1]+a[2]*.18)/.351))
    for i in (0,-1):
        path(q,[row[i][0] for row in grid],.0047,tone(SILK[theme],.8),'fabric',6)
    for y,r,col in ((low+.008,.0043,TIES[theme]),(low+.029,.0037,PAPER),
                    (high-.049,.0038,tone(SILK[theme],.762))):
        path(q,[point(i/U,y)[0] for i in range(U+1)],r,col,'fabric',5)
    for j in range(2*folds):
        x,y,z = point((j+.5)/(2*folds),high)[0]
        q.pipe((x,y-.012,z),(x,2.419,.158),.0064,BRASS,'satin',n=7)
        oval(q,x,y-.014,z+.004,.01,.012,.009,0xB4864A,'satin',9,5)
    # A woven sash plus two raised stitched cords follow the same elliptical loop.
    r = bundle*.57+.012
    t = .051 if not theme else .036 if not (theme==2 and s>0) else .023
    b = base-.019 if theme==2 and s>0 else base
    def loop(a,h):
        return (waist+r*cos(a),tie+h+.019*s*cos(a),b-t*sin(a))
    q.patch([[(loop(j*pi/16,h),.89+.11*cos(j*pi/8)) for j in range(33)]
             for h in (-.024,.024)],TIES[theme],'fabric')
    for v in (-.02,.02):
        path(q,[loop(j*pi/16,v) for j in range(32)],.0038,0xE6C589,'fabric',6,True)
    x = waist-.015*s
    oval(q,x,tie+.001,b+t+.005,.019,.022,.012,BRASS,'satin',14,7)
    for sign in (-1,1):
        d = q.local((x+.021*sign,tie-.108-.029*sign,b+t+.016))
        q.pipe((x,tie,b+t+.004),(x+.021*sign,tie-.108-.029*sign,b+t+.016),.003,TIES[theme],'fabric',n=6)
        oval(d,0,0,0,.012,.014,.012,0x915E39,'wood',10,6)
        column(d,0,-.024,0,.01,.016,BRASS,'satin',10)
        lathe(d,[(-.088,.019),(-.064,.014),(-.027,.011),(-.021,.008)],
              TIES[theme],'fabric',12,True)
        for j in range(5):
            a = 2*pi*j/5
            d.pipe((.009*cos(a),-.022,.009*sin(a)),
                   (.021*cos(a),-.09+.006*sin(2*a),.021*sin(a)),.0026,0xE7C59B,'fabric',n=5)
    # Sash glides at z=.059 with a 61 mm pull. Check fabric against that envelope,
    # the full hood width, desk pinboard, task lamp and the bedside headboard.
    for row in grid:
        for ((x,y,z),_) in row:
            assert z>.126 and z<.381 and .028<y<2.389
            if theme:
                assert x<-.846 if s<0 else x>.274
                if s<0:
                    assert x>f.item('worktop'+str(theme))[0]+.911
                else:
                    dx = x-f.item('studyTable')[0]
                    if y<1.889:
                        assert dx<-.545
                    if y<.735:
                        assert dx<-.879
                    if y<1.499:
                        assert dx<-.866 or (dx>-.737 and z<.201)
            else:
                assert abs(x)<2.15


def drapery(f):
    middle = -.286 if f.index else -.012
    q = f.root.local((0,0,-f.depth/2))
    for s in (-1,1):
        expected = (middle+1.891*s,2.397,-f.depth/2+.136)
        assert any(abs(x-expected[0])<.001 and abs(y-expected[1])<.001 and abs(z-expected[2])<.001
                   for x,y,z,_ in f.items['sheer'])
        fabric(q,f,s)
        u = middle+s*1.91
        q.pipe((u,2.438,.067),(u,2.438,.197),.019,f.walnut,'wood',n=12)
        q.pipe((u,2.438,.084),(u,2.421,.122),.031,BRASS,'satin',n=14)
    # Keep all original walnut rail pegs supported. This track sits above the
    # sliding sash, including in Rina's unusually narrow galley.
    mat = f.hue if f.index==3 else f.walnut
    q.box(middle,2.401,.164,3.835,.047,.041,mat,'wood',bevel=.005)
    q.box(middle,2.392,.186,3.798,.006,.007,BRASS,'satin')
