"""Low cover for the R45 plot, in metres. Every blade, seed and petal has a bent profile."""
import numpy as np

from .gltf import Geometry, transform
from .soil import east_kerb, height, margin, mix, north_kerb, trail

UP = np.array([0., 0., 1.])
TAU = 2 * np.pi


def direction(angle):
    return np.array([np.cos(angle), np.sin(angle), 0.])


def blade(g, root, azimuth, reach, rise, width, color, twist=.5, arch=.0):
    d = direction(azimuth)
    points = []
    for t, taper in ((0., .74), (.43, 1.), (.79, .64), (1., 0.)):
        mid = root + d * reach * t ** 1.77 + UP * (rise * t + arch * np.sin(np.pi * t))
        span = direction(azimuth + np.pi / 2 + twist * t) * width * taper
        points.extend([mid - span, mid + span] if taper else [mid])
    # Keep the adaxial side facing the sky along the arch.
    faces = [[0, 2, 1], [1, 2, 3], [2, 4, 3], [3, 4, 5], [4, 6, 5]]
    tones = np.asarray([.51, .53, .91, .96, 1.17, 1.25, 1.49])
    g.add(points, faces, np.asarray(color) * tones[:, None])


def tuft(seed, tone, density, leggy=False):
    rng = np.random.default_rng(seed)
    g = Geometry()
    for _ in range(density):
        a = rng.uniform(0., TAU)
        out = rng.uniform(.06, 1.) ** .72
        r = direction(a) * (.047 * out) + direction(rng.uniform(0., TAU)) * rng.uniform(.003, .025)
        rise = rng.uniform(.111, .193) * (1.19 - .888 * out) * (1.34 if leggy else 1.)
        tint = rng.uniform(.76, 1.16) * np.array(tone)
        if rng.random() < .088:
            tint = np.array([.545, .387, .125])
        reach = rng.uniform(.081, .167) * (.31 + .76 * out)
        bend = rng.uniform(.034, .081) * (.7 + .41 * out)
        blade(g, r - UP * .007, a + rng.normal(0, .44), reach, rise,
              rng.uniform(.0037, .0079), tint, rng.uniform(-1.09, 1.11), bend)
    if seed % 3 == 1:
        # Rounded ground-hugging rosettes fill the gaps under wiry taller summer stalks.
        for k in range(7):
            blade(g, [.022, -.014, -.005], 2.4 * k, rng.uniform(.057, .102), rng.uniform(.02, .073),
                  rng.uniform(.009, .016), [.155, .302, .081], .25, .023)
    if leggy:
        # Narrow seed heads and fine bracts break up sunlit silhouettes.
        for _ in range(3):
            a = rng.uniform(0., TAU)
            p = direction(a) * .02
            size = rng.uniform(.19, .33)
            stalk = direction(a) * .048 + UP * size
            blade(g, p, a, .048, size, .00125, [.29, .33, .085], twist=.65)
            for j in range(7):
                blade(g, p + stalk * (.86 + j * .019), a + j * 2.4, .008, .021, .0023,
                      [.596, .456, .187], .1)
    return g


def daisy(seed, tone):
    rng = np.random.default_rng(seed)
    g = Geometry()
    for j in range(11):
        a = j * 2.4
        blade(g, np.zeros(3), a, rng.uniform(.042, .101), rng.uniform(.027, .084),
              rng.uniform(.006, .013), [.13, .241, .052], .36, .027)
    for j in range(4):
        a = j * 2.4
        p = direction(a) * rng.uniform(.03, .083)
        rise, reach = rng.uniform(.136, .224), rng.uniform(.025, .084)
        blade(g, p, a, reach, rise, .0016, [.245, .287, .087])
        head = p + direction(a) * reach + UP * rise
        x = direction(a) * .81 + UP * .59
        y = direction(a + np.pi / 2)
        z = np.cross(x, y)
        for k in range(10):
            b = k * TAU / 10
            d = x * np.cos(b) + y * np.sin(b)
            v = np.cross(z, d) * .0058
            tip = head + d * rng.uniform(.017, .026) + z * rng.uniform(.001, .006)
            m = (tip + head) * .5 + z * .002
            g.add([head, m - v, m + v, tip - v * .59, tip + v * .59],
                  [[0, 1, 2], [1, 3, 2], [2, 3, 4]], np.array(tone) * rng.uniform(.78, 1.04))
        ring = [head + .008 * (x * np.cos(b) + y * np.sin(b)) + z * .002 for b in np.arange(8) * TAU / 8]
        g.add([head + z * .009] + ring, [[0, k + 1, (k + 1) % 8 + 1] for k in range(8)], [.96, .5, .064])
    return g


