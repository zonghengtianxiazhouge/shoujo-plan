"""Small domestic tableaux inside the existing 831 mm-deep parallax rooms."""
from math import sin, cos, pi
from random import Random

from infill_joinery import BRONZE, PATINA, frame
from infill_rooms import pendant
from model import tone
from planters import blossom, leaf, shoot
from rooms import curtain, stack, vessel

WARM = 0xDBC294
PUTTY = 0xD3C6A8
INDIGO = 0x4A676F
SLIP = 0xB98559
COAL = 0x484745


def sideboard(p, span, drop, style, split):
    wood, frame_colour = style['wood'], style['frame']
    p.box(0, -.022, 0, span, .044, .376, wood, 'wood', bevel=.006)
    p.box(0, -drop/2-.012, -.011, span-.071, drop-.024, .296,
          tone(frame_colour, .623), 'wood', bevel=.007)
    n = 3 if span > 1.35 else 2
    for i in range(n):
        width = (span-.093)/n
        x = width*(i-(n-1)/2)
        if split:
            p.box(x, -.132, .14, width-.006, .165, .033, tone(wood, .889),
                  'wood', bevel=.004)
            p.box(x, -.115, .168, .108, .018, .031, PATINA, 'satin', bevel=.004)
        else:
            p.box(x, -.137, .146, width-.007, .167, .033, tone(wood, .727),
                  'wood', grain='y', bevel=.007)
            p.pipe((x+width*.278, -.12, .154), (x+width*.278, -.12, .196),
                   .017, BRONZE, 'satin', n=8)


def shoji(p, w, h, style, seed, lit):
    """Deep timber tracks with a partly gathered pair of translucent leaves."""
    mat = 'light' if lit else 'fabric'
    wood = tone(style['wood'], .741)
    # An offset vertical stile breaks up the overlap with the outside sash.
    split = (.067 if seed%2 else -.051)*w
    b = -h/2
    for i, (l, r, z) in enumerate(((-w/2, split+.014, -.396), (split-.014, w/2, -.332))):
        width = r-l
        q = p.local(((l+r)*.5, 0, z))
        q.plane(0, 0, -.026, width, h, 0xDCCCAA, mat,
                shade=[.447, .486, .624, .539],
                uv=[(.128+.21*i, .21), (.643+.24*i, .21), (.674+.208*i, .823), (.135+.227*i, .823)])
        frame(q, width, h, .038, .051, wood)
        nx = max(3, round(width/.221))
        ny = max(3, round(h/.249))
        for j in range(1, nx):
            q.box(width*(j/nx-.5), 0, -.004, .014, h-.072, .022,
                  wood, 'wood', grain='y')
        for j in range(1, ny):
            q.box(0, h*(j/ny-.5), .007, width-.075, .016, .023, wood, 'wood')
        if style['id'] in (5, 7):
            q.box(0, b+.128, -.003, width-.069, .183, .041,
                  tone(wood, .874), 'wood', bevel=.005)
            q.box(0, b+.222, .018, width-.063, .024, .019,
                  tone(wood, 1.387), 'wood', bevel=.003)
        # Recessed finger well beside the central stile.
        x = (1-2*i)*(width/2-.019)
        q.box(x, -.097, .024, .023, .121, .011, PATINA, 'satin', bevel=.003)
        q.box(x, -.097, .031, .014, .103, .006, COAL, 'enamel', bevel=.003)
    for s in (-1, 1):
        p.box(0, s*(h/2-.016), -.322, w, .047, .171, style['frame'], 'wood', bevel=.004)


