"""Rear service verandas. The shirt rail and its actions remain live."""
from craft import *
from foliage import plant
from thresholds import FASCIA
from infill_eaves import gutter, leader


def towelling(q,j,f):
    # A return passes over the pole to make the outside and inside continuous.
    # Both suspended edges have a bound hem; warps run across the *same* fold.
    c = (f.linen,0xF9E4C3,0xC08675)[j]
    length = .58-.089*j
    def vertex(u,t,r):
        x = .376*(u-.5)
        if -.03<t<.03:
            a = t*pi/.06
            return (x,r*cos(a),r*sin(a)),.986
        sign = -1 if t<0 else 1
        h = abs(t)-.03
        v = h/(length if sign>0 else length*.862)
        a = 13.91*u+j*.84+.481*v
        drift = (.012*cos(a)+.004*cos(a*2)+.016*sin(v*3.8))*min(1,v*3)
        y = -h+.011*sin(18*u+j)*v
        return (x,y,-.056*v+sign*r+drift),.849+.096*cos(a)-.116*v
    inner = .862*length
    steps = [-.03-(inner-.054)*v/7 for v in range(7,0,-1)]
    steps += [(i-4)*.0075 for i in range(9)]
    steps += [.03+(length-.054)*v/9 for v in range(1,10)]
    # The long drop is seen from the *inside* when looking in from the garden.
    # Give the weave a 4 mm return, including the bend over the 17 mm rail.
    # Weave the contrasting yarn into the rows rather than laying cords on top.
    cuts = (.041,.034,.028,.022,.006,0.)
    steps = [-.03-inner+t for t in cuts[::-1]]+steps+[.03+length-t for t in cuts]
    stripe = IVORY if not j%2 else f.hue
    edge = tone(c,.716)
    hem = (edge,c,stripe,c,stripe)
    inks = hem+(c,)*(len(steps)-1-2*len(hem))+hem[::-1]
    outer, lining = ([[vertex(1-i/24,t,r) for i in range(25)] for t in steps]
                     for r in (.023,.019))
    start = 0
    for stop, ink in enumerate(inks,1):
        if stop<len(inks) and ink==inks[stop]:
            continue
        q.patch(outer[start:stop+1],ink,'fabric')
        q.patch(lining[start:stop+1][::-1],ink,'fabric')
        start = stop
    q.patch([lining[0],outer[0]],edge,'fabric')
    q.patch([outer[-1],lining[-1]],edge,'fabric')
    for side in (0,-1):
        rim = [[row[side] for row in skin] for skin in (outer,lining)]
        q.patch(rim[::-1] if side else rim,edge,'fabric')
    for s in (-1,1):
        peg = q.roll((s*.141,.022,0),.093*sin(s+j))
        for sign in (-1,1):
            peg.tilt((0,0,sign*.023),-sign*.157).box(0,.003,0,.018,.088,.014,
                                                     f.oak if j==1 else IVORY,'wood',bevel=.004)
        peg.pipe((-.012,.015,0),(.012,.015,0),.012,BRASS,'satin',n=8)


def hanger(p,x,y,z,f):
    q = p.local((x,0,z))
    roof = 2.649+(z+.867)*.071
    q.box(0,roof-.025,0,.128,.055,.116,f.walnut,'wood',bevel=.008)
    q.box(0,roof-.056,0,.103,.023,.079,FASCIA[f.index],bevel=.004)
    column(q,0,y,0,.009,roof-y-.041,NICKEL,'metal',8)
    for h in (y,roof-.087):
        column(q,0,h-.011,0,.023,.046,FASCIA[f.index],'metal',10)
        column(q,0,h+.021,0,.024,.007,BRASS,'satin',10)


def balustrade(q,span,f):
    c = FASCIA[f.index]
    q.box(0,.152,0,span,.086,.074,c,bevel=.005)
    q.box(0,.974,0,span,.063,.067,c,bevel=.004)
    q.box(0,1.049,0,span+.063,.059,.096,f.walnut,'wood',bevel=.008)
    q.box(0,1.014,0,span,.022,.068,f.oak,'wood',bevel=.003)
    n = round(span/.152)
    for j in range(1,n):
        x = span*(j/n-.5)
        main = j%7==0
        q.box(x,.573,0,.059 if main else .026,.939,.049 if main else .031,c,bevel=.003)
        if main:
            q.box(x,.139,0,.098,.076,.09,tone(c,1.26),bevel=.005)
            q.box(x,.897,0,.067,.039,.067,tone(c,1.54),bevel=.004)
    for x in (-span/2+.66,span/2-.719):
        q.box(x,.782,-.02,.877,.061,.043,c,bevel=.004)
    q.box(0,.266,0,span,.022,.043,tone(c,1.38),bevel=.003)


