"""Sleep, drawer and low-chair geometry under the articulated actions."""
from math import sin, cos, pi, exp

from craft import (BRASS, IVORY, COAL, TEAL, NICKEL, COPPER, LIGHT, INK, WALNUT,
                   column, cushion, disk, lathe, leaf, oval, path, rail, slab)
from model import tone


def pillow(m, cloth):
    """Pressure dimple, gathered corners, welted border and inset pillowcase seam."""
    def pt(u, v, sign=1):
        x = .393*u*(1+.041*v**6)
        z = .21*v*(1+.093*u**6)
        k = max(0, (1-u**6)*(1-v**6))**.526
        k *= 1-.168*exp(-7.8*(u*u+v*v))+.031*sin(17*v+5*u)*u*u
        k += .017*(u**6+v**6)
        return x, sign*(.003+.073*k), z
    for s in (-1, 1):
        grid = []
        for j in range(21):
            v = (1-j/10)*s
            row = []
            for i in range(39):
                u = i/19-1
                shade = (.954+.034*cos(v*18+u*3)*u**4)*(.866 if i in (2, 36) else 1)
                row.append((pt(u, v, s), shade))
            grid.append(row)
        m.patch(grid, cloth, 'fabric', lambda a: (a[0]/.351, a[2]/.351))
    for axis in range(2):
        for s in (-1, 1):
            points = []
            for i in range(25):
                t = i/12-1
                x, _, z = pt(s, t) if axis else pt(t, s)
                points.append((x, 0, z))
            path(m, points, .0064, 0xD9C6A8, 'fabric', 6)
    for u in (-.895, .895):
        path(m, [(x, y+.0018, z) for x, y, z in (pt(u,j/12-1) for j in range(25))],
             .0021, 0xCFB89A, 'fabric', 5)


def bed(f):
    # The untouched town linen is a live morph. Top sheet at 416 mm,
    # original 1.13 × 2.057 box and open approach all remain registered.
    key = 'linen'+f.key
    f.assert_footprint(key, 1.13, 2.057, .331)
    m = f.mount(key)
    a, c = f.oak, f.walnut
    for s in (-1, 1):
        for t in (-1, 1):
            foot = m.local((s*.496, 0, t*.917))
            slab(foot, 0, .066, 0, .096, .132, .088, c, r=.016)
            slab(foot, 0, .016, 0, .092, .014, .091, tone(c, .647), 'enamel', r=.009)
        column(m, s*.527, .009, -1.031, .041, .896, c, 'wood', 14)
        column(m, s*.527, .807, -1.031, .044, .025, BRASS, 'satin', 14)
    slab(m, 0, .184, 0, 1.13, .261, 2.057, c, r=.033, bevel=.006, crossgrain=True)
    slab(m, 0, .306, 0, 1.137, .033, 2.059, tone(a, .863), r=.029, bevel=.005)
    # Side storage is cut back under the hanging duvet. The drawer nearest
    # the headboard has an inset, satin-lined fingertip recess.
    for s in (-1, 1):
        q = m.yaw((s*.563, 0, 0), s*pi/2)
        for i in (-1, 1):
            x = i*.487
            leaf(q, x, .162, .011, .95, .17, .029, tone(a, .94+.046*i), r=.011)
            leaf(q, x, .182, .027, .196, .031, .008, tone(c, .407), 'enamel', r=.012)
            leaf(q, x, .172, .032, .178, .008, .008, BRASS, 'satin', r=.003)
    # Wide front rail with two mortise plugs. No footboard above the sleeping feet.
    leaf(m, 0, .178, 1.026, 1.109, .217, .029, a)
    for x in (-.483, .483):
        for y in (.104, .232):
            disk(m, x, y, 1.039, .011, .004, c, 'wood', 9)
    for j in range(10):
        m.box((j-4.5)*.103, .62, -1.027, .079, .541, .052, a, 'wood', bevel=.006)
    slab(m, 0, .895, -1.031, 1.196, .086, .128, tone(a, 1.124), r=.025, bevel=.007)
    padded = m.local((0, .638, -.992))
    cushion(padded, .956, .079, .371, (0xC3B49A,0xE4CAA6,0xDDA89D,0xC6B68C)[f.index],
            tone(f.linen, 1.27), radius=.045, side=True)
    for i in range(13):
        x = (i-6)*.068
        disk(padded, x, .152, .025, .006, .014, BRASS, 'satin', 7)
    slab(m, 0, .352, 0, 1.072, .128, 2.034, 0xEADFCB, 'fabric', r=.076, bevel=.041)
    slab(m, 0, .367, 0, 1.074, .012, 2.035, 0xD1C6AB, 'fabric', r=.076, bevel=.003)
    pillow(m.local((0, .483, -.654)), 0xF8F2E7)


