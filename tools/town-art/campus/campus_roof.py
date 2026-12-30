"""Accessible roof, perimeter guard and working service structures."""
from math import atan2,cos,hypot,pi,sin,tau
import shapely as sg

from campus_stock import (
    BONE,BRASS,COPPER,CREAM,DEEP,HAZE,INK,JADE,MINT,OUTHOUSE,SEAL,SLATE,STEEL,
    VERDE,WARM,WORLD,ZINC,Frame,Y,add,axes,box,mul,pin,pipe,rail,roll,screw,
    surround,tint,turn,
)
from campus_facade import side,vent
from campus_ground import flat


def stair_exit(m):
    for s in (-1.,1.):
        x=84.947 if s<0 else 89.074
        f=Frame((x,7.2,-91.),s*pi/2)
        side(m,f,9.397,True)
    f=Frame((87.,7.2,-91.))
    box(m.clay,f,CREAM,(0,1.563,-4.736),(4.389,3.123,.213),.009)
    box(m.cast,f,'c9c4b4',(0,.156,-4.751),(4.401,.312,.272),.009)
    g=axes(f,0,0,-4.839,pi)
    for t in (-1.,1.):vent(m,g,t*.922,2.162,.008,1.286,.812,9)
    box(m.cast,f,'e0dace',(0,2.873,4.591),(4.031,.602,.197),.009)
    for s in (-1.,1.):
        x=1.769*s
        box(m.clay,f,'d9d2b9',(x,1.558,4.603),(.539,3.104,.21),.006)
        rail(m.paint,f,JADE,(s*1.546,1.319,4.609),(.079,2.629,.275),.007)
        rail(m.paint,f,DEEP,(x,.13,4.625),(.535,.261,.236),.006)
        box(m.paint,f,'39645d',(s*1.761,2.231,4.741),(.174,.338,.08),.009)
        rail(m.opal,f,'efe4bf',(s*1.761,2.232,4.783),(.132,.263,.036),.007)
    rail(m.paint,f,JADE,(0,2.568,4.622),(3.225,.112,.224),.004)
    box(m.paint,f,DEEP,(0,2.876,4.721),(1.441,.419,.109),.007)
    surround(m.brass,f,COPPER,0,2.876,4.778,1.39,.369,.014,.016)
    m.letters('schoolWing',OUTHOUSE,(29.94,9.9,-2.23,32.,10.26,-2.212),BONE)
    box(m.paint,f,'739087',(0,3.236,-.002),(4.832,.194,10.079),.009)
    for s in (-1.,1.):
        rail(m.paint,f,DEEP,(s*2.391,3.222,0),(.087,.242,10.104),.008)
        rail(m.metal,f,ZINC,(s*2.427,3.307,0),(.054,.061,10.142),.004)
        rail(m.paint,f,DEEP,(0,3.218,s*5.019),(4.887,.253,.099),.008)
    for j in range(12):
        rail(m.metal,f,'8e9c94',((j-5.5)*.418,3.351,.0),(.027,.045,10.041),.005)


def mesh(m,f,span,base):
    """Rigid rod mesh, two offset families of diagonals in individual frames."""
    length=2.*span
    z=.0
    rail(m.cast,f,'c4c2b5',(0,base*.5,0),(length,base,.221),.008)
    rail(m.trim,f,'546962',(0,base-.032,0),(length,.039,.242),.003)
    rail(m.paint,f,'80968f',(0,base-.001,0),(length,.077,.307),.007)
    rail(m.cast,f,'999e91',(0,.091,.094),(length,.194,.09),.009)
    for j in range(span+1):
        x=-span+2*j
        box(m.metal,f,'86958e',(x,base+.048,0),(.136,.035,.177),.005)
        rail(m.paint,f,JADE,(x,base+.841,0),(.052,1.634,.057),.004)
        box(m.paint,f,MINT,(x,base+1.662,0),(.069,.043,.073),.006)
        for h in (.119,1.54):
            box(m.metal,f,'819589',(x,base+h,0),(.082,.059,.073),.005)
    for h in (.083,1.626):
        rail(m.paint,f,JADE,(0,base+h,0),(length,.042,.045),.004)
    for j in range(span):
        centre=1.+2*j-span
        for s in (-1,1):
            for k in range(-8,9):
                x=.205*k
                low=max(-.768,-.982-x);high=min(.768,.982-x)
                if high-low<.038:continue
                h=(low+high)*.5
                g=roll(f,centre+s*(x+h),base+.857+h,s*.0041,s*pi/4)
                box(m.paint,g,'5c7972',(0.,0.,0.),((high-low)*1.41421356,.0076,.0068))