def engawa(f):
    p = f.facade.local((0,0,-f.depth))
    width = f.width-.223
    z = -1.677
    c = FASCIA[f.index]
    # The final plank is widened under the two pots. All feet have a full
    # bearing surface, and the old daylight slit is closed beneath the return.
    p.box(0,.018,-.856,width,.073,1.647,tone(f.walnut,.53),'wood')
    for j in range(11):
        v = -.113-j*.145
        p.box(0,.057,v-.011*(j==10),width,.069,.142+.027*(j==10),
              tone(f.oak,.84+.12*sin(3.715*j+.4)),'wood',bevel=.002)
        for s in (-1,1):
            column(p,s*(width/2-.171),.091,v,.007,.002,0x64574A,'metal',7)
    for s in (-1,1):
        x = s*(width/2-.057)
        a = p.yaw((x,0,-.839),-s*pi/2)
        a.box(0,.936,0,1.678,.341,.074,0xB2A288,'wall')
        a.box(0,1.105,0,1.692,.048,.095,f.walnut,'wood',bevel=.006)
        a.box(0,1.063,.027,1.68,.036,.038,f.oak,'wood',bevel=.003)
        if s<0:
            a.box(0,.383,0,1.678,.773,.074,0xB2A288,'wall')
            a.box(0,.143,.041,1.622,.089,.034,f.walnut,'wood')
        else:
            # Recess the return by 138 mm around the original condenser, then
            # close the outside with an actual service panel.
            a.box(-.311,.38,0,1.056,.776,.074,0xB2A288,'wall')
            a.box(.807,.38,0,.064,.777,.074,0xB2A288,'wall')
            # Local X maps to +Z on this end, x=.498 is the outside unit.
            a.box(.496,.38,-.134,.607,.777,.039,c,bevel=.005)
            a.box(.495,.764,-.048,.578,.027,.127,tone(c,1.28),bevel=.003)
            for u in (.216,.775):
                a.box(u,.38,-.073,.037,.776,.135,c)
            a.box(.498,.788,-.071,.606,.041,.14,c,bevel=.004)
        p.box(x,1.314,z,.089,2.606,.103,c,bevel=.005)
        p.box(x,.138,z,.134,.119,.136,tone(c,.731),'metal',bevel=.006)
        p.box(x,2.461,z,.102,.091,.126,tone(c,1.13),'metal',bevel=.005)
        p.pipe((x,2.057,z),(x,2.549,z+.483),.034,f.walnut,'wood',n=8)
        p.pipe((x,2.113,z),(x-s*.397,2.522,z),.032,f.walnut,'wood',n=8)
    balustrade(p.local((0,0,z)),width,f)
    # Planked soffit, rolled metal on a real fall, folded gutter and rain leader.
    r = p.tilt((0,2.688,-.867),-.071)
    r.box(0,0,0,width+.041,.066,1.942,c,bevel=.006)
    for j in range(10):
        r.box(0,-.039,.877-.195*j,width-.025,.019,.19,
              tone(f.oak,.71+.097*sin(j*2.7)),'wood')
    for j in range(8):
        x = -width/2+.137+j*(width-.274)/7
        r.box(x,-.077,.037,.067,.096,1.723,f.walnut,'wood',bevel=.003)
        r.box(x,.051,0,.031,.048,1.919,tone(c,1.22),bevel=.004)
    p.box(0,2.522,z,width+.09,.107,.094,f.walnut,'wood',bevel=.006)
    p.box(0,2.677,-.058,width,.095,.149,c,'wood',bevel=.005)
    p.box(0,2.581,-1.814,width+.116,.083,.077,c,bevel=.005)
    gutter(p.yaw((0,2.593,-1.824),pi),width+.128,c,6)
    x = -width/2+.057
    leader(p,[(x,2.485,-1.906),(x,2.354,-1.906),(x,2.192,-1.805),(x,-.013,-1.805)],c)
    for y in (.296,1.211,1.972):
        p.box(x,y,-1.76,.082,.048,.137,c,bevel=.005)
        column(p,x,y-.018,-1.805,.055,.036,NICKEL,'metal',10)
    reach = -.69 if not f.index else -2.29
    rail = z+(.887 if not f.index else .837)
    high = -1.277 if not f.index else -2.282
    for s in (-1,1):
        hanger(p,reach+s*.461,1.715,rail,f)
        hanger(p,high+s*.654,1.89,z+.398,f)
    p.pipe((high-.777,1.89,z+.398),(high+.717,1.89,z+.398),.017,NICKEL,n=12)
    for j in range(3):
        towelling(p.local((high-.484+j*.451,1.89,z+.398)),j,f)
    for j,(x,y,v,a) in enumerate(f.outer['potBlue']):
        plant(f.facade.yaw((x,.0915,v+.025),a),f.index*3+j+24)
    if not f.index:
        # The wind tag and bell themselves remain dynamic.
        p.box(.886,2.612,-.829,.124,.085,.121,f.walnut,'wood',bevel=.009)
        column(p,.886,2.572,-.829,.022,.039,BRASS,'satin')