def basal_rosette(seed):
    rng = np.random.default_rng(seed)
    g = Geometry()
    for j in range(16):
        angle = j * 2.39996 + rng.uniform(-.26, .26)
        reach = rng.uniform(.043, .102)
        rise = rng.uniform(.014, .08)
        length = rng.uniform(.009, .017)
        tint = np.array([.209, .318, .074]) * rng.uniform(.67, 1.21)
        blade(g, -UP * .009, angle, reach, rise, length, tint, rng.uniform(-.73, .52), .021)
    return g


def grasses(asset, verge):
    rng = np.random.default_rng(46028)
    source = np.vstack([asset.src['00'], asset.src['R45b']])
    roots = source[:, :2]
    # Feather the registered edge towards, but never through, the new stone kerb.
    xx, yy = rng.uniform([-5.49, -11.39], [6.06, 11.58], (9900, 2)).T
    fringe = margin(xx, yy)
    curb = np.minimum(east_kerb(yy) - xx, north_kerb(xx) - yy)
    corridor = .58 + .29 * np.sin(1.4 * xx + yy * 2.6) + .17 * np.sin(3.2 * xx + yy * 4.1)
    prob = np.where(curb < 1.28, np.maximum(.37, corridor), mix(fringe / .9))
    sel = (fringe > .064) & (fringe < 1.23) & (rng.random(len(xx)) < prob)
    roots = np.vstack([roots, np.column_stack([xx[sel], yy[sel]])])
    strength = np.r_[source[:, 5] / 1.64, rng.uniform(.46, .83, sel.sum())]
    x, y = roots.T
    d = margin(x, y)
    path = abs(trail(x, y))
    wave = np.sin(x * 2.38 + y * .63) + np.sin(y * 2.14 - x * .56) * .72 + np.cos(y * 4.3 + x * .4) * .44
    curb = np.minimum(east_kerb(y) - x, north_kerb(x) - y)
    grade = mix((d - .03) / .97)
    grade = np.where(curb < 1.28, np.maximum(.45, mix((d + .16) / .92)), grade)
    grade = grade * (.2 + .8 * mix((path - .205) / .93))
    scale = strength * (.84 + .17 * wave) * (.15 + .85 * grade)
    shade = np.cos(1.28 * x - .73 * y) + .53 * np.sin(3.7 * y + x * .63) + rng.normal(0, .45, len(x))
    sets = [[] for _ in range(6)]
    flowers = [[], [], []]
    for k in np.flatnonzero((d > .05) & (scale > .13) & (path > .24)):
        pos = np.array([x[k], y[k], height(x[k], y[k]) - .005])
        s = scale[k]
        size = .486 + .7 * min(s, 1.21)
        tint = shade[k]
        choice = 0 if tint < -.82 else 1 if tint < .09 else 2 if tint < .97 else 3
        if s < .48:
            choice = 4
        elif tint > .1 and s > .69 and rng.random() < .103:
            choice = 5
        sets[choice].append(transform(pos, .47 * x[k] + .3 * y[k] + rng.uniform(-1.88, 1.88),
                                      [size, size * rng.uniform(.81, 1.11), s * 1.21]))
        if .42 < s < 1.38 and tint > .52 and wave[k] > -.17 and rng.random() < .14:
            variety = 0 if y[k] > 4 or tint > 1.2 else 1 if x[k] > 0 else 2
            flowers[variety].append(transform(pos, rng.uniform(0., TAU), rng.uniform(.63, 1.22)))
    for p, s in verge:
        sets[4].append(transform(p, rng.uniform(0., TAU), [.82, .82, s]))
    groundcover = []
    for key in sorted(k for k in asset.src if k.endswith('roots') and not k.startswith('shrub_04')):
        for x0, y0 in asset.src[key][:, :2, 3]:
            position = np.array([x0, y0, height(x0, y0) - .0038])
            groundcover.append(transform(position, rng.uniform(0., TAU), rng.uniform(.65, 1.18)))
            for j in range(3):
                point = position + direction(j * 2.4) * rng.uniform(.025, .109)
                sets[4].append(transform(point, rng.uniform(0., TAU), [.58, .58, rng.uniform(.17, .42)]))
    meadow = asset.material('Fine fescue', rough=.87)
    basal_rosette(46093).emit(asset, 'MeadowRosette', meadow, groundcover, tilt=.56)
    swatches = [([.139, .254, .081], 27), ([.19, .314, .089], 27), ([.254, .353, .106], 24),
                ([.365, .399, .139], 22), ([.239, .356, .102], 16), ([.307, .366, .107], 17)]
    for k, ((color, count), group) in enumerate(zip(swatches, sets)):
        tuft(4610 + k, color, count, k == 5).emit(asset, 'Meadow' + str(k), meadow, group, tilt=.59)
    for k, tone in enumerate(([.96, .936, .785], [.985, .67, .128], [.769, .627, .917])):
        if flowers[k]:
            daisy(453 + k, tone).emit(asset, 'Flowers' + str(k), meadow, flowers[k], tilt=.12)
    return meadow


