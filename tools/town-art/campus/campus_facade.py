"""Two complete, open elevations on the measured 4 m grid."""
from math import cos, pi, sin
from campus_stock import (
    BONE,BRASS,COPPER,CREAM,DEEP,HAZE,INK,JADE,MINT,OUTHOUSE,SEAL,SLATE,STEEL,
    VERDE,WARM,WORLD,ZINC,Frame,Timber,add,axes,box,mul,pin,pipe,rail,roll,screw,
    surround,tint,turn,
)

CHALK=('eee9db','f0ebdf','ece7db','ede8de')
STONE=('d5d1c3','d9d5c8','ded8c8','dad4c4')


def spandrel(m,f,y0,y1,w=3.998,x=0.,c=None):
    """A reinforced core with an outside course of porcelain and an inside plaster return."""
    h=y1-y0
    y=.5*(y1+y0)
    shallow=f.origin[2]==-98. and f.origin[0] in (82.,90.) and y<2.3
    box(m.cast,f,'f1ebd9',(x,y,.005 if shallow else -.005),(w,h,.158 if shallow else .178))
    box(m.clay,f,c or m.rng.choice(CHALK),(x,y,.098),(w-.003,h-.007,.039))


def window(m,x,z,y):
    back=z==-98
    f=Frame((x,y,z),pi if back else 0.)
    m.windows.append((x,y+1.836,z))
    spandrel(m,f,.004,.888)
    spandrel(m,f,2.773,3.408)
    # Deep reveals with a runner and weeps. The inner lip of the frame
    # remains outside both curtain banks; their attachment is independent.
    pocket=back and y==0 and x in (82.,90.)
    rail(m.cast,f,'dad7c7',(0,.885,.033 if pocket else .018),(3.941,.076,.218 if pocket else .235),.006)
    rail(m.metal,f,'899994',(0,.901,.127),(3.919,.029,.129),.006)
    rail(m.paint,f,DEEP,(0,.873,.187),(3.924,.044,.021),.003)
    rail(m.metal,f,ZINC,(0,.932,.054),(3.789,.027,.107),.003)
    for u in (-1.277,0.,1.277):
        box(m.trim,f,INK,(u,.893,.194),(.057,.009,.013))
    surround(m.paint,f,'365653',0,1.836,0.,3.837,1.868,.058,.142,.004)
    surround(m.metal,f,'80938c',0,1.836,.071,3.848,1.881,.018,.023,.003)
    surround(m.trim,f,SEAL,0,1.836,.031,3.746,1.774,.018,.021,.002)
    rail(m.paint,f,'426962',(0,2.385,.004),(3.738,.062,.114),.004)
    for h in (2.347,2.424):
        box(m.trim,f,SEAL,(0,h,.014),(3.724,.014,.062))
    for u in (-.934,0.,.934):
        center=abs(u)<.01
        # Overlapping sashes meet in a double stile with a crescent latch.
        rail(m.paint,f,'375753',(u,1.837,.003),(.064 if center else .044,1.751,.083),.003)
        rail(m.metal,f,'7c918b',(u,1.655,.046),(.018,1.385,.013),.002)
        box(m.trim,f,INK,(u,1.84,-.017),(.078 if center else .062,1.751,.014))
        if center:
            box(m.metal,f,STEEL,(u,1.507,-.061),(.074,.133,.038),.005)
            pin(m.metal,f(.007,1.508,-.079),f(.007,1.508,-.091),.023,'d3d6ce',12)
            pipe(m.metal,[f(*p) for p in ((.007,1.508,-.089),(.042,1.507,-.099),
                 (.055,1.521,-.099),(.058,1.584,-.097))],.009,'bbc4be',8)
        else:
            box(m.metal,f,'8d9a91',(u,2.66,-.052),(.089,.045,.036),.005)
    # One continuous reflective plane on the same aperture as frontWindows.
    # The aluminium mullions actually divide it, no painted sky or room image.
    m.glass.face([f(u,h,0.) for u,h in ((-1.881,.946),(1.881,.946),
                 (1.881,2.726),(-1.881,2.726))],'cee1e1',f.z,
                 [(0.,1.),(1.,1.),(1.,0.),(0.,0.)],shades=[.891,.891,1.,1.])
    # Steel head flashing projects just enough to throw a narrow real shadow.
    rail(m.cast,f,'e8e4d6',(0,2.817,.077),(3.949,.089,.333),.007)
    rail(m.paint,f,MINT,(0,2.817,.239),(3.915,.061,.037),.005)
    rail(m.trim,f,SLATE,(0,2.791,.211),(3.862,.017,.025))
    if back:
        rail(m.metal,f,ZINC,(0,2.822,-.199),(3.929,.055,.049),.005)
        for u in (-1.818,1.818):
            box(m.paint,f,JADE,(u,2.822,-.143),(.088,.065,.114),.005)
    # A high horizontal grille is set in service bays rather than every window.
    if x in (18,34,78,94) and (back or y>1.):
        vent(m,f,1.253,.529,.131,.752,.338,5)
    for side in (-1.,1.):
        u=side*1.799
        box(m.paint,f,'658079',(u,2.397,.074),(.066,.095,.027),.004)
        screw(m,f,u,2.397,.088,.008)


