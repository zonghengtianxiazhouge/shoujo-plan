"""End of the eastward view. Distinct street elevations within two house1 plots."""
from math import atan, cos, pi, sin
from random import Random

from envelope import boards, foot, guard, juliet, meter
from rainworks import downspout, soffit
from fittings import cistern, condenser
from infill_parts import cap, facade, fixed, lamp, light, panel, pitched, tiles
from model import Frame, tone
from openings import door, entrance
from planters import blossom, bud, leaf, shelf, shoot
from street_end import towels

EAST = dict(name='Home1East', anchor=(-187.53607, 0, -146.88312, 2.65359),
            id=1, width=7.93, depth=8.02, height=5.92,
            lime=0xEEE9DF, upper=0xF6F1E7, frame=0x3B514E, trim=0x4B6663, wood=0xAC714A,
            roof=0x496B69, base=0xB6AEA2, crest=0x547B73, glass=0x83ADB8,
            cloth=(0xCFBCAB, 0x9AB7B0, 0xC5C4B8), blades=(0xCBB595, 0xDFD5C4, 0x9FB6AF))
BEND = dict(name='Home1Bend', anchor=(-166.61129, 0, -155.91253, 1.345),
            id=1, width=7.93, depth=8.02, height=5.92,
            lime=0xE5DAC4, upper=0xF3EAD9, frame=0x695242, trim=0x47555E, wood=0xB78252,
            roof=0x455B6C, base=0xAFA395, crest=0x90573D, glass=0x83A4AF,
            cloth=(0xABB8BE, 0xDBC29E, 0xB4B3A3), blades=(0xBBC1BB, 0xCCB38C, 0xCEA478))
HOUSES = (EAST, BEND)


def eyebrow(p, width, depth, style, bare=False):
    """Folded edge, timber soffit, brackets and end caps for a projecting hood."""
    c, wood = style['trim'], style['wood']
    q = p.tilt((0, 0, 0), .102)
    q.box(0, -.028, depth/2, width-.068, .086, depth+.034, wood, 'wood', grain='x')
    q.box(0, .019, depth/2, width, .027, depth+.044, style['roof'], 'enamel')
    q.box(0, -.017, depth+.012, width+.024, .093, .031, c, bevel=.005)
    q.box(0, -.048, depth+.031, width+.029, .021, .015, tone(c, 1.34))
    for sign in (-1, 1):
        q.box(sign*(width-.016)/2, -.019, depth/2, .041, .098, depth+.026, c, bevel=.004)
    if bare:
        return
    count = max(2, round(width/1.41))
    for k in range(count):
        x = (k/(count-1)-.5)*(width-.334)
        q.box(x, -.095, depth*.419, .066, .067, depth*.898, style['frame'], 'wood')
        q.box(x, -.123, .034, .078, .161, .096, c, bevel=.005)
        q.pipe((x, -.191, .062), (x, -.116, depth*.674), .017, c, n=6)


