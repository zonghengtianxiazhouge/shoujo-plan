"""Replace the old sleeper blocks, clamps, formation and coping in place.
No hardware is allowed above the running surface or in the flangeway.
"""
from math import ceil, cos, pi, sin, tau
from random import Random

from mesh import Frame, Y, Z, box, mul, pin, pipe, tint, turn
import railbed_surface as finish

UNIT = Frame((0.,0.,0.))
SIDES = (-1,1)


def joint_bars(model, track, metal):
    bar = model.batch('RailJoints', .89, .69, metal, .64)
    bar.placements = []
    for s in SIDES:
        for station in track.stations:
            u = station+(1.9 if s>0 else -1.9)
            gaps = [(a+b)*.5 for a,b in zip(track.ties,track.ties[1:]) if b-a<.68]
            mid = min(gaps, key=lambda k: abs(k-u))
            if abs(mid-u)<1.:
                bar.placements.append(track.placement(mid,.5335*s))
    for s in SIDES:
        box(bar, UNIT, '766254', (0.,.134,.0115*s), (.389,.020,.009), .002)
        for x in (-.146,-.059,.059,.146):
            p = (x,.134,.016*s)
            axis = mul(Z,s)
            turn(bar,p,axis,[(0.,.009),(.002,.009),(.003,.008)],'928579',12)
            turn(bar,p,axis,[(.003,.007),(.008,.007),(.009,.006)],'a39380',6,smooth=False)


def sleepers(model, track, metal):
    rng = Random(96489)
    wood = finish.linear()
    palette = ('837165','8a705e','75675e','7f6759','897765')
    ties = []
    for i, colour in enumerate(palette):
        t = model.batch('RailSleeper'+(str(i) if i else ''), .975, 0., wood, .86)
        ties.append(t)
        t.cell_size = 27.
        t.placements = []
        box(t, UNIT, colour, (0.,.045,0.), (.207,.099,2.286), .0085)
        # Plane-to-plane continuity around the dressed edges, +U along the timber.
        uv = []
        for p in t.v:
            x,y,z,nx,ny,nz = p[:6]
            if abs(nz)>.91:
                a,b = (x+.54+i*.21)/2.4, y/.6+.15*i
            else:
                a,b = (z+1.18+i*.439)/2.4, (x+.0945-y)/.60+i*.23
            uv.append((*p[:6], a,b, *p[8:]))
        t.v = uv
    for u in track.ties:
        t = ties[rng.randrange(len(ties))]
        t.placements.append(track.placement(u, a=pi*rng.randrange(2)))
    # The pre-tensioned clips and the pad sit on a 10.5 mm combined plate.
    pad = model.batch('RailPads', 1., 0., metal, .41)
    casting = model.batch('RailPlates', .983, .63, metal, .93)
    spring = model.batch('RailClips', .77, .79, metal, .63)
    screws = model.batch('RailBolts', .76, .8, metal, .62)
    seats = [track.placement(u,s*.5335) for u in track.ties for s in SIDES]
    for b in (pad, casting, spring, screws):
        b.placements = seats
        b.cell_size = 22.
    box(pad, UNIT, '47423d', (0.,.0965,0.), (.172,.004,.331), .001)
    box(casting, UNIT, '706459', (0.,.102,0.), (.165,.007,.325), .0019)
    for s in SIDES:
        z = .1315*s
        box(casting, UNIT, '745f50', (0.,.111,z), (.092,.013,.056), .003)
        box(casting, UNIT, '675b4f', (0.,.114,.081*s), (.105,.019,.035), .004)
        # A W-shaped spring bears on the sloped foot and seats under the washer.
        path = [(-.067,.1175,.047),(-.058,.124,.068),(-.055,.132,.094),
                (-.045,.134,.108),(-.035,.134,.110),(-.024,.132,.103),
                (-.014,.128,.098),(0.,.123,.100),(.014,.128,.098),
                (.024,.132,.103),(.035,.134,.110),(.045,.134,.108),
                (.055,.132,.094),(.058,.124,.068),(.067,.1175,.047)]
        pipe(spring, [(a,h,v*s) for a,h,v in path], .0069, '856453', 8)
        for x in (-.067,.067):
            pin(spring, (x,.1175,.047*s), (x,.118,.044*s), .0069, '987463', 8)
        base = (0.,.1175,z)
        turn(screws,base,Y,[(0.,.024),(.003,.024),(.0045,.0225)],'887b6e',16)
        turn(screws,base,Y,[(.0045,.017),(.018,.017),(.020,.015)],'90847a',
             6, smooth=False, start=.28*s)
        turn(screws,base,Y,[(.020,.0095),(.025,.0095),(.026,.008)],'766b5d',12)
        # Keeper under the bolt, touching the spring, not the rail head.
        box(screws, UNIT, '7a6b5a', (0.,.121,.112*s), (.047,.005,.031), .0016)


