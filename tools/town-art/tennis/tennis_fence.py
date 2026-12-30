"""Four open double wickets, formed chain link and a numbered court plaque.
All vertical structures stay on the existing 84 mm perimeter strips."""
from math import cos,pi,sin,tau
from tennis_stock import (MID,BED,Frame,Y,add,axes,mul,pin,pipe,turn,rail,box,
                          screw,POLY,JADE,PINE,BOTTLE,CREAM,IVORY,NICKEL,
                          ZINC,RUBBER,GOLD,IRON,INK)

LETTERS={
    'A':(((0,0),(.41,1),(.59,1),(1,0)),((.24,.42),(.76,.42))),
    'O':(((.24,0),(.76,0),(1,.23),(1,.77),(.76,1),(.24,1),(0,.77),(0,.23),(.24,0)),),
    'N':(((0,0),(0,1),(1,0),(1,1)),),
    'I':(((.5,0),(.5,1)),((.1,1),(.9,1)),((.1,0),(.9,0))),
    'W':(((0,1),(.22,0),(.5,.55),(.78,0),(1,1)),),
}


def identity(m,f,number):
    """Baked enamel with a ball seam crest, monoline name and large formed figures."""
    rail(m.paint,f,BOTTLE,(0.,0.,0.),(.824,.352,.033),.008)
    rail(m.metal,f,'94a49d',(0.,.174,0.),(.838,.013,.044),.003)
    for s in (-1,1):
        g=axes(f,0.,0.,0.,0. if s>0 else pi)
        rail(m.paint,g,'275952' if number==1 else '345269',
             (0.,0.,.017),(.804,.329,.008),.0035)
        rail(m.paint,g,GOLD,(-.071,0.,.021),(.007,.237,.003),.0011)
        # A compact crest and custom letters shared with neither fonts nor decals.
        pin(m.paint,g(-.229,.036,.020),g(-.229,.036,.022),.074,'d0d893',36)
        for r in (-1,1):
            pipe(m.paint,[g(-.229+r*(.024+.027*(j/7)**2),.036+.0073*j,.0227)
                            for j in range(-7,8)],.0032,IVORY,6)
        for i,char in enumerate('AONIWA'):
            for path in LETTERS[char]:
                pipe(m.paint,[g(-.35+.042*i+x*.026,-.106+y*.038,.022) for x,y in path],
                     .0029,CREAM,5)
        p=[g(.068+.061*cos(i*tau/28),.091*sin(i*tau/28),.021) for i in range(28)]
        pipe(m.paint,p,.014,IVORY,9,True)
        if number==1:
            path=((.224,.061),(.274,.091),(.274,-.091))
        else:
            path=((.195,.054),(.204,.077),(.233,.092),(.284,.092),
                  (.316,.076),(.325,.043),(.306,.014),(.195,-.089),(.332,-.089))
        pipe(m.paint,[g(x,y,.022) for x,y in path],.014,IVORY,9)
        for x in (-.381,.381):
            for y in (-.132,.132):screw(m,g,x,y,.021,.006)


def panel(m,f,a,b,brace):
    # The chain-link fabric is a single optical sheet. In the gate pockets
    # the folded gate uses the same sheet, never two interfering grids.
    l,r=a+.018,b-.018
    bot,high=.171,3.392
    uv=[(x/.418,-y/.337) for x,y in ((l,bot),(r,bot),(r,high),(l,high))]
    m.fence.face([f(x,y,0.) for x,y in ((l,bot),(r,bot),(r,high),(l,high))],
                 '406758',f.z,uv)
    for y,rad in ((.165,.022),(1.735,.0075),(3.398,.025)):
        pin(m.paint,f(a,y,.0),f(b,y,.0),rad,PINE if y<2. else JADE,14 if y!=1.735 else 7)
    rail(m.paint,f,BOTTLE,((a+b)*.5,.074,0.),(b-a,.105,.024),.004)
    rail(m.paint,f,JADE,((a+b)*.5,.124,0.),(b-a,.013,.032),.003)
    if brace:
        # A tension bar and the adjustable threaded sleeve are set behind
        # the fabric at the end of each run, inside the existing outline.
        l,r=(l+.023,r-.023) if brace==1 else (r-.023,l+.023)
        A=f(l,.237,-.019)
        B=f(r,3.322,-.019)
        axis=tuple(u-v for u,v in zip(B,A))
        pin(m.metal,A,B,.007,IRON,8)
        turn(m.paint,A,axis,[(.154,.012),(.182,.017),(.372,.017),(.406,.012)],
             JADE,8,smooth=False)
    for anchor,side in ((a,1),(b,-1)):
        x=anchor+.047*side
        pin(m.paint,f(x,.15,0.),f(x,3.403,0.),.006,PINE,7)
        for y in (.281,1.736,3.246):
            rail(m.paint,f,JADE,(anchor+.029*side,y,0.),(.058,.022,.029),.002)
            pin(m.metal,f(anchor+.046*side,y,-.016),f(anchor+.046*side,y,.016),.007,ZINC,7)