def litter(asset):
    rng = np.random.default_rng(46171)
    g = Geometry()
    xy = asset.src['Windrows'][:, :2]
    # Windrows stay registered. A few mineral fragments wear through at the footpath edges.
    y = rng.uniform(-11, 11, 410)
    path = np.column_stack([trail(0., y) * -1 + rng.normal(0., .63, len(y)), y])
    xx = rng.uniform(-5.28, 4.29, 94)
    yy = rng.uniform(-10.62, 11.19, 191)
    flank = np.column_stack([east_kerb(yy) - rng.uniform(.058, .36, len(yy)), yy])
    top = np.column_stack([xx, north_kerb(xx) - rng.uniform(.052, .33, len(xx))])
    for k, (x, y) in enumerate(np.vstack([xy, path, flank, top])):
        if margin(x, y) < .064:
            continue
        root = np.array([x, y, height(x, y) + .001])
        a = rng.uniform(0., TAU)
        f, s = direction(a), direction(a + np.pi / 2)
        detail = rng.random()
        if detail < .56 and k < len(xy):
            length = rng.uniform(.035, .086)
            v, w = f * length, s * length * .24
            curl = UP * rng.uniform(.004, .013)
            p = root - v * .5
            g.add([p + curl, p + v * .35 - w, p + v * .47, p + v * .4 + w,
                   p + v * .81 - w * .75 + curl, p + v * .86 + w * .69, p + v + curl],
                  [[0, 1, 2], [0, 2, 3], [1, 4, 2], [2, 4, 6], [2, 6, 5], [2, 5, 3]],
                  rng.uniform(.44, 1.36) * np.array([.325, .191, .061]))
        elif detail < .68 and k < len(xy):
            v = f * rng.uniform(.062, .173) + UP * .006
            g.add([root, root + s * .006, root + UP * .007, root + v, root + v + s * .003],
                  [[0, 3, 2], [2, 3, 4], [1, 2, 4]], [.176, .107, .052])
        else:
            r = rng.uniform(.007, .036)
            ring = [root + direction(a + j * TAU / 6) * r * rng.uniform(.6, 1.3)
                    - UP * .0025 for j in range(6)]
            c = rng.uniform(.53, 1.76) * np.array([.322, .271, .212])
            g.add([root + UP * r * .56 + f * r * .24] + ring,
                  [[0, j + 1, (j + 1) % 6 + 1] for j in range(6)], c)
    g.emit(asset, 'Litter', asset.material('Windrows', rough=.93))
