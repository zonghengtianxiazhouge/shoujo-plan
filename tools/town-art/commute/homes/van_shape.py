"""Small precision forms shared by the parked kei van. Distances are metres."""
from math import cos, pi, sin, tau
from model import Batch, Frame, X, Y, Z, O, add, cross, dot, mul, rgb, sub, tone, unit

PAINT, TRIM, GLASS, ALLOY, LENS, CLOTH = ('vanpaint', 'vantrim', 'vanglass', 'vansatin', 'vanlens', 'vancloth')
BLUE, SEAL, INK, PEWTER, CHROME = 0x406992, 0x1B232B, 0x11171E, 0x899AA5, 0xC6D0D5
AXLE, CENTRE = 1.112, .2924
FLOOR = .0224-.024


def path(p, line, radius, color=SEAL, material=TRIM, n=6):
    """Continuous sweep with parallel-transported cross sections."""
    along = [unit(sub(b, a)) for a, b in zip(line, line[1:])]
    grid, ref = [], min((X, Y, Z), key=lambda e: abs(dot(along[0], e)))
    for i, point in enumerate(line):
        normal = unit(add(along[max(i-1, 0)], along[min(i, len(along)-1)]))
        v = unit(cross(normal, ref))
        ref = cross(v, normal)
        grid.append([(add(point, add(mul(ref, radius*cos(tau*k/n)), mul(v, radius*sin(tau*k/n)))), 1)
                     for k in range(n+1)])
    p.patch(grid, color, material)


def rim(w, h, r, steps=3):
    """A counter-clockwise rounded rectangle, excluding the repeated endpoint."""
    out = []
    r = min(r, .499*w, .499*h)
    for i, (a, b) in enumerate(((1, -1), (1, 1), (-1, 1), (-1, -1))):
        for j in range(steps+1):
            angle = (i-1+j/steps)*pi/2
            out.append((a*(w/2-r)+r*cos(angle), b*(h/2-r)+r*sin(angle)))
    return out


def soft(p, x, y, z, w, h, d, c, material, r, *, bevel=None, back=True, steps=3):
    """Rolled perimeter with a broad, stable planar centre and continuous edge normals."""
    b = min(r*.75, .42*d) if bevel is None else min(.895*r, .49*d, bevel)
    def point(u, v, t):
        return x+u, y+v, z+t
    rings = []
    for shrink, t in ((b, -d/2), (.246*b, -d/2+.231*b), (0, -d/2+b),
                      (0, d/2-b), (.246*b, d/2-.231*b), (b, d/2)):
        rings.append([point(u, v, t) for u, v in rim(w-2*shrink, h-2*shrink, r-shrink, steps)])
    if not back:
        rings = rings[2:]
    grid = [[(v, 1) for v in row+[row[0]]] for row in rings]
    p.patch(grid, c, material)
    for row in ([rings[-1], rings[0][::-1]] if back else [rings[-1]]):
        p.face(row, c, material)


def turn(p, profile, color, material, n=24):
    """Revolve (radius, axial position) about local Z, from rear to front."""
    p.patch([[((r*cos(tau*k/n), r*sin(tau*k/n), z), 1) for k in range(n+1)]
             for r, z in profile], color, material)


def ring(p, x, y, z, radius, tube, c, mat, n=24, sides=7):
    turn(p.local((x, y, z)), [(radius+tube*cos(tau*i/sides), tube*sin(tau*i/sides))
                              for i in range(sides+1)], c, mat, n)


def orb(p, x, y, z, rx, ry, rz, c, mat, n=12, steps=7):
    # A tiny plateau closes each pole without degenerate triangles.
    grid = []
    for j in range(steps+1):
        a = (j/steps-.5)*(pi-.069)
        grid.append([((x+rx*cos(a)*cos(k*tau/n), y+ry*cos(a)*sin(k*tau/n),
                       z+rz*sin(a)), 1) for k in range(n+1)])
    p.patch(grid, c, mat)
    p.face([v[0] for v in grid[-1][:-1]], c, mat)
    p.face([v[0] for v in grid[0][:-1]][::-1], c, mat)


def wheel(p, side, z):
    """A loaded radial tyre, sectioned alloy rim and open split spokes over a brake disc."""
    q = p.yaw((0, CENTRE, z), side*pi/2)
    def tyre(profile, color, n=40):
        # The outer tread alone flattens against the carport apron.
        grid = []
        for x, r, value in profile:
            row = []
            for i in range(n+1):
                a = i*tau/n
                y = max(FLOOR-CENTRE, r*sin(a))
                row.append(((r*cos(a), y, x), value))
            grid.append(row)
        q.patch(grid, color, TRIM)
    tyre([(.57, .195, .74), (.57, .243, .91), (.574, .266, 1), (.583, .285, 1.04),
          (.597, .296, 1), (.608, .301, .95), (.630, .301, 1),
          (.635, .297, .63), (.64, .301, .98), (.672, .301, .98),
          (.677, .297, .63), (.682, .301, 1), (.711, .301, 1),
          (.716, .297, .63), (.721, .301, .99), (.742, .301, .96),
          (.756, .294, 1), (.767, .282, 1.08), (.779, .262, 1.06),
          (.782, .241, 1), (.781, .225, .93), (.777, .208, .89), (.768, .195, .77)], 0x242932)
    ring(q, 0, 0, .781, .226, .0021, 0x393D42, TRIM, 36, 4)
    turn(q, [(.197, .571), (.207, .574), (.207, .771), (.208, .779), (.203, .788),
             (.193, .789), (.187, .784), (.181, .748), (.178, .694)], 0xA3B2BA, ALLOY, 32)
    # The inboard hub backs the rim even when seen below the rocker from
    # the opposite side of the car. It also closes the inner bead at rest.
    q.pipe((0, 0, .568), (0, 0, .579), .202, INK, TRIM, n=28)
    q.pipe((0, 0, .684), (0, 0, .699), .188, INK, TRIM, n=24)
    q.pipe((0, 0, .701), (0, 0, .707), .137, 0x5B6367, ALLOY, n=24)
    ring(q, 0, 0, .708, .109, .0023, 0x303C43, ALLOY, 20, 4)
    q.box(.115, .026, .721, .057, .106, .037, 0x666B71, ALLOY, bevel=.008)
    for i in range(8):
        s = q.roll(O, i*pi/4)
        for sign in (-1, 1):
            # Each spoke opens into a V and flares toward the rolled lip.
            section = [(-1, -.014), (-1, -.005), (-.75, 0), (.4, .003), (1, -.002), (1, -.014)]
            s.patch([[((sign*off+k*r, y, z0+dz), 1) for k, dz in section]
                     for y, off, r, z0 in ((.049, .012, .013, .778), (.096, .019, .012, .792),
                                              (.175, .048, .009, .787), (.187, .056, .012, .778))],
                    0xB7C3CB, ALLOY)
    turn(q, [(.061, .739), (.068, .767), (.064, .779), (.048, .79), (.026, .789)],
         0xA8B5BC, ALLOY, 20)
    q.pipe((0, 0, .789), (0, 0, .797), .028, 0x55636A, ALLOY, n=16)
    q.box(0, 0, .798, .025, .006, .004, CHROME, ALLOY)
    for j in range(4):
        s = q.roll(O, (j+.25)*pi/2)
        s.pipe((0, .046, .785), (0, .046, .792), .011, SEAL, TRIM, n=8)
        s.pipe((0, .046, .791), (0, .046, .799), .0075, CHROME, ALLOY, n=6)
