"""Swept woody branches, the four measured volunteers and five street zelkova."""
import numpy as np

from .gltf import Geometry, local, transform, unit
from .meadow import direction, UP, TAU
from .soil import height, mix


# Correspond to the five existing plan trees; no gameplay objects are created here.
STATIONS = [
    (-219.69849, -164.48585, 6.47, 3.16),
    (-211.33574, -154.78939, 6.22, 2.89),
    (-211.80732, -147.75819, 7.38, 3.55),
    (-211.17620, -140.78061, 6.37, 2.99),
    (-239.19853, -161.02086, 5.42, 2.52),
]


def tube(g, curve, width, tint, segments=7):
    """Parallel transport around the centre line avoids rotations at vertical forks."""
    points = np.asarray(curve)
    ring = segments + 1
    around = np.arange(ring) * TAU / segments
    axis = unit(np.gradient(points, axis=0))
    u = np.array([1., 0., 0.]) if abs(axis[0, 0]) < .87 else np.array([0., 1., 0.])
    points_out, uv = [], []
    length = np.r_[0., np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))]
    for p, tangent, radius, dist in zip(points, axis, width, length):
        v = unit(np.cross(tangent, u))
        u = np.cross(v, tangent)
        profile = np.cos(around)[:, None] * u + np.sin(around)[:, None] * v
        wobble = 1. + .048 * np.cos(around * 3. + dist) + .036 * np.sin(around * 5. - .7 * dist)
        points_out.extend(p + radius * profile * wobble[:, None])
        uv.extend(np.column_stack([around * width[0] / .9, np.full(ring, dist / 1.23)]))
    start = np.arange(len(points) - 1)[:, None] * ring + np.arange(segments)
    faces = start[:, :, None, None] + [[0, 1, ring], [ring, 1, ring + 1]]
    c = np.broadcast_to(tint, points.shape).repeat(ring, axis=0)
    g.add(points_out, faces, c, uv)


def volunteer_shape(key, p):
    # The original trees had matching heights and fork angles. Grow each away from its neighbours.
    factor = {
        'WestHigh': (1.176, .946, .179, -.072, .32),
        'WestBroken': (.691, 1.037, -.186, .022, -.54),
        'WestLow': (1.028, 1.064, .059, .013, .296),
        'EastVolunteer': (1., 1., 0., 0., 0.),
    }
    h, width, dx, dy, twist = next(value for name, value in factor.items() if name in key)
    x, y, z = p.T
    angle = z * twist
    bend = np.maximum(0., z - .18) ** 1.24
    return np.column_stack([width * (x * np.cos(angle) - y * np.sin(angle)) + dx * bend,
                            width * (x * np.sin(angle) + y * np.cos(angle)) + dy * bend,
                            h * z])


