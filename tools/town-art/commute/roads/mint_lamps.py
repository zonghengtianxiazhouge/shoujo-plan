"""Hand-built lamp, pressed 41-09 number plate and valances. No badges or fonts."""
from math import cos, pi, sin, tau

import shapely as sg
from van_shape import ALLOY, CHROME, GLASS, INK, LENS, O, PAINT, PEWTER, SEAL, TRIM, orb, path, ring, soft, tone, turn
from van_body import panels
from mint_panel import MINT, ROOF, RUBBER, SHADE, STEEL


def number(q):
    """Stamped monoline numerals, rubber seat and folded brass-yellow surround."""
    q=q.local((0.,.482,1.723))
    soft(q,0.,0.,-.026,.374,.197,.078,SEAL,TRIM,.018,steps=4)
    soft(q,0.,0.,.014,.348,.176,.012,0xBE8B2D,ALLOY,.013,steps=4)
    soft(q,0.,0.,.02,.338,.167,.006,0xF2C44F,TRIM,.009,steps=4)
    for s in (-1,1):
        q.pipe((.105*s,.057,.021),(.105*s,.057,.024),.0115,0x846830,ALLOY,n=14)
        q.pipe((.105*s,.057,.024),(.105*s,.057,.027),.0085,0xB6AA87,ALLOY,n=8)
        q.box(.105*s,.057,.027,.01,.0022,.0015,RUBBER,TRIM)
        q.box(.061*s,.057,.023,.028,.0042,.002,0x785E2A,ALLOY,bevel=.0007)
    strokes={
        '4':[[ (6,-10),(6,10),(-7,-3),(9,-3) ]],
        '1':[[(-5,6),(1,10),(1,-10)], [(-5,-10),(7,-10)]],
        '-':[[(-4.,0.),(4.,0.)]],
        '0':[[ (6.*cos(k*tau/32),10.*sin(k*tau/32)) for k in range(33)]],
        '9':[[ (5.95*cos(k*tau/26),4.16+5.84*sin(k*tau/26)) for k in range(27)],
             [(5.95,4.3),(5.6,-3.8),(3.3,-8.4),(.4,-10.),(-3.7,-9.84),(-5.6,-8.94)]]
    }
    for j,digit in enumerate('41-09'):
        x=(j-2)*.0567
        lines=[sg.LineString([(x+.00326*u,-.012+.00387*v) for u,v in row]) for row in strokes[digit]]
        footprint=sg.union_all([line.buffer(.0056,quad_segs=4) for line in lines])
        footprint=sg.orient_polygons(sg.set_precision(footprint,.00008))
        front=sg.orient_polygons(sg.constrained_delaunay_triangles(footprint))
        for shape in sg.get_parts(front):
            q.face([(u,v,.0257) for u,v in list(shape.exterior.coords)[:3]],INK,TRIM)
        for contour in [footprint.exterior,*footprint.interiors]:
            for (u,v),(a,b) in zip(contour.coords,list(contour.coords)[1:]):
                q.face([(u,v,.022),(a,b,.022),(a,b,.0257),(u,v,.0257)],RUBBER,TRIM)


def bumper(q,front):
    """Dressed steel bar with a creased return, rub strip and two low inserts."""
    samples=[(j-36)/36 for j in range(73)]
    profile=((.202,1.578,.656),(.209,1.663,.683),(.229,1.702,.701),(.267,1.716,.719),
             (.316,1.718,.725),(.341,1.709,.727),(.365,1.711,.728),(.402,1.707,.722),
             (.439,1.685,.715),(.459,1.667,.7),(.466,1.603,.682))
    # Each return disappears into its own wing *once*. A short central
    # rubber insert also stays on the flat face, clear of both corners.
    rows=[[(u*w*.962,y,z-.149*abs(u)**4.85) for u in samples] for y,z,w in profile]
    panels(q,rows,1,MINT,PAINT)
    for s in (-1,1):
        l=[row[-1 if s>0 else 0] for row in rows]
        panels(q,[[(x-s*.078,y,z-.06),(x,y,z)] for x,y,z in l],s,MINT,PAINT)
        sub=q.yaw((s*.519,.317,1.689),s*.206)
        soft(sub,0.,0.,.009,.227,.107,.056,SEAL,TRIM,.052,steps=5)
        if front:
            r=sub.local((s*.025,0.,.036))
            ring(r,0.,0.,0.,.034,.0068,STEEL,ALLOY,24,7)
            orb(r,0.,0.,.003,.028,.028,.011,0xC6D1CB,LENS,20,9)
            soft(sub,-s*.036,0.,.037,.035,.008,.004,0x647372,ALLOY,.002,steps=2)
        else:
            soft(sub,0.,-.006,.038,.164,.043,.008,0xAC3331,LENS,.021,steps=4)
            for j in range(-4,5):
                sub.box(j*.014,-.006,.042,.006,.024,.002,0xD5563D,LENS)
    soft(q,0.,.234,1.703,.796,.021,.026,INK,TRIM,.0103,bevel=.007,steps=5)
    if front:
        soft(q,0.,.299,1.713,.589,.104,.033,INK,TRIM,.046,steps=5)
        for k in range(3):
            soft(q,0.,.274+k*.024,1.73,.531,.009,.009,0x465358,TRIM,.004,steps=2)


