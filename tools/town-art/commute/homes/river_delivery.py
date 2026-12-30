"""Two parked vehicles on the south bank. Run with --check or --publish.

The traffic fleet and all original collision and travel data stay untouched.
This authoring file needs the project town.glb for the original lettering.
"""
from argparse import ArgumentParser
from hashlib import sha256
import json
from math import pi
from pathlib import Path
from tempfile import NamedTemporaryFile

import numpy as np
from model import GLB, Frame, O, tone
from parked_parts import (DATA, ICE, MILK, RED, SIGNS, TEAL, breadth, cabin, carriage,
                          windscreen)
from van_shape import ALLOY, CHROME, INK, LENS, PAINT, PEWTER, SEAL, TRIM, orb, path, ring, soft

ANCHORS=(
    ('RiverDelivery','car6',-644.3708,.024,63.74933,-1.123),
    ('RiverGarnet','car2',-615.96082,.024,134.43892,2.27259),
)
AMBER=0xF99A3E
GLINT=0xF6F0CE
SCARLET=0xBC2821


def lamps(q,sign,rear,truck):
    """Rolled metal bezel, recessed projector and a fluted turn segment."""
    shell=SEAL if truck else 0x502E30
    w=.337 if truck else .394
    h=.174 if truck else .149
    base=q.roll((sign*(.532 if truck else .507),.578 if truck else .647,1.614),
                0 if truck else sign*.132)
    soft(base,0,0,0,w,h,.079,shell,TRIM,.033 if truck else .067)
    soft(base,0,0,.04,w-.019,h-.017,.021,CHROME,ALLOY,.026 if truck else .062)
    soft(base,0,0,.05,w-.025,h-.034,.015,0x883B34 if rear else 0x596671,LENS,.024 if truck else .057)
    # One large and one small lens separated by a black fluted reveal.
    for j,(x,r) in enumerate(((-.079,.052 if truck else .046),(.022,.04))):
        if not truck:x-=.011
        col=SCARLET if rear and j else 0xE14C35 if rear else GLINT
        pt=base.local((sign*x,0,.058))
        ring(pt,0,0,0,r,.006,0x5C211F if rear else PEWTER,ALLOY)
        orb(pt,0,0,0,r-.006,r-.006,.014,col,LENS,n=20)
        ring(pt,0,0,.012,r*.512,.003,0xFFB799 if rear else 0xFAF7E7,LENS,n=16)
        orb(pt,0,0,.014,.013,.013,.006,0xFAEED6,LENS,n=10,steps=5)
    tab=base.local((sign*(.106 if truck else .118),0,.058))
    soft(tab,0,0,0,.065 if truck else .079,.117 if truck else .083,.021,AMBER,LENS,.024)
    for i in range(-2,3):
        tab.box(i*.01,0,.011,.004,.081 if truck else .056,.006,0xFFD486,LENS,bevel=.001)
    soft(base,0,.064 if truck else .05,.057,.242 if truck else .281,.009,.011,
         SCARLET if rear else 0xDAEAEC,LENS,.004)
    if not truck:
        side=q.yaw((sign*.735,.631,1.464),sign*pi/2)
        soft(side,0,0,.026,.149,.071,.042,SCARLET if rear else AMBER,LENS,.033)


def nose(p,truck):
    """Different radiator surrounds share only their centre medallion."""
    for s in SIGNS:
        lamps(p,s,False,truck)
    y=.736 if truck else .684
    depth=1.616 if truck else 1.607
    if truck:
        soft(p,0,.738,depth,.683,.274,.054,SEAL,TRIM,.056)
        soft(p,0,.738,depth+.025,.652,.251,.034,PEWTER,ALLOY,.049)
        soft(p,0,.736,depth+.04,.614,.213,.015,INK,TRIM,.043)
        for i in range(-2,3):
            soft(p,0,.735+i*.038,depth+.05,.594-.013*i*i,.018,.022,CHROME,ALLOY,.007,steps=2)
        # Twin filter intakes, with an indented grille rather than a decal.
        for s in SIGNS:
            soft(p,s*.281,.505,1.615,.109,.128,.028,SEAL,TRIM,.025)
            for i in range(4):
                p.box(s*.281,.471+.023*i,1.63,.089,.012,.013,PEWTER,ALLOY,bevel=.003)
        soft(p,0,.897,1.611,1.287,.018,.018,0x519AA2,PAINT,.008)
    else:
        soft(p,0,.679,depth,.619,.173,.055,0x42262A,TRIM,.081)
        soft(p,0,.68,depth+.024,.593,.154,.041,PEWTER,ALLOY,.076)
        soft(p,0,.68,depth+.046,.564,.134,.024,INK,TRIM,.061)
        for i in range(-1,2):
            soft(p,0,.678+i*.041,depth+.064,.534-.029*i*i,.014,.016,0x9FACB2,ALLOY,.006)
        for s in SIGNS:
            soft(p,s*.402,.494,1.62,.324,.084,.041,SEAL,TRIM,.039)
            for j in range(10):
                p.box(s*(.262+.031*j),.494,1.642,.011,.054,.015,0x49555B,TRIM,bevel=.003)
    disk=p.local((0,y,1.693))
    disk.pipe((0,0,-.044),(0,0,0),.071,SEAL,TRIM,n=28)
    ring(disk,0,0,0,.066,.006,CHROME,ALLOY)
    disk.pipe((0,0,-.009),(0,0,.002),.059,0x165468 if truck else 0x782D2C,PAINT,n=28)
    for s in SIGNS:
        disk.roll((s*.0267,0,.006),s*.584).box(0,0,0,.013,.079,.008,CHROME,ALLOY,bevel=.002)