def loggia(p, style, east):
    """Common slab elevation and AC anchors, two independent railing designs."""
    c, trim, wood = style['frame'], style['trim'], style['wood']
    deck = p.local((0, 3.11, 0))
    half = 3.71
    deck.box(0, -.121, .548, 2*half, .194, 1.147, style['base'], 'stone', bevel=.013)
    deck.box(0, -.021, .553, 2*half-.06, .042, 1.119, 0xA8A191, 'stone')
    deck.box(0, -.192, .578, 2*half+.062, .077, 1.147, c, bevel=.007)
    deck.box(0, -.06, 1.129, 2*half+.021, .139, .061, trim, bevel=.008)
    soffit(deck, 2*half, style, depth=.235, reach=1.114)
    for side in (-1, 1):
        x = side*(half-.066)
        q = deck.yaw((x, 0, .537), side*pi/2)
        if east:
            q.box(0, .495, 0, 1.098, .998, .121, style['upper'], 'wall', bevel=.012)
            q.box(0, 1.011, 0, 1.111, .049, .167, trim, bevel=.006)
        else:
            guard(q, 1.041, c, wood, 'timber', 1.041)
            deck.box(side*3.117, -.28, .488, .105, .116, 1.054, c, 'wood', bevel=.008)
            deck.box(side*3.117, -.313, .033, .132, .246, .084, trim)
    if east:
        # Paired solid wings, with a lower open steel rail between them.
        for l, r in ((-half, -2.687), (1.895, half)):
            x = (r+l)/2
            deck.box(x, .49, 1.067, r-l, .989, .152, style['upper'], 'wall', bevel=.009)
            deck.box(x, .999, 1.068, r-l+.042, .064, .181, trim, bevel=.005)
        guard(deck.local((-.396, 0, 1.068)), 4.584, trim, 0x89998C, 'steel', 1.026)
        for level in (.137, 1.362):
            deck.box(2.86, level, 1.18, 1.485, .061, .067, c, bevel=.005)
            for x in (2.218, 3.487):
                deck.box(x, (min(.893, level)+level)/2, 1.128, .047,
                         max(.056, level-.783), .136, c)
        for j in range(14):
            deck.yaw((2.171+j*.106, .748, 1.23), -.198).box(
                0, 0, 0, .067, 1.323, .076, tone(wood, 1+.094*cos(j)), 'wood', bevel=.006)
        eyebrow(p.local((.952, 5.774, 0)), 5.747, 1.214, style)
    else:
        guard(deck.local((0, 0, 1.071)), 2*half-.103, c, wood, 'timber', 1.041)
        # A horizontal screen at one end shields the sleeping room.
        for x in (-3.59, -2.061):
            deck.box(x, .808, 1.127, .059, 1.719, .069, c, 'wood', bevel=.005)
            deck.box(x, 1.674, 1.119, .073, .036, .089, trim)
        for j in range(13):
            deck.tilt((-2.826, .183+j*.117, 1.166), -.129).box(
                0, 0, 0, 1.566, .084, .041, tone(wood, 1+.099*sin(j)), 'wood', bevel=.004, grain='x')
        eyebrow(p.local((-1.712, 5.729, 0)), 4.103, .891, style)
        towels(p.local((.68, 3.745, .719)), style)
    # Retain the bases under the compressor. Its lower feet are embedded 30 mm.
    condenser(p.local((style['width']*.347+2.489, 3.107, .026)), style)
    shelf(p.local((1.413, 3.545, 0)), style, 'compact')


def ivy(p, style, east):
    """Train the existing climber onto a narrow lattice clear of the back door."""
    wood, trim = style['wood'], style['trim']
    rng = Random(4485 if east else 1384)
    for x in (1.412, 1.688, 1.964):
        p.box(x, 1.282, .107, .032, 2.322, .034, wood, 'wood')
        for y in (.401, 2.319):
            p.box(x, y, .062, .057, .061, .116, trim, bevel=.005)
    for j in range(10):
        p.box(1.688, .193+j*.242, .134, .641, .025, .027, 0xA98964, 'wood')
    base = (style['width']*.183, -.027, .187)
    # Dark earth and a low terra-cotta edging sunk into grade.
    p.box(1.693, .028, .229, .563, .113, .218, 0x574431, 'stone', bevel=.018)
    for x in (1.404, 1.982):
        p.box(x, .038, .219, .052, .153, .271, 0x966443, 'clay', bevel=.009)
    p.box(1.692, .043, .344, .555, .144, .046, 0xB77C50, 'clay', bevel=.009)
    crowns = [(0, 2.306), (1, 1.392), (2, 2.124), (1.54, 1.891), (.711, 1.071)]
    for run, (lean, rise) in enumerate(crowns):
        last = base
        for j in range(1, 14):
            t = j/13
            x = 1.462+t**.63*lean*.203+.061*sin(13*t+run)
            y = rise*t
            v = (x, y, .18+.023*cos(run+18*t))
            p.pipe(last, v, .014-.009*t, 0x728044, 'wood', n=5, caps=False)
            last = v
            direction = -1 if j%2 else 1
            dx = max(1.476-x, min(1.936-x, direction*rng.uniform(.052, .157)))
            twig = shoot(p, v, (dx, rng.uniform(.017, .149), rng.uniform(.063, .134)),
                         (.019, .025, -.002), 0x69814B, 3, .006)
            for k in range(1, 4):
                bearing = rng.uniform(.16, 1.42) if (j+k)%2 else rng.uniform(1.77, 2.91)
                leaf(p, twig[k], bearing, rng.uniform(.083, .127), rng.uniform(-.512, .65),
                     rng.choice((0x58824D, 0x365E3A, 0x729551, 0x4E7944)), rng, False)
            if j > 3 and (j+run*2)%4 == 0:
                petals = 0xD1B5F1 if east else 0xFFDFC9
                blossom(p, twig[-1], .314, petals, rng.uniform(.038, .057), rng, False)
                bud(p, twig[2], 0, .017, petals)


