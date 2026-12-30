"""Registration in metres. Masks come from the final footholds, not parcel rectangles."""
import json
from math import cos, sin
from pathlib import Path
import sys

import cv2
import numpy as np

from trees import HEIGHT
from block import Assembly, ASSETS
sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'classroom'))
from wing import original


def plan():
    return json.loads((ASSETS/'plan.json').read_bytes())


# These are the door pivots. Obtain orientations and plot depths from the
# town itself so that service lanes stay usable at the back of each house.
HOUSES = {-648.33947,-641.06289,-619.83675,-605.49285,-595.43526,
          -663.05128,-651.95071,-632.95372,-619.49501,-610.15723,
          -641.04094,-580.80319}
BEDS = {-608.28781,-660.69110,-630.29412,-607.31147}
SENTO_POTS = {-636.83919,-641.86401}
POTS = SENTO_POTS | {-648.48731,-619.62896,-605.07839,-662.97048,-633.18009,-610.66134}


def yards(source):
    parents = []
    for n,x,y,z,a in source['items']:
        if (n=='herbBed' and x in BEDS) or (n.startswith('pot') and x in POTS):
            parents.append((n,x,y,z,a))
    assert len(parents)==len(BEDS)+len(POTS)
    for parent in parents:
        n,x,y,z,a = parent
        bed = n=='herbBed'
        occupants = [r for r in source['items'] if r[0].startswith(('hedge','hydrangea','meadow'))
                     and (r[1]-x)**2+(r[3]-z)**2 < (1.969 if bed else .192)**2]
        assert len(occupants)==(19 if bed else 4), (parent,len(occupants))
        yield parent,occupants


def rotate(a):
    return np.array([[cos(a),-sin(a)],[sin(a),cos(a)]])


def old_surfaces(key):
    data = original('roadSheet_'+key)
    return data['p'][data['tri']][:,:,[0,2]]


class Sites:
    # 6.25 cm terrain stencil. The final clearance includes one diagonal
    # pixel; geometry is scaled to fit before planting near hard surfaces.
    ppu = 16.
    lo = np.array([-766.,34.])
    hi = np.array([-568.,202.])
    shape = tuple(((hi-lo)*ppu).astype(int)[::-1])
    corners = np.array([[-1,-1],[1,-1],[1,1],[-1,1]])

    def pixels(self, xz):
        return np.rint((xz-self.lo)*self.ppu).astype('i')

    def tiles(self, mask, tri, value=1):
        use = (tri.max(1)>=self.lo).all(1)&(tri.min(1)<=self.hi).all(1)
        for face in self.pixels(tri[use]):
            cv2.fillConvexPoly(mask,face,value)

    def box(self, mask, x,z,w,d,a,u=0.,v=0.):
        p = (self.corners*[w*.5,d*.5]+[u,v])@rotate(a)+[x,z]
        cv2.fillConvexPoly(mask,self.pixels(p),1)

    def gap(self, mask):
        depth = cv2.distanceTransform(1-mask,cv2.DIST_L2,5)
        return np.clip(depth-.5,0,255).astype('u1')

    def __init__(self, roots):
        source = plan()
        hard, lanes, gardens, wood, field, self.moss = [np.zeros(self.shape,'u1') for _ in range(6)]
        world = Assembly(ASSETS/'ultra-paving.glb')
        for mesh in world.glb['meshes']:
            for p in mesh['primitives']:
                points = world.attr(p['attributes']['POSITION'])
                index = world.attr(p['indices']).reshape(-1,3)
                name = world.glb['materials'][p['material']]['name']
                if name=='GreenGround':
                    continue
                target = self.moss if name=='GreenMossYard' else lanes
                self.tiles(target,points[:,[0,2]][index])
        del world
        self.lane = self.gap(lanes)
        hard |= lanes
        for name in ('sandYard','stoneYard','earth','millPond','riceBed0','riceBed1'):
            self.tiles(hard,old_surfaces(name))
        for name in ('dryBed0','dryBed1'):
            self.tiles(field,old_surfaces(name))
        self.field = self.gap(field)
        for n,x,z,w,d,a in source['blocks']:
            if -776<x<-561 and 26<z<208:
                self.box(hard,x,z,w+.26,d+.26,a)
        for x,z,w,d,lo,hi,a in source['walls']:
            if -774<x<-561 and 27<z<208 and lo<.49 and hi>.025:
                self.box(hard,x,z,w+.056,d+.056,a)
        for n,x,y,z,a in source['items']:
            if not (-774<x<-561 and 27<z<208):
                continue
            if n.startswith('house') and x in HOUSES:
                self.box(gardens,x,z,13.3,14.8,a,0.,-2.71)
                self.box(hard,x,z,2.078,5.12,a,0.,2.43)
                if n=='houseSento':
                    # The raised side terraces flank an unobstructed door.
                    self.box(hard,x,z,10.96,4.58,a,0.,2.277)
                # Stop 45 cm clear of the existing drain spouts and utilities.
                self.box(hard,x,z,10.65,.618,a,0.,-.043)
            elif n=='drive':
                self.box(hard,x,z,2.891,4.84,a,0.,1.65)
            elif n=='flagstones':
                self.box(hard,x,z,1.631,4.01,a,0.,1.98)
            elif n in ('herbBed','fernFence'):
                self.box(hard,x,z,3.727,.74 if n=='herbBed' else .416,a)
            elif n.startswith('pot') and y<.09:
                self.box(hard,x,z,.55,.55,a)
            elif n in ('wallAc','airCabinet','rainTank') and y<.7:
                self.box(hard,x,z,1.15,.74,a)
            elif n.startswith('cycle') or n=='bench':
                self.box(hard,x,z,2.201,.756,a)
            elif n.startswith('rail'):
                self.box(hard,x,z,12.035,5.979,a)
            elif n in ('wirepole','lamp','pylon'):
                self.box(hard,x,z,.57,.57,a)
        for k,x,z,a in roots:
            if x in (-645.72135,-636.29774):
                continue
            cv2.circle(wood,tuple(self.pixels([x,z])),round(min(2.09,HEIGHT[k]*.185)*self.ppu),1,-1)
        self.foot = self.gap(hard)
        self.hard = self.gap(hard|field)
        self.garden = self.gap(gardens)
        self.wood = self.gap(wood)
        self.inside = field
        self.terrain = hard

    def at(self, values, x, z):
        i = np.clip(np.rint((x-self.lo[0])*self.ppu).astype('i'),0,self.shape[1]-1)
        j = np.clip(np.rint((z-self.lo[1])*self.ppu).astype('i'),0,self.shape[0]-1)
        return values[j,i]/self.ppu

    def grass_y(self,x,z):
        return -.018+.006*self.at(self.moss,x,z)*self.ppu

    def light(self, x,z):
        woods = self.at(self.wood,x,z)
        garden = self.at(self.garden,x,z)
        curb = self.at(self.lane,x,z)
        ridge = self.at(self.field,x,z)
        verge = (x>-675)&(z>44)&(z<171)&(x< -572)
        home = np.maximum(1.-garden/3., np.where(verge,1.-curb/3.47,0.))
        forest = np.clip(1.-woods/5.74,0,1)
        meadow = np.clip(1.-ridge/1.489,0,1)
        grass = np.clip(home,0.,1.)
        return forest,grass,meadow
