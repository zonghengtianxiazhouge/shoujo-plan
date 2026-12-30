"""Panelled flangeway for the river crossing, original 10.24 m span."""
from math import cos, sin, tau
from mesh import Y, box, mul, tint, turn
import railbed_surface as finish

SIDES = (-1,1)


def punched(panel, throat, frame, sockets, a, b, left, right, y, colour):
    """Tread panel with four real countersinks and a rolled shoulder."""
    f = frame
    inset = .005
    u0, u1, v0, v1 = a+inset, b-inset, left+inset, right-inset

    def emit(points, normal, shades):
        face = [f(*p) for p in points]
        uv = [(x/1.44,(z+(h-y)*.67)/1.44) for x,h,z in points]
        panel.face(face, colour, normal, uv=uv, shades=shades)

    # Four side walls and the bevel. Bottom edges seat in the cast sub-base.
    outer = [(a,left),(b,left),(b,right),(a,right)]
    inner = [(u0,v0),(u1,v0),(u1,v1),(u0,v1)]
    for i, normal in enumerate((mul(f.z,-1.),f.x,f.z,mul(f.x,-1.))):
        j = (i+1)%4
        x,z = outer[i]
        p,q = outer[j]
        ix,iz = inner[i]
        ip,iq = inner[j]
        shoulder = y-.006
        emit([(x,.107,z),(p,.107,q),(p,shoulder,q),(x,shoulder,z)], normal, (.57,.57,.83,.83))
        emit([(x,shoulder,z),(p,shoulder,q),(ip,y,iq),(ix,y,iz)], normal, (.84,.84,1.02,1.02))

    # Field in the middle and short apron between the holes at each end.
    def rect(x0,x1,z0,z1):
        emit([(x0,y,z0),(x1,y,z0),(x1,y,z1),(x0,y,z1)], Y, (1.,)*4)
    size = .169
    # Move the two fasteners under each yellow marking clear of its footprint.
    mx = .399 if abs(u0-3.474)<.13 else size
    nx = .399 if abs(u1+3.474)<.13 else size
    rect(u0+mx,u1-nx,v0,v1)
    for x0,width in ((u0,mx),(u1-nx,nx)):
        rect(x0,x0+width,v0+size,v1-size)
        for z0 in (v0,v1-size):
            x,z = x0+width*.5,z0+size*.5
            sockets.append((*f(x,y,z), 0.))
            rows = []
            for j in range(16):
                t = j*tau/16
                dx,dz = cos(t),sin(t)
                extent = .5/max(abs(dx),abs(dz))
                rows.append(((x+dx*extent*width,y,z+dz*extent*size),
                             (x+dx*.032,y,z+dz*.032),
                             (x+dx*.028,y-.0045,z+dz*.028),
                             (x+dx*.028,y-.017,z+dz*.028)))
            for j in range(16):
                w,r,h,d = rows[j]
                w1,r1,h1,d1 = rows[(j+1)%16]
                emit([w,w1,r1,r], Y, (1.,1.,.93,.93))
                emit([r,r1,h1,h], Y, (.98,.98,.73,.73))
                side = f(x,y,z)
                p = f(*h)
                normal = tuple(c-v for c,v in zip(side,p))
                throat.face([p,f(*h1),f(*d1),f(*d)], '635e58', normal)
            throat.face([f(*row[3]) for row in rows],'393b3b',Y)


def edge(frame, nose, skirt, a, b, s, colour):
    """Coping at the original edge. Keep the support height over the walk."""
    profile = ((2.1155,.084),(2.1155,.165),(2.121,.1695),(2.365,.1695),
               (2.381,.166),(2.398,.148),(2.407,.137),(2.407,.103),
               (2.399,.093),(2.1155,.084))
    def ring(u):
        return [frame(u,y,s*z) for z,y in profile]
    for u,t in ((a,-1),(b,1)):
        # Fan from a convex interior edge; the duplicated closing point is excluded.
        nose.face(ring(u)[:-1],colour,mul(frame.x,t))
    for i,((z0,y0),(z1,y1)) in enumerate(zip(profile,profile[1:])):
        left,right = ring(a),ring(b)
        normal = tuple(c*(z1-z0)-d*s*(y1-y0) for c,d in zip(frame.y,frame.z))
        nose.face((left[i],right[i],right[i+1],left[i+1]), colour, normal,
                  uv=[(x/.71,(z-.69*y)/.71) for x,z,y in
                      ((a,z0,y0),(b,z0,y0),(b,z1,y1),(a,z1,y1))],
                  shades=(.86,.86,.97,.97) if i in (0,5,6,7) else (1.,)*4)
    # Recessed reveal between upper coping and curb, then a rounded toe.
    box(skirt,frame,'72695c',((a+b)*.5,.087,s*2.4035),(b-a,.025,.019),.003)
    box(nose,frame,'ab9a86',((a+b)*.5,.037,s*2.3955),(b-a,.088,.049),.005)


