"""Copper and cedar entrance, with Aoniwa's original lettering and live clock."""
from math import cos, pi, sin, tau

from campus_stock import (
    BONE,BRASS,COPPER,CREAM,DEEP,HAZE,INK,JADE,MINT,OUTHOUSE,SEAL,SLATE,STEEL,
    VERDE,WARM,ZINC,Frame,Timber,axes,box,fluorescent,mul,pin,pipe,rail,roll,screw,surround,turn,
)
from campus_gate import badge,coping
from campus_facade import vent


def dial(m):
    # Hand pivots at z=-82.459, -82.406, -82.352 are animated by town time.
    # The hour hand clears the dial by 22 mm even at its thickest point.
    f=Frame((56.,8.134,-84.))
    turn(m.paint,f.origin,f.z,[(1.192,1.367),(1.226,1.47),(1.354,1.516),
        (1.421,1.516),(1.45,1.492)],DEEP,96)
    turn(m.brass,f.origin,f.z,[(1.43,1.49),(1.461,1.514),(1.512,1.514),(1.535,1.491),
        (1.535,1.402),(1.507,1.379),(1.467,1.379)],COPPER,112,False)
    turn(m.paint,f.origin,f.z,[(1.453,1.366),(1.464,1.384)],'fff7de',112)
    turn(m.trim,f.origin,f.z,[(1.461,1.408),(1.477,1.398),(1.477,1.365),(1.461,1.36)],INK,112,False)
    # A recessed annular diffuser returns light onto the dial, behind
    # the moving hands and beyond the ends of the raised minute marks.
    turn(m.paint,f.origin,f.z,[(1.464,1.374),(1.511,1.376),(1.515,1.342),
         (1.506,1.338),(1.503,1.341)],'716146',112,False)
    turn(m.opal,f.origin,f.z,[(1.503,1.341),(1.489,1.363)],'ffedce',112,False)
    # Recess the face of the supporting drum behind the ivory enamel.
    for k in range(60):
        a=k*tau/60
        major=k%5==0
        r=1.208 if major else 1.292
        g=roll(f,r*sin(a),r*cos(a),1.471,-a)
        box(m.paint,g,'294546',(0,0,0),(.087 if major else .029,.228 if major else .059,.011),.0025)
        if major:
            box(m.brass,g,'ca9b58',(0,-.122,.001),(.086,.026,.016),.002)
            screw(m,f,1.452*sin(a),1.452*cos(a),1.536,.019,True)
    turn(m.brass,f.origin,f.z,[(1.456,.103),(1.66,.103),(1.679,.086),(1.703,.048)],COPPER,36)
    pin(m.paint,f(0,0,1.7),f(0,0,1.71),.032,DEEP,12,smooth=False)


def service(m,g):
    """Two service panels viewed through the upstairs corridor glazing.
    The original sill and top flashing stay entirely on the glazing side.
    """
    for s in (-1.,1.):
        x=s*.972
        rail(m.metal,g,'8f9f95',(x,5.406,.018),(1.876,2.137,.042),.008)
        rail(m.paint,g,'a8b4a8',(x,5.417,.043),(1.793,2.074,.034),.005)
        surround(m.paint,g,DEEP,x,5.413,.066,1.588,1.735,.072,.047,.004)
        surround(m.metal,g,ZINC,x,5.413,.092,1.605,1.766,.027,.026,.003)
        box(m.trim,g,SEAL,(x,5.413,.073),(1.462,1.608,.036))
        box(m.paint,g,'74968a',(x,5.413,.092),(1.412,1.549,.035),.008)
        for h in (5.045,5.916):
            vent(m,g,x,h,.123,1.153,.421,7)
        for h in (4.879,5.951):
            pin(m.metal,g(x+s*.716,h-.091,.124),g(x+s*.716,h+.09,.124),.024,'c1c9bf',10)
            box(m.metal,g,ZINC,(x+s*.656,h,.118),(.118,.106,.021),.004)
            for k in (-1,1):screw(m,g,x+s*.634,h+.029*k,.129,.009)
        a=x-s*.578
        rail(m.paint,g,DEEP,(a,5.456,.125),(.128,.337,.019),.004)
        pipe(m.metal,[g(a,5.342,.133),g(a,5.366,.174),
                      g(a,5.548,.174),g(a,5.571,.133)],.014,'d2d5ca',10)
        turn(m.brass,g(a,5.596,.132),g.z,[(0,.016),(.007,.016)],COPPER,10)
        # A stamped manufacturer plate repeats the school's own crest and lettering.
        plaque=axes(g,x+.182*s,5.475,.118)
        box(m.metal,plaque,SLATE,(0.,0.,0.),(.843,.202,.022),.006)
        box(m.paint,plaque,DEEP,(0.,0.,.013),(.817,.18,.014),.004)
        badge(m,axes(plaque,-.29,0.,.022),.071)
        for i in (-1.,1.):
            screw(m,plaque,i*.381,0.,.023,.009,True)
        stamp=Frame(plaque(.09,-.936,-.238),axes=tuple(mul(u,.206) for u in (g.x,g.y,g.z)))
        m.letters('campusClock',stamp,(-1.2,4.4,1.28,1.2,4.68,1.298),'ead39f')
        for k in range(4):
            rail(m.brass,plaque,'d1b888',((k-1.5)*.121+.09,-.054,.021),(.107,.007,.003),0.)
        rail(m.paint,g,DEEP,(x,6.365,.091),(1.804,.038,.141),.005)
        rail(m.metal,g,ZINC,(x,6.341,.159),(1.806,.028,.019),.003)
        for u in (-.874,.874):
            for h in (4.604,5.384,6.188):
                screw(m,g,x+u,h,.061,.012)
    rail(m.metal,g,'bcc5b8',(0.,5.406,.037),(.081,2.143,.079),.006)


