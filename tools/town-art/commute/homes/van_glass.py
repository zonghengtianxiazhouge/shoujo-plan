"""Bent transparencies, complete weatherstrips, recesses, pillars and the rolled roof."""
from math import cos, pi, sin
from van_shape import (ALLOY, BLUE, GLASS, INK, LENS, O, PAINT, PEWTER, SEAL,
                       TRIM, Batch, cross, orb, path, rgb, soft, sub, tone, unit)
from van_body import panels


def shell(v):
    """Half breadth, height, front and rear overhangs at one greenhouse station."""
    return .719-.081*v+.011*sin(v*pi), 1.002+.665*v, 1.136-.408*v, 1.581-.159*v


def turn_radius(v):
    return .087-.016*v


def windscreen(sign):
    def map_point(u, v, trim=0):
        w, y, a, b = shell(v)
        depth = a if sign > 0 else b
        bulge = 4*u*(1-u)*(.031 if sign>0 else .018)
        return (u*2-1)*(w-turn_radius(v)), y, depth+bulge+.004*sin(pi*v)+trim
    return map_point


def window(sign, i):
    def map_point(u, v, trim=0):
        w, y, a, b = shell(v)
        cuts = (-b+turn_radius(v), -1.054+.023*v, -.069-.027*v, a-turn_radius(v))
        k = u if sign < 0 else 1-u
        z = cuts[i]*(1-k)+cuts[i+1]*k
        return -sign*z, y, w+.0035*sin(pi*k)+trim
    return map_point


def panel(p, point, margin, tint, small=False):
    """A genuinely open aperture. The glazing and its rounded inner seal share
    one edge. Analytic surface tangents keep highlights smooth across corners.
    """
    l, r, b, t = margin
    rx, ry = (.049 if not small else .088), .081
    # The edge samples run along the sill, up the right reveal, then back
    # along the head and down the left. Use those same vertices in the seal.
    n = 5 if small else 12
    grid = []
    for j in range(12):
        a = [0, .076, .293, .617, 1]
        if j < 5:
            v = b+ry*a[j]
            inset = rx*(1-(1-(1-a[j])**2)**.5)
        elif j > 6:
            v = t-ry*a[11-j]
            inset = rx*(1-(1-(1-a[11-j])**2)**.5)
        else:
            v = b+(t-b)*(j-3)/5
            inset = 0
        grid.append([(l+inset+(r-l-2*inset)*i/n, v) for i in range(n+1)])
    batch = p.batches.setdefault(GLASS, Batch())
    start = len(batch.vertices)
    for j, row in enumerate(grid):
        for i, (u, v) in enumerate(row):
            tangent = sub(point(u+.001, v), point(u-.001, v))
            rise = sub(point(u, v+.001), point(u, v-.001))
            normal = p.vector(unit(cross(tangent, rise)))
            pos = p.point(point(u, v))
            batch.vertices.append((*pos, *normal, 0, 0, *rgb(tint)))
            if i and j:
                k = start+j*(n+1)+i
                batch.indices.extend((k-n-2, k-n-1, k, k-n-2, k, k-1))
    inside = grid[0] + [g[-1] for g in grid[1:-1]] + grid[-1][::-1] + [g[0] for g in grid[-2:0:-1]]
    outline = ([(i/n, 0) for i in range(n+1)]+[(1, (g[0][1]-b)/(t-b)) for g in grid[1:-1]]+
               [(1-i/n, 1) for i in range(n+1)]+[(0, (g[0][1]-b)/(t-b)) for g in grid[-2:0:-1]])
    def mix(a, b, t):
        return a*(1-t)+t*b
    def loop(k, h):
        pts = [point(mix(a, c, k), mix(b0, d, k), h)
               for (a, b0), (c, d) in zip(inside, outline)]
        return pts+[pts[0]]
    # One outward lip, then the cabin return. No opaque card behind the window.
    panels(p, [loop(1, 0), loop(.46, .013), loop(.21, .014),
               loop(.052, .009), loop(0, .003), loop(0, -.016)], 1, SEAL, TRIM)
    panels(p, [loop(0, -.016), loop(.049, -.032), loop(.313, -.043),
               loop(1, -.043)], 1, 0x3D4650, TRIM)