def vent(m,f,x,y,z,w,h,n):
    box(m.trim,f,'30454a',(x,y,z),(w,h,.04))
    surround(m.metal,f,ZINC,x,y,z+.031,w+.02,h+.02,.023,.049,.003)
    for j in range(n):
        g=axes(f,x,y+(j+.5-n*.5)*(h-.019)/n,z+.031,0,.58)
        rail(m.paint,g,'7c948e',(0,0,0),(w-.028,.019,(h-.031)/n*1.414),.003)


def band(m,f,a,b,h,base=False):
    x=.5*(a+b);w=b-a
    if base:
        # Fine dark splash course above a cast toe, recessed caulk at the skirting.
        rail(m.cast,f,'969b91',(x,h+.106,.112),(w,.231,.136),.008)
        rail(m.paint,f,'657570',(x,h+.255,.122),(w,.072,.098),.004)
        rail(m.trim,f,'52605c',(x,h+.294,.144),(w-.006,.012,.038))
    else:
        rail(m.paint,f,VERDE,(x,h-.013,.104),(w,.285,.196),.009)
        rail(m.trim,f,'3f5555',(x,h-.158,.125),(w-.004,.021,.135),.003)
        rail(m.paint,f,'95aba1',(x,h+.124,.161),(w,.045,.147),.004)
        for j in range(round(w/4)):
            rail(m.paint,f,'7d978e',(a+4*j+.096,h,.207),(.03,.266,.019),.002)


def north_exit(m):
    # The moving classSlider leaves sweep on the inner side at z=-97.861.
    # Retain the 2.549 m throat and the original clear height above the leaves.
    f=Frame((86.,0.,-98.))
    for s in (-1.,1.):
        x=1.634*s
        box(m.cast,f,'d8d3bf',(x,1.271,-.034),(.717,2.555,.182))
        box(m.clay,f,'d5d4c1',(x,1.273,-.124),(.699,2.545,.041))
        rail(m.paint,f,DEEP,(1.309*s,1.251,-.045),(.061,2.506,.198),.005)
        box(m.cast,f,'898f86',(x,.159,-.126),(.686,.317,.094),.009)
        rail(m.paint,f,MINT,(s*1.337,1.24,-.153),(.025,2.449,.021),.003)
    box(m.cast,f,'e8e4d4',(0,2.929,0),(3.994,.942,.194))
    rail(m.paint,f,JADE,(0,2.417,-.027),(2.731,.179,.281),.007)
    rail(m.metal,f,STEEL,(0,2.377,.139),(3.917,.064,.131),.004)
    rail(m.metal,f,'a8ac9d',(0,.012,.038),(2.546,.024,.218),.004)
    for y,xb,w,text in ((2.733,86.,1.931,(28.9,2.6,-13.754,31.1,2.89,-13.737)),
                        (2.997,83.,1.271,(26.48,2.867,-13.681,27.51,3.118,-13.665)),
                        (6.597,87.,1.271,(30.48,6.48,-13.681,31.51,6.719,-13.665))):
        outside=xb==86.
        z=.193 if outside else .266
        g=Frame((xb,y,-98.+z))
        for s in (-1.,1.):
            box(m.metal,g,STEEL,(s*w*.314,0.,-.106),(.086,.226,.167))
        box(m.paint,g,'315953',(0,0,.008),(w,.386,.09),.008)
        surround(m.brass,g,COPPER,0,0,.053,w-.034,.355,.011,.016)
        m.letters('schoolWing',OUTHOUSE,text,'f8e9bb')
    g=Frame((86.,2.819,-98.124),pi)
    vent(m,g,0,0,0,2.712,.481,7)