def handle(q,x,y,z):
    soft(q,x,y,z,.172,.065,.022,SEAL,TRIM,.031)
    soft(q,x,y+.009,z+.017,.153,.031,.029,PEWTER,ALLOY,.014)
    soft(q,x,y+.014,z+.031,.124,.012,.007,CHROME,ALLOY,.006)
    q.pipe((x-.054,y-.008,z+.024),(x-.054,y-.008,z+.033),.008,INK,TRIM,n=9)


def cab_body(p):
    # The tall cab and the load floor are separate pressings.
    soft(p,0,.81,1.501,1.486,.296,.224,ICE,PAINT,.069,bevel=.055,steps=7)
    soft(p,0,.807,.233,1.468,.297,.093,ICE,PAINT,.034)
    soft(p,0,.739,.291,1.343,.621,.069,0x3F4A4D,TRIM,.032)
    soft(p,0,.945,1.486,1.49,.052,.094,SEAL,TRIM,.024)
    p.box(0,.498,1.415,1.134,.657,.272,0x353940,TRIM,bevel=.017)
    for s in SIGNS:
        q=p.yaw(O,s*pi/2)
        soft(q,-s*.867,.809,.71,1.371,.307,.097,ICE,PAINT,.056,bevel=.021,steps=6)
        soft(q,-s*.865,.939,.71,1.358,.043,.079,0x303438,TRIM,.019)
        soft(q,-s*.84,.607,.638,1.106,.365,.091,0x393E43,TRIM,.041)
    soft(p.tilt(O,-pi/2),0,-1.493,.952,1.393,.194,.034,0x85C1C6,PAINT,.053)
    soft(p,0,.694,-.711,1.563,.099,1.801,0x344448,TRIM,.033)
    for s in SIGNS:
        q=p.yaw(O,s*pi/2)
        q.box(s*.707,.704,.778,1.765,.052,.021,PEWTER,ALLOY,bevel=.006)
        for t in (-1.475,-.83,-.232,.015):
            soft(q,-s*t,.683,.783,.092,.074,.03,0x9FAAAF,ALLOY,.014)
            q.pipe((-s*t,.681,.796),(-s*t,.681,.802),.013,SEAL,TRIM,n=8)
        # A sill seam around the wheel arch, plus a separate rubber waist.
        def line(z,y):
            return -s*z,y,(.759 if y>.693 else breadth(z,y,.694))+.0007
        border=[(.246,.929),(.246,.773),(.246,.694),(.246,.682),(.247,.671),(.248,.651),
                (.249,.638),(.249,.599),(.25,.545),(.251,.463),(.257,.347),(.271,.323),
                (.307,.314),(.658,.314),(.719,.348),(.778,.519),(.838,.606),
                (.912,.668),(.953,.679),(.98,.684),(1.021,.692),(1.067,.696),
                (1.327,.711),(1.399,.744),(1.429,.771),(1.429,.937)]
        path(q,[line(*a) for a in border],.0047,0x324B50,TRIM,n=9)
        soft(q,-s*.856,.937,.753,1.28,.031,.032,SEAL,TRIM,.013)
        handle(q,-s*.402,.809,.761)
        soft(q,-s*1.424,.839,.757,.077,.037,.018,AMBER,LENS,.017)
        # Inner door trimmer, including armrest and seat-belt anchor.
        q.box(-s*.805,.736,.671,1.104,.367,.063,0x4B595B,TRIM,bevel=.024)
        soft(q,-s*.799,.823,.631,.471,.062,.047,SEAL,TRIM,.026)
        path(q,[(-s*.268,1.469,.632),(-s*.475,.752,.587)],.018,0x34383D,TRIM)
    nose(p,True)


