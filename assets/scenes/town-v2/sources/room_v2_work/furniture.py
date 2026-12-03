"""Mio's original student desk and upholstered task chair. All dimensions are metres."""

from math import cos, exp, pi, radians, sin, tau

from mathutils import Vector

import scene_core as C


DESK = 'Desk'
CHAIR = 'TaskChair'


def _materials(ob, extra):
    for mat in extra:
        ob.data.materials.append(C.material(mat))


def _rectangle(width, depth, radius, segments=7):
    """Counter-clockwise rounded rectangle on its local XY plane."""
    radius = min(radius, width / 2, depth / 2)
    corners = [
        (width / 2 - radius, -depth / 2 + radius, -pi / 2),
        (width / 2 - radius, depth / 2 - radius, 0),
        (-width / 2 + radius, depth / 2 - radius, pi / 2),
        (-width / 2 + radius, -depth / 2 + radius, pi),
    ]
    return [(cx + radius * cos(a + pi * k / (2 * segments)),
             cy + radius * sin(a + pi * k / (2 * segments)))
            for cx, cy, a in corners for k in range(segments + 1)]


def _slab(name, width, depth, radius, rings, materials, at, group):
    """Editable bevel, edge, face and underside as one solid of revolution-free rings."""
    verts, faces, slots = [], [], []
    for ring_index, (height, inset, slot) in enumerate(rings):
        path = _rectangle(width - 2 * inset, depth - 2 * inset, max(.0003, radius - inset))
        count = len(path)
        start = len(verts)
        verts.extend((x, y, height) for x, y in path)
        if ring_index == 0:
            faces.append(tuple(reversed(range(count))))
            slots.append(slot)
        else:
            for i in range(count):
                j = (i + 1) % count
                faces.append((start - count + i, start - count + j, start + j, start + i))
                slots.append(slot)
    faces.append(tuple(range(len(verts) - count, len(verts))))
    slots.append(0)
    ob = C.mesh(name, verts, faces, materials[0], group)
    _materials(ob, materials[1:])
    for poly, slot in zip(ob.data.polygons, slots):
        poly.material_index = slot
    ob.location = at
    return ob


def _lathe(name, at, axis, profile, materials, group, count=36):
    """Profile stations contain axial distance, radius and incoming-band material."""
    verts = [(r * cos(tau * i / count), r * sin(tau * i / count), z)
             for z, r, _ in profile for i in range(count)]
    faces = [tuple(reversed(range(count)))]
    slots = [profile[0][2]]
    for layer in range(1, len(profile)):
        for i in range(count):
            j = (i + 1) % count
            a = (layer - 1) * count
            b = layer * count
            faces.append((a + i, a + j, b + j, b + i))
            slots.append(profile[layer][2])
    faces.append(tuple(range(len(verts) - count, len(verts))))
    slots.append(profile[-1][2])
    ob = C.mesh(name, verts, faces, materials[0], group)
    _materials(ob, materials[1:])
    for k, (poly, slot) in enumerate(zip(ob.data.polygons, slots)):
        poly.material_index = slot
        poly.use_smooth = 0 < k < len(faces) - 1
    ob.location = at
    ob.rotation_euler = Vector(axis).to_track_quat('Z', 'Y').to_euler()
    return ob


def _sweep_geometry(stations, side_hint):
    """A tapering cast or bent section. A clipped rectangular section keeps the highlights narrow."""
    positions = [Vector(row[:3]) for row in stations]
    verts, faces = [], []
    hint = Vector(side_hint)
    for index, (position, row) in enumerate(zip(positions, stations)):
        ahead = positions[min(index + 1, len(positions) - 1)]
        behind = positions[max(0, index - 1)]
        tangent = (ahead - behind).normalized()
        side = (hint - tangent * hint.dot(tangent)).normalized()
        cross = tangent.cross(side).normalized()
        w, h = row[3] / 2, row[4] / 2
        cut = min(w, h) * .32
        section = [(w - cut, -h), (w, -h + cut), (w, h - cut), (w - cut, h),
                   (-w + cut, h), (-w, h - cut), (-w, -h + cut), (-w + cut, -h)]
        verts.extend(tuple(position + side * u + cross * v) for u, v in section)
        if index:
            for i in range(8):
                j = (i + 1) % 8
                a = (index - 1) * 8
                b = index * 8
                faces.append((a + i, a + j, b + j, b + i))
    faces.extend((tuple(reversed(range(8))), tuple(range(len(verts) - 8, len(verts)))))
    return verts, faces


