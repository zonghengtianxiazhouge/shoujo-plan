"""Narrow lane house. A stair lit from the west and a tall, screened rear bay."""
from math import pi

from infill_eaves import narrow_finish
from envelope import boards, drain
from infill_parts import Site, cap, entry_tile, facade, fixed, foot, lamp, light, panel, tiles
from model import tone
from openings import reveal
from infill_joinery import entry as joined_door
from infill_rooms import room_window
from infill_pair import add_twin

C = dict(id=3, lime=0xF1EBE0, upper=0xF8F3EB, frame=0x4C5255, trim=0x556165,
         wood=0xAE805E, base=0xA2A29C, roof=0x647575, glass=0x86ABB2, crest=0x647D84,
         cloth=(0xA1B4BA, 0xC2B79D, 0xB7BBBC), blades=(0xB5BAB9, 0xD1B78F, 0xBFC6BC))
SLATE = 0x7E918F


def stair(p, w, h, style):
    """The tall, recessed western slot shows two flights past the half landing."""
    trim, wood = style['trim'], style['wood']
    reveal(p, w, h, .946, 0x9E856D, 'wood')
    p.plane(0, 0, -.946, w, h, 0x948975, 'light', shade=[.466, .521, .749, .658],
            uv=[(.16, .118), (.92, .123), (.9, .944), (.17, .806)])
    p.rim(0, 0, -.104, w, h, .053, .108, tone(trim, .561))
    p.rim(0, 0, -.044, w-.042, h-.042, .049, .06, trim, bevel=.004)
    p.rim(0, 0, .024, w+.141, h+.135, .087, .108, trim, bevel=.008)
    p.plane(0, 0, -.098, w-.102, h-.102, style['glass'], 'glass', shade=[.611, .704, .965, .922])
    for y in (-1.372, -.187, 1.203):
        p.box(0, y, -.029, w-.091, .046, .091, trim, bevel=.005)
    p.box(.303, 0, -.052, .038, h-.13, .058, trim, bevel=.003)
    # Treads rise into the central landing. Handrails connect through the return.
    for i, s in enumerate((1, -1)):
        t = p.local((0, -1.805+1.571*i, -.451-.262*i))
        y0 = 0
        for j in range(7):
            u = s*(-.623+.197*j)
            y = y0+.191*j
            t.box(u, y, 0, .212, .036, .311, wood, 'wood', bevel=.004)
            t.box(u+s*.087, y+.079, 0, .019, .186, .293, tone(wood, .64), 'wood')
            if j%2==0:
                t.pipe((u, y, .123), (u, y+.735, .123), .013, trim, n=6)
        t.pipe((s*-.694, .663, .123), (s*.667, 1.982, .123), .028, wood, 'wood', n=8)
    p.box(.517, -.415, -.564, .34, .159, .66, wood, 'wood', bevel=.006)
    for s in (-1, 1):
        p.box(s*(w/2+.102), 0, .073, .092, h+.239, .157, wood, 'wood', bevel=.007)
    for i in range(4):
        x = w/2-.321+.091*i
        p.yaw((x, 0, .105), .21).box(0, 0, 0, .041, h+.129, .099, wood, 'wood', bevel=.004)
    for s in (-1, 1):
        p.box(0, s*(h/2+.099), .077, w+.334, .074, .203, trim, bevel=.005)


def canopy(site, q):
    trim, wood = C['trim'], C['wood']
    p = q.tilt((1.097, 2.711, 0), .063)
    p.box(0, 0, .546, 2.243, .139, 1.174, C['upper'], 'wall', bevel=.009)
    p.box(0, .066, .554, 2.297, .042, 1.201, trim, bevel=.005)
    p.box(0, .028, 1.152, 2.322, .073, .027, trim, bevel=.004)
    for i in range(9):
        p.box(0, -.072, .065+.123*i, 2.189, .019, .118, tone(wood, .897+.036*(i%3)), 'wood')
    for s in (-1, 1):
        p.box(s*1.091, -.071, .545, .067, .055, 1.141, trim, bevel=.004)
        p.pipe((.397*s, -.099, .733), (.397*s, -.075, .733), .062, trim, n=12)
        p.pipe((.397*s, -.102, .733), (.397*s, -.097, .733), .052, 0xEAD2A4, 'light', n=12)
    site.solid(-.069, 2.269, 2.219, 3.431, 2.531, 2.807)