def water_tank(m):
    f=Frame((22.619,7.231,-93.518))
    for s in (-1,1):
        x=s*1.44;z=s*1.356
        for t in (-1,1):
            box(m.cast,f,'b7b7a9',(x,.117,1.356*t),(.436,.277,.447),.014)
            box(m.metal,f,'78857c',(x,.277,1.356*t),(.31,.056,.297),.006)
            rail(m.metal,f,STEEL,(x,1.138,1.356*t),(.187,1.732,.18),.009)
            pin(m.metal,f(x,.272,1.356*t),f(-x,1.935,1.356*t),.026,STEEL,12)
            pin(m.metal,f(x,.282,1.356*t),f(x,1.931,-1.356*t),.027,ZINC,12)
        rail(m.metal,f,SLATE,(0,2.023,z),(3.759,.216,.196),.007)
        rail(m.metal,f,SLATE,(s*1.734,2.029,0.),(.155,.212,3.518),.006)
    box(m.paint,f,'afbaaf',(0,3.086,0.),(3.353,1.912,3.061),.055)
    for k in range(4):
        width=3.342 if k%2==0 else 3.047
        g=axes(f,0,0,0,k*pi/2)
        depth=1.525 if k%2==0 else 1.676
        unit=width*.25
        for i in range(4):
            for j in range(2):
                x=(i-1.5)*unit;y=2.622+j*.925
                box(m.paint,g,'e0e0cc',(x,y,depth+.013),(unit-.026,.903,.057),.018)
                box(m.paint,g,'e1e1cf',(x,y,depth+.041),(unit-.173,.727,.052),.021)
                turn(m.paint,g(x,y,depth+.058),g.z,[(0.,.296),(.019,.267),(.031,.172),(.032,.126)],'d6d9c5',24)
                for t in (-1.,1.):
                    pin(m.metal,g(x+t*(unit*.5-.058),y+.389,depth+.021),
                        g(x+t*(unit*.5-.058),y+.389,depth+.052),.013,STEEL,6,smooth=False)
        for h in (2.136,3.094,4.023):
            rail(m.metal,g,'96a495',(0.,h,depth+.043),(width+.105,.061,.067),.008)
    box(m.paint,f,'cbd2c3',(0.,4.041,0.),(3.5,.084,3.204),.013)
    turn(m.metal,f(.204,4.058,.057),Y,[(0.,.362),(.065,.362),(.114,.381),(.135,.367)],STEEL,36)
    pipe(m.metal,[f(-.883,4.077,-.641),f(-.883,4.273,-.641),f(-.883,4.352,-.582),
          f(-.883,4.352,-.39),f(-.883,4.276,-.316),f(-.883,4.173,-.316)],.046,'93a499',16)
    for s in (-1.,1.):
        x=-1.113+s*.248
        rail(m.metal,f,STEEL,(x,2.263,1.96),(.049,4.481,.053),.004)
        for h in (.279,2.03,4.012):
            rail(m.metal,f,SLATE,(x,h,1.717),(.049,.052,.457),.004)
    for q in range(13):
        rail(m.metal,f,'9ba7a0',(-1.113,.223+q*.336,1.957),(.576,.034,.046),.004)
    for x in (.537,1.127):
        pipe(m.metal,[f(x,1.927,.281),f(x,.631,.281),f(x,.519,.382),f(x,.516,.941),f(x,.417,1.04),
             f(x,-.018,1.04)],.063,STEEL,16)
        turn(m.paint,f(x,.913,.281),Y,[(0.,.088),(.069,.088),(.078,.067)],JADE,16)


