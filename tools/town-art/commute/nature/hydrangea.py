"""Rebuild residential planting at surveyed map sockets, in the same frame as the verge."""
import json
from collections import Counter
from pathlib import Path

import numpy as np

from .gltf import Geometry, local, unit
from .meadow import direction, TAU, UP
from .soil import mix
from .wood import tube


# Space under the western hedge is shared with the entrance mailbox (fernFence local X).
MAILBOX = local(-237.56853, -154.92971)
MAIL_AXIS = direction(3.19159)


def garden(x, z):
    return ((-238.6 <= x <= -230.4 and -155.7 <= z <= -152.3)
            or (-205.65 <= x <= -199.5 and -164 <= z <= -162.4))


def roadside(x, z):
    return ((-238.30 <= x <= -234.92 and -159.77 <= z <= -158.96)
            or (-231.89 <= x <= -228.51 and -160.32 <= z <= -159.51))


def survey():
    plan = Path(__file__).resolve().parents[4] / 'assets/life3d/plan.json'
    rows, verge = [], []
    for name, x, y, z, angle in json.loads(plan.read_text(encoding='utf-8'))['items']:
        if name not in ('hydrangea0', 'hydrangea1', 'hydrangea3', 'hedge0', 'hedge1'):
            continue
        if garden(x, z):
            rows.append((name, local(x, z) + UP * y, angle, False))
        elif roadside(x, z) and name != 'hydrangea3':
            verge.append((name, local(x, z) + UP * y, angle, True))
    expected = {'hydrangea0': 16, 'hydrangea1': 20, 'hydrangea3': 4, 'hedge0': 4, 'hedge1': 2}
    extra = {'hydrangea0': 6, 'hydrangea1': 20, 'hedge0': 2, 'hedge1': 2}
    if Counter(row[0] for row in rows) != expected or Counter(row[0] for row in verge) != extra:
        raise ValueError('The hedge and flower placements changed; update the garden footprints.')
    return rows + verge


def broadleaf(g, origin, tip, w, fold, shade, island):
    # Slightly rolled margins and raised central vein. The outer alpha edge follows the scan.
    points, uv, colors = [origin], [[.5, .038]], [shade * .63]
    for t, span, lift in ((.258, .82, .53), (.485, 1., 1.), (.74, .767, .77)):
        centre = origin + tip * t + fold * lift
        points.extend([centre - w * span - fold * .36, centre, centre + w * span - fold * .5])
        uv.extend([[.5 - span * .484, t], [.5, t], [.5 + span * .484, t]])
        colors.extend([shade * (.778 + .23 * t), shade * (1.034 + .16 * t),
                       shade * (.832 + .2 * t)])
    points.append(origin + tip)
    uv.append([.5, .976])
    colors.append(shade * 1.13)
    faces = [[0, 2, 1], [0, 3, 2], [7, 8, 10], [8, 9, 10]]
    for k in (1, 2, 4, 5):
        faces.extend([[k, k + 1, k + 3], [k + 1, k + 4, k + 3]])
    tex = np.asarray(uv)
    left, right = [(.029, .309), (.362, .614), (.653, .978)][island]
    tex[:, 0] = left + (right - left) * tex[:, 0]
    g.add(points, faces, colors, tex)


def shoot(branch, leaves, root, middle, tip, angle, color, rng, bearing=False):
    tube(branch, [root, middle, tip], [.008, .0058, .0032], [.54, .63, .31], 5)
    for j in range(3 if bearing else 6):
        t = .21 + .21 * j if bearing else .32 + .129 * j
        base = root + (middle - root) * (t * 2) if t < .5 else middle + (tip - middle) * (t * 2 - 1.)
        for sign in (-1, 1):
            a = angle + j * np.pi / 2. + sign * np.pi / 2. + rng.uniform(-.39, .39)
            d = direction(a)
            side = direction(a + np.pi / 2.)
            size = rng.uniform(.132, .217) * (1.08 - .2 * t)
            reach = size * (d + UP * (rng.uniform(-.43, .31) + .27 * t))
            width = (side + UP * rng.uniform(-.49, .49)) * size * rng.uniform(.31, .436)
            tint = color * (.45 + .72 * t) * rng.uniform(.82, 1.16)
            broadleaf(leaves, base, reach, width, UP * size * rng.uniform(.161, .34),
                      tint, rng.integers(3))


def fit_edge(geometry, start, origin, across, raised):
    for points in geometry.p[start:]:
        depth = (points - origin) @ across
        if raised:
            # Tuck low leaves behind the 55 cm high rail, leaving the upper growth loose.
            reach = np.maximum(abs(depth) - .114, 0.)
            bend = np.sign(depth) * (reach - .068 * np.tanh(reach / .068))
            points -= across * (bend * mix((.652 - points[:, 2]) / .095))[:, None]
        else:
            # Turn back up over the top of the brick cap.
            points[:, 2] += mix((abs(depth) - .134) / .06) * np.maximum(.243 - points[:, 2], 0.)


