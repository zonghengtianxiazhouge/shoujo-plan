"""Lightweight translucent roofs on the measured parking and cloister posts."""
from math import cos,pi,sin
from campus_stock import (
    COPPER,DEEP,INK,JADE,MINT,SEAL,SLATE,STEEL,VERDE,ZINC,
    Frame,Y,add,axes,box,fluorescent,mul,pin,pipe,rail,roll,screw,turn,
)


def sheet(m,f,w,d,tint):
    """Single optical sheet, with real formed edge and glazing beads on the beams."""
    m.canopy.face([f(x*.5*w,0,z*.5*d) for x,z in ((-1,-1),(1,-1),(1,1),(-1,1))],
                  tint,f.y,[(0,0),(1,0),(1,1),(0,1)],shades=[.944,.944,1.,1.])


def shoe(m,f,w,d,h):
    box(m.cast,f,'b6b4a7',(0,h*.46,0),(w,h*.97,d),.009)
    box(m.cast,f,'cec9b8',(0,h*.91,0),(w+.011,.067,d+.009),.005)
    box(m.paint,f,DEEP,(0,h,0),(w-.018,.047,d-.018),.005)
    for s in (-1.,1.):
        for t in (-1.,1.):
            pin(m.metal,f(s*(.5*w-.032),h+.019,t*(.5*d-.032)),
                f(s*(.5*w-.032),h+.041,t*(.5*d-.032)),.012,ZINC,6,smooth=False)


def cloister(m):
    f=Frame((86.048,0.,-98.))
    for i in range(8):
        z=-1.6-3.506*i
        for s in (-1.,1.):
            x=s*1.867
            shoe(m,axes(f,x,0.,z),.239,.258,.493)
            rail(m.paint,f,VERDE,(x,1.836,z),(.134,2.692,.164),.004)
            rail(m.paint,f,JADE,(x,1.859,z+.079),(.066,2.631,.018),.003)
            for y in (2.603,3.021):
                box(m.paint,f,DEEP,(x,y,z),(.17,.112,.209),.006)
                screw(m,f,x,y,z+.106,.015)
            for t in (-1.,1.):
                pin(m.paint,f(x,2.606,z+t*.062),f(s*1.096,3.131,z+t*.062),.023,JADE,10)
                box(m.paint,f,JADE,(s*1.118,3.116,z+t*.062),(.127,.083,.049),.004)
            if i%3==0:
                # A downspout returns into the original post's concrete shoe.
                pipe(m.metal,[f(x+s*u,y,z) for u,y in
                             ((.074,.514),(.074,2.804),(.086,2.851),(.342,3.129),(.381,3.227))],.031,'839b92',12)
                for y in (.813,2.213):turn(m.paint,f(x+s*.074,y,z),f.y,[(0.,.038),(.044,.038)],DEEP,12)
        rail(m.paint,f,JADE,(0,3.14,z),(4.438,.121,.164),.009)
        if i%2:
            box(m.metal,f,ZINC,(0,3.106,z),(1.477,.052,.226),.005)
            fluorescent(m,axes(f,0,3.052,z))
    # Soft gable to two folded gutters with a translucent ridge.
    start=-.113
    bay=1.969
    for s in (-1.,1.):
        x=s*2.267
        rail(m.paint,f,JADE,(x,3.204,-13.828),(.131,.139,27.53),.006)
        rail(m.metal,f,MINT,(x+s*.042,3.275,-13.828),(.061,.039,27.58),.004)
        rail(m.paint,f,VERDE,(s*1.164,3.221,-13.828),(.062,.117,27.54),.005)
        for k in range(14):
            z=start-(k+.5)*bay
            g=roll(f,1.13*s,3.311,z,-s*.071)
            sheet(m,g,2.242,1.967,'b5d3d0')
            for u in (-.56,.56):
                rail(m.paint,g,'97aca3',(u,-.025,0),(.037,.054,1.964),.004)
            rail(m.metal,g,'88a59f',(0,.009,.982),(2.273,.044,.049),.003)
            for u in (-1.092,0.,1.092):
                pin(m.metal,g(u,.024,.982),g(u,.049,.982),.013,ZINC,8)
    rail(m.paint,f,JADE,(0,3.34,-13.828),(.112,.137,27.58),.006)
    rail(m.metal,f,'9eaea5',(0,3.414,-13.828),(.149,.033,27.61),.004)
    # Clear the working gym sliders. The return runs to the independent post.
    x=-4.767
    z=-22.001
    shoe(m,axes(f,x,0.,z),.231,.216,.361)
    rail(m.paint,f,JADE,(x,1.719,z),(.161,2.914,.148),.005)
    for k in range(4):
        v=-22.01-k*1.812
        rail(m.paint,f,JADE,(-3.552,3.12,v),(2.663,.112,.098),.007)
        if k<3:
            sheet(m,axes(f,-3.55,3.199,v-.906),2.45,1.805,'afcbc8')
    for u in (-4.821,-3.529,-2.321):
        rail(m.paint,f,VERDE,(u,3.181,-24.729),(.089,.144,5.589),.005)


def parking(m,x,z):
    f=Frame((x,0.,z))
    for s in (-1.,1.):
        u=2.431*s
        shoe(m,axes(f,u,0.,-1.073),.141,.148,.103)
        rail(m.paint,f,JADE,(u,1.128,-1.073),(.088,2.183,.109),.006)
        g=axes(f,u,2.337,0.,0.,-.082)
        rail(m.paint,g,JADE,(0,0,0),(.097,.112,2.981),.005)
        pin(m.paint,f(u,1.807,-1.055),f(u,2.346,.584),.039,VERDE,12)
        box(m.metal,f,STEEL,(u,1.853,-1.059),(.118,.176,.127),.006)
        screw(m,f,u,1.868,-.992,.014)
        rail(m.paint,f,DEEP,(0.,2.426+s*.119,s*1.438),(4.946,.131,.069),.007)
        rail(m.metal,f,MINT,(0.,2.482+s*.119,s*1.466),(4.948,.029,.051),.003)
    pipe(m.metal,[f(2.365,y,v) for y,v in ((.05,-1.084),(2.037,-1.084),(2.093,-1.112),
            (2.225,-1.39),(2.315,-1.424))],.029,STEEL,12)
    g=axes(f,0.,2.447,0.,0.,-.082)
    for k in range(12):
        u=(k-5.5)*.406
        sheet(m,axes(g,u,0,0),.405,2.883,'aecaca')
        rail(m.metal,g,'96ada5',(u-.203,.009,0),(.035,.064,2.919),.003)
    for v in (-.824,0.,.824):
        rail(m.paint,g,'72978b',(0.,-.048,v),(4.866,.081,.062),.004)
    for j in range(7):
        u=-2.063+j*.7
        rail(m.metal,f,'73857e',(u,.039,-.49),(.159,.047,.599),.005)
        for s in (-1.,1.):
            path=[f(u+.071*s,y,d) for y,d in ((.038,-.783),(.287,-.619),(.311,-.573),
                     (.279,-.516),(.034,-.197))]
            pipe(m.metal,path,.013,'859a91',10)
            for v in (-.706,-.263):
                pin(m.metal,f(u+.038*s,.059,v),f(u+.038*s,.071,v),.011,STEEL,6,smooth=False)


def shelters(m):
    cloister(m)
    for x in (15.831,20.799,25.767,30.735):
        for z in (-47.341,-65.413):parking(m,x,z)