def measured(asset, bark, foliage):
    for part in ['Bark', 'Leaves']:
        group = Geometry()
        for key in sorted(k[:-3] for k in asset.src if k.endswith(part + 'pos')):
            p, i, uv, m = asset.measured(key)
            t = m[:3, 3]
            if part == 'Leaves':
                # Preserve the source midrib, folded shoulders, curled tip and UV islands.
                assert len(p) % 55 == 0
                # Keep the nine cross sections from petiole to apex. At
                # either end the five points of the scan converge to one.
                rows = (np.arange(1,10)[:,None]*5+[0,2,4]).ravel()
                sel = np.r_[2,rows,52]
                p = p.reshape(-1,55,3)[:,sel].reshape(-1,3)
                uv = uv.reshape(-1,55,2)[:,sel].reshape(-1,2)
                faces = blade_faces(9)[:,::-1]
                i = (np.arange(len(p)//len(sel))[:,None,None]*len(sel)+faces).reshape(-1,3)
                exposed = mix(p[:, 2:3] / p[:, 2].max()) * .76 + np.linalg.norm(p[:, :2], axis=1)[:, None] * .25
                color = [.182, .349, .552] + exposed * [.419, .389, .421]
            else:
                color = [.67, .72, .71]
            p = volunteer_shape(key, p)
            group.add(p + [t[0], t[1], height(*t[:2]) - .012], i, color, uv)
        group.emit(asset, 'Parcel' + part, foliage if part == 'Leaves' else bark)
    shrubs = Geometry()
    for key in sorted(k[:-3] for k in asset.src if k.startswith('framework_') and k.endswith('pos')):
        p, i, uv, m = asset.measured(key)
        t = m[:3, 3]
        root = [t[0], t[1], height(*t[:2]) - .012]
        # The framework proxy packed the entire trunk into a single
        # texel. Project the original bark grain along each upright axis.
        p = p @ m[:3,:3].T
        uv = np.column_stack([p[:,0]+.51*p[:,1],p[:,2]-.17*p[:,1]])/.92
        bark_tint = np.outer(.81+.19*mix(p[:,2]/.181),[.682,.625,.592])
        shrubs.add(p+root,i,bark_tint,uv)
    shrubs.emit(asset, 'SummerShrubs', bark)
    for name in ['fern_02', 'nettle_plant', 'shrub_03']:
        material = asset.plant_material(name, 1536)
        for key in sorted(k[:-5] for k in asset.src if k.startswith(name) and k.endswith('roots')):
            p, i, uv, _ = asset.measured(key)
            matrices = asset.src[key + 'roots']
            matrices[:, 2, 3] = height(*matrices[:, :2, 3].T) - .014
            color = np.clip(.67 + p[:, 2:3] / p[:, 2].max() * .49, .4, 1.) * [.832, 1., .97]
            asset.mesh(key, material, p, i, color, uv, instances=matrices)
    for k in range(1, 5):
        key = 'shrub_04_' + str(k)
        matrices = asset.src[key + 'roots']
        matrices[:, 2, 3] += height(*asset.src[key + 'base'].T) - .012
        shoots(asset, key, matrices, bark, foliage, k)


def blade_faces(rows):
    """Three samples across the lamina, with a single vertex at each end."""
    faces = [(0,1,2),(0,2,3)]
    for j in range(rows-1):
        for k in (1,2):
            a = 3*j+k
            faces.extend([(a,a+3,a+1),(a+1,a+3,a+4)])
    i = rows*3-2
    faces.extend([(i,i+3,i+1),(i+1,i+3,i+2)])
    return np.array(faces)


# Centre-line and widths measured at the same cross sections on each of
# the three native R44f scans. The coloured part of the scan runs nearly
# to the modelled edge so cutout mips do not constantly erase the tips.
LEAF_SCANS = (
    ((.029,.309),(.481,.523,.507,.503,.499,.468,.444),(.093,.203,.34,.492,.659,.794,.923)),
    ((.362,.614),(.495,.512,.511,.504,.491,.485,.476),(.10,.226,.36,.512,.655,.786,.901)),
    ((.653,.978),(.543,.475,.474,.471,.486,.486,.455),(.131,.212,.339,.516,.686,.833,.944)),
)
LEAF_FACES = blade_faces(5)


def leaf(g, origin, limb, w, curl, shade, island):
    """Cambered leaf with rolled margins and a recurved point."""
    (left,right), vein, v = LEAF_SCANS[island]
    width = ((.48,.816,.964,.81,.545),(.52,.822,.979,.791,.445),(.46,.761,.923,.876,.605))[island]
    # The older planting brushes used opposite conventions for the side
    # vector. Keep the upper surface facing the sky in every brush.
    if limb[0]*w[1]-limb[1]*w[0] < 0:
        w = -w
    pts,uv,tint = [origin],[(vein[0],v[0])],[.733]
    for j,t in enumerate((.133,.303,.503,.706,.861),1):
        arch = 4.*t*(1.-t)
        centre = origin + limb*t + curl*arch
        span = width[j-1]
        # A slight broader base and a folded shoulder preserve the crown
        # volume without scattering additional isolated points of light.
        p = w*span*(1.078-.045*t)
        pts.extend([centre-p-curl*(.33*arch),centre,centre+p-curl*(.245*arch)])
        u = vein[j]
        uv.extend([(u-.48*span,v[j]),(u,v[j]),(u+.48*span,v[j])])
        f = .804+.264*t
        tint.extend([f*.975,f+.06,f])
    pts.append(origin+limb)
    uv.append((vein[-1],v[-1]))
    tint.append(1.087)
    uv = np.asarray(uv)
    uv[:,0] = left+uv[:,0]*(right-left)
    g.add(pts,LEAF_FACES,np.asarray(shade)*np.asarray(tint)[:,None],uv)


def shoots(asset, key, matrices, bark, foliage, seed):
    # The small alpha-cut scan leaves scintillate from across the road. Keep the surveyed
    # shoot lengths, axes and attachments, and grow a readable folded broadleaf on each node.
    rng = np.random.default_rng(4690 + seed)
    p = asset.src[key + 'pos']
    size = p[:, 2].max()
    stem, leaves = Geometry(), Geometry()
    tip = p[p[:, 2] > .925 * size].mean(0)
    tip[2] = size
    bend = p[p[:, 2] < .59 * size].mean(0)
    bend[2] = size * .49
    tube(stem, [np.zeros(3), bend, tip], [.0032, .0024, .0009], [.76, .72, .48], 5)
    for j in range(16):
        t = .064 + .061 * j
        axis = bend * (t * 2) if t < .5 else bend + (tip - bend) * (t - .5) * 2.
        a = j * 2.4 + rng.uniform(-.46, .46)
        d = direction(a)
        side = direction(a + np.pi / 2)
        length = rng.uniform(.043, .076) * (1.14 - .27 * t)
        reach = length * (d + UP * rng.uniform(.06, .76))
        w = length * .41 * (side + UP * rng.uniform(-.52, .52))
        tint = np.array([.476, .656, .717]) * (.673 + .57 * t) * rng.uniform(.81, 1.11)
        leaf(leaves, axis, reach, w, UP * .012, tint, rng.integers(3))
    stem.emit(asset, key + 'Stem', bark, matrices)
    leaves.emit(asset, key + 'Leaf', foliage, matrices, tilt=.14)


def spray(seed, shade):
    """A dome of terminal shoots: alternate phyllotaxy and sun-facing new growth."""
    rng = np.random.default_rng(seed)
    stems, leaves = Geometry(), Geometry()
    for j in range(8):
        a = j * 2.4 + rng.uniform(-.34, .34)
        horizontal = direction(a)
        across = direction(a + np.pi / 2)
        length = rng.uniform(.34, .59) if j else .113
        rise = rng.uniform(-.19, .32) if j else .35
        extent = horizontal * length + UP * rise
        bend = across * rng.uniform(-.11, .11) + UP * rng.uniform(0., .093)
        curve = np.array([t * extent + np.sin(t * np.pi) * bend for t in [0., .32, .71, 1.]])
        tube(stems, curve, [.009, .0061, .0041, .0007], [.508, .558, .343], segments=4)
        light = (.86 + rise * .37) * np.array(shade)
        for k in range(17):
            t = .13 + k * .054
            b = np.searchsorted([0., .32, .71, 1.], t)
            s = (t - [0., .32, .71, 1.][b - 1]) / [.32, .39, .29][b - 1]
            root = (1 - s) * curve[b - 1] + s * curve[b]
            angle = a + (-1 if k % 2 else 1) * rng.uniform(.61, 1.46)
            d = direction(angle)
            side = direction(angle + np.pi / 2)
            size = rng.uniform(.107, .19) * (1.17 - .21 * t)
            limb = (d + UP * rng.uniform(-.56, .86)) * size
            w = (side + UP * rng.uniform(-.79, .79)) * size * rng.uniform(.29, .46)
            curl = UP * size * rng.uniform(.086, .24)
            tint = light * rng.uniform(.77, 1.17) * (.77 + .34 * t)
            leaf(leaves, root, limb, w, curl, tint, rng.integers(3))
    return stems, leaves


def prune(point, site):
    """Constrain leader tips around wires 70/104, the corner lamp, pole and west eave."""
    x, y, z = point.copy()
    if site == 0 and y < -1.17:
        z = min(z, 4.91 + max(0., y + 1.62))
    if site in (1, 2, 3):
        if site == 1 and x < -.5 and y < .18:
            # Two banks grow around the pole instead of flattening the whole side.
            y = max(y, .18 - (x + .5) * .23) if y > -1.15 else min(y, -2.13)
        if site == 1 and y < -1.94 and x < -.41:
            # Allow for the lamp head at (-213.05, -151.70), not only its narrow post.
            x = max(x, -.57 + .24 * (-y - 2.))
        # The high leaders are pruned back from the utilities and grow toward the garden.
        limit = [.0, .62, 1.18, .19, .0][site] - .09 * y
        if z > 4.91 and (site != 1 or y < -.18):
            if x > -.16:
                x = max(x, limit + (z - 4.91) * .21)
            else:
                z = 4.57 + .18 * (x + 1.) + .28 * np.sin(y * 1.7 + site)
    if site == 3 and x > .11:
        # The lane house stands 1.20 m east of the trunk. Deflect leaders
        # along the facade as they approach it, keeping the high shoots in
        # the narrow gap between the western parapet and the overhead wire.
        extent = x - .11
        turn = np.tanh(1.96 * y + .63 * np.sin(z * 2.74))
        y += .402 * extent * turn / (1. + .311 * y * y)
        x = .11 + (.189 - .029 * y + .032 * np.sin(z * 3.1)) * np.tanh(extent / .246)
        # Let the upper tier drift back into the light above the main fork.
        x -= .224 * np.clip((z - 4.624) / 1.355, 0., 1.)
        x -= .198 * max(0., extent - .908)
    if site == 4:
        if x > 1.19:
            x = 1.19 + .43 * (x - 1.19)
        if y > .17 and x > -.11:
            x = -.11 - y * .65
        z = min(z, 4.64 + .19 * np.sin(x * 1.27 + y))
    return np.array([x, y, z])


def branch(g, start, end, thickness, rng, shade):
    # A shouldered bend at the union; finer shoots curve towards light.
    axis = end - start
    kink = direction(rng.uniform(0., TAU)) * min(.15, np.linalg.norm(axis) * .21)
    angle = min(.26, np.linalg.norm(axis) * .22)
    curve = [start, start + axis * .32 + kink * .67 + UP * angle,
             start + axis * .65 + kink + UP * angle * .38, end]
    tube(g, curve, thickness * np.array([1., .742, .527, .28]), shade,
         segments=8 if thickness > .04 else 5)
    return np.array(curve)


def street_tree(site, trunk, bunches):
    x, z, high, spread = STATIONS[site]
    rng = np.random.default_rng(4670 + site)
    origin = local(x, z)
    drift = direction(rng.uniform(0., TAU))
    phase = rng.uniform(0., TAU)
    right = direction(phase)
    trunk_radius = .174 * high / 6.34
    tint = np.array([.548, .565, .566]) * rng.uniform(.86, 1.1)
    # A flared union of radial buttresses, with actual roots sinking back into the soil.
    for q in range(9):
        a = phase + q * TAU / 9 + rng.uniform(-.14, .14)
        d = direction(a)
        w = direction(a + np.pi / 2)
        length = rng.uniform(.49, .94) * (.62 if site == 4 else 1.)
        curve = np.array([d * .103 + UP * rng.uniform(.22, .42),
                          d * .213 + UP * .11, d * length * .66 + w * .073 + UP * .027,
                          d * length - UP * .037])
        tube(trunk, curve + origin, [.078, .088, .045, .011], tint * [.91, .831, .71], 8)
    # Vary branch attachment height and trunk taper rather than a single symmetrical fork.
    knee = high * .325
    leader = np.array([[-.01, 0., -.069], [0., 0., .072], .028 * drift + UP * .28,
                       .067 * drift + UP * .76, .1 * drift + .044 * right + UP * (knee - .46),
                       .136 * drift + UP * knee, .182 * drift - right * .08 + UP * (knee + .54),
                       .162 * drift - right * .14 + UP * (knee + 1.02),
                       .24 * drift + .12 * right + UP * (knee + 1.51)])
    radii = np.array([1.72, 1.52, 1.14, .984, .905, .95, .79, .617, .386]) * trunk_radius
    tube(trunk, leader + origin, radii, tint, 14)
    # Three storeys, asymmetric branch lengths, open windows between individual spray groups.
    count = [15, 13, 17, 14, 12][site]
    for j in range(count):
        a = phase + j * 2.39996 + rng.uniform(-.32, .32)
        radial, side = direction(a), direction(a + np.pi / 2)
        level = j / (count - 1)
        radius = spread * (.554 + .162 * np.sin(np.pi * level) - .38 * level ** 3) * rng.uniform(.72, 1.26)
        start = leader[5 + min(j // 4, 3)]
        lift = .355 * np.sin(a * 1.87 + phase) + .27 * np.cos(a + phase * 1.94)
        crown = high * (.451 + .424 * level) + lift + rng.uniform(-.22, .25)
        end = drift * (.32 + .43 * level) + radial * radius + UP * max(2.59, crown)
        end = prune(end, site)
        primary = branch(trunk, start + origin, end + origin, rng.uniform(.057, .09), rng, tint)
        for k in range(4):
            if k == 0 and rng.random() < .69:
                continue
            node = primary[1 + (k > 0) + (k == 3)]
            rot = a + [-1.49, -.91, .83, .03][k] + rng.uniform(-.21, .21)
            fork = direction(rot) * rng.uniform(.39, .84) + UP * rng.uniform(-.16, .54)
            point = prune(node - origin + fork, site)
            tip = branch(trunk, node, point + origin, rng.uniform(.026, .046), rng, tint)
            for m in range(3 if rng.random() < .53 else 2):
                base = tip[2 + (m == 2)]
                outward = direction(rot + (m - 1) * 1.56) * rng.uniform(.13, .45)
                target = prune(base - origin + outward + UP * rng.uniform(-.29, .38), site)
                branch(trunk, base, target + origin, rng.uniform(.011, .022), rng, tint)
                sun = target[2] / high + .072 * np.linalg.norm(target[:2]) + rng.normal(0., .079)
                choice = 0 if sun < .616 else 1 if sun < .797 else 2 if sun < .977 else 3
                size = rng.uniform(.73, 1.18) * (.82 if site == 4 else 1.)
                if site == 3:
                    # The full spray still starts at the tip. Only its fine
                    # outer shoots shorten on the wall side of this crown.
                    size *= 1. - .241 * np.clip((target[0] + .233) / .505, 0., 1.)
                bunches[choice].append(transform(target + origin, rng.uniform(0., TAU),
                                                  [size, size * rng.uniform(.78, 1.13), size * rng.uniform(.81, 1.24)]))


def wood(asset):
    bark = asset.plant_material('volunteer-zelkova', 2048, woody=True)
    foliage = asset.plant_material('volunteer-crown-018', 2048)
    measured(asset, bark, foliage)
    trunk, bunches = Geometry(), [[] for _ in range(4)]
    for site in range(len(STATIONS)):
        street_tree(site, trunk, bunches)
    trunk.emit(asset, 'StreetTrunks', bark)
    swatches = [[.136, .297, .655], [.228, .433, .718],
                [.39, .621, .859], [.656, .84, .911]]
    for k, (tone, instances) in enumerate(zip(swatches, bunches)):
        stems, leaves = spray(891 + k, tone)
        stems.emit(asset, 'StreetTwigs' + str(k), bark, instances)
        leaves.emit(asset, 'StreetLeaves' + str(k), foliage, instances, tilt=.14)
    return bark, foliage
