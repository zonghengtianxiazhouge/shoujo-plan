"""Details shared by the three infill buildings. All distances are in metres."""
from math import cos, pi, sin
from model import Frame, tone
from openings import door, reveal, window
from fittings import badge

DARK = 0x2C3232


class Site:
    """Build in a local horizontal frame. Export contacts from that same frame."""
    def __init__(self, name, x, z, yaw, w, d):
        self.name = 'Infill'+name
        self.xyz = [x, 0, z]
        self.yaw, self.w, self.d = yaw, w, d
        self.at = Frame().yaw(self.xyz, yaw)
        self.root = Frame()
        self.walls = []
        self.party = {}

    def solid(self, left, right, back, front, floor, top, *, adjoining=None):
        assert right > left and front > back and top > floor
        x, _, z = self.at.point(((left+right)/2, 0, (back+front)/2))
        if adjoining:
            self.party[len(self.walls)] = adjoining
        self.walls.append([round(n, 5) for n in (x, z, right-left, front-back, floor, top, self.yaw)])

    def entry(self, x, setback, width, depth, c, *, shop=False, datum=None):
        # Pads start exactly at the door return. The non-slip noses define
        # the outer limit of the entry; the path ends at this same datum.
        origin = (self.d/2 if datum is None else datum)-setback
        q = self.root.local((x, 0, origin))
        levels = [(width, depth+setback, .097)]
        if not shop:
            levels.append((width-.12, depth+setback-.294, .184))
        for i, (w, d, h) in enumerate(levels):
            floor = .092 if i else -.043
            q.box(0, (floor+h-.019)/2, d/2-.017, w-.034, h-.019-floor, d-.013,
                  tone(c, .65), 'stone', bevel=.005)
            cols, rows = round(w/.473), max(1, round(d/.458))
            for v in range(rows):
                for u in range(cols):
                    tint = tone(c, 1.025+.047*cos(8.42*u+v+.5*i))
                    q.box(w*((u+.5)/cols-.5), h-.014, d*(v+.5)/rows, w/cols-.005,
                          .028, d/rows-.006, tint, 'stone', bevel=.005)
            q.box(0, h-.037, d-.022, w-.052, .011, .009, tone(c, .429), 'stone')
            for v in range(2):
                q.box(0, h, d-.034-v*.017, w-.062, .003, .005, tone(c, .628), 'stone')
            self.solid(x-w/2, x+w/2, origin, origin+d, floor, h)
        return q


def light(x, b, width, top, seed, cover=0, **options):
    """A sliding window. Bounds refer to the structural opening, before trim."""
    return (x, b, width, top, window, dict(seed=seed, cover=cover, **options))


def panel(x, b, width, top, part, **options):
    return (x, b, width, top, part, options)


def facade(p, style, l, r, h, cuts, *, floor=0, colour=None, kind='wall'):
    """Split the actual surface at the apertures and shade the little returns."""
    openings = [(x-w/2, x+w/2, b, t) for x, b, w, t, _, _ in cuts]
    xs, ys = {l, r}, {floor, h}
    if r-l > .57:
        xs.update((l+.14, r-.14))
    if h-floor > .7:
        ys.update((floor+.28, h-.36))
    for i, (a, c, b, t) in enumerate(openings):
        assert l+.058 < a < c < r-.058 and floor < b < t < h, (l, r, h, a, c, b, t)
        for x0, x1, y0, y1 in openings[:i]:
            assert a > x1+.11 or c < x0-.11 or b > y1+.11 or t < y0-.11
        xs.update((max(l, a-.141), a, c, min(r, c+.141)))
        ys.update((max(floor, b-.156), b, t, min(h, t+.113)))
    def value(x, y):
        gap = min((max(a-x, x-c, b-y, y-t) for a, c, b, t in openings), default=1)
        occlusion = min(1, .65+max(0, gap)*2.52)
        return occlusion*min(1, .52+(h-y)*1.24, .59+(y-floor)*1.24)
    xs, ys = sorted(xs), sorted(ys)
    for x0, x1 in zip(xs, xs[1:]):
        for y0, y1 in zip(ys, ys[1:]):
            if min(x1-x0, y1-y0) < 1e-5:
                continue
            if any(a < (x0+x1)/2 < c and b < (y0+y1)/2 < t for a, c, b, t in openings):
                continue
            quad = [(x0, y0, 0), (x1, y0, 0), (x1, y1, 0), (x0, y1, 0)]
            p.face(quad, colour or style['lime'], kind, shade=[value(x, y) for x, y, _ in quad])
    for x, b, width, t, part, options in cuts:
        q = p.local((x, b if part is door else (b+t)/2, 0))
        part(q, width, t-b, style, **options)