def roof(p, style, east):
    """Leave the old service corridor flat under the antenna and flue."""
    w, d, y = style['width'], style['depth'], style['height']
    trim, wood = style['trim'], style['wood']
    cap(p, -w/2, w/2 if east else -.974, -d, 0, y, style)
    p.box(-w*.299, y+.152, -d+.578, .484, .304, .48, 0x7C7F79, bevel=.013)
    p.box(-w*.299, y+.334, -d+.578, .53, .062, .51, trim, bevel=.007)
    if east:
        # A set-back roof lantern over the stair. The clear side lights and
        # louvred ends sit under their own long, deep, folded-metal fascia.
        q = p.local((2.248, y+.014, -3.14))
        a, b, h = .994, 2.085, 1.174
        for s in (-1, 1):
            m = q.yaw((s*a, 0, 0), s*pi/2)
            facade(m, style, -b, b, h, [panel(0, .438, 3.686, .977, fixed, cols=6, frosted=True)],
                   colour=style['upper'])
            m.box(0, .381, .062, 3.984, .064, .143, trim, bevel=.005)
            end = q.yaw((0, 0, s*b), 0 if s > 0 else pi)
            boards(end, -a, a, .011, h, -.021, .043, .129, wood, 1+s)
            end.box(0, .688, .022, 1.435, .536, .041, 0x343C39)
            for j in range(7):
                end.tilt((0, .464+j*.074, .07), -.383).box(
                    0, 0, 0, 1.405, .046, .083, tone(trim, 1.48))
        q.box(0, .106, 0, 2.052, .209, 4.238, style['base'], 'stone')
        q.box(0, h-.039, 0, 2*a+.484, .138, 2*b+.44, wood, 'wood', bevel=.009)
        q.box(0, h+.033, 0, 2*a+.532, .117, 2*b+.473, trim, 'enamel', bevel=.008)
        for j in range(7):
            q.box((j-3)*.404, h+.098, 0, .026, .029, 2*b+.472, tone(trim, 1.29))
        return
    # Mono-pitch over the living wing, falling away from the service roof.
    # Mitred end walls terminate in the actual slope, not a flat second box.
    l, r, fall = -.993, w/2, .205
    def level(x):
        return y+.395+fall*(r-x)
    for s in (-1, 1):
        z = 0 if s == 1 else -d
        pts = [(l, y, z), (r, y, z), (r, level(r)-.075, z), (l, level(l)-.075, z)]
        p.face(pts[::s], style['upper'], 'wall', shade=[.993, .98, .587, .618][::s])
        end = p.yaw((l, y, z), 0 if s == 1 else pi)
        # Slim louvred attic vent, recessed in a cedar lining.
        vent = end.local((s*.857, .518, .001))
        vent.box(0, 0, 0, 1.123, .304, .037, 0x344344)
        vent.rim(0, 0, .034, 1.187, .357, .049, .078, wood, 'wood', .005)
        for j in range(4):
            vent.tilt((0, (j-1.5)*.064, .064), -.271).box(0, 0, 0, 1.088, .029, .057, trim)
    for x, angle in ((l, -pi/2), (r, pi/2)):
        q = p.yaw((x, y, -d/2), angle)
        high = level(x)-.075-y
        q.plane(0, high*.5, 0, d, high, style['upper'], 'wall', shade=[.968, .972, .581, .604])
    a, b = l-.305, r+.451
    mid = (a+b)/2
    q = p.yaw((mid, level(mid), -d/2), pi/2).tilt((0, 0, 0), atan(fall))
    pitched(q, d+.817, (b-a)*(1+fall*fall)**.5, style, 19, overhang=True)
    for k in range(2):
        # Small folded channels between outer eaves and downpipes.
        z = (1 if k else -1)*d/2-d/2
        edge = p.yaw((r, y, z), pi/2)
        edge.box((1 if k else -1)*.284, .057, .433, .131, .187, .111, trim, bevel=.009)
    p.box(b-.004, y+.135, -d/2, .152, .103, d+.856, trim, bevel=.014)
    p.box(b+.059, y+.183, -d/2, .041, .038, d+.887, tone(trim, 1.259), bevel=.006)


