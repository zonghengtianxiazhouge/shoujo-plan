"""Plant the shared residential borders in graduated, continuous drifts."""
import json
from pathlib import Path

import numpy as np

from .gltf import Geometry, local, transform, unit
from .hydrangea import broadleaf
from .meadow import blade, direction, TAU, UP, tuft
from .wood import leaf, STATIONS, tube


def hosta(seed):
    """Low, cool green crowns with curled leaves and light new growth at the centre."""
    rng = np.random.default_rng(seed)
    g = Geometry()
    for j in range(19):
        angle = 2.39996 * j + rng.uniform(-.29, .29)
        d = direction(angle)
        level = j / 18
        tip = d * rng.uniform(.158, .218) * (1.15 - .79 * level)
        tip += UP * (.071 + level * .172 + rng.uniform(-.028, .023))
        span = direction(angle - np.pi / 2) * rng.uniform(.048, .084)
        rise = UP * rng.uniform(.054, .099) * (1. - level * .47)
        swatch = [.268, .419, .536] if seed % 2 else [.177, .358, .761]
        c = np.array(swatch) * rng.uniform(.85, 1.14) * (.72 + .52 * level)
        broadleaf(g, d * .011, tip, span, rise, c, rng.integers(3))
    return g


def liriope(seed):
    """Arching ribbon leaves, with occasional pale margins."""
    rng = np.random.default_rng(seed)
    g = Geometry()
    for j in range(29):
        t = j / 28
        a = j * 2.4 + rng.normal(0., .281)
        p = direction(a) * rng.uniform(.012, .066)
        tone = [.119, .234, .069] if seed % 2 else [.156, .28, .096]
        c = np.array(tone) * rng.uniform(.83, 1.15)
        if j % 9 == 1:
            c *= [1.81, 1.36, 1.26]
        blade(g, p, a, rng.uniform(.149, .237) * (1.05 - .69 * t),
              .048 + t * .189, rng.uniform(.005, .012), c, rng.uniform(-1.13, .67),
              rng.uniform(.09, .165) * (1. - .347 * t))
    return g


def groundcover():
    # A creeping broadleaf mat fills the pockets between the larger perennial crowns.
    rng = np.random.default_rng(46712)
    g = Geometry()
    for j in range(13):
        a = 2.4 * j + rng.uniform(-.26, .26)
        d, side = direction(a), direction(a - np.pi / 2)
        root = direction(a) * rng.uniform(.0, .073) - UP * .008
        length = rng.uniform(.061, .109)
        high = rng.uniform(.038, .102)
        reach = d * length + UP * high
        tint = np.array([.247, .42, .523]) * rng.uniform(.82, 1.2)
        leaf(g, root, reach, side * length * .46, UP * .039, tint, rng.integers(3))
    return g


def blossom(g, root, angle, pigment, rng):
    """A single open, five-lobed azalea corolla, including the recessed throat."""
    normal = unit(UP + direction(angle) * rng.uniform(.53, 1.57))
    u = direction(angle + np.pi / 2)
    v = np.cross(normal, u)
    radius = rng.uniform(.024, .037)
    p = root + normal * radius * .87
    for i in range(5):
        a = i * TAU / 5
        d = (u * np.cos(a) + v * np.sin(a)) * radius
        w = (-u * np.sin(a) + v * np.cos(a)) * radius
        centre = p + d * .54
        edge = p + .861 * d
        g.add([root, centre - w * .36, centre - normal * .004, centre + w * .36,
               edge - w * .466, edge + w * .466, p + d * 1.08 + normal * .005],
              [[0, 1, 2], [0, 2, 3], [1, 4, 2], [2, 4, 6], [2, 6, 5], [2, 5, 3]],
              np.array(pigment) * np.array([.361, .818, .671, .869, 1., .943, 1.091])[:, None])


def azalea(seed, accent):
    """Small woody clusters. Flowering shoots occur only on the sun-facing outer tips."""
    rng = np.random.default_rng(seed)
    stems, leaves, flowers = Geometry(), Geometry(), Geometry()
    for j in range(8):
        a = j * 2.39996 + rng.uniform(-.273, .273)
        out = .063 + .139 * (j / 7) ** .72
        height = .332 - out * .487 + rng.uniform(-.032, .029)
        root = direction(a) * .023
        mid = direction(a) * out * .37 + UP * height * .53
        tip = direction(a) * out + UP * height
        tube(stems, [root, mid, tip], [.0078, .0046, .0023], [.56, .577, .36], 5)
        for k in range(14):
            t = .28 + .714 * k / 13
            start = root * (1. - 2. * t) + mid * 2. * t if t < .5 else mid + (tip - mid) * (t - .5) * 2.
            ang = a + k * 2.39996 + rng.uniform(-.32, .32)
            d = direction(ang)
            w = direction(ang - np.pi / 2)
            length = rng.uniform(.071, .119)
            limb = (d + UP * rng.uniform(-.26, .56)) * length
            tint = np.array([.213, .419, .612]) * (.43 + .72 * t) * rng.uniform(.76, 1.19)
            leaf(leaves, start, limb, w * length * .342, UP * length * .19, tint, rng.integers(3))
        if accent and j in (0, 1, 4, 6):
            color = [.958, .743, .478] if accent == 1 else [.918, .371, .323]
            blossom(flowers, tip, a, color, rng)
            blossom(flowers, tip - UP * .009, a + 2.18, color, rng)
    return stems, leaves, flowers


