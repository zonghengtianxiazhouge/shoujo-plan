"""Original fitted cotton, turned duvet and envelope pillow for Mio's 1.10 × 2.00 m bed."""

from math import cos, exp, pi, sin, sqrt, tau

from mathutils import Vector
from mathutils.bvhtree import BVHTree

import scene_core as C


ROOM_X, ROOM_Y = 1.48, 1.48
GROUP = 'Bedroom'


def _smoothstep(a, b, x):
    t = min(1., max(0., (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def _line_fold(x, y, a, b, width, height, bow=0.):
    """A finite diagonal compression ridge and its shallow shadow-side trough."""
    dx, dy = b[0] - a[0], b[1] - a[1]
    length = sqrt(dx * dx + dy * dy)
    t = ((x - a[0]) * dx + (y - a[1]) * dy) / (length * length)
    if t < -.16 or t > 1.16:
        return 0.
    across = (-(x - a[0]) * dy + (y - a[1]) * dx) / length - bow * sin(pi * t)
    window = exp(-((t - .45) / .54) ** 4)
    return height * window * (exp(-(across / width) ** 2) - .36 * exp(-((across - 1.46 * width) / (width * 1.06)) ** 2))


def _rim_indices(nx, ny):
    stride = nx + 1
    return ([i for i in range(nx)] + [j * stride + nx for j in range(ny)]
            + [ny * stride + i for i in range(nx, 0, -1)] + [j * stride for j in range(ny, 0, -1)])


def _cloth_mesh(name, top, bottom, nx, ny, top_mat, lower_mat, side_mat=None):
    n = len(top)
    faces, slots = [], []
    for j in range(ny):
        for i in range(nx):
            a = j * (nx + 1) + i
            b, d, e = a + 1, a + nx + 1, a + nx + 2
            faces.extend(((a, b, e, d), (a + n, d + n, e + n, b + n)))
            slots.extend((0, 1))
    rim = _rim_indices(nx, ny)
    for k, a in enumerate(rim):
        b = rim[(k + 1) % len(rim)]
        faces.append((a, a + n, b + n, b))
        slots.append(2 if side_mat else 1)
    ob = C.mesh(name, top + bottom, faces, top_mat, GROUP)
    ob.data.materials.append(C.material(lower_mat))
    if side_mat:
        ob.data.materials.append(C.material(side_mat))
    for p, slot in zip(ob.data.polygons, slots):
        p.use_smooth = True
        p.material_index = slot
    ob.location = ROOM_X, ROOM_Y, 0
    return ob


def _cord(name, paths, radius, material, closed=True):
    """A thin editable seam following the fabric's surface in the same bed coordinates."""
    verts, faces = [], []
    sides = 6
    for path in paths:
        pts = [Vector(p) for p in path]
        start = len(verts)
        n = len(pts)
        for i, p in enumerate(pts):
            if closed:
                tangent = (pts[(i + 1) % n] - pts[(i - 1) % n]).normalized()
            else:
                tangent = (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized()
            ref = Vector((0, 0, 1)) if abs(tangent.z) < .95 else Vector((0, 1, 0))
            side = tangent.cross(ref).normalized()
            normal = tangent.cross(side).normalized()
            for k in range(sides):
                a = tau * k / sides
                verts.append(tuple(p + radius * (cos(a) * side + sin(a) * normal)))
        for i in range(n if closed else n - 1):
            a = start + i * sides
            b = start + ((i + 1) % n) * sides
            for k in range(sides):
                j = (k + 1) % sides
                faces.append((a + k, a + j, b + j, b + k))
        if not closed:
            faces.extend((tuple(reversed(range(start, start + sides))), tuple(range(start + (n - 1) * sides, start + n * sides))))
    ob = C.mesh(name, verts, faces, material, GROUP)
    ob.location = ROOM_X, ROOM_Y, 0
    for p in ob.data.polygons:
        p.use_smooth = len(p.vertices) == 4
    return ob


def _mattress():
    # A fitted ticking wraps a resilient core; edge rolls sit below the sleeping surface.
    ring_data = [(.326, .016, 1), (.331, .005, 1), (.343, 0., 1), (.387, 0., 1),
                 (.443, 0., 0), (.465, .001, 0), (.477, .006, 0), (.483, .014, 0),
                 (.485, .032, 0)]
    verts, faces, slots = [], [], []
    piping = None
    for index, (z, inset, slot) in enumerate(ring_data):
        hx, hy, r = .55 - inset, 1. - inset, .049 - inset * .46
        corners = [(hx - r, -hy + r, -pi / 2), (hx - r, hy - r, 0),
                   (-hx + r, hy - r, pi / 2), (-hx + r, -hy + r, pi)]
        ring = [(x + r * cos(a + k * pi / 16), y + r * sin(a + k * pi / 16), z)
                for x, y, a in corners for k in range(9)]
        n = len(ring)
        if index == 4:
            piping = ring
        start = len(verts)
        verts.extend(ring)
        if not index:
            faces.append(tuple(reversed(range(n))))
            slots.append(1)
        else:
            for i in range(n):
                j = (i + 1) % n
                faces.append((start - n + i, start - n + j, start + j, start + i))
                slots.append(slot)
    faces.append(tuple(range(len(verts) - n, len(verts))))
    slots.append(0)
    mat = C.mesh('Bedding_FittedMattress_SheetAndTicking', verts, faces, 'linen', GROUP)
    mat.data.materials.append(C.material('fabric_cream'))
    for p, slot in zip(mat.data.polygons, slots):
        p.material_index = slot
        p.use_smooth = len(p.vertices) == 4
    mat.location = ROOM_X, ROOM_Y, 0
    mat['nominal_mattress_m'] = [1.10, 2.00, .16]
    _cord('Bedding_Mattress_BoundSideSeam', [piping], .00185, 'fabric_cream')
    return mat


# All main folds have a start, end, width and a slight independent bend. The centre stays calm.
DUVET_FOLDS = [((-.575, .370), (-.018, -.025), .033, .031, .046),
               ((-.534, .335), (-.258, .111), .018, .012, -.010),
               ((.564, .119), (.179, -.309), .042, .026, -.036),
               ((.465, -.845), (.131, -.491), .046, .021, .021),
               ((-.559, -.691), (-.251, -.452), .025, .021, -.029),
               ((-.317, -.966), (-.173, -.701), .049, .014, .016)]


def _head(s):
    return .430 + .046 * s + .060 * exp(-((s + .32) / .29) ** 2) - .024 * exp(-((s - .12) / .23) ** 2)


def _cuff_width(s):
    return .148 + .049 * exp(-((s + .28) / .28) ** 2) + .029 * s + .023 * exp(-((s - .50) / .145) ** 2)


def _roll(distance, radius):
    if distance <= 0:
        return distance, 0.
    turn = min(distance / radius, pi / 2)
    tail = max(0., distance - radius * pi / 2)
    return radius * sin(turn) + .057 * tail, radius * (1 - cos(turn)) + .98 * tail


def _duvet_point(s, t):
    """Map pattern-space cloth over the mattress, then let the three free edges hang under gravity."""
    sx, side = _roll(abs(s) - .492, .072)
    fy, foot = _roll(-t - .929, .078)
    x = (1 if s >= 0 else -1) * (.492 + sx)
    y = -.929 - fy
    sp, fp = _smoothstep(0., .123, side), _smoothstep(0., .114, foot)
    sign = 1 if s >= 0 else -1
    # Tension from the tucked head corner and the hanging foot corners gathers the side hems.
    folds = [(-.776, .061, .021, .16), (-.346, .088, .018, -.11), (.223, .051, .022, .19)] if s < 0 else [(-.650, .077, .018, -.16), (-.024, .064, .023, .12), (.302, .054, .014, -.18)]
    pleat = sum(a * (exp(-((t - c - lean * side) / w) ** 2) - .30 * exp(-((t - c - lean * side - w * 1.55) / w) ** 2)) for c, w, a, lean in folds)
    x += sign * sp * (.005 + pleat)
    y += sign * side * .055 * exp(-((t + .58) / .27) ** 2)
    footpleat = .018 * exp(-((s + .343 + foot * .13) / .066) ** 2) + .011 * exp(-((s - .261 - foot * .18) / .094) ** 2)
    y -= fp * (.005 + footpleat)
    drop = sqrt(side * side + foot * foot)
    z = .516 + .012 * exp(-((x + .036) / .44) ** 2 - ((y + .22) / .72) ** 2)
    z += .011 * exp(-((x - .268) / .19) ** 2 - ((y + .80) / .20) ** 2)
    z += (1 - .63 * max(sp, fp)) * sum(_line_fold(s, t, *fold) for fold in DUVET_FOLDS)
    # The turn at the head is gathered, with one thicker shoulder to the left.
    h = _head(s) - t
    z += (.009 + .016 * exp(-((s + .35) / .26) ** 2)) * exp(-((h - .038) / .056) ** 2)
    z -= drop
    shoulder = _smoothstep(.470, .563, abs(s))
    toe = _smoothstep(.910, 1.010, -t)
    x += sign * .0065 * shoulder
    y -= .0075 * toe
    z += .0035 * max(shoulder, toe)
    return x, y, z


def _cross_s(u, v):
    # The sleeper pulled one side down further. Free hems also travel gently across the mattress edge.
    left = .727 + .023 * exp(-((v - .19) / .15) ** 2) - .019 * exp(-((v - .69) / .21) ** 2)
    right = .690 + .032 * exp(-((v - .56) / .19) ** 2) - .016 * v
    return u * (left if u < 0 else right)


def _duvet(mattress):
    nx, ny = 70, 82
    top, bottom = [], []
    support = BVHTree.FromPolygons([vertex.co for vertex in mattress.data.vertices],
                                   [list(p.vertices) for p in mattress.data.polygons])
    for j in range(ny + 1):
        v = j / ny
        for i in range(nx + 1):
            u = i * 2 / nx - 1
            s = _cross_s(u, v)
            t0 = -1.172 - .032 * exp(-((s + .30) / .25) ** 2) + .025 * s
            t = t0 + v * (_head(s) - t0)
            x, y, z = _duvet_point(s, t)
            top.append((x, y, z))
            # Two skins taper into a compressed sewn hem. The drop is applied along the side normal.
            near_boundary = min(1 - abs(u), 2 * min(v, 1 - v))
            loft = .0038 + .014 * _smoothstep(0., .085, near_boundary)
            sx = _smoothstep(.504, .619, abs(s))
            fy = _smoothstep(.940, 1.068, -t)
            vec = Vector(((1 if s > 0 else -1) * sx, -fy, max(.13, 1 - max(sx, fy)))).normalized()
            # Batting compresses at the mattress shoulders and opens out again in loose hanging folds.
            hit, _, _, gap = support.ray_cast(Vector((x, y, z)), -vec, loft + .003)
            if hit is not None:
                loft = min(loft, max(.00085, gap - .0025))
            bottom.append(tuple(Vector((x, y, z)) - vec * loft))
    ob = _cloth_mesh('Bedding_Duvet_WashedIndigo', top, bottom, nx, ny, 'fabric_blue', 'linen', 'paint_blue')
    ob['construction'] = 'Draped cotton duvet with loft, unequal side drops, foot-corner gathers and a bound edge.'
    rim = _rim_indices(nx, ny)
    edge = [tuple((Vector(top[i]) + Vector(bottom[i])) * .5) for i in rim]
    _cord('Bedding_Duvet_BoundHem', [edge], .00165, 'fabric_blue')


def _cuff():
    nx, ny = 70, 16
    top, bottom = [], []
    for j in range(ny + 1):
        v = j / ny
        for i in range(nx + 1):
            u = i * 2 / nx - 1
            s = _cross_s(u, .92 + .08 * v)
            # The short turned edge cuts across the body asymmetrically, with a loose near-side corner.
            t = _head(s) - _cuff_width(s) * (1 - v)
            x, y, z = _duvet_point(s, t)
            curl = (.004 + .010 * exp(-((s + .431) / .099) ** 2) + .005 * exp(-((s - .219) / .150) ** 2)) * exp(-(v / .19) ** 2)
            lift = .008 + curl + .008 * exp(-((v - .87) / .27) ** 2)
            lift += .008 * exp(-((s + .305) / .22) ** 2 - ((v - .34) / .28) ** 2)
            # At the back the sheet physically rolls around the filled edge.
            y += .009 * v ** 7
            lift -= .007 * v ** 8
            side = _smoothstep(.510, .640, abs(s))
            normal = Vector(((1 if s > 0 else -1) * side, 0, max(.23, 1 - side))).normalized()
            point = Vector((x, y, z)) + normal * lift
            top.append(tuple(point))
            bottom.append(tuple(point - normal * (.0034 + .0026 * v ** 4)))
    ob = _cloth_mesh('Bedding_TurnedCottonCuff', top, bottom, nx, ny, 'linen', 'linen', 'fabric_cream')
    ob['construction'] = 'Turned-back cotton reverse follows the duvet loft and wraps at the head crease.'
    _cord('Bedding_TurnedCuff_EdgeBinding', [[tuple((Vector(top[i]) + Vector(bottom[i])) * .5) for i in range(nx + 1)]],
          .0014, 'fabric_cream', False)


PILLOW_FOLDS = [((-.350, -.177), (-.193, -.038), .011, .0090, .010),
                ((-.361, .122), (-.228, .085), .010, .0070, -.004),
                ((.346, -.166), (.209, -.076), .009, .0083, -.010),
                ((.328, .166), (.178, .060), .014, .0075, -.008)]


def _pillow_point(u, v, upper=True):
    # Short, floppy corners and a softly indented filling preserve the pillowcase's rectangular cut.
    au, av = abs(u), abs(v)
    x = .380 * u * (1 - .054 * au ** 3 * av ** 6) + .005 * v * (1 - au ** 2)
    y = .219 * v * (1 - .080 * au ** 6 * av ** 3) + .006 * u * (1 - av ** 2)
    seam = .516 + .0036 * u - .002 * v - .012 * (au * av) ** 2.6
    boundary = min((1 - au) * .38, (1 - av) * .219)
    flange = _smoothstep(.003, .018, boundary)
    fill = (max(0, 1 - au ** 3.8) * max(0, 1 - av ** 3.4)) ** .53 * flange
    if upper:
        z = seam + .0013 + .108 * fill
        z -= .017 * exp(-((x + .046) / .159) ** 2 - ((y + .023) / .119) ** 2) * fill
        z -= sum(_line_fold(x, y, *fold) for fold in PILLOW_FOLDS) * flange
    else:
        z = max(.4854, seam - .0012 - .0355 * fill)
    # Slight skew across the unmade bed; left end is closer to the headboard.
    a = -.067
    return -.023 + cos(a) * x - sin(a) * y, .731 + sin(a) * x + cos(a) * y, z


def _pillow():
    nx, ny = 54, 36
    uv = [(i * 2 / nx - 1, j * 2 / ny - 1) for j in range(ny + 1) for i in range(nx + 1)]
    top = [_pillow_point(u, v) for u, v in uv]
    bottom = [_pillow_point(u, v, False) for u, v in uv]
    ob = _cloth_mesh('Bedding_SleepPillow_EnvelopeCase', top, bottom, nx, ny, 'fabric_cream', 'fabric_cream', 'linen')
    ob['nominal_case_width_depth_m'] = [.76, .438]
    rim = _rim_indices(nx, ny)
    edge = [tuple((Vector(top[i]) + Vector(bottom[i])) * .5) for i in rim]
    _cord('Bedding_Pillow_CaseEdge', [edge], .00135, 'linen')
    # A narrow sewn flange remains beyond the loft; its seam catches light even in the night setup.
    inner = []
    for i in rim:
        u, v = uv[i]
        x, y, z = _pillow_point(u * .970, v * .948)
        inner.append((x, y, z + .0006))
    _cord('Bedding_Pillow_FlangeStitch', [inner], .00072, 'linen')


def build_bedding():
    """Return the bedding objects in the bedroom's existing world coordinates."""
    start = len(C.created)
    mattress = _mattress()
    _duvet(mattress)
    _cuff()
    _pillow()
    return C.created[start:]