def paper_lamp(p, drop, radius=.132):
    """Bamboo ribs are attached to a silk shell and a continuous top cord."""
    p.pipe((0, .008, 0), (0, -.028, 0), .049, PATINA, 'satin', n=12)
    p.pipe((0, -.024, 0), (0, -drop-.011, 0), .005, COAL, 'fabric', n=7)
    q = p.local((0, -drop-.171, 0))
    profile = [(.162*sin(j*pi/14), radius*(.263+.737*cos(j*pi/14))) for j in range(-7, 8)]
    vessel(q, profile, 0xEFD49F, 'light', 22)
    for j in (-7, -4, -1, 2, 5, 7):
        y, r = profile[j+7]
        if abs(j) == 7:
            q.pipe((0, y-.014, 0), (0, y+.014, 0), r+.013, 0x855638, 'wood', n=16)
        else:
            vessel(q, [(y-.003, r+.004), (y+.003, r+.004)], 0xBA9160, 'reed', 22)
    q.pipe((0, -.167, 0), (0, -.222, 0), .004, PATINA, 'satin', n=6)
    q.pipe((0, -.22, 0), (0, -.264, 0), .009, 0xA2553E, 'fabric', n=8)


def teapot(p, col):
    """Hollow thrown vessel, stepped lid, rolled spout and a bent cane bail."""
    vessel(p, [(0, .05), (.009, .053), (.018, .074), (.043, .083),
               (.083, .079), (.098, .068), (.113, .062), (.116, .063)], col, 'clay', 18)
    p.pipe((0, .112, 0), (0, .122, 0), .065, tone(col, 1.26), 'clay', n=18)
    vessel(p, [(.122, .061), (.132, .043), (.133, .012), (.153, .017)], col, 'clay', 18)
    p.pipe((0, .151, 0), (0, .155, 0), .017, col, 'clay', n=12)
    spout = p.roll((.062, .044, 0), -.772)
    vessel(spout, [(0, .028), (.056, .018), (.095, .014), (.11, .019), (.112, .012)],
           col, 'clay', 10)
    spout.pipe((0, .108, 0), (0, .111, 0), .013, COAL, 'slate', n=10)
    nodes = [(-.061, .094, 0), (-.086, .164, 0), (-.077, .194, 0), (-.046, .212, 0),
             (.046, .212, 0), (.077, .194, 0), (.086, .164, 0), (.056, .094, 0)]
    for j, (a, b) in enumerate(zip(nodes, nodes[1:])):
        p.pipe(a, b, .01 if j == 3 else .007, 0xA3774B, 'reed', n=8)
    for s in (-1, 1):
        p.pipe((s*.062, .083, 0), (s*.062, .113, 0), .013, col, 'clay', n=10)


def cup(p, r, col):
    vessel(p, [(0, .647*r), (.01, .647*r), (.022, .852*r),
               (1.58*r, r), (1.61*r, .911*r), (1.39*r, .832*r)], col, 'clay', 12)
    p.pipe((0, 1.35*r, 0), (0, 1.39*r, 0), .864*r, 0x685135, 'clay', n=12)
    vessel(p, [(1.141*r, .993*r), (1.27*r, 1.003*r)], PUTTY, 'clay', 12)


def tea(p, style, seed):
    q = p.yaw((-.021, .002, 0), -.128)
    q.box(0, .012, 0, .553, .028, .252, style['frame'], 'wood', bevel=.009)
    for s in (-1, 1):
        q.box(s*.273, .026, 0, .019, .052, .247, style['wood'], 'wood', bevel=.005)
    teapot(q.yaw((-.107, .025, -.035), .248), INDIGO if seed%2 else SLIP)
    for j in range(2):
        cup(q.local((.088+.101*j, .026, .044-.064*j)), .048-.007*j,
            (SLIP, INDIGO)[(seed+j)%2])
    # Two celadon jars on a shelf behind the curtain opening.
    shelf = p.local((.071, .427, -.129))
    shelf.box(0, -.018, 0, .918, .035, .161, tone(style['wood'], .823),
              'wood', bevel=.005)
    for s in (-1, 1):
        shelf.box(s*.337, -.071, -.061, .039, .109, .047, PATINA, 'satin', bevel=.004)
    for i, col in enumerate((0x84938A, SLIP, PUTTY)):
        x, r = (i-1)*.163, .054+i*.004
        h = .099+.067*cos(i*1.21)**2
        v = shelf.local((x, 0, .006))
        vessel(v, [(0, r*.927), (.02, r), (h-.031, r),
                   (h-.014, r*.71), (h, r*.78)], col)
        v.pipe((0, h-.004, 0), (0, h+.013, 0), r*.825, style['wood'], 'wood', n=12)