def fixed(p, w, h, style, *, cols=3, rows=1, frosted=False, lit=False, inset=.25):
    """Single rebate for a bank of fixed lights. No doubled or tinted rear pane."""
    metal, wood = style['trim'], style['wood']
    p.rim(0, 0, -.101, w, h, .046, .072, metal, 'metal', .004)
    p.rim(0, 0, -.044, w-.06, h-.06, .032, .038, tone(metal, 1.218), 'metal', .004)
    p.rim(0, 0, .009, w+.101, h+.101, .064, .058, metal, 'metal', .006)
    p.box(0, -h/2-.038, .055, w+.17, .043, .151, metal, bevel=.005)
    p.plane(0, 0, -.083, w-.086, h-.086, style['glass'], 'glass', shade=[.65, .69, 1, .97])
    for j in range(1, cols):
        p.box((j/cols-.5)*(w-.081), 0, -.041, .041, h-.09, .079, metal, bevel=.004)
    for j in range(1, rows):
        p.box(0, (j/rows-.5)*(h-.089), -.033, w-.097, .036, .087, metal, bevel=.004)
    reveal(p, w, h, inset, tone(wood, .51), 'wood')
    p.plane(0, 0, -inset, w, h, 0xCAD2C3 if frosted else 0x887965,
            'light' if lit else 'fabric', shade=[.535, .483, .781, .648],
            uv=[(.03, .271), (.97, .271), (.97, .81), (.03, .81)])
    if frosted:
        for j in range(1, cols*3):
            p.box(w*(j/(cols*3)-.5), 0, -.159, .014, h, .021, tone(wood, .731), 'wood')


def foot(p, l, r, style, *, vent=False):
    c, trim = style['base'], style['trim']
    w, x = r-l, (l+r)/2
    count = max(1, round(w/.911))
    p.box(x, .149, .014, w, .381, .05, tone(c, .436), 'stone', back=False)
    for j in range(count):
        a = l+(j+.5)*w/count
        p.box(a, .155, .033, w/count-.008, .371, .063, tone(c, .93+.041*sin(j*2.1)),
              'stone', back=False, bevel=.005, shade=[.57, .59, 1, .956])
    p.box(x, .344, .041, w, .039, .091, trim, bevel=.004)
    if vent:
        x = l+.319*w
        p.box(x, .178, .07, .362, .149, .024, tone(c, .787), 'stone', bevel=.006)
        p.box(x, .178, .086, .324, .118, .019, DARK)
        for i in range(4):
            p.tilt((x, .133+i*.028, .103), -.45).box(0, 0, 0, .315, .014, .033, trim)


def tiles(p, l, r, b, t, colour, rows, *, width=.357, stagger=True):
    """Small glazed slips over a recessed grout bed."""
    w, h = r-l, t-b
    count = max(1, round(w/width))
    p.box((l+r)/2, (t+b)/2, .005, w, h, .018, tone(colour, .54), 'stone', back=False)
    for v in range(rows):
        half = v%2 if stagger else 0
        for u in range(count+half):
            x0 = max(l, l+w/count*(u-half*.5))
            x1 = min(r, l+w/count*(u+1-half*.5))
            c = tone(colour, .948+.113*cos(17*u+v*1.45)+.068*sin(v*.951+u*3.24))
            p.box((x0+x1)/2, b+h*(v+.5)/rows, .02, x1-x0-.007,
                  h/rows-.007, .032, c, 'clay', back=False, bevel=.004)


