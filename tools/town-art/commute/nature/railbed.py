"""Rebuild the six pieces around the south crossing, metres, Y up.

Aoniwa, original authoring for the December 2026 street pass.
Source survey: plan.json + aoniwa/traffic.py. Run this file from the project
root, then railbed_verify.py. The GLB is visual only. Game-side track,
support triangles, gates and train schedules keep using their original data.
"""
from pathlib import Path
import os
import sys

if __name__ == '__main__':
    for key in ('OMP_NUM_THREADS', 'MKL_NUM_THREADS', 'OPENBLAS_NUM_THREADS', 'OPENCV_FOR_THREADS_NUM'):
        os.environ[key] = '1'
    if os.name == 'nt':
        import ctypes
        ctypes.windll.kernel32.SetPriorityClass(ctypes.c_void_p(-1), 0x40)

HERE = Path(__file__).resolve().parent
DATA = HERE.parents[3]/'assets/life3d'
sys.path.insert(0, str(HERE.parent/'roads'))

from bisect import bisect_right
from functools import lru_cache
from math import atan2, ceil, sin
import json
import cv2

from mesh import Frame, Model, Y, add, box, dot, mul, pin, pipe, sub
import railbed_surface as finish

UNIT = Frame((0., 0., 0.))
SIDES = (-1, 1)
OUT = DATA/'ultra-railbed.glb'


def yaw(f):
    return atan2(-f.x[2], f.x[0])


class Track:
    """C1 running and overhead alignment, with exact boundary sections.

    The exported straight 12 m pieces were centred on the curved alignment.
    Their extrapolated ends originally have gaps. Match the next *untouched*
    rail at each end, and follow the measured centres and pylon axes between.
    """

    def __init__(self, plan):
        self.plan = plan
        items = plan['items']
        pieces = sorted((x, z, a) for name, x, y, z, a in items
                        if name=='rail' and -698.<x<-621. and 21.<z<58. and y==0.)
        assert len(pieces)==8
        (crossing,) = [(x, z, a) for name, x, y, z, a in items
                       if name=='railwalk' and -661.<x<-660. and 40.<z<41. and y==0.]
        x, z, a = crossing
        self.deck = Frame((x, 0., z), a)
        self.original = [Frame((x, 0., z), a) for x, z, a in pieces]
        self.sections = self.original[1:-1]
        u0 = dot(sub(self.sections[2].origin, self.deck.origin), self.deck.x)
        self.stations = [u0+12*(i-2) for i in range(6)]
        self.start, self.end = self.stations[0]-6., self.stations[-1]+6.
        self.spans = [(self.start, -5.12), (5.12, self.end)]
        self.samples = [
            (self.start, Frame(self.original[0](6., 0., 0.), yaw(self.original[0]))),
            (self.stations[0], self.sections[0]),
            (self.stations[1], self.sections[1]),
            (-13., Frame(self.deck(-13., 0., 0.), a)),
            (0., self.deck),
            (10., Frame(self.deck(10., 0., 0.), a)),
            (self.stations[4], self.sections[4]),
            (self.stations[5], self.sections[5]),
            (self.end, Frame(self.original[-1](-6., 0., 0.), yaw(self.original[-1]))),
        ]
        self.steps = [u for u, _ in self.samples]
        self.ties = [centre-5.684+.631*i for centre in self.stations for i in range(19)
                     if abs(centre-5.684+.631*i)>5.228]
        assert min(self.ties)>self.start and max(self.ties)<self.end

    @lru_cache(maxsize=4096)
    def frame(self, u):
        k = min(len(self.steps)-2, max(0, bisect_right(self.steps, u)-1))
        left, a = self.samples[k]
        right, b = self.samples[k+1]
        span = right-left
        t = (u-left)/span
        p, q, d = mul(a.x, span), mul(b.x, span), sub(b.origin, a.origin)
        h2, h3 = sub(sub(mul(d, 3.), mul(p, 2.)), q), sub(add(p, q), mul(d, 2.))
        origin = add(a.origin, add(mul(p, t), add(mul(h2, t*t), mul(h3, t*t*t))))
        tangent = add(p, add(mul(h2, 2.*t), mul(h3, 3.*t*t)))
        return Frame(origin, atan2(-tangent[2], tangent[0]))

    def placement(self, u, v=0., a=0., y=0.):
        f = self.frame(u)
        return (*f(0., y, v), yaw(f)+a)


def divisions(a, b, step):
    n = max(1, ceil((b-a)/step))
    return [a+(b-a)*j/n for j in range(n+1)]


def ribbon(track, u, profile, fx, uv_scale=(1.92, .384)):
    """Stock swept along chainage. Each node specifies v,y and the next face."""
    for i, ((v0, y0, batch, colour), (v1, y1, *_)) in enumerate(zip(profile, profile[1:])):
        if batch is None:
            continue
        perp = (0., v1-v0, y0-y1)
        face = i*.077
        next_face = face+((v1-v0)**2+(y1-y0)**2)**.5
        for a, b in zip(u, u[1:]):
            f, g = track.frame(a), track.frame(b)
            def point(frame, s, z, y):
                return frame(0., *fx(s, y, z))
            quad = (point(f,a,v0,y0), point(g,b,v0,y0), point(g,b,v1,y1), point(f,a,v1,y1))
            uv = [(x/uv_scale[0], y/uv_scale[1])
                  for x, y in ((a, face),(b, face),(b,next_face),(a,next_face))]
            n = add(mul(f.y, perp[1]), mul(f.z, perp[2]))
            batch.face(quad, colour, n, uv=uv)


