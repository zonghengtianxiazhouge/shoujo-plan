"""Rest places, bench anchors and open-topped flower boxes on existing sockets."""
from math import pi
from random import Random

from campus_stock import (
    COPPER,DEEP,JADE,SEAL,VERDE,WARM,ZINC,Frame,Timber,Y,axes,box,pin,pipe,rail,screw,turn,
)


def bench(m,row,rng):
    _,x,y,z,yaw=row
    f=Frame((x,y,z),yaw)
    # Short cast shoes bear on the original paving or a pair of flush stone
    # strips. The bolt holes do not move when the seat/back is reclined.
    for s in (-1.,1.):
        u=s*.69
        if z!=-73.759:
            box(m.cast,f,'a8a599',(u,-.012,-.067),(.299,.039,.558),.007)
        box(m.trim,f,SEAL,(u,.013,-.067),(.161,.021,.43),.005)
        rail(m.paint,f,DEEP,(u,.038,-.067),(.175,.035,.456),.006)
        for t in (-1.,1.):
            v=-.067+t*.188
            pin(m.metal,f(u,.054,v),f(u,.062,v),.026,ZINC,10)
            pin(m.metal,f(u,.061,v),f(u,.073,v),.015,'8b8e80',6,smooth=False)
        # Paired curved legs with a subtle cast cross stay and separate
        # mounting cleats. Gold washers echo the gate and clock fittings.
        for t in (-1.,1.):
            pipe(m.paint,[f(u,h,-.067+t*v) for h,v in (
                (.052,.109),(.133,.088),(.208,.054),(.261,.065),(.337,.156))],.036,JADE,10)
            pin(m.paint,f(u,.043,-.067+t*.109),f(u,.094,-.067+t*.097),.045,DEEP,10)
        pin(m.paint,f(u,.194,.018),f(u,.194,-.155),.021,DEEP,10)
        rail(m.paint,f,DEEP,(u,.342,-.034),(.126,.054,.439),.009)
        rail(m.paint,f,VERDE,(u,.368,-.034),(.142,.019,.43),.006)
        pipe(m.paint,[f(u,h,v) for h,v in ((.277,-.152),(.336,-.211),(.382,-.241),
                    (.425,-.252),(.521,-.26),(.854,-.314))],.027,DEEP,10)
        for v,h in ((-.244,.404),(-.313,.852)):
            pin(m.brass,f(u-.032,h,v),f(u+.032,h,v),.013,COPPER,8)
        rail(m.paint,f,JADE,(u,.303,-.059),(.064,.042,.303),.008)
    rail(m.paint,f,DEEP,(0,.263,-.068),(1.399,.067,.082),.008)
    if z==-73.759:
        # The six benches directly facing the lawn use short cast armrests.
        # Their saddle shoes are tied to the same two frame brackets.
        for s in (-1.,1.):
            u=s*.862
            rail(m.paint,f,DEEP,(s*.778,.341,.046),(.223,.043,.088),.006)
            pipe(m.paint,[f(u,h,v) for h,v in ((.429,.068),(.567,.064),
                 (.609,.049),(.627,.017),(.635,-.141),(.628,-.178),(.597,-.198))],.023,JADE,12)
            pin(m.paint,f(u,.422,.068),f(u,.439,.068),.044,DEEP,16)
            pin(m.brass,f(u,.437,.068),f(u,.447,.068),.027,COPPER,16)
            pin(m.paint,f(u,.579,-.212),f(u,.597,-.179),.043,DEEP,12)
            g=axes(f,u,.642,-.064,yaw=s*pi*.5)
            rail(Timber(m.wood,g,False),g,'c78b58',(0,.012,0.),(.241,.033,.067),.009)
            for dx in (-.081,.081):
                turn(m.metal,g(dx,.028,0.),Y,[(-.003,.007),(.002,.006)],'9c9a87',8)
    for j in range(5):
        z=-.179+j*.081
        rail(Timber(m.wood,f,False),f,rng.choice(WARM),(0,.401,z),(1.929,.052,.074),.008)
        for u in (-.69,.69):
            turn(m.metal,f(u,.427,z),Y,[(-.004,.008),(.001,.008),(.002,.005)],'a39b82',8)
    back=axes(f,0,.675,-.241,pitch=-.157)
    for s in (-1.,1.):
        rail(m.paint,back,JADE,(s*.69,-.008,-.032),(.096,.419,.024),.006)
    for j in range(4):
        y=(j-1.5)*.109
        rail(Timber(m.wood,back,False),back,rng.choice(WARM),(0,y,.003),(1.928,.097,.044),.009)
        for s in (-1.,1.):
            screw(m,back,s*.69,y,.025,.009,True)
    # A replaceable aluminium inventory tag, only on the rear stay.
    box(m.metal,back,ZINC,(.69,.076,-.047),(.078,.113,.008),.002)
    for j,w in enumerate((.039,.054,.051)):
        box(m.paint,back,DEEP,(.69,.093-.013*j,-.052),(w,.006,.003))


def flower_box(m,row,rng):
    _,x,y,z,yaw=row
    f=Frame((x,.012,z),yaw)
    for s in (-1.,1.):
        rail(m.trim,f,'413a31',(s*.451,.034,0.),(.083,.075,.493),.009)
    box(m.trim,f,'54473b',(0,.22,0),(1.264,.337,.441))
    # The soil is inset below both the metal liner and the cedar lip.
    box(m.cast,f,'6d543d',(0,.398,0),(1.236,.064,.419),.007)
    for j in range(56):
        u=rng.uniform(-.57,.57)
        v=rng.uniform(-.177,.177)
        r=rng.uniform(.008,.028)
        g=axes(f,u,.429,v,yaw=rng.uniform(0.,pi))
        box(m.cast,g,rng.choice(('68533f','79604b','946d4d')),(0.,0.,0.),
            (r*1.682,.012,r),.003)
    for s in (-1.,1.):
        for axis in (0,1):
            g=axes(f,0.,0.,0.,yaw=axis*pi*.5+(pi if s<0 else 0.))
            w,d=(1.309,.242) if not axis else (.438,.65)
            rail(m.paint,g,DEEP,(0,.241,d-.024),(w,.384,.023),.006)
            for k in range(5):
                rail(Timber(m.wood,g,False),g,rng.choice(WARM),(0,.087+.081*k,d),(w,.078,.043),.005)
            rail(m.paint,g,JADE,(0,.454,d-.005),(w+.008,.027,.067),.004)
            rail(m.metal,g,'809085',(0,.468,d+.016),(w+.009,.009,.018),.002)
        for t in (-1.,1.):
            u,v=s*.597,t*.249
            rail(m.paint,f,DEEP,(u,.246,v),(.066,.411,.024),.005)
            g=axes(f,u,0.,v,0. if t>0 else pi)
            for h in (.087,.41):screw(m,g,0.,h,.012,.011,True)


def rest(m):
    rng=Random(763312)
    for row in m.sites:
        if row[0]=='bench':bench(m,row,rng)
        if row[0]=='streetPlanter':flower_box(m,row,rng)