def tower(m):
    f=OUTHOUSE
    # The service louvres and dial face are a self-supporting pier on the
    # portico beam. The corridor windows behind it continue all the way across.
    box(m.cast,f,'d6d0c0',(0,6.992,.731),(4.125,6.794,.547),.013)
    box(m.paint,f,'224844',(0,6.972,1.062),(3.807,6.419,.158),.009)
    for j in range(23):
        x=(j-11)*.161
        rail(m.paint,f,'507e71',(x,7.045,1.183),(.062,6.191,.124),.005)
        rail(m.metal,f,'799484',(x-.018,7.045,1.241),(.011,6.161,.014),.003)
    for s in (-1.,1.):
        x=2.086*s
        box(m.cast,f,'e3dfd3',(x,6.976,.74),(.306,6.842,1.436),.015)
        rail(m.clay,f,'e9dfcb',(x,6.954,1.464),(.239,6.547,.038),.009)
        rail(m.brass,f,'b6975f',(s*1.902,6.964,1.371),(.061,6.589,.094),.007)
        for h in (3.833,6.426,9.783):
            box(m.cast,f,'c3c1ac',(x,h,.791),(.361,.241,1.445),.011)
            rail(m.metal,f,'748a7f',(x,h+.125,.789),(.379,.036,1.46),.003)
        for t in (-1.,1.):
            rail(m.metal,f,'b1b8a9',(x+s*.16*t,7.082,.737),(.04,6.329,.131),.005)
    for y,w,d,c in ((10.206,4.456,1.692,'c8bd9a'),(10.284,4.708,1.927,DEEP),
                    (10.358,4.735,1.956,VERDE)):
        box(m.paint,f,c,(0,y,.748),(w,.091,d),.011)
    coping(m,f,0,10.404,.748,4.914,2.018)
    g=Frame((56.,8.631,-83.544),pi)
    vent(m,g,0,.377,.063,3.604,1.837,16)
    box(m.paint,g,'3b645d',(0,-.832,.139),(3.68,.524,.127),.007)
    surround(m.metal,g,ZINC,0,-.838,.221,1.693,.467,.029,.068)
    for s in (-1.,1.):
        screw(m,g,s*.693,-.833,.205,.023,True)
    service(m,Frame((56.,0.,-83.544),pi))
    dial(m)
    badge(m,axes(f,0,5.793,1.313),.663)
    box(m.paint,f,'274c48',(0,4.907,1.249),(2.464,.348,.074),.011)
    for s in (-1.,1.):
        rail(m.brass,f,'d1b27c',(1.474*s,4.907,1.26),(.363,.026,.051),.006)
    m.letters('campusClock',f,(-1.2,4.4,1.28,1.2,4.68,1.298),'f3cd80',offset=(0,.36,0))


