"""Two lighter crowns behind the near row, at the existing plan roots."""
import numpy as np

from .beds import tree_beds
from .gltf import Geometry, local, transform
from .meadow import direction, TAU, tuft, UP
from .wood import branch, leaf, tube


# Separate from the five hero trees: adding these must not reshuffle any of the planting.
BACK_ROW = [
    (-203.77710, -137.08065, 7.93, 3.79),
    (-196.77634, -137.01110, 6.48, 3.11),
]


def twigs(seed, tint):
    """A reduced number of broader, folded leaves keeps a readable outline at street distance."""
    rng = np.random.default_rng(seed)
    stems, leaves = Geometry(), Geometry()
    for j in range(6):
        a = 2.39996 * j + rng.uniform(-.267, .267)
        reach = direction(a) * rng.uniform(.281, .53)
        rise = rng.uniform(-.182, .245) if j else .36
        tip = reach * (.58 if j == 0 else 1.) + UP * rise
        middle = tip * .49 + UP * rng.uniform(.025, .098)
        tube(stems, [np.zeros(3), middle, tip], [.011, .0061, .001], [.43, .52, .41], 3)
        for k in range(11):
            t = .165 + .083 * k
            p = middle * (2. * t) if t < .5 else middle + (tip - middle) * (2. * t - 1.)
            az = a + (-1 if k % 2 else 1) * rng.uniform(.52, 1.52)
            d, w = direction(az), direction(az + np.pi / 2)
            size = rng.uniform(.146, .223)
            limb = size * (d + UP * rng.uniform(-.653, .718))
            width = size * rng.uniform(.342, .453) * (w + UP * rng.uniform(-.72, .72))
            color = np.array(tint) * (.755 + .283 * t + .18 * rise) * rng.uniform(.811, 1.143)
            leaf(leaves, p, limb, width, UP * size * .163, color, rng.integers(3))
    return stems, leaves


def grow(site, timber, groups):
    x, z, height, width = BACK_ROW[site]
    origin = local(x, z)
    rng = np.random.default_rng(51065 + site)
    # A tall, wind-shaped tree and a lower rounded one. The two leaders lean apart.
    lean = np.array([-.461, .32, 0.]) if site == 0 else np.array([.314, -.13, 0.])
    phase = .974 if site == 0 else -.511
    shade = [.555, .571, .569] if site == 0 else [.609, .574, .523]
    for j in range(6):
        d = direction(phase + j * TAU / 6 + rng.uniform(-.23, .23))
        curve = [d * .084 + UP * .29, d * .221 + UP * .095, d * rng.uniform(.481, .795) - UP * .03]
        tube(timber, np.array(curve) + origin, [.082, .073, .019], shade, 5)
    levels = np.array([-.07, .078, .387, 1.21, .309 * height, .414 * height, .518 * height, .639 * height])
    axis = (levels / height)[:, None] * lean + levels[:, None] * UP
    axis += np.sin(levels * 1.89)[:, None] * direction(phase) * .086
    radii = np.array([.301, .249, .188, .164, .153, .12, .082, .041]) * (height / 7.3)
    tube(timber, axis + origin, radii, shade, 10)
    count = 13 if site == 0 else 10
    for j in range(count):
        t = j / (count - 1)
        a = phase + 2.39996 * j + rng.uniform(-.28, .28)
        d = direction(a)
        r = width * (.534 + .228 * np.sin(t * np.pi) - .46 * t ** 3)
        if site == 1:
            r *= 1.053 - .128 * t
        r *= rng.uniform(.838, 1.107)
        high = height * (.458 + .405 * t) + .347 * np.sin(a + phase) + rng.uniform(-.236, .263)
        end = lean * (.56 + .64 * t) + d * r + UP * high
        start = axis[4 + min(3, int(4. * t))]
        primary = branch(timber, origin + start, origin + end, .068 - .029 * t, rng, shade)
        for k in range(5 if site == 0 else 4):
            node = primary[2 if k < 2 else 3]
            angle = a + [-1.137, 1.293, -.745, .86, .1][k]
            tip = node - origin + direction(angle) * rng.uniform(.221, .624)
            tip += UP * (rng.uniform(-.293, .473) + (.211 if k == 4 else 0.))
            # The footpath starts 3.15 m south, the nearest eave is 4.57 m from the east tree.
            # Keep open air between the two crowns and clear the pavement below them.
            tip[1] = max(-2.31, tip[1])
            reach = np.linalg.norm(tip[:2])
            tip[:2] *= min(1., (width - .612) / max(.001, reach))
            branch(timber, node, origin + tip, rng.uniform(.016, .028), rng, shade)
            brightness = tip[2] / height + .037 * reach + rng.uniform(-.083, .083)
            tier = 0 if brightness < .66 else 1 if brightness < .84 else 2 + site
            size = rng.uniform(.917, 1.18)
            scale = [size, size * rng.uniform(.821, 1.092), size * (1.154 if site == 0 else .946)]
            groups[tier].append(transform(origin + tip, rng.uniform(0, TAU), scale))


def transition(asset):
    materials = {m['name']: i for i, m in enumerate(asset.doc['materials'])}
    bark, crown = materials['volunteer-zelkova'], materials['volunteer-crown-018']
    trunks = Geometry()
    groups = [[] for _ in range(4)]
    for site in range(len(BACK_ROW)):
        grow(site, trunks, groups)
    trunks.emit(asset, 'StreetTrunksTransition', bark)
    shades = [[.169, .348, .698], [.287, .484, .788], [.451, .692, .893], [.593, .733, .793]]
    for k, (tint, instances) in enumerate(zip(shades, groups)):
        stems, leaves = twigs(516 + k, tint)
        stems.emit(asset, 'StreetTwigsTransition' + str(k), bark, instances)
        leaves.emit(asset, 'StreetLeavesTransition' + str(k), crown, instances, tilt=.14)
    roots = tree_beds(asset, BACK_ROW, 'TreeBedsTransition', materials['Mulched roots'])
    plugs = [transform(p, i * 2.39996, [.94, .94, scale]) for i, (p, scale) in enumerate(roots[::7])]
    tuft(46124, [.182, .267, .089], 9).emit(asset, 'MeadowTransition', materials['Fine fescue'], plugs, tilt=.52)