def upper(p):
    stations = [i/9 for i in range(10)]
    for end in (-1, 1):
        q = p.yaw(O, 0 if end > 0 else pi)
        pt = windscreen(end)
        panel(q, pt, (.024, .976, .081, .945) if end > 0 else (.061, .939, .111, .903),
              0x87ADBC if end>0 else 0x567B89)
        for s in (-1, 1):
            rows = []
            for v in stations:
                w, y, f, b = shell(v)
                r = turn_radius(v)
                z = f if end > 0 else b
                row = [(s*(w-r+radius*sin(a)), y, end*(z-r+radius*cos(a)))
                       for radius, a in [ (r-.044, 0), (r-.012, 0), (r, 0) ]+
                       [(r+.006*sin(2*a), a) for a in [k*pi/14 for k in range(1, 8)]]+
                       [(r-.012, pi/2), (r-.044, pi/2)]]
                rows.append(row)
            panels(p, rows, s*end, BLUE, PAINT)
            panels(p, [[row[-1], row[0]] for row in rows], s*end, 0x565C62, TRIM)
        # Wiper arm and blade track the sloped glass rather than a flat decal.
        for shift in ((.041, .511) if end>0 else (.249,)):
            arm = [pt(shift+u, v, z) for u, v, z in
                   ((.029, .074, .028), (.089, .093, .026), (.258, .137, .019))]
            path(q, arm, .008, INK, TRIM)
            q.pipe(pt(shift+.029, .074, .004), arm[0], .016, SEAL, TRIM, n=8)
            line = [pt(shift+.089+.341*k/7, .111+.036*k/7, .011) for k in range(8)]
            path(q, line, .009, SEAL, TRIM, 6)
    for s in (-1, 1):
        q = p.yaw(O, s*pi/2)
        for i in range(3):
            margin = [(.073, .051), (.041, .037), (.037, .034)][i]
            left, right = margin if s==-1 else margin[::-1]
            panel(q, window(s, i), (left, 1-right, .054, .956),
                  (0x54717F, 0x617C8C, 0x91B6C3)[i], small=i==0)
        for base, shift, depth in ((-1.054, .023, .031), (-.069, -.027, .042)):
            rows = []
            for v in stations:
                w, y, _, _ = shell(v)
                x = -s*(base+shift*v)
                rows.append([(x+m, y, w+d) for m, d in
                             ((-depth, .008), (-depth*.8, .016), (depth*.8, .016), (depth, .008))])
            panels(q, rows, 1, 0x232D37, TRIM)
        soft(q, .191*s, 1.014, .721, 2.592, .031, .043, INK, TRIM, .011, steps=2)
        q.box(.182*s, 1.012, .744, 2.561, .008, .006, PEWTER, ALLOY)
        mirror(q, s)
    roof(p)


def mirror(q, s):
    # The outboard repeater remains within the original folded mirror envelope.
    base = q.local((-s*.841, 1.144, .706))
    base.pipe((0, -.049, -.013), (s*.028, -.013, .084), .022, SEAL, TRIM, n=9)
    base.pipe((s*.029, -.015, .062), (s*.048, -.009, .104), .021, SEAL, TRIM, n=9)
    case = base.yaw((s*.052, .02, .092), -s*1.354)
    # Local +Z on this frame points toward the nose.
    soft(case, 0, 0, 0, .168, .111, .096, BLUE, PAINT, .044, bevel=.031)
    glass = case.yaw((0, 0, -.04), pi)
    soft(glass, 0, 0, .016, .158, .101, .034, SEAL, TRIM, .034, back=False)
    soft(glass, 0, 0, .032, .137, .083, .008, 0x95ADBD, LENS, .025, back=False)
    soft(case, 0, -.012, .049, .135, .013, .008, 0xEEB24A, LENS, .005, steps=2)


def roof(p):
    q = p.tilt((0, 1.68, -.346), -pi/2)
    soft(q, 0, 0, -.044, 1.227, 2.109, .044, 0xB5AB99, TRIM, .062)
    soft(q, 0, 0, -.002, 1.361, 2.296, .084, BLUE, PAINT, .083, bevel=.034)
    panels(p, [[(u*.631, 1.718+.054*(1-u**4)*(1-v**4), -.346-v*1.092)
                for u in [(i-7)/7 for i in range(15)]]
               for v in [(i-5)/5 for i in range(11)]], 1)
    for s in (-1, 1):
        post = p.yaw((s*.491, 1.721, 0), s*pi/2)
        for z in (-1.144, .415):
            soft(post, -s*z, .051, 0, .198, .106, .066, SEAL, TRIM, .043)
        soft(post, s*.365, .1, 0, 1.789, .043, .077, PEWTER, ALLOY, .019)
        post.box(s*.365, .1, .039, 1.664, .009, .003, 0x515E6C, TRIM)
        p.box(s*.608, 1.727, -.36, .022, .016, 2.14, tone(BLUE, .662), PAINT, bevel=.004)
    spoiler = p.yaw((0, 1.662, -1.484), pi)
    soft(spoiler, 0, 0, 0, 1.262, .051, .142, BLUE, PAINT, .024)
    soft(spoiler, 0, .002, .067, .435, .029, .021, 0xB33126, LENS, .012, back=False)
    orb(p, .067, 1.759, -1.209, .033, .023, .046, INK, TRIM)
    p.pipe((.067, 1.763, -1.21), (.067, 1.929, -1.411), .006, SEAL, TRIM, n=6)