def capstones(model, track, concrete, metal):
    # Segmented concrete cable trough (original 153 mm shoulder width).
    # The reveal, lifting slot and two rim pieces are built as actual steps.
    precast = model.batch('RailCess', .98, 0., concrete, .71)
    gasket = model.batch('RailCessSeal', .96, .19, metal, .67)
    rim = model.batch('RailCessHandles', .86, .69, metal, .63)
    for a, b in track.spans:
        n = ceil((b-a)/1.868)
        step = (b-a)/n
        for j in range(n):
            f = track.frame(a+(j+.5)*step)
            for s in SIDES:
                v = 1.812*s
                box(precast, f, '958d82', (0.,.03825,v), (step-.005,.1235,.153), .004)
                box(gasket, f, '544f48', (0.,.106,v), (step-.007,.014,.143), .002)
                col = tint('b0a898', .93+.067*sin(j*4.781+s))
                # Pairs of side strips and ends close around a central lifting eye.
                for t in SIDES:
                    box(precast, f, col, (0.,.12925,v+t*.04775),
                        (step-.008,.0325,.0575), .0035)
                    length = (step-.008-.133)*.5
                    box(precast, f, col, (t*(length+.133)*.5,.12925,v),
                        (length,.0325,.038), .0025)
                box(gasket, f, '494641', (0.,.119,v), (.134,.014,.039), .003)
                pin(rim, f(-.068,.135,v), f(.068,.135,v), .005, '7c7366', 8)
                for x in (-.049,.049):
                    pin(rim, f(x,.125,v), f(x,.135,v), .005, '6b6257', 8)


def flake(batch, rng, x, z, w, d, ground, top, colour):
    # A fractured stone, deliberately neither a cone nor a rounded pebble.
    a = rng.uniform(0.,tau)
    n = rng.choice((4,5,5,6,6,7))
    dx, dz = rng.uniform(-.17,.17),rng.uniform(-.17,.17)
    def point(u, v, y):
        return x+w*(u*cos(a)-v*sin(a)), y, z+d*(u*sin(a)+v*cos(a))
    bottom, crest = [], []
    cut = rng.uniform(.42,.93)
    tilt = rng.uniform(.085,.37)
    for j in range(n):
        t = tau*(j+rng.uniform(-.145,.145))/n
        u,v = cos(t),sin(t)
        bottom.append(point(u,v,ground))
        c = cut*rng.uniform(.81,1.)
        crest.append(point(u*c+dx, v*c+dz, top-(top-ground)*tilt*(1.-v)*.5))
    uv = lambda pp: [(u/.94,v/.94) for u,_,v in pp]
    batch.face(crest,colour,Y,uv=uv(crest),shades=[.948+.103*rng.random() for _ in crest])
    for i in range(n):
        j = (i+1)%n
        a0,a1 = bottom[i],bottom[j]
        b0,b1 = crest[i],crest[j]
        side = (a0[0]+a1[0]-2*x,0.,a0[2]+a1[2]-2*z)
        shade = rng.uniform(.77,.95)
        batch.face((a0,a1,b1),colour,side,shades=(.63,.66,shade))
        batch.face((a0,b1,b0),colour,side,shades=(.63,shade,shade))


def split_rock(model, track, concrete):
    rng = Random(404852)
    grades = ('847b72','8b837b','877f7c','978f86','a4998c','988e83','7e7b7c',
              'a69e95','a5a09a','7c7977','777575','857770','968a82','8e8984')
    # Full 3D fractured stone on top of a finer relief-mapped aggregate.
    # Use a patch as the GPU instance. Never put a whole repeated strip between rails.
    for shoulder in (False, True):
        count = 7 if shoulder else 9
        groups = []
        for variant in range(count):
            name = ('RailRockEdge' if shoulder else 'RailRock')+str(variant)
            b = model.batch(name, .996, 0., concrete, .85)
            b.placements = []
            b.cell_size = 25.
            groups.append(b)
            half_u, half_v = (.307,.271) if shoulder else (.198,.275)
            for j in range(55 if shoulder else 35):
                r = rng.uniform(.024,.064) if j%4 else rng.uniform(.014,.033)
                d = r*rng.uniform(.69,.98)
                x = rng.uniform(-half_u+r*1.12,half_u-r*1.12)
                z = rng.uniform(-half_v+d*1.10,half_v-d*1.10)
                y = .052+.011*sin(6.23*z) if shoulder else .032
                top = y+r*rng.uniform(.29,.75)
                col = tint(rng.choice(grades), rng.uniform(.90,1.09))
                flake(b,rng,x,z,r,d,.014,top,col)
        if shoulder:
            for u in track.ties:
                for s in SIDES:
                    rng.choice(groups).placements.append(track.placement(u,1.436*s,pi if s<0 else 0.))
        else:
            for lo,hi in zip(track.ties,track.ties[1:]):
                if hi-lo>.69:
                    continue
                for z in (-.829,-.276,.276,.829):
                    rng.choice(groups).placements.append(track.placement((lo+hi)*.5,z,rng.randrange(2)*pi))
