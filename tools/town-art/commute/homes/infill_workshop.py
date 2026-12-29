"""A small joiner's workshop. Low street eaves and a north-light sawtooth roof."""
from math import atan, cos, hypot, pi, sin

from envelope import boards, drain
from infill_parts import Site, facade, fixed, foot, lamp, panel, pitched
from model import tone
from openings import reveal
from rooms import vessel

B = dict(id=7, lime=0xE6DFCE, upper=0xEFDCC1, frame=0x624732, trim=0x4A504B,
         wood=0xAD754C, base=0xAAA598, roof=0x525F63, glass=0x93ADB0)


def slider(p, w, h, style):
    """An old double slider on an exposed steel track with cast wheel hangers."""
    wood, trim, line = style['wood'], style['trim'], style['frame']
    reveal(p, w, h, .204, tone(wood, .57), 'wood')
    p.rim(0, 0, -.081, w, h, .059, .186, line, 'wood', .009)
    p.rim(0, 0, .025, w+.144, h+.13, .084, .125, tone(line, 1.13), 'wood', .006)
    p.box(0, -h/2+.012, .045, w+.202, .041, .197, trim, bevel=.005)
    p.box(0, h/2+.132, .069, w+.648, .114, .106, trim, bevel=.007)
    p.box(0, h/2+.14, .121, w+.68, .044, .034, tone(trim, 1.86), bevel=.005)
    p.box(0, h/2+.236, .113, w+.739, .05, .246, line, 'wood', bevel=.008)
    p.box(0, h/2+.262, .126, w+.795, .021, .274, style['roof'])
    for x in (-w/2-.268, w/2+.268):
        p.box(x, h/2+.133, .13, .059, .126, .083, trim, bevel=.005)
    for i in range(2):
        a = (w-.092)/2
        sign = 2*i-1
        q = p.local((sign*(a+.008)/2, 0, .045-i*.068))
        q.rim(0, 0, 0, a, h-.077, .081, .09, wood, 'wood', .009)
        q.box(0, -.303, .002, a-.147, .115, .076, tone(wood, .926), 'wood', bevel=.008)
        q.box(0, -.671, -.038, a-.118, .72, .051, line, 'wood')
        for j in range(7):
            width = (a-.173)/7
            q.box((j-3)*width, -.678, .005, width-.005, .627, .051,
                  tone(wood, .817+.093*sin(2.55*j+i)), 'wood', bevel=.004)
        q.box(0, -.974, .031, a-.141, .096, .052, line, 'wood', bevel=.007)
        q.box(0, -.953, .059, a-.187, .027, .012, 0x94745D)
        q.rim(0, .398, .001, a-.129, 1.342, .033, .069, tone(line, 1.35), 'wood', .004)
        q.plane(0, .398, -.029, a-.162, 1.303, style['glass'], 'glass')
        q.plane(0, .398, -.12, a+.039, 1.358, 0x9F9C82 if i else 0xAEA793, 'light',
                uv=[(.019, .117), (.526, .255), (.534, .876), (.081, .944)],
                shade=[.438, .556, .81, .76])
        for j in (-1, 0, 1):
            q.box(j*(a-.201)/4, .401, .008, .025, 1.293, .051, wood, 'wood', bevel=.003)
        for j in (-1, 1):
            q.box(0, .401+j*.211, .015, a-.18, .038, .057, wood, 'wood', bevel=.004)
        for j in (-1, 1):
            hanger = q.local((j*a*.319, h/2+.113, i*.068))
            hanger.box(0, -.103, .099, .059, .337, .025, trim, bevel=.004)
            hanger.pipe((0, .024, .096), (0, .024, .149), .07, tone(trim, .732), n=16)
            hanger.pipe((0, .024, .145), (0, .024, .161), .046, trim, n=14)
            hanger.pipe((0, .024, .159), (0, .024, .168), .023, 0xAC9879, n=8)
            hanger.pipe((0, -.22, .099), (0, -.22, .119), .012, 0xAA9E82, n=8)
            hanger.box(0, -.223, .048-.034*i, .052, .057, .112+.068*i, trim, bevel=.004)
        u = sign*(-a/2+.059)
        q.box(u, -.118, .055, .056, .359, .021, trim, bevel=.006)
        for j in (-1, 1):
            q.pipe((u, -.117+j*.127, .06), (u, -.117+j*.127, .126), .013, trim, n=8)
        q.pipe((u, -.257, .128), (u, .018, .128), .017, 0xAD8554, n=12)