def street_bay(p, style, east):
    """Built-out wood window box and brise-soleil on the two important elevations."""
    trim, wood = style['trim'], style['wood']
    # Local origin is the reveal centre. The lower part remains open for light.
    width = 3.217 if east else 3.384
    left, right = -width/2, width/2
    for s in (-1, 1):
        x = s*(width/2-.074)
        p.box(x, 0, .157, .119, 2.324, .356, style['upper'] if east else wood,
              'wall' if east else 'wood', bevel=.007)
        p.box(x, 0, .344, .097, 2.331, .036, trim, bevel=.005)
    p.box(0, -1.083, .239, width+.041, .155, .511, style['upper'], 'wall', bevel=.012)
    p.box(0, -1.009, .236, width+.089, .055, .561, trim, bevel=.008)
    p.box(0, -1.163, .244, width+.106, .057, .534, tone(wood, .84), 'wood', bevel=.005)
    eyebrow(p.local((0, 1.151, 0)), width+.176, .572, style, bare=True)
    guard(p.local((0, -.998, .444)), width-.102, trim, wood,
          'steel' if east else 'timber', .537 if east else .675)
    for x in (left+.069, right-.069):
        p.box(x, -.476 if east else -.338, .353, .045, .043, .207, trim)
    if east:
        # Full-height solar fins at one end. Narrow feet return into the cill.
        for j in range(6):
            x = left+.229+j*.111
            p.yaw((x, .039, .276), -.26).box(0, 0, 0, .054, 2.072, .142,
                                             tone(wood, 1+.115*cos(j)), 'wood', bevel=.005)
    else:
        # Split bamboo sun blind, raised to different heights on two straps.
        for k, drop in enumerate((.303, .719)):
            x = (-1 if k == 0 else 1)*.761
            p.box(x, .996-drop/2, .278, 1.483, drop, .015,
                  0xBA925F if k == 0 else 0xB58C5B, 'fabric')
            for j in range(round(drop/.039)):
                p.box(x, .976-j*.039, .292, 1.494, .024, .021,
                      tone(0xCDAC7C, 1+.091*cos(j)), 'wood', grain='x')
            p.pipe((x-.764, .976-drop, .286), (x+.764, .976-drop, .286),
                   .042, wood, 'wood', n=10)
            for s in (-1, 1):
                p.box(x+s*.427, 1.017-drop/2, .326, .027, drop+.117, .015, 0x5D503F, 'fabric')


def front(p, style, east):
    w, h, wood = style['width'], style['height'], style['wood']
    cuts = [panel(0, .178, 1.28, 2.378, door),
            light(-2.166, .832, 2.05, 2.399, 4 if east else 7, .274 if east else .418,
                  transom=True, pull=.318, outside=east, light=True),
            light(2.159, .962, 1.831, 2.381, 1 if east else 3,
                  .189 if east else 0, pull=.294, paper=not east),
            light(-2.13, 3.218, 2.361, 5.427, 8 if east else 6,
                  pull=.516 if east else .287, transom=True, light=not east),
            light(2.192, 3.838, 1.952, 5.427, 2 if east else 0, .273 if east else .401,
                  pull=.157, mullions=not east)]
    if east:
        cuts.append(panel(.051, 4.096, 1.136, 5.394, fixed, cols=2, frosted=True))
    else:
        boards(p, -.754, .811, 3.124, h-.1, .002, .056, .143, wood, 8)
    facade(p, style, -w/2, w/2, h, cuts)
    for l, r in ((-1.056, -.731), (.731, 1.135)):
        if east:
            tiles(p, l, r, .442, 2.841, 0x829992, 13, width=.417, stagger=False)
        else:
            boards(p, l, r, .442, 2.841, .002, .036, .087, wood, 11)
    entrance(p, style)
    loggia(p, style, east)