def rear_bay(q):
    """Faces the older one-storey house. Translucent bath and a timber winter screen."""
    trim, wood = C['trim'], C['wood']
    facade(q, C, -2.30, .02, 6.212, [
        panel(-1.174, 1.418, 1.498, 2.369, fixed, cols=3, frosted=True, lit=True),
        panel(-1.153, 3.449, 1.538, 5.758, fixed, cols=2, rows=2, frosted=True)],
        colour=C['upper'])
    facade(q, C, .02, 2.30, 5.724, [
        light(1.149, .989, 1.628, 2.327, 5, .382, pull=.093),
        light(1.131, 3.529, 1.631, 5.254, 4, pull=.428, light=True, transom=True)])
    foot(q, -2.30, 2.30, C, vent=True)
    tiles(q, -2.29, -.15, .371, 1.244, SLATE, 5, width=.456)
    boards(q, -.239, .147, 1.265, 5.654, .002, .042, .08, wood, 4)
    q.box(-.041, 2.795, .059, 4.651, .067, .148, trim, bevel=.006)
    q.box(-.041, 2.912, .045, 4.61, .174, .121, C['upper'], 'wall', bevel=.006)
    q.box(-1.152, 3.318, .083, 1.904, .094, .231, trim, bevel=.007)
    q.box(-1.152, 5.861, .086, 1.904, .108, .233, trim, bevel=.007)
    for j in range(9):
        x = -2.011+.103*j
        q.yaw((x, 4.59, .129), -.281).box(0, 0, 0, .065, 2.472, .117,
                                        tone(wood, .84+.064*(j%4)), 'wood', bevel=.005)
    for y in (3.732, 5.435):
        q.box(-1.592, y, .051, .932, .047, .043, trim)
    # A low, open guard for the sitting-room window.
    q.box(1.131, 3.415, .074, 1.843, .055, .209, trim, bevel=.005)
    for s in (-1, 1):
        q.box(1.131+s*.874, 3.734, .093, .041, .641, .154, trim, bevel=.004)
    for y in (3.517, 3.996):
        q.box(1.131, y, .174, 1.776, .041, .046, trim, bevel=.004)
    q.box(1.131, 4.03, .177, 1.811, .043, .066, wood, 'wood', bevel=.006)
    for j in range(1, 14):
        x = 1.131+(j-7)*.123
        q.box(x, 3.764, .171, .022, .467, .028, trim)


def narrow():
    site = Site('C', -207.66, -140.37, .033, 4.60, 5.20)
    p, trim, wood = site.root, C['trim'], C['wood']
    front, entry = p.local((0, 0, 2.60)), p.local((0, 0, 2.26))
    facade(front, C, -2.30, -.02, 5.724, [
        light(-1.173, .944, 1.566, 2.321, 6, .491, pull=.184, light=True),
        panel(-1.173, 3.575, 1.745, 5.264, room_window, house='C')])
    foot(front, -2.30, -.02, C, vent=True)
    tiles(front, -2.284, -.042, .367, .745, SLATE, 2, width=.455)
    front.rim(-1.17, 4.412, .084, 2.134, 2.161, .111, .193, C['upper'], 'wall', .008)
    front.box(-1.17, 5.49, .089, 2.193, .041, .226, trim, bevel=.005)
    front.box(-1.17, 2.809, .063, 2.299, .14, .152, SLATE, 'clay', bevel=.007)
    facade(entry, C, -.02, 2.30, 6.212, [
        panel(.97, .184, 1.263, 2.39, joined_door, house='C'),
        panel(1.1, 3.839, 1.421, 5.449, fixed, cols=3, frosted=True, lit=True)])
    foot(entry, -.02, .281, C)
    foot(entry, 1.681, 2.30, C)
    boards(entry, 1.708, 2.284, .366, 2.678, .001, .038, .093, wood, 0)
    entry_tile(entry.local((1.945, 0, .036)), C)
    lamp(entry.local((1.945, 2.079, .036)), 0x6C5943)
    boards(entry, .152, 2.105, 3.102, 3.652, .002, .034, .123, wood, 4)
    for x in (.194, 2.07):
        entry.box(x, 4.392, .039, .065, 2.555, .108, trim, bevel=.005)
    entry.box(1.13, 5.664, .071, 1.971, .07, .178, trim, bevel=.004)
    canopy(site, entry)
    site.entry(.97, .34, 1.79, .73, 0xB1B1AB)
    seam = p.yaw((-.02, 0, 0), pi/2)
    facade(seam, C, -2.60, -2.26, 5.724, [])
    foot(seam, -2.60, -2.26, C)
    facade(p.yaw((-.02, 0, 0), -pi/2), C, -2.60, 2.26, 6.212, [], floor=5.589)
    rear_bay(p.yaw((0, 0, -2.60), pi))
    west = p.yaw((-2.30, 0, 0), -pi/2)
    facade(west, C, -2.60, 2.60, 5.724, [
        panel(-1.511, 1.139, 1.174, 2.407, fixed, cols=2, frosted=True),
        panel(-1.511, 3.717, 1.174, 5.192, fixed, cols=2, lit=True),
        panel(.008, 1.054, 1.32, 5.188, stair),
        panel(1.583, 1.108, 1.244, 2.407, fixed, cols=2, rows=2, lit=True),
        panel(1.583, 3.717, 1.244, 5.192, fixed, cols=2, rows=2, frosted=True)])
    foot(west, -2.60, 2.60, C, vent=True)
    for u in (-1.689, 1.701):
        west.box(u, 2.832, .05, 1.805, .106, .132, SLATE, 'clay', bevel=.008)
        west.box(u, 2.774, .074, 1.809, .031, .141, trim, bevel=.004)
    tiles(west, -2.585, 2.591, .367, .744, SLATE, 2, width=.481)
    east = p.yaw((2.30, 0, 0), pi/2)
    facade(east, C, -2.26, 2.60, 6.212, [])
    for l, r in ((-2.26, -1.78), (2.22, 2.60)):
        foot(east, l, r, C)
        boards(east, l, r, .363, 6.068, .001, .032, .079, wood, 4)
    drain(west.local((-2.409, 0, 0)), 5.674, .083, trim)
    cap(p, -2.30, -.041, -2.60, 2.60, 5.724, C)
    add_twin(site, C)
    narrow_finish(p, C)
    site.solid(-2.30, -.02, -2.60, 2.60, -.042, 5.712)
    site.solid(-.02, 2.30, -2.60, 2.26, -.042, 6.199)
    site.solid(-2.413, .081, -2.712, 2.711, 5.598, 6.032)
    site.solid(-.132, 2.413, -2.712, 2.372, 6.082, 6.514)
    return site
