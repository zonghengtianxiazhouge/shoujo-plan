"""Lighter crowns behind the rows and at the next bend, on measured roots."""
import numpy as np

from .beds import tree_beds
from .gltf import Geometry, local, transform
from .meadow import direction, TAU, tuft, UP
from .wood import branch, leaf, tube


# Separate from the five hero trees: adding these must not reshuffle any of the planting.
BACK_ROW = [
    (-203.77710, -137.08065, 7.93, 3.79),
    (-196.77634, -137.01110, 6.48, 3.11),
    (-181.59639, -146.82903, 6.88, 2.87),
    (-166.02766, -149.49070, 7.01, 2.79),
    (-164.44935, -163.70263, 6.62, 2.61),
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


def turn_corner(point):
    """Steer the back-row tree around the projecting front corner of the lane house."""
    # R44f relative X/Y, with Y pointing toward the rear of InfillC.
    # The corner is about 1.47 m west and .81 m south of the trunk.
    x, y, z = point
    if x < -.348 and y > -.165:
        # Forks already heading west continue along the lane; the others
        # turn along the east elevation. Leave an air gap for the leaf tips.
        if -x > y:
            y = -.165 + .095 * np.tanh((y + .165) / .135) - .103 * np.sin(z * 2.28) ** 2
        else:
            x = -.348 + .101 * np.tanh((x + .348) / .132)
    if y > .306:
        # The recessed second entrance leaves 1.64 m to the trunk. Fan
        # the high forks parallel to that wall, keeping the full leaf sprays.
        excess = y - .306
        x += .595 * excess * (.26 + .71 * np.tanh(.79 * x + .97 * np.sin(z * 3.5)))
        x = max(x, -.357 + .092 * np.sin(z * 2.98) ** 2 + .093 * max(0., excess - .8))
        y = .306 + (.168 + .048 * np.sin(z + x)) * np.tanh(excess / .244)
    return np.array([x, y, z])


def inner_fork(site, index, angle, primary, timber, groups):
    """Grow short ascending laterals from a limb, then divide each fan.
    These share the existing four twig batches; an independent seed leaves
    the outside silhouette, the near row and the original branch joins intact.
    """
    x, z, height, width = BACK_ROW[site]
    origin = local(x,z)
    rng = np.random.default_rng(7964+site*100+index)
    side = 1 if (site+index)%2 else -1
    a = angle + side*rng.uniform(.84,1.38)
    along = direction(a)
    across = direction(a+TAU*.25)
    # Alternate attachment points on each main branch. Let the centre
    # stay open just above the trunk, particularly opposite the windows.
    u = rng.uniform(.11,.72)
    base = primary[1]*(1.-u)+primary[2]*u
    q = (base-origin) + along*rng.uniform(.42,.79)
    q[2] += rng.uniform(.27,.71)
    q[2] = np.clip(q[2],3.34,height-.67)
    q[:2] *= min(1.,(width-1.34)/max(np.linalg.norm(q[:2]),.01))
    arm = branch(timber,base,origin+q,rng.uniform(.017,.026),rng,[.56,.53,.46])
    # At the bend the main leader rises above a pronounced pair of forks.
    # Bridge their open sides on alternate branches, leaving skylights.
    extra = (site==3 and index in (1,2,3,4,5,6)) or (site!=3 and index in (3,6))
    for k in range(3 if extra else 2):
        start = arm[2] if k==0 else arm[3] if k==1 else arm[1]
        tip = start-origin
        tip += across*((-1 if k==0 else 1)*rng.uniform(.19,.45))
        tip += along*(rng.uniform(.14,.37) if k!=2 else -.19)
        tip[2] += rng.uniform(-.19,.18) if k==0 else rng.uniform(.07,.32)
        tip[2] = np.clip(tip[2],3.16,height-.42)
        radius = np.linalg.norm(tip[:2])
        tip[:2] *= min(1.,(width-1.04)/max(radius,.01))
        end = tip+origin
        mid = .54*start+.46*end+UP*.078+across*rng.uniform(-.047,.047)
        tube(timber,[start,mid,end],[.011,.007,.003],[.47,.48,.39],4)
        light = tip[2]/height + .046*radius + rng.uniform(-.09,.026)
        tier = 0 if light<.65 else 1 if light<.855 else 2+site%2
        size = rng.uniform(.65,.86) if k!=1 else rng.uniform(.90,1.16)
        scale = [size,size*rng.uniform(.86,1.12),size*rng.uniform(.84,1.13)]
        groups[tier].append(transform(end,a+rng.uniform(-.87,.87),scale))


def grow(site, timber, groups):
    x, z, height, width = BACK_ROW[site]
    origin = local(x, z)
    rng = np.random.default_rng(51065 + site)
    # A tall, wind-shaped tree and a lower rounded one. The two leaders lean apart.
    lean = np.array([-.461, .32, 0.]) if site == 0 else np.array([.314, -.13, 0.])
    phase = [.974,-.511,1.52,-2.74,.04][site]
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
        if site == 0:
            end = turn_corner(end)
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
            if site == 0:
                tip = turn_corner(tip)
            branch(timber, node, origin + tip, rng.uniform(.016, .028), rng, shade)
            brightness = tip[2] / height + .037 * reach + rng.uniform(-.083, .083)
            tier = 0 if brightness < .66 else 1 if brightness < .84 else 2 + site%2
            size = rng.uniform(.917, 1.18)
            scale = [size, size * rng.uniform(.821, 1.092), size * (1.154 if site == 0 else .946)]
            groups[tier].append(transform(origin + tip, rng.uniform(0, TAU), scale))
        if site >= 2:
            inner_fork(site, j, a, primary, timber, groups)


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