def breakfast(p, style, seed):
    """Enamel twin-slot toaster, bread, check cloth, stoneware jug and cup."""
    q = p.yaw((.166, 0, .014), -.167)
    c = tone(style['trim'], 1.33)
    q.box(0, .014, 0, .261, .027, .174, COAL, 'enamel', bevel=.006)
    q.section(0, .016, 0, .269, [(0, -.097), (.117, -.097), (.145, -.087),
                                 (.163, -.069), (.163, .069), (.145, .087),
                                 (.117, .097), (0, .097)], c, 'enamel')
    for i, z in enumerate((-.035, .035)):
        q.box(0, .179, z, .226, .008, .043, COAL, bevel=.003)
        bread = q.roll((-.019+i*.026, .198+.022*i, z), .032-.067*i)
        bread.box(0, 0, 0, .144, .097, .028, 0xA1653F, 'reed', bevel=.008)
        bread.box(0, -.009, .007, .13, .092, .017, 0xD8AD6E, 'reed', bevel=.004)
    q.pipe((.077, .071, .094), (.077, .071, .116), .027, BRONZE, 'satin', n=14)
    q.box(-.077, .082, .099, .01, .083, .008, COAL)
    q.box(-.077, .082, .112, .051, .018, .029, PUTTY, 'enamel', bevel=.005)
    # The fabric returns over the wood edge and drops in a short arc.
    sections = [(.046, .003), (.126, .003), (.184, .004), (.193, -.004),
                (.197, -.041), (.196, -.087), (.201, -.138)]
    rows = []
    for i, (z, y) in enumerate(sections[::-1]):
        row = []
        for j in range(11):
            k = max(0, 3-i)/3
            row.append((((j-5)*.043-.177, y+.004*cos(j*2.1)*k,
                         z+.012*sin(j*1.71)*k), .683 if j in (1, 3, 8) else .979))
        rows.append(row)
    p.patch(rows, PUTTY, 'fabric')
    jug = p.local((-.242, .004, -.046))
    vessel(jug, [(0, .057), (.014, .06), (.137, .058), (.17, .031), (.247, .034),
                 (.252, .026), (.231, .025)], 0x889993, 'clay', 16)
    jug.pipe((0, .218, 0), (0, .257, 0), .027, 0x9E7748, 'reed', n=12)
    cup(p.local((-.129, .004, .075)), .051, SLIP)


def radio(p, style):
    """Small walnut case, reed grille, recessed tuner and two aluminium dials."""
    case = tone(style['wood'], .792)
    p.box(0, .118, 0, .327, .197, .174, case, 'wood', bevel=.013, grain='x')
    for x in (-.132, .134):
        p.box(x, .012, 0, .027, .027, .149, COAL, 'enamel', bevel=.005)
    p.box(-.034, .116, .088, .229, .161, .013, 0xB59D78, 'reed', bevel=.004)
    frame(p.local((-.034, .116, .095)), .235, .165, .011, .014, PATINA, 'satin', .002)
    p.box(.115, .114, .087, .054, .156, .016, 0x423F3D, 'enamel', bevel=.004)
    p.box(.115, .163, .099, .042, .038, .008, 0xD3B578, 'light', bevel=.003)
    p.box(.119, .164, .104, .004, .031, .005, 0xAF5739)
    for y in (.065, .115):
        p.pipe((.115, y, .094), (.115, y, .117), .019, BRONZE, 'satin', n=12)
        p.pipe((.115, y, .115), (.115, y, .119), .012, case, 'enamel', n=12)
    p.pipe((-.024, .209, -.049), (-.116, .387, -.053), .004, 0xB3B4AF, 'satin', n=6)
    p.pipe((-.111, .379, -.053), (-.119, .394, -.053), .008, COAL, 'enamel', n=6)