def _sweep(name, stations, side_hint, mat, group):
    verts, faces = _sweep_geometry(stations, side_hint)
    return C.mesh(name, verts, faces, mat, group)


def _socket(name, at, axis, radius, group):
    """Low-profile machine screw with a real recessed six-sided socket."""
    count = 24
    verts, faces, slots = [], [], []
    for ring, (z, r, hexagonal) in enumerate(((-.0006, .94, False), (.0001, 1, False),
                                               (.0008, .87, False), (.0008, .43, True),
                                               (-.0002, .39, True))):
        cy = len(verts)
        for i in range(count):
            angle = tau * i / count
            if hexagonal:
                factor = cos(pi / 6) / cos((angle % (pi / 3)) - pi / 6)
            else:
                factor = 1
            verts.append((radius * r * factor * cos(angle), radius * r * factor * sin(angle), z))
        if ring == 0:
            faces.append(tuple(reversed(range(count))))
            slots.append(0)
        else:
            for i in range(count):
                j = (i + 1) % count
                faces.append((cy - count + i, cy - count + j, cy + j, cy + i))
                slots.append(int(ring == 4))
    faces.append(tuple(range(len(verts) - count, len(verts))))
    slots.append(1)
    ob = C.mesh(name, verts, faces, 'metal', group)
    _materials(ob, ['black'])
    for poly, slot in zip(ob.data.polygons, slots):
        poly.material_index = slot
    ob.location = at
    ob.rotation_euler = Vector(axis).to_track_quat('Z', 'Y').to_euler()
    return ob


