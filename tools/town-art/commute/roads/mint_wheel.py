"""Loaded 14 inch wheel set for the stationary mint kei. No tyre branding."""
from math import cos, pi, sin, tau
from model import FINISH
from van_shape import (ALLOY, AXLE, CHROME, INK, O, PEWTER, SEAL, TRIM,
                       orb, path, ring, soft, tone, turn)
from mint_panel import CENTRE, RUBBER, STEEL


FLOOR=.011-.024
IVORY=0xD4D6CA


def radial(q):
    """Scalloped tread with four grooves and an asymmetric herringbone crown."""
    # Axial position, unloaded radius, transverse slot depth, phase and tint.
    profile=((.563,.194,0.,0.,.63),(.564,.239,0.,0.,.84),(.57,.265,0.,0.,.93),
        (.582,.286,0.,0.,1.),(.597,.299,.002,.002,1.),(.608,.304,.004,.011,1.),
        (.621,.305,.005,.025,.93),(.628,.305,.004,.031,1.01),
        (.63,.299,.0009,.033,.43),(.633,.299,.0009,.033,.47),(.635,.305,.004,.029,.94),
        (.651,.305,.004,.012,.99),(.655,.305,.004,.005,.98),
        (.657,.299,0.,.004,.51),(.661,.299,0.,.004,.53),(.663,.305,.0035,.009,1.),
        (.675,.305,.0026,.019,1.),(.687,.305,.0035,.011,1.),
        (.689,.299,0.,.004,.53),(.693,.299,0.,.004,.51),
        (.695,.305,.004,.005,.98),(.712,.305,.004,.024,.95),
        (.717,.305,.0042,.03,.99),(.719,.299,.0009,.033,.47),
        (.722,.299,.0009,.033,.46),(.724,.305,.004,.031,1.),
        (.734,.305,.0049,.021,.98),(.744,.303,.004,.012,.96),
        (.751,.3,.002,.002,.97),(.76,.292,0.,0.,1.),
        (.772,.277,0.,0.,.99),(.778,.263,0.,0.,1.02),(.781,.245,0.,0.,1.06),
        (.78,.224,0.,0.,.94),(.777,.21,0.,0.,.89),(.766,.192,0.,0.,.71))
    grid=[]
    for x,r,d,lag,shade in profile:
        row=[]
        # Unequal pitches break a continuous bright line at glancing angles.
        for j in range(36):
            for f,slot in ((0.,0.),(.079,1.),(.157,1.),(.229,0.),(.578,0.)):
                k=j+f
                a=tau*k/36+lag+.0064*sin(tau*k/6)
                radius=r-d*slot
                y=max(FLOOR-CENTRE,radius*sin(a))
                row.append(((radius*cos(a),y,x),shade*(1.-43.*d*slot)))
        row.append(row[0])
        grid.append(row)
    q.patch(grid,0x272D31,TRIM)
    # Unwrap the casing in physical distances. A shared tangent along the
    # closing seam avoids a bright stripe on the shoulder above the hub.
    rows=q.batches[TRIM].vertices
    n=len(grid[0])
    arc=0.
    for j,(x,r,*_) in enumerate(profile):
        if j:
            a,b=profile[j-1][:2]
            arc+=((x-a)**2+(r-b)**2)**.5
        start=len(rows)-(len(grid)-j)*n
        for i in range(n):
            v=rows[start+i]
            rows[start+i]=(*v[:6],5.*i/(n-1),arc/FINISH[TRIM][4],*v[8:])
        a,b=rows[start],rows[start+n-1]
        smooth=tuple(a[k]+b[k] for k in (3,4,5))
        norm=sum(h*h for h in smooth)**.5
        for k in (start,start+n-1):
            rows[k]=(*rows[k][:3],*(a/norm for a in smooth),*rows[k][6:])
    for r,x,c in ((.213,.778,0x191E21),(.229,.78,0x383D40),(.264,.777,0x3C4145)):
        ring(q,0.,0.,x,r,.0019,c,TRIM,56,5)
    for n in range(18):
        j=q.roll(O,n*tau/18+.084)
        j.box(.0,.25,.78,.022,.004,.0037,0x363C40,TRIM,bevel=.001)
        for k in (-1,1):j.box(.013*k,.246,.78,.003,.012,.0037,0x393D40,TRIM,bevel=.001)