def hedge(branch, leaves, origin, angle, cool, rng, original):
    # Several woody tufts share each existing box. Their domed tips slope back from the entrance.
    long = direction(angle)
    across = direction(angle + np.pi / 2)
    pigment = np.array([.134, .284, .621] if cool else [.223, .331, .477])
    leaf_start, branch_start = len(leaves.p), len(branch.p)
    raised = origin[2] > .2
    # The opposite roadside boxes keep their original 9 mm soil, cap and surrounding grass.
    mailbox_end = raised and (origin - MAILBOX) @ MAIL_AXIS < 0
    bases = []
    for j in range(7):
        offset = (-.18 + j * .155) if mailbox_end else (-.745 + j * .249)
        if original:
            offset = np.clip(offset, -.608, .608)
        elif cool and not raised:
            offset = min(offset, .623)
        root = origin + long * offset + across * rng.uniform(-.11, .11)
        # Dip just below the rebuilt fernFence (335 mm) and herbBed (100 mm).
        root[2] = .003 if original else .326 if raised else .087
        bases.append(root)
        high = rng.uniform(.672, .809)
        for k in range(11):
            u = rng.uniform(-.162, .162)
            v = ((k + rng.uniform(-.38, .38)) / 5. - 1.) * .279
            height = high + rng.uniform(-.081, .08) - 2.38 * v ** 2 - .154 * abs(u)
            end = origin + long * (offset + u) + across * v + UP * height
            middle = root * .54 + end * .46 + long * rng.uniform(-.048, .048)
            tint = pigment * rng.uniform(.87, 1.13) * (.556 + height * .698)
            shoot(branch, leaves, root, middle, end, angle + rng.uniform(0., TAU), tint, rng)
    # The deep front beds taper down to two staggered rows of lower leaves.
    fringe = np.random.default_rng(int(-408 * origin[0]) % 10000)
    if not raised:
        for j, root in enumerate(bases):
            for sign in (-1, 1):
                a = angle + sign * np.pi / 2 + fringe.uniform(-.31, .31)
                centre = (root - origin) @ long
                tip = origin + long * centre + across * sign * fringe.uniform(.29, .354)
                tip[2] = fringe.uniform(.311, .409)
                mid = .48 * root + .52 * tip
                shoot(branch, leaves, root, mid, tip, a, pigment * .726, fringe)
    if not original:
        fit_edge(leaves, leaf_start, origin, across, raised)
        fit_edge(branch, branch_start, origin, across, raised)
    return bases


def floret(g, p, normal, radius, hue, rng):
    # Four broad, cupped sepals form a blossom. Their bases are shaded by the central bud.
    ref = UP if abs(normal[2]) < .934 else np.array([1., 0., 0.])
    x = unit(np.cross(normal, ref))
    y = np.cross(normal, x)
    phase = rng.uniform(0., TAU)
    # A recessed calyx keeps sky-coloured holes out of the bloom without a solid sphere.
    cup = [p - normal * radius * .351]
    for a in TAU * np.arange(6) / 6 + phase:
        cup.append(p + radius * ((x * np.cos(a) + y * np.sin(a)) * .794 - normal * .146))
    g.add(cup, [[0, j + 1, (j + 1) % 6 + 1] for j in range(6)], hue * .698)
    for j in range(4):
        a = phase + j * np.pi / 2 + rng.uniform(-.12, .12)
        d = (np.cos(a) * x + np.sin(a) * y) * radius * rng.uniform(.91, 1.17)
        span = (-np.sin(a) * x + np.cos(a) * y) * radius * rng.uniform(.366, .507)
        curl = normal * radius * rng.uniform(.164, .367)
        shoulder = p + .533 * d + .234 * curl
        edge = p + .876 * d + .727 * curl
        tip = p + d + curl
        points = [p, shoulder - span, shoulder, shoulder + span, edge - .72 * span,
                  edge + .72 * span, tip - .282 * span, tip + .282 * span]
        faces = [[0, 1, 2], [0, 2, 3], [1, 4, 2], [2, 4, 5], [2, 5, 3], [4, 6, 5], [5, 6, 7]]
        tint = (.872 * hue + .128 * np.ones(3)) * rng.uniform(.879, 1.05)
        grad = np.array([.462, .896, .743, .862, .976, .956, 1.063, 1.047])
        g.add(points, faces, tint * grad[:, None])
    ring = [p + radius * (.135 * (x * np.cos(a) + y * np.sin(a)) + normal * .031)
            for a in TAU * np.arange(5) / 5]
    g.add([p + normal * radius * .171] + ring, [[0, j + 1, (j + 1) % 5 + 1] for j in range(5)],
          [.917, .851, .477])