def cargo(p):
    """Sandwich-panel body, two opening halves, cam bars and lock plates."""
    soft(p,0,1.379,-.738,1.479,1.308,1.737,MILK,PAINT,.049,bevel=.042)
    soft(p.tilt(O,-pi/2),0,.739,2.032,1.531,1.8,.074,0xF7F6ED,PAINT,.059)
    q=p.yaw(O,pi)
    soft(q,0,1.377,1.594,1.479,1.294,.039,SEAL,TRIM,.047)
    # White bar on the leading closure doubles as a cab-side headboard.
    soft(p,0,1.374,.129,1.41,1.195,.031,0xECEBDF,PAINT,.064)
    for s in SIGNS:
        side=p.yaw(O,s*pi/2)
        soft(side,s*.738,1.423,.745,1.692,.362,.021,TEAL,PAINT,.016)
        for v in (1.192,1.654):
            soft(side,s*.738,v,.739,1.691,.018,.009,0x68B0A3,PAINT,.008)
        for z in (-1.572,.095):
            soft(side,-s*z,1.373,.744,.069,1.295,.049,0xABB7BD,ALLOY,.017)
            for i in range(10):
                side.pipe((-s*z,.817+.123*i,.763),(-s*z,.817+.123*i,.774),
                          .006,0xCED3D1,ALLOY,n=8)
        for v in (.772,1.984):
            side.box(s*.739,v,.747,1.743,.049,.029,CHROME,ALLOY,bevel=.007)
            soft(side,s*1.398,v,.760,.112,.031,.023,AMBER,LENS,.014)
        lamps(q,s,True,True)
        soft(q,s*.354,1.379,1.618,.692,1.232,.032,PEWTER,ALLOY,.029)
        soft(q,s*.354,1.379,1.631,.661,1.187,.032,MILK,PAINT,.026)
        soft(q,s*.354,1.369,1.65,.629,.075,.011,TEAL,PAINT,.006)
        soft(q,s*.356,.629,1.618,.166,.05,.035,SCARLET,LENS,.008)
        # A full height locking rod on saddle ends, three hinges per leaf.
        q.pipe((s*.166,.772,1.681),(s*.166,1.98,1.681),.015,PEWTER,ALLOY,n=12)
        for y in (.802,1.263,1.954):
            soft(q,s*.166,y,1.672,.082,.047,.061,CHROME,ALLOY,.009)
            for u in (-.031,.031):
                q.pipe((s*.166+u,y,1.696),(s*.166+u,y,1.709),.006,SEAL,TRIM,n=7)
        for y in (.939,1.377,1.818):
            soft(q,s*.652,y,1.652,.148,.058,.025,PEWTER,ALLOY,.008)
            q.pipe((s*.718,y-.055,1.656),(s*.718,y+.055,1.656),.014,CHROME,ALLOY)
            for u in (.595,.639):
                q.pipe((s*u,y,1.658),(s*u,y,1.668),.008,SEAL,TRIM,n=6)
        soft(q,s*.237,1.061,1.671,.226,.093,.057,0x344143,TRIM,.014)
        soft(q,s*.274,1.077,1.705,.273,.032,.041,CHROME,ALLOY,.014)
        soft(q,s*.331,1.045,1.716,.049,.082,.044,PEWTER,ALLOY,.012)
        soft(q,s*.359,2.01,1.616,.184,.038,.049,SCARLET,LENS,.017)
    q.box(0,1.373,1.628,.016,1.204,.015,SEAL,TRIM)