def workbench(q):
    """Offcuts, a small hand plane, brush crock and arched tote on a pegged bench."""
    trim, wood, frame = B['trim'], B['wood'], B['frame']
    for s in (-1, 1):
        for t in (-1, 1):
            x, z = .554*s, .171*t
            q.box(x, .358, z, .081, .763, .079, tone(wood, .833), 'wood', bevel=.005)
            q.box(x, .033, z, .086, .105, .089, trim, bevel=.005)
        for y in (.16, .676):
            q.box(0, y, s*.167, 1.076, .098, .048, frame, 'wood')
            q.box(s*.554, y, 0, .066, .091, .359, frame, 'wood')
            q.pipe((s*.557, y, .209), (s*.557, y, .217), .014, 0xD3A570, 'wood', n=8)
    for j in range(3):
        q.box(0, .219, (j-1)*.121, 1.05, .026, .111, 0x83593E, 'wood', bevel=.004)
        q.box(0, .764, (j-1)*.155, 1.307, .087, .153,
              tone(wood, .918+.113*cos(j)), 'wood', bevel=.008)
    for j in range(8):
        r = q.yaw((-.059+.066*sin(j), .249+.043*(j//2), .151*(j%2-.5)), .028*cos(j))
        w = .854-.119*sin(17*j)
        r.box(0, 0, 0, w, .04, .135, tone(wood, .894+.25*sin(j*2.2)), 'wood', bevel=.004)
        r.box(w/2, 0, 0, .006, .036, .125, tone(wood, 1.214))
    r = q.yaw((-.32, .809, .044), -.145)
    r.box(0, .014, 0, .409, .027, .242, frame, 'wood', bevel=.003)
    for s in (-1, 1):
        r.box(0, .077, .115*s, .403, .107, .018, wood, 'wood', bevel=.003)
        a = r.yaw((.192*s, .131, 0), s*pi/2)
        a.box(0, -.059, 0, .212, .117, .026, wood, 'wood', bevel=.003)
        a.box(0, .018, 0, .141, .194, .026, tone(wood, .882), 'wood', bevel=.006)
        a.pipe((0, .099, -.012), (0, .099, .013), .07, wood, 'wood', n=16)
        a.pipe((0, .103, 0), (0, .103, .02), .024, frame, 'wood', n=9)
        for u in (-.144, .144):
            r.pipe((u, .093, .118*s), (u, .093, .129*s), .009, trim, n=7)
    r.pipe((-.196, .234, 0), (.196, .234, 0), .019, frame, 'wood', n=12)
    for j in range(4):
        t = r.roll((-.093+j*.053, .038, -.05), -.307+.132*j)
        t.pipe((0, 0, 0), (0, .13, 0), .009, trim, n=6)
        t.pipe((0, .116, 0), (0, .197-.05*(j%2), 0), .016, wood, 'wood', n=8)
    crock = q.local((.436, .807, -.054))
    vessel(crock, [(0, .062), (.024, .076), (.148, .082), (.157, .089), (.174, .084),
                   (.171, .069), (.134, .065)], 0x59867E, segments=16)
    crock.pipe((0, .113, 0), (0, .137, 0), .069, 0x394946, n=14)
    for j in range(5):
        u = .601+2.42*j
        tip = (.111*cos(u), .272+.052*sin(j*1.613), .113*sin(u))
        crock.pipe((.031*cos(u), .131, .031*sin(u)), tip, .008,
                   0xB1885D if j%2 else 0x89594A, 'wood', n=8)
        t = crock.roll(tip, -.366*cos(u))
        t.box(0, .008, 0, .026, .031, .018, 0xB9B598, bevel=.003)
        t.box(0, .036, 0, .025, .033, .015, 0x725542, 'fabric', bevel=.005)
    tool = q.yaw((.178, .809, .102), .266)
    tool.box(0, .025, 0, .239, .051, .084, 0xD2A66F, 'wood', bevel=.006)
    tool.roll((.017, .063, 0), .629).box(0, 0, 0, .035, .141, .064, trim, bevel=.005)
    tool.roll((-.006, .067, 0), .629).box(0, 0, 0, .018, .081, .057, 0x956343, 'wood')


def workshop():
    site = Site('B', -224.10, -168.20, .062, 5.75, 5.78)
    p, wood, trim, frame = site.root, B['wood'], B['trim'], B['frame']
    a, b = site.w/2, site.d/2
    front = p.local((0, 0, b))
    back = p.yaw((0, 0, -b), pi)
    facade(front, B, -a, a, 2.923, [
        panel(-.86, .097, 2.514, 2.413, slider),
        panel(1.669, 1.209, 1.606, 2.333, fixed, cols=4, rows=2, lit=True, frosted=True)])
    foot(front, -a, -2.191, B)
    foot(front, .467, a, B)
    for l, r in ((-a, -2.201), (.493, .791), (2.546, a)):
        boards(front, l, r, .359, 2.818, .002, .052, .129, wood, 11)
    boards(front, .791, 2.546, .37, 1.104, .002, .052, .13, wood, 5)
    boards(front, .795, 2.546, 2.411, 2.817, .002, .052, .128, wood, 1)
    for u in (-2.794, -2.232, .515, 2.796):
        front.box(u, 1.609, .061, .136, 2.497, .137, frame, 'wood', bevel=.009)
        front.box(u, .417, .061, .139, .126, .142, trim, bevel=.005)
    front.box(0, 2.806, .062, 5.952, .158, .228, frame, 'wood', bevel=.008)
    front.box(1.668, 1.128, .15, 1.956, .079, .32, frame, 'wood', bevel=.008)
    front.box(1.668, 1.171, .241, 1.982, .018, .188, 0x9C795C)
    lamp(front.local((-2.506, 1.965, .044)), trim)
    site.entry(-.86, 0, 2.73, .70, 0xB3AB98, shop=True)
    workbench(front.local((1.60, 0, .251)))
    site.solid(.94, 2.26, 2.89, 3.38, -.028, 1.13)
    facade(back, B, -a, a, 3.021, [
        panel(-1.168, 1.562, 1.852, 2.426, fixed, cols=3, rows=2, frosted=True),
        panel(1.281, 1.562, 1.602, 2.426, fixed, cols=3, rows=2)])
    foot(back, -a, a, B, vent=True)
    boards(back, -a, a, .366, 1.021, .001, .043, .152, wood, 4)
    back.box(0, 1.039, .028, site.w+.051, .087, .096, frame, 'wood', bevel=.005)
    back.box(0, 2.852, .047, site.w+.092, .125, .112, frame, 'wood', bevel=.007)
    for sign in (-1, 1):
        side = p.yaw((sign*a, 0, 0), sign*pi/2)
        f, mid, z0 = -sign*b, -sign*.53, sign*b
        if sign < 0:
            windows = [panel(1.246, 1.203, 1.975, 2.326, fixed, cols=4, rows=2, lit=True),
                       panel(-1.417, 1.512, 1.606, 2.322, fixed, cols=3, rows=2, frosted=True)]
            spans = [(-b, b)]
            posts = [-b+.06, -.103, b-.06]
        else:
            # The lit workshop return ends at the new side room. The timber
            # wall behind it has no apertures or ledges buried in the join.
            windows = [panel(-1.866, 1.377, 1.324, 2.347, fixed, cols=3, rows=2, lit=True)]
            spans = [(-b, -.83423), (2.71934, b)]
            posts = [-b+.06, -.961, b-.06]
        facade(side, B, -b, b, 2.771, windows)
        for l, r in spans:
            foot(side, l, r, B, vent=r-l>1.2)
            boards(side, l, r, .362, 1.028, .001, .056, .148, wood, 8)
            side.box((l+r)/2, 1.046, .038, r-l, .084, .131, frame, 'wood', bevel=.006)
        side.box(0, 2.706 if sign>0 else 2.633, .043, site.d+.072, .154, .128, frame, 'wood', bevel=.007)
        for x in posts:
            side.box(x, 1.641, .03, .122, 2.555, .123, frame, 'wood', bevel=.006)
        for (x0, y0), (x1, y1) in (((f, 2.932), (mid, 3.439)), ((mid, 4.403), (z0, 3.013))):
            pts = [(x0, 2.771, 0), (x1, 2.771, 0), (x1, y1, 0), (x0, y0, 0)]
            side.face(pts if x0<x1 else pts[::-1], B['upper'], 'wall', shade=[.81, .81, .55, .55])
            q = side.roll(((x0+x1)/2, (y0+y1)/2-.084, .063), atan((y1-y0)/(x1-x0)))
            q.box(0, 0, 0, hypot(x1-x0, y1-y0)+.141, .135, .117, frame, 'wood', bevel=.007)
        side.box(mid, 3.488, .048, .139, 1.681, .123, frame, 'wood', bevel=.008)
        side.box(sign*1.141, 3.108, .03, .094, .913, .096, frame, 'wood', bevel=.005)
        side.box(-sign*1.862, 2.885, .03, .09, .429, .091, frame, 'wood', bevel=.004)
    clerestory = p.local((0, 0, .53))
    facade(clerestory, B, -a, a, 4.437, [
        panel(0, 3.677, 5.026, 4.236, fixed, cols=9, rows=1, lit=True, frosted=True)],
        floor=3.265, colour=0xA97C57, kind='wood')
    for sign in (-1, 1):
        clerestory.box(sign*(a-.134), 3.925, .047, .186, .959, .119, frame, 'wood', bevel=.005)
    clerestory.box(0, 4.339, .052, site.w+.196, .125, .167, frame, 'wood', bevel=.009)
    # The short front pitch runs down to the street; the tall rear pitch
    # drains the other way, clear of the neighbour's cistern and lid.
    for sign, start, stop, grade, high in ((1, .46, 3.679, .215, 3.552),
                                            (-1, .799, -3.193, .406, 4.518)):
        roof = p.yaw((0, high-grade*sign*((start+stop)/2-.53), (start+stop)/2),
                     0 if sign==1 else pi).tilt((0, 0, 0), atan(grade))
        pitched(roof, 6.194 if sign==1 else 6.301, abs(stop-start)*hypot(1, grade),
                B, 16, overhang=sign==1)
    front.box(0, 2.795, .814, 6.258, .096, .119, trim, bevel=.005)
    back.box(0, 2.934, .339, 6.365, .112, .141, trim, bevel=.005)
    drain(back.local((2.552, 0, 0)), 2.925, .332, trim)
    drain(front.local((-2.688, 0, 0)), 2.787, .796, trim)
    site.solid(-a, a, -b, b, -.041, 2.897)
    site.solid(-a, a, -b, .542, 2.891, 4.454)
    site.solid(-3.153, 3.153, .403, 3.762, 2.517, 3.639)
    site.solid(-3.212, 3.212, -3.304, .849, 2.779, 4.713)
    return site