def jamb(m,f,x,heavy):
    width=.035 if heavy else .03
    turn(m.paint,f(x,.0,0.),Y,[(.011,width),(.222,width),(.236,width-.002),
               (3.431,width-.002)],JADE,16)
    turn(m.paint,f(x,.0,0.),Y,[(.017,.040),(.04,.040),(.051,.038),(.226,.038),(.232,.036)],
         BOTTLE,16)
    for y in ((.252,1.724,3.246) if heavy else (.237,3.27)):
        turn(m.paint,f(x,y,0.),Y,[(0.,width+.003),(.033,width+.003)],PINE,16)
    turn(m.metal,f(x,3.414,0.),Y,[(0.,width+.003),(.017,width+.003),
           (.023,width+.001),(.026,.021)],'82968e',16)
    if heavy:
        turn(m.paint,f(x,1.336,0.),Y,[(0.,.037),(.061,.037)],'d5af5a',16)
        turn(m.paint,f(x,1.407,0.),Y,[(0.,.037),(.021,.037)],CREAM,16)


def wicket(m,f,x,direction):
    """Half of the 4 m gate held open, frame nested against the next bay."""
    w=1.963
    c=x+w*.5*direction
    # Rolled leaf, kicker and mounted latch, all parked beside the route.
    for y in (.186,1.127,2.211):
        rail(m.paint,f,JADE,(c,y,.019),(w,.043,.036),.004)
    rail(m.paint,f,'386965',(c,.319,.016),(w-.034,.238,.014),.005)
    for u in (x+.067*direction,x+(w-.021)*direction):
        rail(m.paint,f,JADE,(u,1.193,.018),(.041,2.066,.032),.003)
    for y in (.54,1.951):
        rail(m.metal,f,IRON,(x+.04*direction,y,.0),(.077,.036,.057),.005)
        turn(m.metal,f(x+.06*direction,y,.012),Y,[(-.069,.013),(-.052,.018),
             (.049,.018),(.053,.012),(.069,.012)],ZINC,10)
    v=x+(w-.111)*direction
    rail(m.paint,f,PINE,(v,1.068,.011),(.131,.202,.022),.005)
    pipe(m.metal,[f(v,y,z) for y,z in ((1.006,.009),(1.006,.028),(1.019,.033),
         (1.112,.033),(1.126,.028),(1.126,.013))],.0072,ZINC,9)
    for y in (1.014,1.113):screw(m,f,v-.037*direction,y,.023,.007)
    rail(m.paint,f,'527973',(v,.35,.021),(.147,.062,.014),.005)
    for i in (-1.,0.,1.):
        rail(m.paint,f,NICKEL,(v+.041*i,.35,.029),(.025,.024,.003),.0011)


def fence(m):
    for s in (-1,1):
        for t in (-1,1):
            # Offset the corner inside both surveyed strips. The old school
            # pedestrian wicket at x=6.354 remains independent.
            c=Frame((26.42+s*19.977,0.,MID+t*19.977))
            turn(m.paint,c.origin,Y,[(.0,.023),(.223,.023),(.231,.022),
                 (3.447,.022),(3.454,.019)],PINE,16)
        for side in (False,True):
            f=Frame((26.42+s*20.,0.,MID),pi/2) if side else Frame((26.42,0.,MID+s*20.))
            skip=4 if side else 2
            def pos(k):
                x=-20.+k*4.
                if k in (0,10):return x*.99885
                if k==skip:return x-.041
                if k==skip+1:return x+.041
                return x
            for k in range(10):
                if k==skip:continue
                brace=1 if k==0 else -1 if k==9 else 0
                panel(m,f,pos(k),pos(k+1),brace)
            for k in range(1,10):jamb(m,f,pos(k),k in (skip,skip+1))
            wicket(m,f,pos(skip),-1)
            wicket(m,f,pos(skip+1),1)
            if not side:
                identity(m,axes(f,-13.048,1.673,.0),1)
                identity(m,axes(f,7.204,1.673,.0),2)