def running(track, model, metal):
    bright = model.batch('RailRunning', .435, .91, metal, .41)
    iron = model.batch('RailWeb', .94, .64, metal, .87)
    fillet = model.batch('RailFillet', .715, .8, metal, .66)
    # Top width 68 mm on open track, 58 mm on the deck. Keep a worn flat,
    # softened head, undercut, tapered web and flared rust-coloured sole.
    profile = [
        (-.0585,.1055, iron,'755949'), (-.0585,.1115, iron,'987566'),
        (-.054,.114, iron,'856554'),(-.015,.119, iron,'725442'),
        (-.009,.123, iron,'845e4b'),(-.007,.141, iron,'775643'),
        (-.011,.1465, iron,'604d43'),(-.029,.150, iron,'8f7364'),
        (-.033,.153, fillet,'908985'),(-.034,.165, fillet,'a8a7a4'),
        (-.032,.169, fillet,'bbbdb9'),(-.027,.172, bright,'c2c3be'),
        (-.020,.1735, bright,'d6d5ca'),
    ]
    for v, y, batch, colour in reversed(profile[:]):
        profile.append((-v, y, batch, colour))
    profile.append((-.0585, .1055, None, ''))
    u = sorted(set(divisions(track.start, -5.165, .55)+[-5.12, 0., 5.12]+
                   divisions(5.165, track.end, .55)))
    for s in SIDES:
        def cross(t, y, v):
            deck = max(0., min(1., (5.165-abs(t))/.045))
            return (y+.013*deck,
                    s*(.5335-.0005*deck)+v*(1.-.147058824*deck if y>=.15 else 1.))
        ribbon(track, u, profile, cross)
    # Staggered joint bars, four through-bolts and a pair of shallow rust beads.
    # A camera along the line sees them between sleepers, out of the flanges.
    from railbed_detail import joint_bars
    joint_bars(model, track, metal)


def overhead(track, model, metal):
    wire = model.batch('RailContact', .755, .67, metal, .45)
    ring = model.batch('RailHangers', .89, .73, metal, .64)
    knots = divisions(track.start, track.end, .56)
    # Contact underside remains at 5.1655 m. The upper hanger follows the
    # original roof wire at 5.692 m, including both boundary stations.
    for s in SIDES:
        v = .381*s
        for y, r, colour in ((5.18,.0145,'4e534e'),(5.692,.007,'4c514a')):
            pipe(wire, [track.frame(u)(0.,y,v) for u in knots], r, colour, 12)
    ring.placements = [track.placement(c+j*2.-5., s*.381)
                       for c in track.stations for s in SIDES for j in range(6)]
    pin(ring, (0.,5.187,0.), (0.,5.698,0.), .0075, '535750', 8)
    for y in (5.197, 5.687):
        box(ring, UNIT, '736f5c', (0.,y,0.), (.071,.027,.036), .004)
        for x in (-.021,.021):
            pin(ring, (x,y,-.022), (x,y,.022), .0077, 'aaa690', 6, smooth=False)
    ring.cell_size = 24.


def formation(track, model):
    # The old 3.424 m ballast formation fits *between* the cess covers.
    # Lift only the shoulders to break the broad flat strip under the rail.
    b = model.batch('RailBed', 1., 0., finish.ballast(), .79)
    section = [(-1.751,-.082,b,'766b65'),(-1.751,.056,b,'8e8581'),
               (-1.513,.059,b,'938a83'),(-1.167,.033,b,'938981'),
               (-.75,.032,b,'857972'),(-.534,.03,b,'92867c'),
               (-.286,.032,b,'978c86'),(0.,.033,b,'91867f'),
               (.286,.032,b,'90837b'),(.534,.03,b,'81746e'),
               (.75,.032,b,'958881'),(1.167,.033,b,'9b8e85'),
               (1.513,.059,b,'978b84'),(1.751,.056,b,'8a827a'),
               (1.751,-.082,None,'')]
    for start, end in track.spans:
        lo = start-.068 if start>0 else start
        hi = end+.068 if end<0 else end
        steps = divisions(lo, hi, .39)
        for (v0,y0,_,colour),(v1,y1,*_) in zip(section,section[1:]):
            n = (v1-v0, y0-y1)
            def vertex(u, v, y):
                fade = min(1., abs(u-track.start), abs(u-track.end)) if y>=0 else 0.
                height = y
                if y>=0:
                    height = .03+fade*(y-.03+.0028*sin(3.2*u+v*8.6)*sin(u*4.6-v))
                return track.frame(u)(0., height, v)
            for x, z in zip(steps, steps[1:]):
                f = track.frame(x)
                uv = [(u/1.435,(v+y*.7)/1.435) for u,v,y in
                      ((x,v0,y0),(z,v0,y0),(z,v1,y1),(x,v1,y1))]
                b.face((vertex(x,v0,y0),vertex(z,v0,y0),vertex(z,v1,y1),vertex(x,v1,y1)),
                       colour, add(mul(f.y,n[0]),mul(f.z,n[1])), uv=uv,
                       shades=[.94+.044*sin(1.17*u+v*7.) for u,v in
                               ((x,v0),(z,v0),(z,v1),(x,v1))])

def build():
    from railbed_deck import deck
    from railbed_detail import capstones, sleepers, split_rock
    cv2.setNumThreads(1)
    cv2.ocl.setUseOpenCL(False)
    plan = json.loads((DATA/'plan.json').read_text(encoding='utf8'))
    track = Track(plan)
    model = Model()
    metal = finish.rolled()
    concrete = finish.aggregate()
    running(track, model, metal)
    overhead(track, model, metal)
    formation(track, model)
    sleepers(model, track, metal)
    split_rock(model, track, concrete)
    capstones(model, track, concrete, metal)
    deck(model, track, concrete, metal)
    return model


if __name__ == '__main__':
    model = build()
    pending = OUT.with_suffix('.glb.part')
    model.save(pending)
    pending.replace(OUT)