def arrange():
    rows = json.loads((Path(__file__).resolve().parents[1] / 'beds.json').read_text('utf-8'))
    rng = np.random.default_rng(460752)
    groups = [[] for _ in range(8)]
    forbs = np.random.default_rng(461085)
    grass = []
    trees = np.array([local(x, z)[:2] for x, z, *_ in STATIONS])
    used = []
    for x, z, rx, rz, yaw, style in rows:
        origin = local(x, z) - .006 * UP
        long, across = direction(yaw), direction(yaw - np.pi / 2)
        if rz > rx:
            long, across, rx, rz = across, long, rz, rx
        # The irregular clumps turn together along the bed's long axis. Lower rosettes form
        # the shoulder, then small fescue plugs run out into the feathered soil.
        def point(u, v):
            return origin + u * rx * long + v * rz * across
        frequency = rng.uniform(2.77, 4.65)
        phase = rng.uniform(0., TAU)
        candidates = [(0., 0.)]
        for _ in range(round(102 * rx * rz)):
            a = rng.uniform(0., TAU)
            t = np.sqrt(rng.random()) * .9
            candidates.append((np.cos(a) * t, np.sin(a) * t))
        for u, v in candidates:
            p = point(u, v)
            radius = np.hypot(u, v)
            band = abs(.239 * np.sin(frequency * u + phase) - v)
            if np.min(np.linalg.norm(trees - p[:2], axis=1)) < .39:
                continue
            high = radius < .71 and band < .45
            if high and style != 2:
                cluster = 0
                if rng.random() < (.53 if style == 0 else .275):
                    cluster = 1 if style == 0 else 2
            elif (style == 1 and band < .678) or rng.random() < .37:
                cluster = 3 + (style == 0)
            else:
                cluster = 5 + (style == 2)
            scale = rng.uniform(.81, 1.093) * (1. - .47 * radius ** 2)
            reach = (.211 if cluster < 3 else .179) * scale
            if any((p[0] - qx) ** 2 + (p[1] - qy) ** 2 < (.916 * (reach + size)) ** 2
                   for qx, qy, size in used):
                continue
            used.append((p[0], p[1], reach))
            strength = (1.107 if cluster < 3 else 1.044) * scale
            groups[cluster].append(transform(p, rng.uniform(0., TAU), strength))
        # Short trails, especially under wide azalea branches. They follow the sweep
        # rather than closing every gap in the soil with an even layer of grass.
        for j in range(max(2, round(rx * rz * 8.1))):
            u = forbs.uniform(-.74, .74)
            v = .29 * np.cos(u * frequency + phase) + forbs.uniform(-.389, .389)
            size = forbs.uniform(.637, 1.083)
            for k in range(forbs.integers(2, 6)):
                pos = point(u, v) + direction(yaw + 2.4 * k) * forbs.uniform(.053, .174)
                if np.min(np.linalg.norm(trees - pos[:2], axis=1)) >= .274:
                    groups[7].append(transform(pos, forbs.uniform(0., TAU), size * (1. - .096 * k)))
        for _ in range(round(61 * rx * rz)):
            a = rng.uniform(0., TAU)
            t = rng.uniform(.64, 1.01)
            p = point(t * np.cos(a), t * np.sin(a))
            size = rng.uniform(.49, .854)
            grass.append((p, size * .761))
    return groups, grass


def borders(asset, bark, foliage, petals, meadow, groups, grass):
    offsets = [transform(p, k * 2.39996, [.783, .783, size]) for k, (p, size) in enumerate(grass)]
    tuft(46121, [.172, .282, .096], 13).emit(asset, 'MeadowGarden', meadow, offsets, tilt=.52)
    for k, instances in enumerate(groups):
        if not instances:
            continue
        if k < 3:
            stems, leaves, flowers = azalea(46021 + k, k)
            stems.emit(asset, 'AzaleaWood' + str(k), bark, instances)
            leaves.emit(asset, 'Azalea' + str(k), foliage, instances, tilt=.17)
            if flowers.count:
                flowers.emit(asset, 'AzaleaFlower' + str(k), petals, instances, tilt=.085)
        elif k < 5:
            hosta(4621 + k).emit(asset, 'Hosta' + str(k), foliage, instances, tilt=.13)
        elif k < 7:
            liriope(4711 + k).emit(asset, 'Liriope' + str(k), meadow, instances, tilt=.45)
        else:
            groundcover().emit(asset, 'MeadowForbs', foliage, instances, tilt=.14)
