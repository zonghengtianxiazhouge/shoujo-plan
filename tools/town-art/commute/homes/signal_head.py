"""Crossbuck, folded head shades, unlit lenses and the original 踏切 plaque."""
from math import pi,cos,sin,tau
from model import tone
from sento_street import tube
from signal_casing import (bolt,rounded,ring,roll,AMBER,YELLOW,REFLECT,INK,
                           DARK,IRON,RIDGE,ZINC,RUBBER)


def mast(p):
    # The centre plane at Z=0 belongs entirely to the animated barrier.
    # The stanchion clears it by 29 mm even with the retaining bands fitted.
    f=p.tilt((0,0,.151),-pi/2)
    roll(f,[(1.068,.071),(1.109,.076),(1.127,.075),(1.137,.066),
            (1.142,.059),(3.639,.059),(3.655,.057)],DARK,'coat')
    for j in range(7):
        h=1.156+.348*j
        roll(f,[(h,.058),(h+.003,.061),(h+.158,.061),(h+.161,.058)],
             YELLOW,'coat',None)
    roll(f,[(3.621,.057),(3.633,.071),(3.647,.071),(3.655,.066),
            (3.668,.057),(3.681,.04),(3.69,.015)],IRON,'cast')
    for y in (1.137,1.615,1.729,2.196,2.429,2.578,3.061,3.139):
        ring(f,y+.014,y-.014,.058,.067,ZINC,'alloy',24)
    for sign in (-1,1):
        q=p.yaw((0,1.18,.151),sign*pi/2)
        q.pipe((0,0,.049),(0,0,.064),.027,IRON,'cast',n=14)
        bolt(q,0,0,.065,.015)


def plaque(p,glyph):
    # Retain the source's character width, height, centre and side relief.
    for y in (1.615,1.729):
        rounded(p,(0,y,.226),.309,.043,.051,.007,IRON,'cast',.003,3)
        for x in (-.137,.137):
            p.pipe((x,y,.19),(x,y,.214),.013,ZINC,'alloy',n=8)
    q=p.local((0,1.673,0))
    rounded(q,(0,0,.25),.525,.208,.025,.019,IRON,'cast',.005,5)
    rounded(q,(0,0,.263),.522,.206,.013,.018,AMBER,'coat',.003,5)
    rounded(q,(0,0,.27),.508,.192,.011,.014,INK,'plate',.002)
    rounded(q,(0,0,.275),.496,.181,.01,.01,0xffcd57,'plate',.002)
    for s in (-1,1):
        for t in (-1,1):
            bolt(q,.23*s,.067*t,.28,.0061)
    for tri in glyph.tolist():
        p.face([(x,y,.2793+(z-.142)*.617) for x,y,z in tri],INK,'plate')


def crossbuck(p):
    # Two separate rolled steel blades. The shaped stripes sit under raised
    # edges and terminate before the pressed perimeter, not in empty air.
    rounded(p,(0,3.084,.209),.183,.203,.038,.021,DARK,'cast')
    p.pipe((0,3.084,.239),(0,3.084,.262),.052,IRON,'cast',n=16)
    for i in (-1,1):
        f=p.roll((0,3.084,.247+.027*i),.797*i)
        rounded(f,(0,0,0),.161,1.423,.034,.014,DARK,'cast',.004)
        rounded(f,(0,0,.014),.155,1.417,.014,.011,YELLOW,'coat',.003)
        rounded(f,(0,0,.023),.135,1.395,.008,.008,REFLECT,'plate',.0019)
        for k in (-1,1):
            f.box(k*.074,0,.022,.007,1.389,.012,AMBER,'coat',bevel=.002)
            f.box(k*.066,0,-.017,.015,1.365,.008,0x626b6d,'alloy',bevel=.002)
            rounded(f,(0,k*.398,.027),.135,.2,.006,.005,0x26292b,'plate',.001)
            for dx in (-.049,.049):
                bolt(f,dx,k*.659,.027,.0061)
        if i>0:
            rounded(f,(0,0,.028),.135,.181,.006,.005,INK,'plate',.001)
            for sx in (-1,1):
                for sy in (-1,1):
                    bolt(f,.046*sx,.05*sy,.031,.009)


def visor(f):
    # Short hood, formed from 4 mm steel. Taper the free edge as it
    # approaches the hinge ears so the lamp stays visible at road level.
    n=26
    rings=[]
    for j in range(n+1):
        a=(j/n-.5)*pi*.937
        rings.append([((r*sin(a),r*cos(a),z),lum)
                      for z,r,lum in ((.232,.159,.742),(.273,.161,.905),
                                       (.285+.045*cos(a),.16,1.),
                                       (.285+.045*cos(a),.155,.756),
                                       (.274,.156,.624),(.232,.154,.574))])
    f.patch([list(reversed(row)) for row in zip(*rings)],DARK,'cast')
    # End returns of the bent rim.
    for j in (0,n):
        row=[a for a,_ in rings[j]]
        if j==0:
            row.reverse()
        for a,b,c,d in ((0,1,4,5),(1,2,3,4)):
            f.face([row[a],row[b],row[c],row[d]],DARK,'cast')
    tube(f,[p[2][0] for p in rings],.0032,0x667376,'alloy',6)


def lamps(p):
    # Projection bosses beneath the two lamp bowls. The game flashes a
    # separate 228 mm disk in each 244 mm bore at Z=.265 ... .301.
    rounded(p,(0,2.179,.151),.706,.052,.082,.01,IRON,'cast')
    rounded(p,(0,2.205,.151),.719,.019,.092,.009,DARK,'cast')
    for s in (-1,1):
        x=.196*s
        f=p.local((x,2.39,0))
        for sign in (-1,1):
            q=f.local((sign*.124,0,0))
            rounded(q,(0,-.127,.15),.026,.119,.053,.01,IRON,'cast')
        rounded(f,(0,-.176,.148),.279,.025,.064,.009,RIDGE,'alloy')
        roll(f,[(.061,.033),(.065,.062),(.078,.096),(.104,.129),(.139,.151),
                (.17,.157),(.212,.157),(.225,.154),(.235,.147)],
             0x35434a,'cast',n=40)
        back=f.yaw((0,0,0),pi)
        roll(back,[(-.087,.057),(-.062,.057),(-.058,.049)],IRON,'cast',n=20)
        bolt(back,0,0,-.058,.0095)
        for i in range(5):
            a=i*tau/5
            bolt(back,.084*cos(a),.084*sin(a),-.074,.007)
        # Distinct seal, metal retaining ring, and a non-emitting red optic.
        ring(f,.234,.209,.126,.16,INK,'cast',40)
        ring(f,.249,.229,.124,.149,RIDGE,'alloy',40)
        ring(f,.257,.235,.122,.138,RUBBER,'gasket',40)
        roll(f,[(.231,.128),(.248,.124),(.251,.116),(.257,.085),
                (.26,.047),(.261,.012)],0x982028,'lens','top',48,True)
        for i in range(6):
            a=(i+.5)*tau/6
            bolt(f,.143*cos(a),.143*sin(a),.247,.0048)
        visor(f)
        # Flexible conduits run behind the cast shells, above the arm slot.
        tube(p,[(.03*s,2.251,.117),(.076*s,2.233,.086),(.105*s,2.25,.077),
                (.161*s,2.278,.082),(x,2.315,.09)],.009,RUBBER,'gasket',9)