def garnet(p):
    # Slight crown to the bonnet and two folded side creases. Finish the
    # lip just above the bumper, below the windscreen sweep.
    deck=p.tilt((0,.837,1.317),-pi/2+.019)
    soft(deck,0,0,0,1.464,.586,.067,RED,PAINT,.123,bevel=.032,steps=7)
    for s in SIGNS:
        path(p,[(s*(.537+.024*i/10),.871-.00093*i,1.082+.045*i) for i in range(11)],
             .004,0x8F2827,PAINT)
        soft(deck,s*.513,-.071,.034,.034,.321,.009,tone(RED,1.087),PAINT,.015)
        q=p.yaw(O,s*pi/2)
        soft(q,s*.185,.813,.726,2.611,.039,.036,SEAL,TRIM,.018,bevel=.011)
        soft(q,s*.185,.798,.742,2.514,.013,.017,CHROME,ALLOY,.006)
        # Each shut line follows the pressed steel, including over the arch.
        for strip in (
            ((-.858,.809),(-.862,.612),(-.783,.479),(-.725,.306),(-.667,.276),
             (-.114,.276),(-.109,.541),(-.111,.808)),
            ((-.114,.276),(.652,.276),(.704,.303),(.793,.517),(.942,.738),(.984,.805)),
        ):
            # The shoulder rolls in sharply over the last 8 cm. Sweep
            # the curve at short intervals so no chord dives under the paint.
            seam=[]
            for (a,h),(b,k) in zip(strip,strip[1:]):
                for f in np.linspace(0,1,1+int(abs(h-k)/.012),endpoint=False):
                    z,y=a*(1-f)+b*f,h*(1-f)+k*f
                    seam.append((-s*z,y,breadth(z,y,.824)+.001))
            z,y=strip[-1]
            seam.append((-s*z,y,breadth(z,y,.824)+.001))
            path(q,seam,.004,0x4A2525,TRIM,n=8)
        for z in (-.569,.035):
            handle(q,-s*z,.698,.774)
        # Protective rub strips and a small marker below the front door hinge.
        soft(q,0,.375,.777,1.413,.034,.017,0x923631,PAINT,.016)
        soft(q,-s*1.263,.72,.773,.127,.029,.019,AMBER,LENS,.014)
        path(q,[(s*.113,.806,.678),(s*.058,1.332,.556)],.019,0x383C42,TRIM)
        q.box(s*.258,.694,.665,2.021,.223,.079,0x4A4540,TRIM,bevel=.017)
        for t in (-.431,.328):
            q.box(-s*t,.754,.618,.454,.074,.063,0x81695B,TRIM,bevel=.022)
    # High-mounted stop strip and rear screen washer on the hatch.
    spoiler=p.tilt((0,1.366,-1.054),-pi/2-.043)
    soft(spoiler,0,0,0,1.293,.231,.047,RED,PAINT,.079)
    q=p.yaw(O,pi)
    soft(q,0,1.364,1.163,.426,.028,.031,SCARLET,LENS,.012)
    soft(q,0,.821,1.531,1.372,.067,.136,RED,PAINT,.032)
    pt=windscreen(-1,False)
    path(q,[pt(u,v,.036) for u,v in ((.5,.033),(.59,.11),(.732,.186))],.011,SEAL,TRIM)
    path(q,[pt(.566+i*.024,.16+.004*i,.026) for i in range(12)],.009,SEAL,TRIM)
    q.pipe(pt(.5,.03,.007),pt(.5,.03,.046),.021,SEAL,TRIM,n=16)
    for s in SIGNS:
        lamps(q,s,True,False)
        path(q,[(s*x,y,1.609) for x,y in ((.621,.81),(.322,.751),(.288,.641),
                                             (.278,.451),(.245,.419),(0,.419))],.004,0x652624,TRIM)
    ring(q,0,.714,1.611,.047,.007,CHROME,ALLOY)
    soft(q,0,.614,1.641,.409,.049,.078,PEWTER,ALLOY,.019)
    soft(q,0,.598,1.661,.197,.029,.048,SEAL,TRIM,.014)
    nose(p,False)


def compose():
    items=json.loads((DATA/'plan.json').read_text('utf-8'))['items']
    model=GLB()
    for name,key,x,y,z,yaw in ANCHORS:
        assert items.count([key,x,y,z,yaw])==1,name
        truck=key=='car6'
        p=Frame()
        carriage(p,truck)
        cabin(p,truck)
        if truck:
            cab_body(p)
            cargo(p)
        else:
            garnet(p)
        v=np.array([pt[:3] for b in p.batches.values() for pt in b.vertices])
        assert abs(v[:,1].min()+y-.011)<1e-6
        assert np.all(np.abs(v).max(axis=0)<[.8856,2.074 if truck else 1.712,1.753])
        print(name,'triangles',sum(len(b.indices)//3 for b in p.batches.values()))
        # Keep the original heading and the XZ registered lot. The second
        # bay clears the old field kerb with a short concrete ramp.
        tread=.011 if truck else .114
        model.house(name,[x,y+tread-.011,z],yaw,p)
    return model.binary()


def main():
    parser=ArgumentParser()
    mode=parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--check',action='store_true')
    mode.add_argument('--publish',action='store_true')
    args=parser.parse_args()
    target=DATA/'ultra-delivery.glb'
    data=compose()
    if args.publish:
        with NamedTemporaryFile(dir=target.parent,delete=False) as stream:
            stream.write(data)
        Path(stream.name).replace(target)
    assert target.read_bytes()==data,target
    print(target.name,len(data),sha256(data).hexdigest())


if __name__=='__main__':
    main()
