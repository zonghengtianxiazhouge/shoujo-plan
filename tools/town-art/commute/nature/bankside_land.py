"""Rail and riverbank survey, in metres. Keep the two crossings open."""
from pathlib import Path
import re
import sys

import cv2
import numpy as np

sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'woodland'))
from build import DATA
from sites import old_surfaces, original, plan, rotate
from lawns import West, objects
from nature.soil import mix
from rays import Assembly


TYPES = re.compile(r'tree(Wood[0-3]|[0-3])')
LO = np.array([-679.,-14.])
HI = np.array([-574.,124.])


def roots():
    picked = []
    for n,x,y,z,a in plan()['items']:
        if not (y==0 and LO[0]<=x<=HI[0] and LO[1]<=z<=HI[1] and (x>-628 or z<52)):
            continue
        if TYPES.fullmatch(n):
            picked.append((int(n[-1])+(0 if 'Wood' in n else 8),x,z,a))
    assert len(picked)==len(set(p[1:3] for p in picked))==31
    return picked


class Bank(West):
    lo,hi = LO,HI
    ppu = 24.
    shape = tuple(((HI-LO)*ppu).astype(int)[::-1])

    def hardware(self,key,fixed):
        source = Assembly(DATA/(key+'.glb'))
        for name,copies,p,f in objects(source,'river'):
            if key=='commute-homes' and not name.startswith(('HomeRiver','HomeSento')):
                continue
            if name.startswith('RipeWheat'):
                continue
            for m in copies:
                q = p@m[:,:3].T+m[:,3]
                if q[:,1].min()>.25 or q[:,1].max()<-.05:
                    continue
                h = q[:,1][f]
                footprint = (h.min(1)<.25)&(h.max(1)>-.05)
                self.tiles(fixed,q[:,[0,2]][f[footprint]])

    def previous(self,mask,sockets):
        # Actual outer mesh, including the old translucent zero-alpha seams.
        # Never draw two blades or two soil surfaces in the same location.
        old = Assembly(DATA/'ultra-woodland.glb')
        for n,m,p,f in objects(old,'woodland'):
            if n.startswith(('WoodlandEarthMat','WoodlandEarthBund','WoodlandEarthRoot',
                             'WoodlandCeramic','WoodlandTrunks')):
                for c in m:
                    if len(m)>1 and ((c[[0,2],3]<LO-4).any() or (c[[0,2],3]>HI+4).any()):
                        continue
                    q = p@c[:,:3].T+c[:,3]
                    self.tiles(mask,q[:,[0,2]][f[q[:,1][f].min(1)<.24]])
            elif n.startswith(('WoodlandHerbs','WoodlandFineSedges','WoodlandRoots')):
                occupied = m[:,:,[3]][:,[0,2],0]
                nearby = ((occupied>=LO-.45)&(occupied<=HI+.45)).all(1)
                for x,z in occupied[nearby]:
                    self.disk(sockets,x,z,.184)

    def __init__(self):
        cv2.setNumThreads(1)
        cv2.ocl.setUseOpenCL(False)
        source = plan()
        self.trace = np.asarray(source['rail'])
        fixed,rail,woods,flared,old,shore,self.moss = [np.zeros(self.shape,'u1') for _ in range(7)]
        self.road(fixed)
        self.lane = self.gap(fixed)
        river = original('riverWater')
        self.tiles(shore,river['p'][:,[0,2]][river['tri']])
        self.shore = self.gap(shore)
        fixed |= cv2.dilate(shore,np.ones((17,17),'u1'))
        del shore
        for key in ('dryBed0','dryBed1','riceBed0','riceBed1','millPond'):
            self.tiles(fixed,old_surfaces(key))
        for key in ('ultra-bank','ultra-grain','commute-homes'):
            self.hardware(key,fixed)
        self.previous(old,flared)
        self.blend = self.gap(old)
        fixed |= old
        selected = roots()
        trees = {(x,z) for k,x,z,a in selected}
        for _,x,z,w,d,a in source['blocks']:
            if -690<x<-562 and -25<z<135:
                self.box(fixed,x,z,w+.14,d+.14,a)
        for x,z,w,d,low,high,a in source['walls']:
            if -690<x<-562 and -25<z<135 and low<.31 and high>-.02 and (x,z) not in trees:
                self.box(fixed,x,z,w+.042,d+.042,a)
        self.crossings = []
        for n,x,y,z,a in source['items']:
            if not (-691<x<-562 and -25<z<135 and -.12<y<.35):
                continue
            if n=='rail':
                self.box(rail,x,z,12.28,4.08,a)
            elif n=='railwalk':
                # All moving crossing gear also stays inside this apron.
                self.crossings.append((x,z,a))
                self.box(fixed,x,z,11.52,8.774,a)
            elif n=='signal':
                self.box(fixed,x,z,1.08,.953,a)
            elif n=='pylon':
                self.box(fixed,x,z,.73,.719,a,0.,-2.36)
            elif n=='fence':
                self.box(fixed,x,z,2.107,.173,a)
            elif n in ('quayLight','lamp','wirepole','crosswalkSign','gardenPathLight'):
                self.disk(fixed,x,z,.358 if n=='wirepole' else .262)
            elif n=='drive':
                self.box(fixed,x,z,2.9,4.36,a,0.,1.67)
            elif n=='flagstones':
                self.box(fixed,x,z,1.718,4.64,a,0.,2.21)
            elif n in ('herbBed','fernFence','planterWall','cedarFence'):
                self.box(fixed,x,z,3.86,1.501 if n=='herbBed' else .51,a)
            elif n.startswith('pot'):
                self.disk(fixed,x,z,.383)
            elif n=='bench' or n.startswith('cycle'):
                self.box(fixed,x,z,2.159,.824,a)
            elif n=='willow':
                self.disk(fixed,x,z,.561)
        for k,x,z,a in selected:
            self.disk(woods,x,z,.236)
            self.disk(flared,x,z,.351)
        self.trees = [p[1:] for p in selected]
        self.shade = self.gap(woods)
        self.line = self.gap(rail)
        fixed |= rail
        self.foot = self.gap(fixed)
        # A separate low, mineral shoulder sits outside the train's volume.
        rail_strip = cv2.dilate(rail,np.ones((37,37),'u1'))
        self.hard = self.gap(fixed|flared|rail_strip)

    def track(self,x,z):
        i = np.clip(np.searchsorted(self.trace[:,0],x),1,len(self.trace)-1)
        left,right = self.trace[i-1],self.trace[i]
        dx,dz = (right-left)[:,:2].T
        return ((z-left[:,1])*dx-(x-left[:,0])*dz)/np.hypot(dx,dz)

    def field(self,x,z):
        margin = np.minimum.reduce([x-self.lo[0],z-self.lo[1],self.hi[0]-x,self.hi[1]-z])
        gap = self.at(self.foot,x,z)
        behind = self.at(self.blend,x,z)
        lane = self.at(self.lane,x,z)
        trunk = self.at(self.shade,x,z)
        shore = self.at(self.shore,x,z)
        rail = np.abs(self.track(x,z))
        # A slight arc following the valley. Keep broad open areas between
        # the grassy stands and the long, broken stems along the embankment.
        a = x+.75*np.sin(.32*z-.137*x)+.22*np.cos(.763*z+.315*x)
        b = z+.65*np.cos(.345*x+.148*z)+.18*np.sin(.697*x-.53*z)
        swath = .42*np.sin(.67*a+.155*b)+.294*np.cos(.549*b-.619*a)+.268*np.cos(.491*a-.11*b)
        wave = .437*np.cos(1.218*a+.535*b)+.315*np.cos(1.784*b-.517*a)+.248*np.sin(2.528*b+1.36*a)
        blade = .461*np.sin(4.719*b+.848*a)+.334*np.cos(4.72*a-2.67*b)+.212*np.sin(5.95*a+6.25*b)
        drift = .51*swath+.318*wave+.221*blade
        tie = 1.-mix((rail-2.288-.132*blade-.087*wave)/.898)
        wood = 1.-mix((trunk+.187*blade+.266*wave-.401)/2.233)
        loam = 1.-mix((trunk+.126*blade+.173*wave-.135)/.864)
        water = 1.-mix((shore-.36)/3.79)
        margin = mix((margin-.107-.441*wave)/3.823)
        access = 1.-mix((lane-.316)/3.784)
        shoulder = 1.-mix((rail-3.21)/2.891)
        trim = 1.-mix((gap-.107-.073*blade)/.557)
        near = np.maximum.reduce([wood,water,access,shoulder])
        grade = -.0058+.0028*drift+.0017*blade+.0015*wood+.0065*tie
        grade = np.maximum(grade,self.grass_y(x,z)+.0041)
        return dict(gap=gap,grade=grade,near=near,margin=margin,wood=wood,blade=blade,
                    swath=swath,wave=wave,drift=drift,loam=loam,rail=rail,shoulder=shoulder,
                    water=water,trim=trim,access=access,tie=tie,behind=behind,a=a,b=b)