def wing(m):
    for back,z in ((False,-84.),(True,-98.)):
        f=Frame((56.,0.,z),pi if back else 0.)
        for h in (0.,3.6):
            for x in range(18,95,4):
                if h==0. and ((not back and x in (54,58)) or (back and x==86)):continue
                window(m,x,z,h)
            for j in range(21):
                x=-40+j*4
                if not back and h==0 and x==0:continue
                # Key into the inner wall thickness. Twelve-millimetre dark joint
                # and narrow return read between bays in the raking afternoon sun.
                # Shallow returns where the original gym doors slide behind
                # the two neighbouring bays. Keep the shoe lobby clear too.
                pocket=back and h==0 and x in (-32,-28)
                entry=not back and h==0 and abs(x)==4
                if entry:x*=1.0104
                box(m.cast,f,m.rng.choice(STONE),(x,h+1.713,.018 if pocket else -.002),
                    (.082 if entry else .172,3.421,.17 if pocket else .211))
                if entry:continue
                rail(m.cast,f,'e3decd',(x,h+1.82,.132),(.151,3.113,.115),.006)
                rail(m.trim,f,'888b80',(x,h+1.845,.191),(.014,2.96,.009))
        for a,b in (((-40.,-32.),(-28.,40.)) if back else ((-40.,-4.),(4.,40.))):
            band(m,f,a,b,0.,True)
        for y in (3.51,7.11):band(m,f,-40.,40.,y)
    north_exit(m)
    assert len(m.windows)==77


def side(m,f,length,roof=False):
    """An end elevation with express joints and ventilated service panels."""
    for y in ((0.,) if roof else (0.,3.6)):
        hi=3.144 if roof else 3.413
        box(m.cast,f,'ebe7d8',(0,y+hi*.5,-.009),(length,hi,.187))
        spans=4 if roof else 6
        unit=length/spans
        for k in range(spans):
            x=unit*(k+.5-.5*spans)
            box(m.clay,f,m.rng.choice(CHALK),(x,y+hi*.5,.093),(unit-.009,hi-.014,.039))
        for j in range(spans+1):
            x=(j-.5*spans)*unit
            rail(m.cast,f,'d8d4c5',(x,y+hi*.5,.116),(.174,hi-.004,.146),.007)
        if not roof:band(m,f,-length*.5,length*.5,y+3.51)
    band(m,f,-length*.5,length*.5,0,True)
    if not roof:
        for y in (2.367,5.967):
            for x in (-3.509,3.509):vent(m,f,x,y,.119,1.076,.752,10)
        return
    # Ventilation on the formerly blank stair enclosure. Slats stand off the
    # backing on side cheeks, with a folded head and hemmed lower return.
    for section in (-1.5,-.5,.5,1.5):
        x=section*length/4
        vent(m,f,x,2.161,.129,1.664,.889,9)
        rail(m.paint,f,JADE,(x,2.675,.217),(1.874,.078,.248),.009)
        rail(m.metal,f,STEEL,(x,1.679,.174),(1.738,.056,.151),.004)
        for t in (-1.,1.):
            rail(m.paint,f,'527369',(x+t*.861,2.175,.168),(.044,.98,.123),.005)
            pin(m.metal,f(x+t*.899,2.462,.118),f(x+t*.899,2.635,.283),.014,STEEL,10)
        rail(m.paint,f,DEEP,(x,2.161,.185),(.024,.877,.037),.003)
    # A capped conduit drops down the stair tower into the parapet-height
    # inspection cabinet. Both are kept on the face of the existing wall.
    x=length*.338
    for t in (-1.,1.):
        u=x+.065*t
        pipe(m.metal,[f(u,y,.141) for y in (.181,.92)],.019,'7e887d',12)
    box(m.metal,f,'727d78',(x,1.094,.166),(.471,.498,.123),.009)
    box(m.paint,f,'8ea095',(x,1.094,.23),(.438,.472,.033),.007)
    for t in (-1.,1.):
        screw(m,f,x+.169*t,1.274,.25)
        screw(m,f,x+.169*t,.912,.25)
    rail(m.trim,f,'394a43',(x+.129,1.092,.251),(.037,.124,.013),.003)
    for s in (-1.,1.):
        x=s*(length*.5-.096)
        pin(m.metal,f(x,.136,.237),f(x,3.214,.237),.048,'a3aeaa',16)
        for h in (.291,1.702,2.833):
            turn(m.paint,f(x,h,.237),f.y,[(-.024,.054),(.024,.054)],JADE,14)
            box(m.paint,f,VERDE,(x,h,.162),(.082,.064,.136),.005)


