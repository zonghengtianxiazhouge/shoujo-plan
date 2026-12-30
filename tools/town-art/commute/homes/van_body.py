"""Closed coachwork, wheel wells and the swept perimeter of the original blue kei."""
from math import cos, pi, sin, sqrt
from van_shape import (ALLOY, AXLE, BLUE, CENTRE, CHROME, INK, O, PAINT, PEWTER,
                       SEAL, TRIM, path, soft, tone)

MID, LOW, ARCH, END, ROUND = .696, .212, .387, 1.503, .161
LOWER = (LOW, .234, .281, CENTRE, .342, .481, .574, MID)
BELT = ((0, 0), (.231, .001), (.271, .001), (.319, -.0035), (.36, -.004),
        (.74, -.004), (.816, -.006), (.918, -.014), (.977, -.027), (1, -.047))


def width(z):
    return .779-.023*(z/1.64)**2


def lower(z, y):
    k = min(1, (MID-y)/(MID-LOW))
    return width(z)-.011*k**2-.033*k**6


def crown(z):
    return 1.017-.19*(max(0, z-1.117)/.547)**1.48-.023*(max(0, -1.53-z)/.134)**2


def shoulder(z, ratio, offset):
    return width(z)+offset, MID+(crown(z)-MID)*ratio


def panels(p, rows, sign, color=BLUE, mat=PAINT):
    if sign < 0:
        rows = [row[::-1] for row in rows]
    p.patch([[(v, 1) for v in row] for row in rows], color, mat)


def arch(p, s, centre):
    """The painted lip, wheel well liner and actual opening share a cut line."""
    angles = [j*pi/26 for j in range(27)]
    def arc(t, r, flare):
        y, z = CENTRE+r*sin(t), centre+r*cos(t)
        x = lower(z, y)+flare if flare is not None else .516
        return s*x, y, z
    # Metal returns, a narrow exposed gasket and a separate wheel well.
    sections = ((INK, TRIM, ((.338, None), (.338, .009), (.345, .014))),
                (BLUE, PAINT, ((.345, .014), (.351, .018), (.361, .019), (.379, .004), (ARCH, 0))))
    for c, mat, profile in sections:
        panels(p, [[arc(t, r, offset) for t in angles] for r, offset in profile], s, c, mat)
        for end in (-1, 1):
            rows = [[(s*(.516 if a is None else lower(centre+end*r, y)+a), y, centre+end*r)
                     for y in LOWER if y <= CENTRE] for r, a in profile]
            panels(p, rows, s*end, c, mat)
    lines = [arc(t, ARCH, 0) for t in angles]
    # Match every height in the adjacent door skin. A single chord from
    # spring line to belt would show daylight along the rolled lower sill.
    rows = []
    for level in LOWER:
        if level < CENTRE:
            continue
        t = (level-CENTRE)/(MID-CENTRE)
        rows.append([(s*lower(z, y+(MID-y)*t), y+(MID-y)*t, z) for x, y, z in lines])
    panels(p, rows, s)
    # Convex semicircle and lower rectangular kick plate behind the exposed wheel.
    plate = [arc(t, .338, None) for t in angles]
    plate += [(s*.516, LOW, centre-.338), (s*.516, LOW, centre+.338)]
    p.face(plate[::-s], INK, TRIM)
    return [v[2] for v in lines[::-1]]


def hood_line(sign, z):
    t = max(0, (abs(z)-END)/ROUND)
    bend = ROUND*(1-sqrt(max(0, 1-t*t)))
    return sign*(width(z)-.047-bend)


def hood_height(x, z):
    return crown(z)+.036*(1-(x/hood_line(1, z))**4)