def lamp(p, trim):
    """Wall-mounted warm white tube, cast brackets, porcelain base."""
    p.box(0, 0, .044, .127, .312, .094, trim, bevel=.012)
    for sign in (-1, 1):
        p.pipe((0, sign*.108, .079), (0, sign*.108, .175), .025, trim, n=8)
        p.pipe((0, sign*.091, .158), (0, sign*.144, .158), .077, trim, n=16)
    p.pipe((0, -.096, .158), (0, .096, .158), .069, 0xE9CF97, 'light', n=16)
    p.pipe((0, -.152, .158), (0, -.142, .158), .066, 0xC6A173, n=16)


def entry_tile(p, style):
    # The gate carries the intercom and post box. Only the household crest and
    # small brass backplate are repeated at the door itself.
    p.box(0, 1.549, .021, .197, .264, .046, style['trim'], bevel=.012)
    badge(p.local((0, 1.549, .043)), style)
    for s in (-1, 1):
        p.pipe((0, 1.549+s*.119, .043), (0, 1.549+s*.119, .05), .006, 0xCEAF79, n=7)


def cap(p, l, r, b, f, y, style):
    """Flat roof with a recessed drainage course and folded parapet coping."""
    w, d, x, z = r-l, f-b, (r+l)/2, (f+b)/2
    c, trim = style['upper'], style['trim']
    p.box(x, y-.051, z, w+.114, .115, d+.114, c, 'wall')
    p.box(x, y+.009, z, w-.083, .021, d-.076, 0x88908D, 'stone')
    # The end copings run full width. Return pieces butt into their inside
    # faces, leaving no doubled horizontal surfaces at the four corners.
    for q, span, end in ((p.local((x, y, f)), w, True), (p.yaw((x, y, b), pi), w, True),
                         (p.yaw((r, y, z), pi/2), d, False), (p.yaw((l, y, z), -pi/2), d, False)):
        q.box(0, -.092, .037, span+(.15 if end else -.002), .031, .076, trim)
        q.box(0, .128, .002, span+(.14 if end else -.132), .275, .136, c, 'wall', bevel=.005)
        q.box(0, .267, .007, span+(.186 if end else -.158), .043, .172, trim, bevel=.004)
        q.box(0, .249, .091, span+(.203 if end else .161), .036, .021, tone(trim, 1.252), bevel=.003)
        for i in range(1, round(span)):
            pos = span*(i/round(span)-.5)
            q.box(pos, .289, .018, .019, .013, .161, tone(trim, 1.163))


def pitched(p, w, depth, style, n, *, overhang=False):
    """Roll-seamed sheet roof. Frame XY plane at front, Z normal toward gutter."""
    trim = style['trim']
    p.box(0, -.064, 0, w, .128, depth, tone(style['wood'], .822), 'wood', grain='x')
    for j in range(n):
        x = (j+.5)*w/n-w/2
        c = tone(style['roof'], .985+.063*sin(j*.87))
        p.box(x, .008, 0, w/n-.001, .023, depth+.037, c, 'enamel')
    for j in range(n+1):
        x = w*(j/n-.5)
        p.box(x, .032, 0, .025, .048, depth+.047, trim)
        p.box(x, .057, 0, .039, .016, depth+.056, tone(trim, 1.282))
    for s in (-1, 1):
        p.box(s*w/2, -.044, 0, .049, .145, depth+.047, trim, bevel=.005)
        q = p.yaw((0, 0, s*depth/2), (1-s)*pi/2)
        q.box(0, -.053, .012, w+.072, .169, .042, trim, bevel=.005)
        q.box(0, -.011, .033, w+.082, .043, .025, tone(trim, 1.241), bevel=.004)
    if overhang:
        count = max(1, round(w/.46))
        for i in range(count):
            x = (i/count-.5)*w+.23
            p.box(x, -.176, depth/2-.502, .07, .113, 1.041, tone(style['wood'], .76),
                  'wood', bevel=.006)
            p.box(x, -.175, depth/2+.019, .063, .089, .008, style['frame'], 'wood')