def fan_bank(m):
    for i in range(6):
        x=30.509+i*2.831
        f=Frame((x,7.2065,-95.829))
        box(m.paint,f,'c8cec3',(0,.684,0),(2.242,1.193,1.591),.018)
        for s in (-1.,1.):
            box(m.cast,f,'9ca098',(s*.817,.068,0.),(.327,.139,1.603),.011)
            vent(m,f,.521*s,.671,.803,.917,.923,10)
            box(m.paint,f,'d0d3c9',(s*1.127,.698,0),(.042,1.065,1.436),.009)
            for t in (-1.,1.):
                screw(m,f,s*1.025,.681+t*.427,.809,.014)
            p=f(.535*s,1.276,0)
            turn(m.trim,p,Y,[(0,.46),(.023,.46),(.024,.438)],'354449',32)
            turn(m.metal,p,Y,[(.018,.462),(.041,.462),(.041,.435),(.018,.435)],ZINC,36,False)
            for k in range(5):
                a=k*tau/5
                g=Frame(add(p,(.271*cos(a),.028,.271*sin(a))),-a)
                box(m.paint,g,'60716d',(0.,0.,0.),(.283,.012,.126),.004)
            turn(m.metal,p,Y,[(.021,.144),(.036,.144),(.046,.129)],STEEL,16)
            for k in range(5):
                g=Frame(add(p,(0,.054,0)),k*pi/5)
                rail(m.metal,g,ZINC,(0,0,0),(.919,.016,.014),.001)
            for r in (.178,.293,.396):
                turn(m.metal,p,Y,[(.042,r),(.056,r),(.056,r-.012),(.042,r-.012)],ZINC,32,False)
        for k in range(2):
            x=.115+.156*k
            pipe(m.metal,[f(x,.569,.801),f(x,.561,.977),f(x,.438,1.082),f(x,.216,1.095),
                f(x,.141,1.373)],.036,'b7b8ae',10)
    # Conduits terminate in the original riser footprint at the last bay.
    f=Frame((36.56,7.2,-94.349))
    rail(m.cast,f,'aab3a9',(0,.117,0),(15.68,.241,.317),.009)
    rail(m.metal,f,'a3afa9',(0,.271,0),(15.679,.099,.321),.009)
    for k in range(10):
        box(m.paint,f,'71867d',((k-4.5)*1.523,.267,0),(.057,.129,.339),.006)


def deck(m):
    # Expansion seams are flush. Keep the original 3 x 8 m stairwell entirely open.
    slab=sg.box(16.,-98.,96.,-84.).difference(sg.box(85.5,-95.,88.5,-87.))
    panels=[]
    for i in range(27):
        for j in range(6):
            x=16.+i*3.
            z=-84.-j*2.4
            tile=sg.box(x+.014,z-2.386,x+2.986,z-.014).intersection(slab)
            flat(m.cast,tile,7.215,m.rng.choice(('bcbfb9','c7c8c1','c5c6bf','c0c2bd')))
            panels.append(tile)
    gaps=slab.difference(sg.union_all(panels))
    flat(m.trim,gaps,7.215,'8a9891')
    assert abs(1096.-sum(p.area for p in panels)-gaps.area)<1.e-6
    for s in (-1.,1.):
        mesh(m,Frame((56.,7.2,-84.078 if s>0 else -97.934),0. if s>0 else pi),40,.576)
        mesh(m,Frame((56.+39.912*s,7.2,-91.),s*pi/2),7,.506)
    for x in (24.139,85.143):
        f=Frame((x,7.218,-85.028))
        box(m.trim,f,INK,(0,.057,0.),(.698,.111,.573),.021)
        for i in range(12):
            rail(m.metal,f,'788b85',((i-5.5)*.057,.119,0),(.029,.029,.578),.005)
        for s in (-1.,1.):
            rail(m.metal,f,'82908b',(0,.094,s*.267),(.704,.077,.048),.007)
    stair_exit(m)
    water_tank(m)
    fan_bank(m)