def overhang(stems, leaves, root, tip):
    # An ascending cubic shoot carries the inflorescence over the mailbox lid.
    c1 = root + UP * .173 - MAIL_AXIS * .049
    c2 = tip + MAIL_AXIS * .194 + UP * .013
    t = np.linspace(0., 1., 8)[:, None]
    curve = (1. - t) ** 3 * root + 3. * t * (1. - t) ** 2 * c1 + 3. * t ** 2 * (1. - t) * c2 + t ** 3 * tip
    tube(stems, curve, np.linspace(.0082, .0035, len(curve)), [.483, .624, .312], 6)
    for j, k in enumerate((1, 2, 3, 4, 5)):
        a = -1.48 + 2.39996 * j
        d = direction(a)
        size = .159 - .009 * j
        reach = d * size + UP * (.045 - .013 * j)
        w = (direction(a + np.pi / 2) + UP * .177) * size * .36
        tint = np.array([.207, .383, .539]) * (.82 + .055 * j)
        broadleaf(leaves, curve[k], reach, w, UP * .038, tint, j % 3)


def flower(g, branch, leaves, origin, angle, name, rng, bases):
    # Respect orange (0), periwinkle (1) and white (3) cultivars, including both pots.
    hues = {'hydrangea0': [[.944, .494, .133], [.98, .659, .267]],
            'hydrangea1': [[.316, .367, .812], [.496, .414, .812]],
            'hydrangea3': [[.812, .848, .669], [.697, .852, .773]]}
    from_pot = origin[2] < .7
    u = direction(angle)
    v = direction(angle + np.pi / 2.)
    tilt = rng.uniform(.142, .414)
    up = UP * np.cos(tilt) + v * np.sin(tilt)
    across = v * np.cos(tilt) - UP * np.sin(tilt)
    r = rng.uniform(.104, .13) * (.89 if from_pot else 1.)
    root = origin - UP * .332 + u * .042
    near_box = np.linalg.norm((origin - MAILBOX)[:2]) < 2.12 and (origin - MAILBOX) @ MAIL_AXIS < -1.34
    if near_box:
        root += MAIL_AXIS * (-1.101 - (root - MAILBOX) @ MAIL_AXIS)
        root -= UP * .043
    if from_pot:
        root = local(-236.19345, -152.62155) if name == 'hydrangea3' else local(-199.79086, -163.4339)
        root += UP * .244
    else:
        parent = min(bases, key=lambda p: np.linalg.norm((p - root)[:2]))
        tube(branch, [parent, .52 * parent + .48 * root - u * .037, root], [.016, .011, .008],
             [.56, .643, .45], 6)
    base = origin - up * .057
    middle = (root + base) * .5 + u * .019
    if near_box:
        overhang(branch, leaves, root, base)
    else:
        shoot(branch, leaves, root, middle, base, angle, np.array([.229, .409, .59]), rng, True)
    for sign in (-1, 1):
        s = .72 if near_box else 1.
        broadleaf(leaves, base - up * .034 * s, (u * .121 * sign + v * .033 - UP * .037) * s,
                  v * .044 * sign * s, UP * .036, np.array([.181, .335, .482]), 1)
    variation = rng.random()
    pigment = np.array(hues[name])[0] * variation + np.array(hues[name])[1] * (1. - variation)
    n = rng.integers(44, 57)
    for j in range(n):
        a = j * 2.39996 + rng.uniform(-.075, .075)
        h = 1. - (j + .5) / n * 1.44
        spread = np.sqrt(1. - h ** 2)
        d = u * np.cos(a) + across * np.sin(a)
        normal = unit(d * spread + up * h * 1.15)
        offset = d * spread + up * h * .81
        p = origin + offset * r * rng.uniform(.93, 1.045)
        c = pigment * (.846 + .183 * h) * rng.uniform(.9, 1.086)
        # Short pedicels tie the outer florets to the calyx at the central shoot.
        tube(branch, [base, p], [.0021, .0014], [.51, .733, .377], 4)
        floret(g, p, normal, r * rng.uniform(.241, .307), c, rng)


def gardens(asset, bark, foliage):
    rng = np.random.default_rng(46122)
    petals, stems, leaves, hedges = [Geometry() for _ in range(4)]
    bases = []
    for name, origin, angle, original in survey():
        if name.startswith('hedge'):
            bases.extend(hedge(stems, hedges, origin, angle, name == 'hedge1', rng, original))
        else:
            flower(petals, stems, leaves, origin, angle, name, rng, bases)
    petal_mat = asset.material('Hydrangea petals', rough=.734)
    petals.emit(asset, 'Hydrangea', petal_mat, tilt=.085)
    leaves.emit(asset, 'HydrangeaLeaves', foliage, tilt=.16)
    hedges.emit(asset, 'HydrangeaHedge', foliage, tilt=.125)
    stems.emit(asset, 'HydrangeaStems', bark)
    return petal_mat
