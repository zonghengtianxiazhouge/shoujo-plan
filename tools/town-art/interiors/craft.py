"""Original solid upholstery, turned fittings and joinery in metres."""
from math import cos, pi, sin, sqrt
from model import FINISH, X, Y, Z, add, cross, dot, mul, sub, tone, unit

IVORY = 0xEDE1C9
BRASS = 0xC29A60
COPPER = 0xAB7650
NICKEL = 0xB8BDB8
PAPER = 0xE5D9BE
INK = 0x27343B
DARK = 0x433638
COAL = 0x313535
LIGHT = 0xFFE7B6
TEAL = 0x356064
WALNUT = 0x704934


def edge(width, depth, r, sides=4):
    """Closed rounded rectangle, clockwise in XZ so the upper cap faces +Y."""
    r = min(r, width*.483, depth*.483)
    a, b = width/2-r, depth/2-r
    for j, (x, z) in enumerate(((a, -b), (-a, -b), (-a, b), (a, b))):
        for i in range(sides+1):
            angle = (j+i/sides)*pi/2
            yield x+r*cos(angle), z-r*sin(angle)


def cap(q, ring, y, colour, mat, upward=True, crossgrain=False):
    pts = [(u, y, v) for u, v in ring]
    q.face(pts if upward else pts[::-1], colour, mat, grain='z' if crossgrain else 'x')


def slab(q, x, y, z, w, h, d, colour, mat='wood', *, r=.027, bevel=.004, sides=4, crossgrain=False):
    """Rounded corners in plan and softened exposed lips on both faces."""
    assert min(w, h, d, r) > 0
    r = min(w*.481, d*.481, r)
    e = min(h*.334, r*.731, bevel)
    top = h/2
    m = q.local((x, y, z))
    rings = []
    for inset, level, light in ((e, -top, .713), (0, e-top, .839), (0, top-e, 1.), (e, top, 1.023)):
        ring = list(edge(w-2*inset, d-2*inset, r-inset, sides))
        rings.append([((u, level, v), light) for u, v in ring+[ring[0]]])
    # Profiles have sharp transitions from the long grain to the end grain.
    size = FINISH[mat][4]
    for j in range(len(ring)):
        first, last = rings[1][j][0], rings[1][j+1][0]
        k = 0 if abs(first[0]-last[0]) > abs(first[2]-last[2]) else 2
        for low, high in zip(rings, rings[1:]):
            pts, occlusion = zip(low[j], low[j+1], high[j+1], high[j])
            uv = [((a[k]+(x if k == 0 else z))/size, -(a[1]+y)/size) for a in pts]
            m.face(pts, colour, mat, uv=uv, shade=occlusion)
    cap(m, ring, top, colour, mat, crossgrain=crossgrain)
    cap(m, ring, -top, tone(colour, .773), mat, False, crossgrain)


def leaf(q, x, y, z, w, h, d, colour, mat='wood', *, r=.012, bevel=.003, sides=3, vertical=False):
    """Cabinet panel with a rounded outline in the XY plane."""
    slab(q.tilt((x, y, z), pi/2), 0, 0, 0, w, d, h, colour, mat,
         r=r, bevel=bevel, sides=sides, crossgrain=vertical)


def disk(q, x, y, z, r, depth, colour, mat='metal', n=12):
    q.pipe((x, y, z), (x, y, z+depth), r, colour, mat, n=n)


def column(q, x, bottom, z, r, height, colour, mat='metal', n=12):
    q.pipe((x, bottom, z), (x, bottom+height, z), r, colour, mat, n=n)


def lathe(q, profile, colour, mat='clay', n=20, ends=False):
    """Turned, hollow or rolled section. List the outer radius bottom first."""
    rows = [[((r*cos(j*2*pi/n), y, -r*sin(j*2*pi/n)), .966+.034*cos(j*4*pi/n))
             for j in range(n+1)] for y, r in profile]
    q.patch(rows, colour, mat, (lambda v: (.5, .5+v[1]*.127)) if mat == 'light' else None)
    if ends:
        q.face([v[0] for v in rows[0][:-1]][::-1], tone(colour, .731), mat)
        q.face([v[0] for v in rows[-1][:-1]], colour, mat)