def garden_hose(p, trim):
    """A coiled garden hose on its own saddle between the rear door and window."""
    hose, brass = 0x437267, 0xBA8855
    p.box(0, .089, .03, .167, .149, .054, trim, bevel=.008)
    p.pipe((0, .144, .038), (0, .144, .173), .035, trim)
    p.box(0, .164, .178, .173, .103, .024, trim, bevel=.007)
    p.pipe((0, .176, .186), (0, .176, .196), .013, brass, n=8)
    p.pipe((0, -.404, .011), (0, -.404, .151), .027, brass, n=8)
    p.pipe((0, -.404, .042), (0, -.404, .003), .063, trim)
    p.pipe((0, -.404, .083), (0, -.329, .083), .019, brass, n=8)
    p.pipe((-.061, -.319, .083), (.061, -.319, .083), .014, 0xB65C43, 'enamel', n=8)
    p.pipe((0, -.404, .14), (0, -.472, .14), .026, brass, n=8)
    # Continuous path from the tap through four wraps to the nozzle.
    curve = [(0, -.46, .14), (.039, -.511, .14), (.112, -.516, .137),
             (.172, -.45, .137), (.196, -.302, .139)]
    for j in range(73):
        angle = pi*j/9
        r = .178+.008*sin(angle+1.37*j/18)
        curve.append((r*cos(angle), -.048+.243*sin(angle), .142-.00097*j))
    curve.extend([(.178, -.212, .077), (.146, -.273, .098), (.089, -.31, .126)])
    for a, b in zip(curve, curve[1:]):
        p.pipe(a, b, .012, hose, 'enamel', n=5, caps=False)
    p.pipe(curve[-1], (.064, -.338, .164), .02, brass, n=8)
    p.pipe((.064, -.338, .164), (.033, -.378, .224), .013, trim, n=8)
    p.pipe((.033, -.378, .224), (.023, -.393, .245), .023, brass, n=8)


def rear(p, style, east):
    w, h = style['width'], style['height']
    wood, trim = style['wood'], style['trim']
    cuts = [panel(.713, .15, 1.068, 2.204, door, back=True)]
    if east:
        cuts.extend([light(-1.761, 1.073, 2.131, 2.387, 3, .363, pull=.231, hood=True),
                     panel(2.758, 1.288, 1.243, 2.291, fixed, cols=2, frosted=True),
                     light(-2.147, 3.841, 1.883, 5.286, 0, .467, pull=.091),
                     panel(-.184, 3.472, 1.231, 5.281, fixed, cols=2, rows=3, lit=True),
                     light(2.091, 3.588, 2.236, 5.286, 6, pull=.413, transom=True)])
        boards(p, .616, .834, 3.027, h-.095, .002, .047, .069, wood, 4)
        juliet(p.local((2.091, 3.496, 0)), 2.236, trim, wood)
        eyebrow(p.local((1.964, 5.538, 0)), 3.037, .376, style)
    else:
        cuts.extend([light(-1.678, .831, 2.277, 2.364, 7, .241, pull=.312,
                           outside=True, light=True, transom=True),
                     light(2.786, 1.241, 1.268, 2.347, 8, .536, pull=.108),
                     light(-1.648, 3.621, 2.736, 5.344, 5, pull=.395, transom=True, light=True),
                     panel(.68, 3.427, .689, 5.297, fixed, cols=1, rows=3, frosted=True),
                     light(2.451, 3.824, 1.774, 5.297, 4, .356, pull=.236, outside=True)])
        street_bay(p.local((-1.648, 4.455, 0)), style, False)
        # A slimmer wood-clad stair bay separates the family room and kitchen.
        for l, r in ((.158, .252), (1.11, 1.201)):
            boards(p, l, r, 3.048, h-.152, .003, .069, .096, wood, 3)
        for y, height in ((3.161, .303), (5.578, .401)):
            boards(p, .156, 1.202, y-height/2, y+height/2, .002, .061, .106, wood, 2)
        eyebrow(p.local((2.439, 5.527, 0)), 2.315, .437, style)
        eyebrow(p.local((-1.638, 2.684, 0)), 2.897, .495, style)
        eyebrow(p.local((2.787, 2.524, 0)), 1.649, .361, style)
        # The same terracotta series seen on the timber house, sized to fit
        # between the trellis and the corner, with room for trailing growth.
        shelf(p.local((2.844, 1.16, 0)), dict(style, id=7), True)
        garden_hose(p.local((-.246, 1.061, 0)), trim)
        for j in range(5):
            x = -2.951+j*.116
            p.box(x, 1.622, .253, .054, 1.85, .067, tone(wood, .914+.074*j), 'wood', bevel=.005)
        for y in (.697, 2.454):
            p.box(-2.714, y, .218, .583, .042, .049, trim)
            for x in (-2.938, -2.495):
                p.box(x, y, .12, .059, .062, .233, trim)
    eyebrow(p.local((.713, 2.682 if east else 2.741, 0)), 1.704, .585 if east else .831, style)
    facade(p, style, -w/2, w/2, h, cuts)
    lamp(p.local((-.108, 1.896, .021)), trim)
    ivy(p, style, east)