def ikebana(p, seed):
    """Three swept stems following the opening, seated in a turned stoneware vase."""
    rng = Random(1291+seed)
    vessel(p, [(0, .036), (.008, .037), (.026, .065), (.07, .081), (.118, .075),
               (.15, .044), (.187, .028), (.209, .029), (.213, .023), (.203, .022)],
           INDIGO if seed%2 else 0x718E87, 'clay', 16)
    p.pipe((0, .189, 0), (0, .206, 0), .022, COAL, 'enamel', n=10)
    for i, (dx, dy) in enumerate(((-.133, .171), (.008, .307), (.112, .223))):
        stalk = shoot(p, ((i-1)*.011, .2, .002), (dx, dy, .055*cos(i*2.3)),
                      (.031*sin(i*2.1), .029, -.009), 0x51703E, 6, .005)
        for j in (2, 4, 5):
            a = pi*(j+i*.325)
            leaf(p, stalk[j], a, .105-.007*j, .463, 0x718F50, rng, False)
        blossom(p, stalk[-1], .079+sin(i)*.316, 0xEDB377 if seed%2 else 0xF2CDB3,
                .041-.004*i, rng, False)


def carving(p, style):
    """Glazed mountain study, cut from three relief layers in a recessed frame."""
    frame(p, .479, .328, .021, .038, style['wood'])
    p.box(0, 0, -.019, .449, .29, .018, 0xD5BD94, 'reed')
    p.pipe((.082, .054, -.013), (.082, .054, .001), .036, 0xB96D49, 'clay', n=16)
    for i, (x, peak, colour) in enumerate(((-.107, .073, 0x809C93),
                                           (.091, .019, 0x5C8182), (-.053, -.044, INDIGO))):
        z = .003*i+.002
        p.face([(-.221, -.146, z), (.221, -.146, z), (.221, peak-.084, z),
                (x, peak, z), (-.221, peak-.092, z)], colour, 'clay')


def interior(p, w, h, style, seed, cloth, pull, light, paper):
    if paper:
        shoji(p, w, h, style, seed, light)
        return
    f, face = style['id'], style['face']
    near = p.at[1] < 2.62
    # Keeping the flats behind the table top prevents grazing-angle clipping.
    curtain(p, w, h, cloth, seed, max(pull, .413 if near else .314), light)
    y = -.5*h+(.229 if near else max(.232, h*.232))
    q = p.local((0, y, -.622))
    tea_room = ((f == 5 and face != 0) or (f == 10 and face != 2) or
                (f == 3 and face == 2) or (style.get('name') == 'Home1Bend' and face == 2))
    sideboard(q, w*.785, h/2+y, style, not tea_room)
    ceiling = p.local((0, h/2, -.613))
    if f == 7:
        paper_lamp(ceiling.local((-.143, 0, 0)), h*.447)
        ikebana(q.local((.143, 0, -.009)), seed)
    elif tea_room and near:
        if style.get('name') == 'Home1Bend' or (f == 10 and face == 3):
            breakfast(q, style, seed)
            carving(p.local((.017, .112, -.807)), style)
        else:
            tea(q, style, seed)
        if light:
            pendant(ceiling.local((-.172, 0, .082)), min(.114, h*.08), INDIGO, .093)
    elif (f == 1 and face in (0, 3) and seed in (4, 5, 7)) or (f == 11 and not near):
        radio(q.yaw((.168, 0, .019), -.134), style)
        cup(q.local((-.137, 0, .041)), .046, SLIP)
        if light:
            pendant(ceiling.local((-.167, 0, .01)), min(.239, h*.168),
                    style['trim'], .118)
        else:
            carving(p.local((-.049, .155, -.807)), style)
    else:
        stack(q.local((-.165, .002, .012)), seed)
        ikebana(q.local((.14, .001, -.021)), seed)
        if light:
            paper_lamp(ceiling.local((-.176, 0, 0)), h*.129, .092)
        else:
            carving(p.local((-.137, .165, -.807)), style)