def oval(q, x, y, z, rx, ry, rz, colour, mat='clay', n=16, bands=8):
    m = q.local((x, y, z))
    rows = []
    for j in range(bands+1):
        a = (j/bands-.5)*(pi-.138)
        rows.append([((rx*cos(t)*cos(a), ry*sin(a), -rz*sin(t)*cos(a)), .872+.128*sin(a))
                     for t in (i*2*pi/n for i in range(n+1))])
    m.patch(rows, colour, mat, (lambda v: (.5, .5+v[1]*.13)) if mat == 'light' else None)
    for row in (rows[0][:-1][::-1], rows[-1][:-1]):
        m.face([v[0] for v in row], colour, mat)


def path(q, points, r, colour, mat='metal', n=8, closed=False):
    """Continuous circular sweep, parallel transported along a bend or closed rim."""
    knots = list(points)
    steps = len(knots)
    rows = []
    along = []
    for i in range(steps):
        a = knots[(i-1) % steps if closed else max(i-1, 0)]
        b = knots[(i+1) % steps if closed else min(i+1, steps-1)]
        v = unit(sub(b, a))
        if i == 0:
            ref = X if abs(v[0]) < .76 else Y
        e = unit(sub(ref, mul(v, dot(ref, v))))
        f = cross(v, e)
        ref = e
        along.append(v)
        row = []
        for j in range(n+1):
            t = j*2*pi/n
            delta = add(mul(e, r*cos(t)), mul(f, r*sin(t)))
            row.append((add(knots[i], delta), .973+.027*cos(t)))
        rows.append(row)
    if closed:
        rows.append(rows[0])
    q.patch(rows, colour, mat)
    if not closed:
        q.face([v[0] for v in rows[0][:-1]][::-1], colour, mat)
        q.face([v[0] for v in rows[-1][:-1]], colour, mat)


def bezier(a, b, c, d, n=12):
    for j in range(n+1):
        t = j/n
        u = 1-t
        yield tuple(a[k]*u**3+3*b[k]*u*u*t+3*c[k]*t*t*u+d[k]*t**3 for k in range(3))


def rail(q, w, colour=BRASS, reach=.034, r=.006):
    """Folded satin drawer pull. Back plates meet the actual face."""
    for s in (-1, 1):
        disk(q, s*w/2, 0, -.001, r*1.83, .008, colour, 'satin', 9)
        q.pipe((s*w/2, 0, .003), (s*w/2, 0, reach), r, colour, 'satin', n=8)
    q.pipe((-w/2-r, 0, reach), (w/2+r, 0, reach), r*1.19, colour, 'satin', n=10)


def cushion(q, w, h, d, colour, piping, *, bow=0, radius=.066, side=False, stitches=True):
    """Soft squared section with a continuous rolled welt and lightly crowned top."""
    m = q.tilt((0, 0, 0), pi/2) if side else q
    r = min(w*.361, d*.361, radius)
    base = list(edge(w, d, r, 6))
    half = h*.5
    rings = []
    # A pillow has a flattened underside, returned edges, a rounded shoulder
    # and a rising centre. Bow is the relaxed forward curve of a back cushion.
    def point(u, v, scale, level):
        x, z = u*scale, v*scale
        bend = bow*((2*x/w)**2-.36)
        crease = .0043*sin(21*x+11*z)*cos(5*z+8*x)*scale*level
        return (x, half*level+bend+crease, z)
    for scale, level in ((.82, -.954), (.954, -.876), (.992, -.647), (1, -.17), (.998, .234),
                         (.983, .607), (.947, .786), (.843, .934), (.573, 1.006), (.25, 1.038)):
        row = [(point(u, v, scale, level), .902+.097*level) for u, v in base]
        rings.append(row+[row[0]])
    m.patch(rings, colour, 'fabric')
    for row, direction in ((rings[0], -1), (rings[-1], 1)):
        centre = (0, half*(1.046 if direction>0 else -.95)-bow*.36, 0)
        for a, b in zip(row, row[1:]):
            m.face([centre, a[0], b[0]][::direction], colour, 'fabric')
    if stitches:
        seam = [point(u, v, .986, .57) for u, v in base]
        path(m, seam, .0034, piping, 'fabric', 5, True)