def side(p, style, east, s):
    d, h, wood, trim = style['depth'], style['height'], style['wood'], style['trim']
    front_x, back_x = -s*1.892, s*d*.214
    core = (east and s == 1) or (not east and s == -1)
    cuts = [light(back_x, 1.134, 1.854, 2.413, 2 if core else 6, .279 if core else 0,
                  pots=True, paper=not core, pull=.251, hood=not core)]
    if east and s == 1:
        cuts.extend([light(front_x, .852, 2.225, 2.411, 4, .351, pull=.283, light=True, outside=True),
                     light(front_x, 3.643, 2.516, 5.329, 7, pull=.357, transom=True, light=True),
                     light(1.865, 3.951, 2.183, 5.382, 5, .384, pull=.253, outside=True)])
        street_bay(p.local((front_x, 4.456, 0)), style, True)
        eyebrow(p.local((1.866, 5.592, 0)), 2.727, .411, style)
        tiles(p, -.139, .517, .447, 2.878, 0x8EA09B, 12, width=.323)
        tiles(p, -.139, .517, 3.058, h-.143, 0x8EA09B, 14, width=.323)
        meter(p.local((.187, 0, .037)), style)
        eyebrow(p.local((front_x, 2.686, 0)), 2.986, .433, style)
        eyebrow(p.local((back_x, 2.686, 0)), 2.364, .376, style)
    elif not east and s == -1:
        cuts.extend([light(front_x, 1.104, 2.131, 2.416, 3, .188, pull=.343, transom=True),
                     light(-1.766, 3.489, 2.246, 5.335, 1, .281, pull=.241, outside=True, light=True),
                     light(front_x, 3.967, 2.009, 5.334, 6, .411, pull=.196, mullions=True),
                     panel(.074, 1.348, .619, 2.397, fixed, cols=1, rows=2, frosted=True)])
        boards(p, -.484, .624, 3.073, h-.132, .002, .061, .101, wood, 7)
        juliet(p.local((-1.766, 3.397, 0)), 2.246, trim, wood, timber=True)
        eyebrow(p.local((0, 5.612, 0)), 6.532, .483, style)
        eyebrow(p.local((-.06, 2.677, 0)), 6.457, .445, style)
    else:
        cuts.extend([panel(front_x, 1.247, 1.968, 2.363, fixed, cols=3, rows=2, frosted=True),
                     light(front_x, 3.858, 1.933, 5.323, 6 if east else 5, .463, pull=.168,
                           hood=east),
                     light(back_x, 3.691, 2.226, 5.323, 4 if east else 2,
                           pull=.317, paper=east, transom=not east)])
        boards(p, -.349, .375, .448, 2.84, .002, .054, .091, wood, s)
        boards(p, -.349, .375, 3.059, h-.127, .002, .054, .091, wood, s)
        juliet(p.local((back_x, 3.599, 0)), 2.226, trim, wood, timber=not east)
        if s > 0:
            meter(p.local((.015, 0, .054)), style)
    facade(p, style, -d/2, d/2, h, cuts)
    for sign in (-1, 1):
        downspout(p.local((sign*(d/2-.289), 0, 0)), style, .087 if east or s < 0 else .433)


def bend_home(style):
    w, d, h = style['width'], style['depth'], style['height']
    east = style['name'] == EAST['name']
    p = Frame()
    for i, (x, z, span) in enumerate(((0, 0, w), (w/2, -d/2, d), (0, -d, w), (-w/2, -d/2, d))):
        q = p.yaw((x, 0, z), i*pi/2)
        facade_style = dict(style, face=i)
        if i == 0:
            front(q, facade_style, east)
        elif i == 2:
            rear(q, facade_style, east)
        else:
            side(q, facade_style, east, 1 if i == 1 else -1)
        foot(q, span, style, i)
        # Each return meets the fascia on the other face without duplicated caps.
        over = .166 if i in (0, 2) else 0
        q.box(0, 2.934, .026, span+over, .089, .105, style['trim'], bevel=.005)
        q.box(0, 3.008, .026, span+over, .058, .089, style['upper'], 'wall', bevel=.004)
        q.box(0, h-.161, .027, span+over, .097, .111, style['frame'], bevel=.007)
    roof(p, style, east)
    cistern(p, style)
    condenser(p, style)
    return p