def headlamp(q,s):
    """A round sealed beam with an inset projector and continuous glass dome."""
    c=q.yaw((s*.513,.707,1.675),s*.123)
    # Roll the bucket behind the bonnet. Even at the outer side of the
    # yawed lamp, the scalloped silver cup clears the painted nose.
    turn(c,[(.101,-.163),(.144,-.149),(.169,-.121),(.185,-.087),(.189,-.067),
            (.185,-.046),(.182,-.028),(.179,-.009),(.17,.012),(.158,.02)],
         MINT,PAINT,56)
    turn(c,[(.156,.004),(.164,.018),(.164,.027),(.157,.038),(.141,.034)],RUBBER,TRIM,56)
    turn(c,[(.158,.027),(.155,.038),(.15,.044),(.137,.046),(.133,.041),(.131,.035)],CHROME,ALLOY,56)
    ring(c,0.,0.,.042,.147,.0023,0x889EA0,ALLOY,56,6)
    ring(c,0.,0.,.027,.121,.0064,0xDDDED4,LENS,56,7)
    # Distinct polished scallops around the projector. Opposing facets catch
    # daylight selectively without any emissive source on this parked car.
    for j in range(24):
        k=c.roll(O,j*tau/24)
        rows=[[(r*sin(a),r*cos(a),z-.0034*(1.-abs(a)/.132)) for a in (.131,.061,0.,-.061,-.131)]
               for r,z in ((.064,.009),(.086,.011),(.113,.019),(.12,.025),(.13,.033))]
        panels(k,rows,-1,0xCAD0C6 if j%2 else 0xDBDDD2,LENS)
    turn(c,[(.072,.008),(.071,.021),(.065,.032),(.058,.032),(.054,.026)],STEEL,ALLOY,44)
    orb(c,0.,0.,.023,.059,.059,.023,0x99B9BF,LENS,36,14)
    ring(c,0.,0.,.038,.033,.0025,0xEBE8D8,LENS,30,5)
    # One-sided open tangent grid with a tiny top cap. The housing is
    # opaque behind the reflector, while the front cover remains transparent.
    turn(c,[(.134,.039),(.127,.046),(.099,.051),(.071,.055),(.039,.057),(.005,.0582)],
         0xEAF1F0,GLASS,48)
    c.face([(.005*cos(tau*j/24),.005*sin(tau*j/24),.0582) for j in range(24)],0xEAF1F0,GLASS)
    # Independent corner repeater, following the curved wing, outboard of
    # the round headlamp. A subtle fine rib interrupts its amber reflector.
    corner=q.yaw((s*.706,.682,1.576),s*.764)
    soft(corner,0.,0.,.025,.087,.059,.048,RUBBER,TRIM,.026,steps=4)
    soft(corner,0.,0.,.045,.079,.049,.021,0xE5A142,LENS,.023,steps=5)
    for i in range(-2,3):
        corner.box(.009*i,.0,.055,.004,.027,.004,0xF7C66C,LENS,bevel=.001)


def nose(p):
    bumper(p,True)
    for s in (-1,1):headlamp(p,s)
    # Deep perimeter moulding, inset radiator fins, three softly rolled bars.
    soft(p,0.,.704,1.666,.671,.222,.068,tone(MINT,.739),PAINT,.079,steps=5)
    soft(p,0.,.704,1.69,.646,.206,.032,CHROME,ALLOY,.07,steps=6)
    soft(p,0.,.704,1.702,.628,.19,.016,INK,TRIM,.065,steps=5)
    for j in range(-12,13):
        p.box(j*.0226,.704,1.713,.006,.145-.019*abs(j/12)**5,.008,0x2F383B,TRIM,bevel=.002)
    for j in (-1,0,1):
        y=.704+.052*j
        soft(p,0.,y,1.719,.608-.036*abs(j),.019,.024,STEEL,ALLOY,.009,steps=4)
        soft(p,0.,y+.006,1.729,.576-.048*abs(j),.004,.007,CHROME,ALLOY,.002,steps=2)
    number(p)


def hatch(p):
    q=p.yaw(O,pi)
    bumper(q,False)
    for s in (-1,1):
        # Return the tailgate gap into the lower glass lip.
        path(q,[(s*x,y,z) for x,y,z in ((.561,.913,1.589),(.539,.912,1.626),
              (.524,.897,1.652),(.493,.867,1.669),(.385,.843,1.669),
              (.372,.762,1.669),(.372,.521,1.669),(.337,.493,1.669),(.292,.488,1.669))],.0038,SEAL,TRIM,6)
        unit=q.yaw((s*.536,.69,1.645),s*.118)
        soft(unit,0.,0.,0.,.277,.203,.092,SEAL,TRIM,.066,steps=5)
        soft(unit,0.,0.,.038,.255,.182,.046,0x9E2C26,LENS,.054,steps=5)
        soft(unit,0.,.041,.062,.229,.052,.012,0xCF833B,LENS,.024,steps=4)
        soft(unit,-s*.04,-.032,.062,.097,.04,.012,0xD3D6CA,LENS,.017,steps=4)
        for j in range(-5,6):
            unit.box(j*.017,.041,.067,.005,.035,.006,0xF0B659,LENS,bevel=.0018)
        for j in range(5):
            unit.box(s*(.028+.015*j),-.03,.063,.009,.054,.007,0xCE4134,LENS,bevel=.002)
    soft(q,0.,.71,1.666,.321,.061,.042,SEAL,TRIM,.028,steps=4)
    soft(q,0.,.725,1.69,.35,.033,.038,CHROME,ALLOY,.016,steps=4)
    q.pipe((0.,.671,1.66),(0.,.671,1.691),.012,INK,TRIM,n=12)
    number(q)