def brake(q):
    q.pipe((0.,0.,.557),(0.,0.,.574),.199,INK,TRIM,n=44)
    q.pipe((0.,0.,.576),(0.,0.,.697),.074,0x545A5A,ALLOY,n=32)
    q.pipe((0.,0.,.69),(0.,0.,.7),.149,0x717877,ALLOY,n=48)
    q.pipe((0.,0.,.7),(0.,0.,.714),.076,0x535C5F,ALLOY,n=32)
    for r in (.098,.124,.138):
        ring(q,0.,0.,.7,r,.0017,0x586061,ALLOY,36,5)
    for j in range(12):
        pt=q.roll(O,tau*j/12.)
        pt.pipe((0.,.115,.699),(0.,.115,.702),.0044,INK,TRIM,n=7)
    clamp=q.roll(O,-1.24)
    soft(clamp,0.,.126,.715,.108,.046,.043,0x887C65,ALLOY,.021,steps=4)
    for k in (-1.,1.):clamp.pipe((k*.034,.127,.731),(k*.034,.127,.741),.007,STEEL,ALLOY,n=7)


def wheel(p,s,z):
    """Recessed silver split-spoke hub, flange, valve, brake and contact patch."""
    q=p.yaw((0.,CENTRE,z),s*pi/2.)
    radial(q)
    brake(q)
    turn(q,[(.191,.565),(.2,.568),(.201,.769),(.209,.776),(.207,.786),(.203,.79),
            (.19,.79),(.183,.783),(.181,.769),(.174,.731),(.173,.666)],IVORY,ALLOY,56)
    ring(q,0.,0.,.79,.194,.0025,CHROME,ALLOY,56,6)
    ring(q,0.,0.,.761,.18,.0047,STEEL,ALLOY,40,6)
    for j in range(8):
        v=q.roll(O,j*pi*.25+(.069 if z<0. else .167))
        for side in (-1.,1.):
            # The facets break gently towards the rim, leaving the disc visible.
            profile=((-1.,-.012),(-1.,-.004),(-.67,.0),(-.18,.002),(.64,.001),(1.,-.003),(1.,-.014))
            rows=[[( (side*dx+u*half,y,w+depth),.91 if depth<-.008 else 1.) for u,depth in profile]
                  for y,dx,half,w in ((.05,.009,.011,.782),(.078,.012,.012,.795),
                  (.126,.026,.009,.792),(.171,.047,.0086,.783),(.183,.049,.013,.775))]
            v.patch(rows,IVORY,ALLOY)
            path(v,[(side*.016,.092,.797),(side*.026,.125,.795),(side*.042,.157,.789)],
                 .0013,CHROME,ALLOY,5)
    turn(q,[(.041,.707),(.066,.74),(.072,.764),(.064,.786),(.053,.79),(.032,.792)],
         STEEL,ALLOY,36)
    q.pipe((0.,0.,.787),(0.,0.,.797),.034,0x788481,ALLOY,n=28)
    ring(q,0.,0.,.797,.032,.0022,CHROME,ALLOY,28,6)
    orb(q,0.,0.,.797,.028,.028,.006,IVORY,ALLOY,24,7)
    for j in range(4):
        r=q.roll(O,(j+.183)*pi*.5)
        r.pipe((0.,.049,.786),(0.,.049,.792),.011,SEAL,TRIM,n=12)
        r.pipe((0.,.049,.791),(0.,.049,.801),.0077,CHROME,ALLOY,n=6)
    q.pipe((.114,.134,.773),(.109,.128,.798),.0047,SEAL,TRIM,n=8)