def pipe_run(m,x):
    f=Frame((x,0.,-83.489))
    turn(m.metal,f.origin,f.y,[(.014,.083),(.078,.083),(.124,.076),(.287,.076),
          (.301,.066),(6.81,.066),(6.911,.072),(6.986,.076)],'7e948c',20)
    for h in (.542,1.996,3.449,4.902,6.355):
        turn(m.paint,f.origin,f.y,[(h,.069),(h+.004,.079),(h+.011,.082),(h+.058,.082),
             (h+.064,.074),(h+.067,.069)],DEEP,20,False)
        rail(m.metal,f,STEEL,(0,h+.031,-.228),(.041,.039,.358),.004)
        box(m.metal,f,'919994',(0,h+.031,-.379),(.135,.112,.039),.005)
        for s in (-1.,1.):
            pin(m.metal,f(s*.077,h+.028,.001),f(s*.089,h+.028,.001),.014,ZINC,6,smooth=False)
    for h in (.248,2.638,5.016):
        turn(m.metal,f.origin,f.y,[(h,.067),(h+.012,.077),(h+.071,.077),(h+.081,.067)],ZINC,20,False)
    box(m.metal,f,STEEL,(0,6.934,0),(.244,.216,.192),.011)
    rail(m.paint,f,VERDE,(0,6.998,0),(.274,.033,.222),.003)


def eave(m,s,h):
    # Front cantilever terminates against the central portico with a collector,
    # outriggers and a bank of tilted solar fins below the steel nosing.
    f=OUTHOUSE
    x=s*22.68
    w=35.13
    rail(m.cast,f,'d5d6c9',(x,h,.645),(w,.142,1.284),.009)
    rail(m.paint,f,DEEP,(x,h+.008,1.277),(w+.02,.182,.147),.006)
    rail(m.paint,f,VERDE,(x,h+.072,1.335),(w+.04,.074,.059),.005)
    rail(m.metal,f,'8a9a94',(x,h+.119,1.314),(w+.034,.032,.151),.004)
    rail(m.paint,f,JADE,(x,h-.077,1.286),(w,.047,.164),.005)
    rail(m.trim,f,'606d66',(x,h-.073,1.079),(w,.023,.092),.003)
    for j in range(9):
        u=s*(6.998+j*3.895)
        rail(m.paint,f,ZINC,(u,h-.087,.735),(.063,.055,1.083),.004)
        if h<4:continue
        for k in range(3):
            y=h-.209-.164*k
            g=axes(f,u,y,1.23,0,.212)
            rail(m.paint,g,('66938b','7f9f91','547e73')[k],(0,0,0),(3.837,.043,.241),.009)
            rail(m.metal,g,'a8b4a7',(0,.002,.119),(3.826,.029,.016),.006)
        for t in (-1.,1.):
            v=u+1.736*t
            rail(m.paint,f,JADE,(v,h-.331,1.143),(.037,.55,.046),.005)
            pin(m.metal,f(v,h-.08,.806),f(v,h-.543,1.143),.015,STEEL,10)


def elevation(m):
    wing(m)
    for s in (-1.,1.):
        f=Frame((56+s*39.9,0.,-91.),s*pi/2)
        side(m,f,13.854)
        for y in (.143,3.743):
            rail(m.cast,f,'b9c1b0',(0,y,-.123),(13.746,.289,.068),.007)
        for h in (3.479,7.089):eave(m,s,h)
        for j in range(4):pipe_run(m,56+s*(16.367+6.869*j))
        for j in range(1,6):
            x=56+s*8*j
            g=Frame((x,0.,-84.))
            box(m.cast,g,'e3dece',(0,3.601,.493),(.184,7.217,.823),.009)
            rail(m.cast,g,'a3ada2',(0,.511,.493),(.221,1.025,.874),.011)
            rail(m.cast,g,'899288',(0,.129,.493),(.247,.249,.902),.009)
            rail(m.cast,g,'ced0c0',(0,3.56,.554),(.217,.337,.974),.007)
            for y in (1.019,3.375,3.733,6.785):
                rail(m.paint,g,'80998e',(0,y,.479),(.216,.049,.935),.007)
            rail(m.clay,g,'e8dbc5',(0,3.929,.896),(.121,5.803,.033),.004)
            rail(m.metal,g,ZINC,(0,7.19,.516),(.234,.124,.946),.005)