def _drawer():
    # All moving parts share one object so a translation along local -Y opens the drawer.
    verts, faces, slots = [], [], []

    def append(v, f, mat_index):
        offset = len(verts)
        verts.extend(v)
        faces.extend(tuple(offset + j for j in face) for face in f)
        slots.extend([mat_index] * len(f))

    def block(loc, size, mat_index):
        x, y, z = [v * .5 for v in size]
        points = [(-x, -y, -z), (x, -y, -z), (x, y, -z), (-x, y, -z),
                  (-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)]
        quads = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4),
                 (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        append([tuple(a + b for a, b in zip(point, loc)) for point in points], quads, mat_index)

    block((0, 0, .035), (.371, .014, .081), 0)
    block((0, .212, .005), (.347, .414, .005), 1)
    for sign in (-1, 1):
        block((sign * .174, .213, .036), (.004, .414, .058), 2)
        block((sign * .178, .209, .037), (.004, .378, .012), 3)
    block((0, .418, .036), (.348, .004, .059), 2)
    for sign in (-1, 1):
        block((sign * .063, -.008, .038), (.012, .004, .010), 3)
    pull = [(-.063, -.009, .038), (-.063, -.020, .038), (-.062, -.024, .038),
            (-.059, -.027, .038), (-.055, -.028, .038), (.055, -.028, .038),
            (.059, -.027, .038), (.062, -.024, .038), (.063, -.020, .038),
            (.063, -.009, .038)]
    v, f = _sweep_geometry([(*p, .0072, .005) for p in pull], (0, 0, 1))
    append(v, f, 3)
    ob = C.mesh('Desk_Drawer_SlidingTrayAndPull', verts, faces, 'oak', DESK)
    _materials(ob, ['oak_edge', 'paint_ivory', 'ink'])
    for poly, slot in zip(ob.data.polygons, slots):
        poly.material_index = slot
    ob.location = (.518, -.298, .627)
    ob['operation'] = 'Pull towards local -Y. Front, handle, tray and moving runners form one editable mesh.'
    ob['drawer_travel_m'] = .31
    C.bevel(ob, .00085, 3)
    return ob


def _desk_cable_trough():
    # Folded sheet with an open top, behind the seat and below the desktop back edge.
    section = [(-.035, .040), (-.035, .005), (-.031, .001), (.029, .001),
               (.033, .005), (.033, .017), (.0314, .017), (.0314, .006),
               (.0285, .0026), (-.030, .0026), (-.0334, .006), (-.0334, .040)]
    verts = [(x, y, z) for x in (-.36, .36) for y, z in section]
    n = len(section)
    faces = [tuple(reversed(range(n))), tuple(range(n, 2 * n))]
    faces.extend((i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n))
    ob = C.mesh('Desk_RearCableChannel_FoldedSheet', verts, faces, 'ink', DESK)
    ob.location = (-.18, .247, .617)
    for index, x in enumerate((-.493, .133), 1):
        C.box(f'Desk_CableChannel_Hanger_{index}', (x, .213, .671), (.020, .0025, .101), 'steel', DESK, .0007)
        C.box(f'Desk_CableChannel_Mount_{index}', (x, .226, .719), (.025, .029, .004), 'ink', DESK, .0007)


def build_desk():
    """1600 × 700 mm worktop, 750 mm finished height. The seated side is -Y."""
    first = len(C.created)
    top = _slab('Desk_OakVeneer_Worktop', 1.600, .700, .013,
                [(0, .00165, 1), (.0005, .00065, 1), (.00155, 0, 1),
                 (.0035, 0, 1), (.00415, 0, 2), (.0051, 0, 1),
                 (.02585, 0, 1), (.0272, .00050, 1), (.028, .0018, 0)],
                ('oak', 'oak_edge', 'walnut'), (0, 0, .722), DESK)
    top['finished_width_depth_height_m'] = [1.6, .7, .75]
    top['worktop_thickness_m'] = .028

    for side, x in (('L', -.742), ('R', .742)):
        for row, y in (('Front', -.286), ('Back', .286)):
            tag = f'Desk_{side}_{row}'
            C.box(tag + '_Leg_28mm', (x, y, .364), (.028, .028, .699), 'steel', DESK, .00145)
            _lathe(tag + '_AdjustableGlide', (x, y, 0), (0, 0, 1),
                   [(0, .0133, 0), (.001, .0158, 0), (.0059, .0158, 0),
                    (.0074, .0131, 0), (.0075, .0074, 1), (.013, .0074, 1),
                    (.015, .009, 1)], ('rubber', 'metal'), DESK, 24)
        C.box('Desk_' + side + '_SideApron', (x, 0, .704), (.026, .582, .034), 'steel', DESK, .0013)
        for row, y in (('Front', -.256), ('Back', .256)):
            _socket(f'Desk_{side}_{row}_FrameScrew', (x + (.0132 if x > 0 else -.0132), y, .704),
                    (1 if x > 0 else -1, 0, 0), .0044, DESK)
            C.box(f'Desk_{side}_{row}_WorktopFixingPlate', (x + (.012 if x < 0 else -.012), y, .7205),
                  (.047, .041, .003), 'steel', DESK, .0008)
    C.box('Desk_FrontApron_KneeBay', (-.203, -.286, .704), (1.06, .023, .030), 'steel', DESK, .0014)
    C.box('Desk_FrontApron_AboveDrawer', (.53, -.286, .7165), (.409, .020, .010), 'steel', DESK, .0011)
    C.box('Desk_RearApron', (0, .286, .701), (1.462, .027, .040), 'steel', DESK, .0014)

    for side, x in (('L', .328), ('R', .708)):
        C.box('Desk_Drawer_' + side + '_FixedSide', (x, -.087, .668), (.006, .437, .096), 'steel', DESK, .0012)
        C.box('Desk_Drawer_' + side + '_TopFlange', (x, -.082, .719), (.024, .425, .006), 'steel', DESK, .0008)
        inward = 1 if side == 'L' else -1
        C.box('Desk_Drawer_' + side + '_Runner', (x + inward * .005, -.087, .662),
              (.007, .397, .015), 'metal', DESK, .0007)
    C.box('Desk_Drawer_StationaryRearTie', (.518, .130, .673), (.379, .007, .086), 'steel', DESK, .0011)
    _drawer()
    _desk_cable_trough()
    return C.created[first:]


def _outline(half, samples=5):
    """Closed, symmetric pattern line through actual millimetre-scale upholstery control points."""
    controls = list(half) + [(-x, y) for x, y in reversed(half[1:-1])]
    n = len(controls)
    result = []
    for i in range(n):
        a, b, c, d = (controls[k % n] for k in (i - 1, i, i + 1, i + 2))
        for j in range(samples):
            u = j / samples
            u2, u3 = u * u, u * u * u
            result.append(tuple(.5 * (2 * b[k] + (c[k] - a[k]) * u +
                                      (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u2 +
                                      (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u3) for k in (0, 1)))
    area2 = sum(x * result[(i + 1) % len(result)][1] - y * result[(i + 1) % len(result)][0]
                for i, (x, y) in enumerate(result))
    return result if area2 > 0 else list(reversed(result))


def _rim_points(outline, center, radius, depth, mapper):
    x0, v0 = center
    return [mapper(x0 + (x - x0) * radius, v0 + (v - v0) * radius, radius, depth)
            for x, v in outline]


def _panel(name, outline, center, mapper, sections, materials):
    """Watertight padded panel with continuous front, eased sides and a closed back."""
    n = len(outline)
    pivot = Vector(mapper(*center, 0, 0))
    verts, faces, slots = [(0, 0, 0)], [], []
    for k, (radius, depth, slot) in enumerate(sections):
        points = _rim_points(outline, center, radius, depth, mapper)
        curr = len(verts)
        verts.extend(tuple(Vector(co) - pivot) for co in points)
        for i in range(n):
            j = (i + 1) % n
            if k:
                faces.append((curr - n + i, curr + i, curr + j, curr - n + j))
            else:
                faces.append((0, curr + i, curr + j))
            slots.append(slot)
    end = len(verts)
    verts.append(tuple(Vector(mapper(*center, 0, sections[-1][1])) - pivot))
    for i in range(n):
        faces.append((end - n + i, end, end - n + (i + 1) % n))
        slots.append(sections[-1][2])
    ob = C.mesh(name, verts, faces, materials[0], CHAIR)
    _materials(ob, materials[1:])
    for face, mat in zip(ob.data.polygons, slots):
        face.use_smooth = True
        face.material_index = mat
    ob.location = pivot
    return ob


def _pipes(name, paths, radius, normal_hint, material, closed=False, sides=7):
    """Editable solid sweeps with physical bounds and sealed ends on open paths."""
    paths = [[Vector(p) for p in path] for path in paths]
    pivot = sum((point for path in paths for point in path), Vector()) / sum(len(path) for path in paths)
    hint = Vector(normal_hint)
    verts, faces = [], []
    for path in paths:
        start = len(verts)
        n = len(path)
        for index, p in enumerate(path):
            ahead = path[(index + 1) % n] if closed else path[min(index + 1, n - 1)]
            behind = path[(index - 1) % n] if closed else path[max(index - 1, 0)]
            tangent = (ahead - behind).normalized()
            side = tangent.cross(hint).normalized()
            normal = tangent.cross(side).normalized()
            for k in range(sides):
                angle = tau * k / sides
                verts.append(tuple(p - pivot + radius * (side * cos(angle) + normal * sin(angle))))
        links = n if closed else n - 1
        for index in range(links):
            curr = start + index * sides
            nxt = start + ((index + 1) % n) * sides
            for k in range(sides):
                j = (k + 1) % sides
                faces.append((curr + k, curr + j, nxt + j, nxt + k))
        if not closed:
            faces.append(tuple(reversed(range(start, start + sides))))
            faces.append(tuple(range(start + (n - 1) * sides, start + n * sides)))
    ob = C.mesh(name, verts, faces, material, CHAIR)
    ob.location = pivot
    for face in ob.data.polygons:
        face.use_smooth = len(face.vertices) == 4
    return ob


def _topstitch(name, points, normal_hint, pitch=.0061):
    """Sew one uniform-length lockstitch loop even where the spline controls lie far apart."""
    pts = [Vector(p) for p in points]
    edges = [(pts[(i + 1) % len(pts)] - p).length for i, p in enumerate(pts)]
    perim = sum(edges)
    stitches = max(1, round(perim / pitch))
    pitch = perim / stitches
    edge_index, walked = 0, 0.0

    def on_path(distance):
        nonlocal edge_index, walked
        while edge_index + 1 < len(edges) and walked + edges[edge_index] < distance:
            walked += edges[edge_index]
            edge_index += 1
        t = (distance - walked) / max(1e-12, edges[edge_index])
        return pts[edge_index].lerp(pts[(edge_index + 1) % len(pts)], t)

    dashes = [(on_path((i + .15) * pitch), on_path((i + .71) * pitch)) for i in range(stitches)]
    ob = _pipes(name, dashes, .00042, normal_hint, 'fabric_gray', sides=5)
    ob['stitch_pitch_mm'] = round(pitch * 1000, 2)


def _upholster(name, outline, center, mapper, thickness, normal_hint, stitched=True):
    # Fractions describe a lightly crowned face, piped seam, darker side boxing and reverse face.
    shape = [(r, 0., 0) for r in (.065, .13, .20, .27, .34, .41, .48, .55)]
    shape += [(.62, .002, 0), (.69, .006, 0), (.75, .012, 0), (.80, .017, 0),
              (.84, .021, 0), (.87, .028, 0), (.90, .040, 0), (.94, .075, 0),
              (.97, .145, 0), (.990, .235, 0), (.998, .365, 0), (1, .49, 0),
              (.993, .63, 1), (.977, .77, 1), (.948, .86, 1), (.88, .93, 1),
              (.70, .98, 1), (.42, .998, 1), (.18, 1, 1)]
    seat = _panel('Chair_' + name + '_UpholsteredCushion', outline, center, mapper,
                  [(r, fraction * thickness, m) for r, fraction, m in shape], ('fabric_blue', 'navy'))
    _pipes('Chair_' + name + '_BoundWelt', [_rim_points(outline, center, 1, .49 * thickness, mapper)],
           .00145, normal_hint, 'paint_blue', closed=True)
    if stitched:
        _topstitch('Chair_' + name + '_EdgeTopstitch',
                   _rim_points(outline, center, .94, .075 * thickness - .00025, mapper), normal_hint)

    shell_pattern = [(center[0] + (x - center[0]) * 1.012,
                      center[1] + (v - center[1]) * 1.012) for x, v in outline]

    def shell_map(x, v, r, d):
        return mapper(x, v, r, thickness * (.965 - .41 * r ** 5) + d)

    shell_shape = [(.26, 0, 0), (.59, 0, 0), (.82, 0, 0), (.951, .0004, 0),
                   (.990, .0019, 0), (1, .005, 0), (.997, .008, 0), (.979, .010, 0),
                   (.902, .012, 1), (.72, .0137, 1), (.45, .014, 1), (.18, .014, 1)]
    _panel('Chair_' + name + '_MouldedShell', shell_pattern, center,
           shell_map, shell_shape, ('ink', 'paint_blue'))
    return seat


def _seat_map(x, y, r, depth):
    # Shallow sit-bone pockets, a rounded waterfall edge and three asymmetric compression folds.
    z = (.449 + .016 * (abs(x) / .241) ** 2 + .005 * (max(y, 0) / .216) ** 2
         - .010 * exp(-((y + .223) / .055) ** 2)
         - .0049 * exp(-((abs(x) - .084) / .058) ** 2 - ((y - .041) / .122) ** 2))
    folds = 0.0
    for side, cx, cy, dx, dy, strength in ((1, .174, -.131, .73, -.68, .0031),
                                           (-1, .181, -.115, .83, -.56, .0025),
                                           (1, .182, .090, .83, .56, .0023)):
        px, py = side * x - cx, y - cy
        along, across = px * dx + py * dy, -px * dy + py * dx
        mask = exp(-(along / .043) ** 2)
        folds += strength * mask * (exp(-(across / .0056) ** 2) - .30 * exp(-((across - .008) / .006) ** 2))
    return x, y, z - depth - folds * max(0, 1 - depth / .045)


def _upper_map(x, z, r, depth):
    y = .186 + .221 * (z - .700) - .040 * (abs(x) / .217) ** 2
    y += .004 * exp(-((z - .820) / .087) ** 2)
    # Diagonal cloth tension close to the lower side seams, only on the padded face.
    across = z - (.727 + .28 * (abs(x) - .136))
    crease = .0027 * exp(-((abs(x) - .161) / .039) ** 2 - (across / .0052) ** 2)
    return x, y + depth + crease * max(0, 1 - depth / .031), z


def _lumbar_map(x, z, r, depth):
    y = .146 + .083 * (z - .622) + .016 * ((z - .621) / .067) ** 2
    y -= .015 * (abs(x) / .204) ** 2
    return x, y + depth, z


def _seat_and_back():
    seat_pattern = _outline([(0, -.229), (.094, -.229), (.164, -.224), (.205, -.215),
                             (.230, -.196), (.240, -.159), (.242, -.079), (.240, .029),
                             (.232, .123), (.218, .177), (.190, .202), (.128, .217), (0, .222)])
    seat = _upholster('Seat', seat_pattern, (0, -.005), _seat_map, .054, (0, 0, 1))
    seat['nominal_seat_height_m'] = .45
    seat['nominal_seat_width_depth_m'] = [.48, .45]
    top_pattern = _outline([(0, .708), (.080, .707), (.144, .702), (.175, .704),
                            (.190, .717), (.195, .747), (.205, .792), (.219, .850),
                            (.224, .901), (.217, .938), (.201, .964), (.168, .982),
                            (.095, .995), (0, 1.000)])
    _upholster('UpperBack', top_pattern, (0, .850), _upper_map, .047, (0, 1, 0))
    lumbar_pattern = _outline([(0, .554), (.095, .555), (.163, .564), (.187, .578),
                               (.200, .598), (.204, .624), (.200, .647), (.188, .665),
                               (.154, .678), (.077, .681), (0, .685)])
    _upholster('Lumbar', lumbar_pattern, (0, .620), _lumbar_map, .053, (0, 1, 0), False)

    # The back shell is deliberately finished on the reverse for desk-side and doorway camera angles.
    trunk = [(0, .046, .351, .072, .025), (0, .109, .349, .067, .025),
             (0, .160, .353, .063, .024), (0, .185, .366, .059, .025),
             (0, .198, .391, .056, .025), (0, .204, .437, .055, .024),
             (0, .210, .498, .053, .025), (0, .216, .566, .052, .025),
             (0, .220, .619, .056, .026), (0, .223, .668, .071, .025)]
    _sweep('Chair_Backspine_CastStem', trunk, (1, 0, 0), 'steel', CHAIR)
    for side, sign in (('L', -1), ('R', 1)):
        arm = [(.014, .223, .642, .046, .023), (.024, .228, .675, .041, .021),
               (.047, .240, .704, .032, .019), (.072, .247, .729, .029, .016),
               (.094, .251, .754, .025, .014), (.111, .256, .781, .022, .013),
               (.124, .259, .809, .023, .012), (.129, .262, .836, .027, .011),
               (.125, .265, .853, .024, .010)]
        _sweep('Chair_Backspine_' + side + '_Fork', [(x * sign, y, z, w, h) for x, y, z, w, h in arm],
               (1, 0, 0), 'steel', CHAIR)
        _socket('Chair_BackMount_' + side + '_Fastener', (sign * .125, .269, .842),
                (0, .994, -.109), .0064, CHAIR)
    # Small unprinted woven tag is captured in the side seam.
    flag = C.box('Chair_ClothSideTab', (-.203, .1795, .753), (.016, .0075, .015), 'coral', CHAIR, .0011)
    flag.rotation_euler = (radians(-7), radians(-13), radians(9))


def _arms():
    pad_pattern = _outline([(0, -.130), (.019, -.127), (.028, -.116), (.032, -.094),
                            (.031, -.046), (.030, .017), (.029, .064), (.024, .083),
                            (.012, .090), (0, .091)], 4)
    for side, sign in (('L', -1), ('R', 1)):
        stations = [(.148, .030, .384, .051, .018), (.193, .030, .384, .050, .018),
                    (.228, .030, .389, .048, .020), (.249, .029, .406, .045, .020),
                    (.259, .028, .432, .043, .022), (.262, .028, .465, .042, .024),
                    (.264, .029, .516, .043, .025), (.265, .030, .540, .042, .024)]
        _sweep('Chair_Arm_' + side + '_CastBracket', [(sign * x, y, z, w, h) for x, y, z, w, h in stations],
               (0, 1, 0), 'steel', CHAIR)
        post = C.box('Chair_Arm_' + side + '_AdjustablePost', (sign * .267, .030, .572),
                     (.014, .029, .111), 'ink', CHAIR, .0028)
        post.rotation_euler.y = sign * radians(2)
        _socket('Chair_Arm_' + side + '_Pivot', (sign * .276, .029, .512), (sign, 0, 0), .0053, CHAIR)
        C.box('Chair_Arm_' + side + '_HeightButton', (sign * .276, .015, .526),
              (.0045, .011, .0125), 'plastic', CHAIR, .0018)

        def pad_map(x, y, r, depth):
            z = .649 + .0026 * (1 - (x / .033) ** 2) - .0051 * ((y + .021) / .119) ** 2
            return sign * .267 + x + sign * .005 * (y + .129) / .220, y, z - depth

        arm_profile = [(.26, 0, 0), (.54, 0, 0), (.77, .0002, 0), (.88, .001, 0),
                       (.96, .003, 0), (.993, .006, 0), (1, .0095, 0), (.986, .013, 1),
                       (.935, .0155, 1), (.82, .0165, 1), (.57, .017, 1), (.23, .017, 1)]
        _panel('Chair_Arm_' + side + '_SoftPad', pad_pattern, (0, -.018), pad_map, arm_profile, ('rubber', 'ink'))
        _slab('Chair_Arm_' + side + '_Undercarriage', .046, .136, .015,
              [(0, .002, 0), (.0014, .0006, 0), (.003, 0, 0), (.009, 0, 0), (.0104, .002, 0)],
              ('ink',), (sign * .270, .001, .625), CHAIR)


def _tension_knob():
    count = 56
    rings = [(-.010, .018, .001), (-.008, .025, .0015), (-.005, .028, .002),
             (.004, .028, .002), (.008, .025, .0015), (.010, .018, .0005)]
    verts, faces = [], [tuple(reversed(range(count)))]
    for ring, (z, radius, lobe) in enumerate(rings):
        for i in range(count):
            angle = tau * i / count
            r = radius + lobe * cos(7 * angle)
            verts.append((r * cos(angle), r * sin(angle), z))
            if ring:
                j = (i + 1) % count
                a = (ring - 1) * count
                b = ring * count
                faces.append((a + i, a + j, b + j, b + i))
    faces.append(tuple(range(len(verts) - count, len(verts))))
    ob = C.mesh('Chair_ReclineTension_SevenLobeKnob', verts, faces, 'rubber', CHAIR)
    ob.location = (0, -.057, .308)
    for face in ob.data.polygons:
        face.use_smooth = len(face.vertices) == 4


def _underseat():
    _slab('Chair_SeatPan_PressedMount', .319, .287, .036,
          [(0, .008, 0), (.002, .004, 0), (.005, .001, 0), (.008, 0, 0), (.012, .002, 0)],
          ('ink',), (0, .014, .376), CHAIR)
    _slab('Chair_TiltMechanism_Housing', .154, .209, .027,
          [(0, .009, 0), (.005, .004, 0), (.011, .0015, 0), (.035, 0, 0), (.045, .003, 0)],
          ('steel',), (0, .026, .334), CHAIR)
    _lathe('Chair_TiltSpring_ThreadSleeve', (0, -.057, .313), (0, 0, 1),
           [(0, .010, 0), (.010, .010, 0), (.011, .015, 1), (.024, .015, 1)],
           ('metal', 'ink'), CHAIR, 24)
    _tension_knob()
    for side, sign in (('L', -1), ('R', 1)):
        _lathe('Chair_TiltPivot_' + side, (.078 * sign, .074, .357), (sign, 0, 0),
               [(-.002, .014, 0), (0, .015, 0), (.003, .0146, 0), (.004, .011, 1)],
               ('ink', 'metal'), CHAIR, 28)
        C.box('Chair_PanFoot_' + side, (sign * .124, .018, .381), (.030, .188, .018), 'ink', CHAIR, .003)
    _pipes('Chair_LiftLever_SteelRod', [[(.062, .012, .350), (.093, .012, .350),
                                         (.118, -.004, .346), (.144, -.025, .336),
                                         (.172, -.031, .331), (.190, -.031, .331)]],
           .0040, (0, 0, 1), 'metal', sides=12)
    lever = _slab('Chair_LiftLever_ThumbPaddle', .047, .025, .008,
                  [(0, .002, 0), (.0018, 0, 0), (.009, 0, 0), (.011, .0026, 0)],
                  ('rubber',), (.199, -.031, .3255), CHAIR)
    lever.rotation_euler.z = radians(3)


def _base():
    pole_y = .022
    _lathe('Chair_FiveStar_Hub', (0, pole_y, 0), (0, 0, 1),
           [(.095, .025, 0), (.104, .036, 0), (.121, .047, 0), (.139, .048, 0),
            (.150, .042, 0), (.155, .033, 0)], ('steel',), CHAIR, 40)
    _lathe('Chair_GasLift_LowerSheath', (0, pole_y, 0), (0, 0, 1),
           [(.145, .026, 0), (.149, .030, 0), (.158, .032, 0), (.175, .032, 0),
            (.178, .029, 0), (.227, .029, 0), (.230, .027, 0), (.254, .027, 0),
            (.257, .025, 0), (.259, .020, 1)], ('ink', 'rubber'), CHAIR, 40)
    _lathe('Chair_GasLift_ChromePiston', (0, pole_y, 0), (0, 0, 1),
           [(.252, .017, 0), (.326, .017, 0), (.328, .022, 1), (.338, .023, 1),
            (.340, .026, 1)], ('silver', 'steel'), CHAIR, 36)

    for index, rolling_angle in enumerate((48, 67, 91, 58, 41)):
        angle = radians(-90 + index * 72 + 11)
        ux, uy = cos(angle), sin(angle)
        stations = [(.022, .136, .053, .030), (.049, .139, .054, .030),
                    (.084, .138, .052, .028), (.131, .131, .046, .027),
                    (.178, .116, .042, .025), (.223, .099, .035, .023),
                    (.258, .087, .031, .022), (.279, .080, .029, .021),
                    (.283, .078, .024, .022)]
        tag = f'Chair_Caster_{index + 1:02d}'
        _sweep(f'Chair_FiveStar_Spoke_{index + 1:02d}',
               [(ux * r, pole_y + uy * r, z, w, h) for r, z, w, h in stations],
               (-uy, ux, 0), 'steel', CHAIR)
        px, py = ux * .277, pole_y + uy * .277
        a = radians(rolling_angle)
        hx, hy = cos(a), sin(a)
        ax, ay = -hy, hx
        wx, wy = px - hx * .017, py - hy * .017
        _lathe(tag + '_SwivelStem', (px, py, .053), (0, 0, 1),
               [(0, .011, 0), (.004, .011, 0), (.006, .008, 1), (.021, .008, 1),
                (.023, .009, 1)], ('ink', 'metal'), CHAIR, 24)
        _sweep(tag + '_Yoke', [(px, py, .060, .013, .014), (px - hx * .001, py - hy * .001, .054, .014, .016),
                               (px - hx * .005, py - hy * .005, .049, .014, .017),
                               (px - hx * .012, py - hy * .012, .041, .012, .017),
                               (wx, wy, .028, .009, .017)], (ax, ay, 0), 'ink', CHAIR)
        for side, sign in (('A', -1), ('B', 1)):
            wheel = _lathe(tag + '_TwinWheel_' + side, (wx + ax * sign * .0122, wy + ay * sign * .0122, .0275),
                           (ax, ay, 0), [(-.008, .008, 2), (-.0079, .012, 1), (-.0071, .019, 1),
                                         (-.0063, .0228, 1), (-.0061, .024, 0), (-.0044, .0266, 0),
                                         (-.0025, .0275, 0), (.0025, .0275, 0), (.0044, .0266, 0),
                                         (.0061, .024, 0), (.0063, .0228, 0), (.0071, .019, 1),
                                         (.0079, .012, 1), (.008, .008, 2)],
                           ('rubber', 'ink', 'steel'), CHAIR, 36)
            wheel['tyre_diameter_mm'] = 55


def build_chair():
    """Headrest-free task chair with independent lumbar pad, armrests and five twin casters.

    Lower supports are set at the nominal 450 mm seat setting. The occupant looks toward -Y.
    """
    first = len(C.created)
    _base()
    _underseat()
    _seat_and_back()
    _arms()
    return C.created[first:]