def body(p):
    # The wheel arches are topological cuts in the lower skin. Their edges
    # feed the exact same stations used on the belt and both end returns.
    interior = [k*(AXLE-ARCH)/6 for k in range(-6, 7)]
    for s in (-1, 1):
        back = arch(p, s, -AXLE)
        fore = arch(p, s, AXLE)
        for stations in ((-END, back[0]), interior, (fore[-1], END)):
            panels(p, [[(s*lower(z, y), y, z) for z in stations] for y in LOWER], -s)
        stations = [-END]+back+interior[1:-1]+fore+[END]
        # Reuse these stations at the crown on the short inclined bonnet.
        hood_stations = [z for z in stations if 1.0 < z < END]
        panels(p, [[(s*shoulder(z, u, a)[0], shoulder(z, u, a)[1], z)
                    for z in stations] for u, a in BELT], -s)
        side = p.yaw((s*.715, .219, 0), s*pi/2)
        soft(side, 0, 0, 0, 1.478, .092, .112, SEAL, TRIM, .032, bevel=.01)
        side.box(0, .027, .058, 1.451, .011, .008, PEWTER, ALLOY, bevel=.003)
        side.box(0, -.012, .057, 1.421, .008, .009, INK, TRIM)
    arcs = [pi*k/16 for k in range(9)]
    for end in (-1, 1):
        z = end*(END+ROUND)
        for s in (-1, 1):
            def point(a, y, off):
                t = end*(END+ROUND*sin(a))
                x = lower(t, y) if off is None else width(t)+off
                height = y if off is None else shoulder(t, y, off)[1]
                return s*(x-ROUND*(1-cos(a))), height, t
            rows = [[point(a, y, None) for a in arcs] for y in LOWER[:-1]]
            rows.extend([[point(a, u, off) for a in arcs] for u, off in BELT])
            panels(p, rows, -s*end)
        edge = []
        for y in LOWER[:-1]:
            edge.append((lower(z, y)-ROUND, y))
        edge.extend([(width(z)+off-ROUND, shoulder(z, u, off)[1]) for u, off in BELT])
        rows = [[(x*u, y, z) for u in (-1, -.954, -.817, -.612, -.321, 0, .321, .612, .817, .954, 1)]
                for x, y in edge]
        rows.append([(x, hood_height(x, z), z) for x, _, z in rows[-1]])
        # At the two corners, the hood's crown vanishes. Avoid collapsed
        # triangles where the curved edge meets the vertical end panel.
        panels(p, rows[:-1], end)
        for j in range(len(rows[-1])-1):
            verts = [rows[-2][j], rows[-2][j+1], rows[-1][j+1], rows[-1][j]]
            if j == 0:
                verts.pop()
            elif j == len(rows[-1])-2:
                verts.pop(2)
            p.face(verts[::end], BLUE, PAINT)
        z0 = hood_stations if end>0 else [1.491]
        levels = [end*t for t in z0+[END+ROUND*sin(a) for a in arcs]]
        panels(p, [[(x, hood_height(x, level), level) for x in
                    [hood_line(1, level)*u for u in (-1, -.954, -.817, -.612, -.321,
                                                      0, .321, .612, .817, .954, 1)]]
                   for level in levels], -end)
        if end > 0:
            for s in (-1, 1):
                # Curved shutline, terminating just under the headlamp brow.
                line = [(s*hood_line(1, t)*.816, hood_height(.816*hood_line(1, t), t)+.001, t)
                        for t in levels if t > 1.148]
                path(p, line, .003, SEAL, TRIM, 5)
    p.box(0, .243, 0, 1.153, .101, 3.245, SEAL, TRIM, bevel=.021)
    p.box(0, .242, 0, 1.398, .093, 1.521, SEAL, TRIM, bevel=.018)
    # Lower interior door cards, headliner-height belt padding and kick boards.
    for s in (-1, 1):
        q = p.yaw((.687*s, 0, -.213), s*pi/2)
        q.box(0, .844, 0, 2.743, .344, .071, 0x45515B, TRIM, bevel=.016)
        soft(q, 0, 1.005, -.008, 2.749, .048, .117, 0x2F383D, TRIM, .017)
        q.box(0, .466, -.097, 2.511, .429, .064, SEAL, TRIM)
    p.box(0, .4, -.224, 1.196, .077, 2.819, 0x42444A, TRIM)
    p.box(0, .79, -1.535, 1.392, .474, .128, 0x404952, TRIM, bevel=.023)
    for s in (-1, 1):
        doors(p, s)


def doors(p, s):
    q = p.yaw(O, s*pi/2)
    for low, high in ((-.675, -1.061), (-.081, -.069), (.681, 1.005)):
        line = []
        levels = [(y, None) for y in LOWER]
        levels.extend([(MID+u*(1.017-MID), offset) for u, offset in BELT[1:]])
        levels.extend([(y, None) for y in (.38, .415, .45, .515, .546, .613, .642, .671)])
        levels.extend([(.731, .00048), (.868, -.004), (.904, -.004)])
        for y, offset in sorted(levels):
            if y < .24:
                continue
            t = min(1, max(0, (y-.338)/.645))
            z = low+(high-low)*t**2*(3-2*t)
            a = lower(z, y) if offset is None else width(z)+offset
            line.append((-s*z, y, a+.0017))
        path(q, line, .0043, INK, TRIM, 5)
    for z in (-.866, .124):
        a = width(z)-.005
        x = -s*z
        soft(q, x, .882, a, .192, .072, .009, tone(BLUE, .52), PAINT, .035, back=False)
        for t in (-1, 1):
            soft(q, x+.077*t, .885, a+.014, .032, .029, .036, SEAL, TRIM, .013)
        soft(q, x, .891, a+.037, .181, .03, .027, CHROME, ALLOY, .013)
        if z > 0:
            q.pipe((x+s*.067, .891, a+.05), (x+s*.067, .891, a+.054), .005, INK, TRIM, n=8)
    soft(q, s*1.238, .797, width(-1.238)-.004, .451, .026, .011, 0x273944, TRIM, .011)
    q.box(s*1.238, .806, width(-1.238)+.002, .45, .009, .012, tone(BLUE, .9), PAINT)