def canopy(m):
    f=OUTHOUSE
    # A timber-lined canopy cantilevers over the shoe-changing apron. Front
    # supports and the 8 m entrance stay precisely on the original columns.
    for s in (-1.,1.):
        x=4.39*s
        box(m.cast,f,'e3ddcc',(x,1.678,3.372),(.407,3.311,.419),.012)
        for y,h,w,c in ((.104,.209,.488,'6c7773'),(.544,.656,.456,'a5aea1'),(.886,.041,.47,'8b988a')):
            box(m.ashlar,f,c,(x,y,3.372),(w,h,w),.009)
        rail(m.clay,f,'eadfcc',(x,1.985,3.581),(.308,2.127,.048),.005)
        for y,w,h,c in ((.192,.477,.038,STEEL),(.941,.461,.057,JADE),
                        (2.996,.464,.066,VERDE),(3.113,.537,.168,DEEP)):
            box(m.paint,f,c,(x,y,3.372),(w,h,w),.009)
        box(m.metal,f,'9aa49a',(x,3.213,3.372),(.578,.057,.608),.009)
        for j in (-1.,1.):
            pin(m.metal,f(x+s*.158,2.793,3.38+j*.105),f(x+s*.618,3.243,3.381+j*.105),.031,VERDE,12)
        badge(m,axes(f,x,2.501,3.62),.117)
    box(m.cast,f,'a1ad9e',(0,3.413,1.847),(10.195,.266,3.846),.014)
    for j in range(25):
        z=.157+j*.147
        rail(Timber(m.wood,f,False),f,m.rng.choice(WARM),(0,3.261,z),(10.013,.043,.142),.004)
    for s in (-1.,1.):
        for x in (1.537,4.39):
            rail(m.paint,f,JADE,(s*x,3.256,1.864),(.081,.082,3.818),.004)
        rail(m.paint,f,'59857d',(5.064*s,3.421,1.893),(.132,.369,3.972),.009)
        rail(m.metal,f,'8f9f98',(5.119*s,3.44,1.879),(.041,.069,3.968),.004)
        rail(m.paint,f,DEEP,(0,3.314,1.879+s*1.852),(10.162,.167,.174),.014)
        rail(m.paint,f,MINT,(0,3.569,1.906+s*1.855),(10.294,.089,.149),.005)
    box(m.paint,f,JADE,(0,3.552,1.895),(10.248,.029,3.851),.004)
    for i in range(21):
        x=(i-10)*.494
        if abs(x)<2.3:continue
        rail(m.paint,f,VERDE,(x,3.586,1.864),(.039,.052,3.694),.006)
    for x in (-3.182,0.,3.182):
        fluorescent(m,axes(f,x,3.219,2.113))
    # Frame the clear opening above the original entry mat. The two lanterns
    # are carried on brackets, without putting new posts across the walk.
    # Keep the upper edge of the original staff-room sign in view from the court.
    box(m.cast,f,'e8dfcc',(0,3.061,-.004),(8.026,.69,.208))
    rail(m.paint,f,DEEP,(0,2.754,.033),(8.034,.088,.305),.007)
    box(m.trim,f,'425551',(0,2.989,.134),(7.931,.449,.097))
    for k in range(43):
        x=(k-21)*.182
        rail(Timber(m.wood,f,True),f,m.rng.choice(WARM),(x,2.997,.162),(.097,.358,.116),.005)
    for h in (2.813,3.198):
        rail(m.paint,f,JADE,(0,h,.181),(8.069,.081,.148),.007)
    for s in (-1.,1.):
        rail(m.paint,f,DEEP,(3.702*s,2.525,.124),(.208,.539,.156),.008)
        box(m.metal,f,STEEL,(3.702*s,2.748,.099),(.268,.129,.222),.006)
        pin(m.paint,f(3.74*s,2.467,.106),f(4.043*s,2.743,.106),.026,JADE,12)
        rail(m.paint,f,DEEP,(4.061*s,1.531,.106),(.116,3.048,.223),.009)
        rail(m.metal,f,'7b968b',(4.062*s,1.516,.217),(.041,2.71,.029),.004)
        rail(m.cast,f,'879288',(4.073*s,.157,.095),(.142,.298,.29),.006)
    # The original dimensional glyphs are lifted from the schoolWing alone.
    # Preserve full legibility while leaving breathing room for the crest.
    box(m.paint,f,'244643',(0,3.739,3.836),(6.674,1.036,.182),.018)
    box(m.paint,f,'315856',(0,3.739,3.942),(6.442,.918,.05),.009)
    surround(m.brass,f,'dcb977',0,3.739,3.942,6.513,.984,.029,.061,.005)
    surround(m.metal,f,'64897c',0,3.739,3.974,6.395,.873,.013,.026)
    rail(m.paint,f,'527d70',(0,4.293,3.889),(6.833,.082,.327),.008)
    rail(m.brass,f,BRASS,(0,4.249,4.038),(6.783,.036,.046),.004)
    for s in (-1.,1.):
        for t in (-1.,1.):screw(m,f,3.114*s,3.739+.352*t,3.969,.021,True)
    m.letters('schoolWing',f,(-3,3.4,3.963,3,4.1,3.983),'ffebbf',offset=(0,0,.0002))