def lamp(q, f):
    base = (0x426455, 0xB4764B, 0x915D5F, 0x3D6862)[f.index]
    lathe(q, [(0, .097), (.006, .111), (.021, .116), (.034, .113),
              (.041, .095), (.048, .061), (.067, .034)], base, 'enamel', 24, True)
    column(q, 0, .012, 0, .117, .005, BRASS, 'satin', 24)
    column(q, 0, .052, 0, .015, .311, BRASS, 'satin', 12)
    column(q, 0, .044, .076, .011, .014, INK, 'enamel', 10)
    for s in (-1, 1):
        q.pipe((0, .308, 0), (s*.126, .277, 0), .004, BRASS, 'satin', n=6)
    # Pleated silk, an inward return, and a separate opal bulb and rolled edges.
    rows = []
    for y, r in ((.272, .146), (.289, .144), (.392, .104), (.407, .096)):
        row = []
        for j in range(65):
            t = j*pi/32
            radius = r+(.003 if j%2 else -.003)
            row.append(((radius*cos(t), y, -radius*sin(t)), .891 if j%2 else 1.03))
        rows.append(row)
    q.patch(rows, 0xFFDF9D, 'light', lambda v: (.5+v[0]*1.031, .492+(v[1]-.326)*1.482))
    lathe(q, [(.408, .091), (.388, .097), (.289, .137), (.271, .14)], LIGHT, 'light', 24)
    oval(q, 0, .332, 0, .048, .062, .048, LIGHT, 'light')
    for y, r in ((.266, .151), (.401, .101)):
        lathe(q, [(y, r-.001), (y+.004, r), (y+.013, r), (y+.013, r-.011),
                  (y, r-.011), (y, r-.001)], tone(base, .796), 'enamel', 32)
        lathe(q, [(y+.005, r+.001), (y+.009, r+.001)], BRASS, 'satin', 32)
    column(q, .071, .173, .04, .002, .122, COPPER, 'satin', 6)
    oval(q, .071, .171, .04, .007, .016, .007, BRASS, 'satin', 10, 6)


def nightstand(f):
    p, oak, trim = f.mount('readingLight'), f.oak, f.walnut
    f.assert_footprint('readingLight', .437, .476, .416)
    slab(p, 0, .217, 0, .423, .348, .469, trim, r=.018)
    slab(p, 0, .399, 0, .437, .034, .476, oak, r=.024, bevel=.005)
    for s in (-1, 1):
        for t in (-1, 1):
            column(p, s*.169, -f.item('readingLight')[1], t*.185, .028, .061, trim, 'wood', 10)
    for i in range(2):
        y = .132+i*.164
        leaf(p, 0, y, .239, .39, .156, .027, tone(oak, .974+.064*i), r=.013)
        disk(p, 0, y, .25, .024, .006, tone(trim, .85), 'enamel')
        disk(p, 0, y, .254, .013, .019, BRASS, 'satin')
        disk(p, 0, y, .271, .018, .006, BRASS, 'satin')
    # The live clock hands stay attached to their original world pins.
    face = p.local((.034, .513, .106))
    disk(face, 0, 0, 0, .077, .066, TEAL, 'enamel', 36)
    disk(face, 0, 0, .064, .073, .004, BRASS, 'satin', 36)
    disk(face, 0, 0, .067, .065, .003, 0xFDEBC4, 'enamel', 36)
    for j in range(12):
        a = j*pi/6
        face.roll((0, 0, .071), a).box(
            0, .054, 0, .004, .013 if j%3==0 else .008, .002, INK, 'enamel')
    for s in (-1, 1):
        face.pipe((s*.051, -.097, .036), (s*.03, -.041, .042), .007, BRASS, 'satin', n=8)
        oval(face, s*.054, .062, .036, .031, .017, .022, COPPER, 'satin', 14)
        face.pipe((s*.036, .042, .036), (s*.058, .068, .036), .008, NICKEL, 'satin', n=8)
    disk(face, 0, 0, .071, .006, .015, BRASS, 'satin', 10)
    for hand, z in (('shortHandBed', .181), ('longHandBed', .187)):
        x, y, v, _ = f.item(hand)
        assert all(abs(a-b)<.0001 for a,b in zip((x,y,v),p.point((.034,.513,z))))
    for x,y,z,yaw in f.items['smallLamp']:
        if f.index or z<0:
            lamp(f.root.yaw((x,y,z), yaw), f)
        else:
            # The 11 cm pier at the genkan cannot take a 30 cm lampshade.
            # Use the same switch and height with a brass-caged opal night light.
            m = f.root.local((-.615,y,2.848))
            slab(m,0,.025,0,.104,.05,.187,f.hue,'enamel',r=.027)
            slab(m,0,.294,0,.107,.031,.188,f.hue,'enamel',r=.024)
            slab(m,0,.164,0,.097,.244,.159,LIGHT,'light',r=.029)
            for s in (-1,1):
                for t in (-1,1):
                    column(m,.043*s,.037,.078*t,.005,.251,BRASS,'satin',8)
            for j in (.071,.251):
                slab(m,0,j,0,.099,.009,.161,BRASS,'satin',r=.03)


def easy_chair(f):
    m = f.mount('softChair')
    c = 0x819680 if not f.index else 0x7D8A6E
    wood = f.oak
    slab(m, 0, .248, -.085, .609, .104, .495, f.walnut, r=.038)
    for s in (-1, 1):
        for t in (-1, 1):
            a = m.roll((s*.236, 0, -.067+t*.169), s*.061)
            lathe(a, [(.009, .029),(.019, .031),(.183, .036),(.237, .04)],
                  f.walnut, 'wood', 12, True)
            column(a, 0, 0, 0, .031, .013, INK, 'enamel', 12)
            m.pipe((s*.28,.229,-.086+t*.193), (s*.289,.486,-.071+t*.221),
                   .023, wood, 'wood', n=12)
            m.pipe((s*.291,.467,-.071+t*.221), (s*.325,.467,-.071+t*.221),
                   .01, BRASS, 'satin', n=8)
        # The player chair's original woven throw is draped at y=.525.
        slab(m, s*.29, .491, -.071, .094, .052, .54, wood, r=.032, bevel=.008, crossgrain=True)
    cushion(m.local((0, .37, -.062)), .576, .134, .481, c, 0xC4C8A7)
    cushion(m.tilt((0,.639,-.3), -.077), .619, .148, .571, c,
            0xC4C8A7, side=True, bow=.041, radius=.107)
    for x in (-.142, .142):
        disk(m, x, .664, -.244, .014, .019, tone(c, .827), 'fabric')


def rest(f):
    bed(f)
    nightstand(f)
    if 'softChair' in f.items:
        easy_chair(f)
