"""Small precast defects, wear at the waterline and removable street gratings.

The curb and gutter share their registered survey frames, including all
dropped access sections. Sizes are in metres, not arbitrary UV units.
"""
from math import cos, exp, pi, sin
from random import Random

from mesh import box, pin, tint


class Cast:
    def __init__(self,kind,unit,s0,s1,drain=None):
        self.kind=kind
        self.s0,self.s1=s0,s1
        self.drain=drain
        rng=Random(unit*14321+int(s0*1000)+{'slab':2026,'lip':711,'toe':504}[kind])
        length=s1-s0
        self.stops=[]
        self.chip=None
        self.delta=rng.uniform(-.00115,.00025)
        self.dry=rng.uniform(.963,1.032)
        self.v0=rng.uniform(-.4,.7)
        self.u0=rng.uniform(-.7,.4)
        self.rotation=rng.uniform(-.231,.215)
        # Disturb only an occasional arris. Width, depth and skew come from
        # the unit, so the chip matches on the wall, bullnose and top.
        if kind!='slab' and length>.44 and rng.random()<(.333 if kind=='lip' else .267):
            span=rng.uniform(.024,.066)
            pos=rng.uniform(s0+span+.013,s1-span-.02)
            self.chip=pos,span,rng.uniform(.43,.993)
            self.stops.extend(pos+span*t for t in (-1.,-.53,-.13,.34,.74,1.))
        if kind!='slab':
            self.stops.extend((s0+.064,(s0+s1)*.5,s1-.059))
        self.phase=rng.uniform(-pi,pi)
        self.salt=rng.uniform(.09,.311)

    def cast(self,section,s):
        he=section[4][1]
        at_end=min(s-self.s0,self.s1-s)
        shade=1.-self.salt*exp(-max(0.,at_end)*23.1)
        dirt=1.-.021*sin(5.9*s+self.phase)-.023*cos(18.93*s+.244*self.phase)
        if self.drain is not None:
            throat=abs(s-self.drain)
            dirt*=1.-.116*exp(-max(0.,throat-.229)*8.3)
        w=0.
        if self.chip:
            center,span,height=self.chip
            d=(s-center)/span
            w=height*max(0.,1.-abs(d)**1.44)*(.94+.21*sin(9.5*d))
        out=[]
        for j,(v,y,c) in enumerate(section):
            if y>.017:
                y+=self.delta
                c*=self.dry*shade
            if self.kind=='lip':
                if 1<=j<=3:c*=dirt
                if w>0 and he>.048 and 2<=j<=4:
                    v+=w*(0.,.0065,.0094)[j-2]
                    y-=w*(.0102,.0062,.0029)[j-2]
                    c*=1.-w*(.436,.389,.168)[j-2]
            elif self.kind=='toe':
                if 4<=j<=8:c*=dirt*(.938-.049*cos(.17*s+self.phase))
                if w>0 and 1<=j<=3:
                    v+=w*(.0,.004,.008)[j-1]
                    y-=w*(.0024,.0042,.0025)[j-1]
                    c*=1.-w*(.19,.324,.135)[j-1]
            out.append((v,y,c))
        return out

    def uv(self,uv):
        return [(t*cos(self.rotation)-v*sin(self.rotation)+self.u0,
                 t*sin(self.rotation)+v*cos(self.rotation)+self.v0) for t,v in uv]


def grating(m,f,i):
    """Recessed seat, bolted frame, hinged close-mesh lattice and heel plates."""
    steel,iron=m.steel,m.iron
    rng=Random(i*821+3981)
    # The unsplit base asphalt is below this ledge. Always leave it covered.
    box(m.dark,f,'191c1c',(0,.0135,-.110),(.482,.008,.221))
    # Dark cast perimeter around a slightly smaller nested steel grate.
    for j,z in enumerate((-.211,-.009)):
        box(iron,f,'625f54',(0,.0215,z),(.472,.011,.017),.0016)
        box(iron,f,'494740',(0,.0196,z+(.011 if j==0 else -.011)),(.438,.005,.01))
    for x in (-.226,.226):
        box(iron,f,'786c58',(x,.0216,-.110),(.021,.012,.193),.0023)
    for z in (-.198,-.022):
        box(iron,f,'858780',(0,.0227,z),(.431,.0091,.0076),.001)
    for z in (-.157,-.111,-.063):
        box(iron,f,'686f68',(0,.0204,z),(.431,.0049,.0084),.0008)
    # Vary the bearing bars and their individual contact edges. Keep two
    # open grasp points either side of the middle reinforcing rail.
    for j in range(-7,8):
        x=j*.02953
        tone=tint('a9aaa0',rng.uniform(.826,1.138))
        if j in (-5,5):
            box(iron,f,'8d8c80',(x,.02295,-.153),(.013,.0092,.082),.00135)
            box(iron,f,'8d8c80',(x,.02295,-.044),(.013,.0092,.037),.00135)
        else:
            box(iron,f,tone,(x,.0229,-.11),(.0129,.0093,.169),.0017)
        if j%3==0:
            for z in (-.142,-.084):
                box(steel,f,'858780',(x,.02748,z),(.0082,.00156,.0028),.00051)
    for side in (-1,1):
        x=side*.226
        for z in (-.175,-.045):
            pin(m.dark,f(x,.026,z),f(x,.0282,z),.0087,'46423b',12)
            pin(steel,f(x,.027,z),f(x,.0301,z),.0066,'b6b29e',6,smooth=False)
            box(iron,f,'5b594e',(x,.0304,z),(.0071,.0012,.00175))
        # Hinge and two sprung latches bear on the channel, not on the road.
        x=side*.157
        pin(iron,f(x-.028,.024,-.015),f(x+.028,.024,-.015),.00649,'747666',10)
        for k in (-1,1):
            box(iron,f,'898a7d',(x+k*.023,.0236,-.024),(.009,.009,.025),.0012)
        box(iron,f,'a3a18e',(x,.025,-.199),(.037,.0068,.026),.0014)
        pin(m.dark,f(x,.028,-.202),f(x,.029,-.202),.005,'514e47',6)
    # Mineral fragments collect only in sheltered heels and blocked corners.
    for k in rng.sample(range(-7,7),i%5+2):
        x=(k+.48)*.02953
        z=(rng.randint(0,2)-1)*.048-.096
        r=rng.uniform(.0027,.0058)
        pin(iron,f(x,.017,z),f(x,.0187+.42*r,z),r,rng.choice(('886f54','827964','9f957d')),5,
            end=r*.68,smooth=False)