def deck(model, track, concrete, metal):
    f = track.deck
    base = model.batch('RailSubdeck', .985, 0., concrete, .83)
    field = model.batch('RailDeck', .997, 0., finish.tread(), .74)
    trim = model.batch('RailPressureStrip', .81, .69, metal, .54)
    rubber = model.batch('RailSeal', 1., 0., metal, .51)
    hole = model.batch('RailRecess', .929, .39, metal, .75)
    nose = model.batch('RailApproach', .967, 0., concrete, .76)
    paint = model.batch('RailGuides', .82, .03, concrete, .38)
    clamp = model.batch('RailSocket', .762, .81, metal, .61)
    clamp.placements = []
    # Split the original slab vertically so the visible channels are hollow.
    box(base,f,'a8a192',(0.,.02925,0.),(10.133,.1415,4.793),.009)
    box(rubber,f,'524d49',(0.,.104,0.),(10.219,.008,4.254),.003)
    for s in SIDES:
        box(hole,f,'51463d',(0.,.11325,s*.533),(10.24,.0105,.211),.002)
        # A small spring gasket stops water at the outside of the head.
        # Leave a darker, wider recess on the inboard flange side.
        box(rubber,f,'68594d',(0.,.142,s*.6095),(10.24,.067,.034),.0028)
        box(rubber,f,'55483f',(0.,.1395,s*.4565),(10.23,.061,.033),.003)
        box(trim,f,'817362',(0.,.165,s*.589),(10.24,.020,.014),.0022)
        box(rubber,f,'413934',(0.,.142,s*.582),(10.24,.019,.017),.0035)
        box(rubber,f,'635346',(0.,.149,s*.482),(10.23,.014,.021),.0015)

    # Match all nine joint locations recorded in the old railwalk.
    bars = [-4.558+j*1.135 for j in range(9)]
    sections = [-5.12]+bars+[5.12]
    for j,(left,right) in enumerate(zip(sections, sections[1:])):
        a = left+(.0125 if j else 0.)
        b = right-(.0125 if j<9 else 0.)
        shade = .98+.04*cos(2.91*j)
        centre = (a+b)*.5
        # Two subtle traffic-polished tracks. These follow the carriageway.
        if abs(abs(centre)-2.)<.84:
            shade *= .947
        punched(field,hole,f,clamp.placements,max(-5.115,a),min(5.115,b),
                -.44,.44,.1725,tint('918a7e', shade*.96))
        for s in SIDES:
            v0,v1 = sorted((s*.6265,s*2.1155))
            punched(field,hole,f,clamp.placements,a,b,v0,v1,.1765,tint('938d85',shade))
            # Raised white reference strip is confined to each panel.
            x0,x1 = max(-5.085,a+.006),min(5.085,b-.006)
            box(paint,f,'f3eed9',((x0+x1)*.5,.1765,1.384*s),(x1-x0,.002,.044),.00075)
            edge(f,nose,rubber,left+.0035,right-.0035,s,tint('c6b8a2',.99+.05*sin(j*2.7+s)))

    for x in bars:
        box(rubber,f,'484544',(x,.137,0.),(.024,.058,.88),.002)
        box(trim,f,'756e63',(x,.1665,0.),(.017,.006,.851),.0022)
        for s in SIDES:
            box(rubber,f,'574f48',(x,.143,s*1.368),(.024,.072,1.485),.0016)
            box(rubber,f,'5c544a',(x,.156,s*2.1855),(.023,.046,.154),.0012)
            box(trim,f,'8d8270',(x,.181,s*1.441),(.021,.006,1.642),.0017)

    # Washers and a true 6-sided socket head, all recessed under panel height.
    turn(clamp,(0.,0.,0.),Y,[(-.017,.024),(-.012,.024),(-.0105,.022)],'81776a',16)
    turn(clamp,(0.,0.,0.),Y,[(-.0105,.016),(-.0055,.016),(-.004,.0145)],'a7a292',6,
         smooth=False,start=.31)
    turn(clamp,(0.,0.,0.),Y,[(-.004,.006),(-.0035,.006)],'6a635c',6,smooth=False)
    # Original tactile yellow dashes and their supported rubber bases.
    for s in SIDES:
        for t in SIDES:
            for j in range(4):
                v = (.269+.549*j)*s
                h = .171 if j else .168
                box(rubber,f,'66573a',(3.474*t,(h+.179)*.5,v),(.093,.179-h,.398),.0018)
                box(paint,f,'f6c550',(3.474*t,.183,v),(.089,.009,.396),.0026)
