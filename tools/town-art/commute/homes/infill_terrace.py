"""T-junction residence with a planted loggia and an offset standing seam roof."""
from math import atan, cos, pi, sin

from infill_eaves import terrace_finish
from envelope import boards, drain, guard, meter
from infill_parts import Site, cap, entry_tile, facade, fixed, foot, lamp, light, panel, pitched, tiles
from model import tone
from infill_joinery import entry as joined_door
from infill_rooms import room_window
from planters import planter
from infill_row import add_row


# A satin ash front door, light glazing and a muted celadon tile reveal.
A = dict(id=1, lime=0xEDE9DB, upper=0xF7F4EA, frame=0x555F59, trim=0x435B5B,
         wood=0xBA8055, base=0xAFABA2, roof=0x546F71, crest=0x537B73, glass=0x83A9B1,
         cloth=(0xC6BFA9, 0xAABDBA, 0xB5BAB3), blades=(0xC0B69C, 0xACBDB8, 0xCFAD77))
JADE = 0x678C86


def terrace(site):
    """Recessed door below the sheltered bay. Open return above the corner."""
    p = site.root
    trim, wood, lime = A['trim'], A['wood'], A['upper']
    left, right, z0, z1 = .283, 3.411, 3.018, 4.559
    x, z, w, d = (left+right)/2, (z0+z1)/2, right-left, z1-z0
    lower = p.local((x, 3.078, z))
    lower.box(0, -.137, 0, w, .218, d, lime, 'wall', bevel=.009)
    lower.box(0, -.022, 0, w-.028, .045, d-.021, 0x9B9382, 'stone')
    lower.box(0, -.067, d/2, w+.042, .052, .079, trim, bevel=.006)
    lower.box(0, -.229, d/2+.009, w+.064, .056, .083, tone(trim, 1.25), bevel=.005)
    for i in range(11):
        lower.box(0, -.253, d*((i+.5)/11-.5), w-.11, .024, d/11-.005,
                  tone(wood, .877+.081*sin(i*.71)), 'wood')
    for s in (-1, 1):
        lower.box(s*(w/2-.037), -.241, 0, .086, .091, d, trim, bevel=.006)
        lower.pipe((s*.642, -.28, .035), (s*.642, -.26, .035), .086, trim, n=16)
        lower.pipe((s*.642, -.283, .035), (s*.642, -.278, .035), .067, 0xF5DFBD, 'light', n=16)
    # A built-up solid sill anchors the railing and the sun screen.
    q = p.local((x, 3.078, z1-.108))
    q.box(0, .209, 0, w-.023, .426, .169, lime, 'wall', bevel=.008)
    q.box(0, .427, 0, w-.009, .047, .212, trim, bevel=.004)
    tiles(q.local((0, 0, .083)), -w/2+.009, w/2-.009, .018, .394, JADE, 3, width=.479)
    guard(q.local((-.452, .441, 0)), 2.108, trim, wood, 'steel', .639)
    for s in (-1, 1):
        size = d-.116-(.601 if s<0 else 0)
        back = z0+(.601 if s<0 else 0)
        c = p.yaw((x+s*(w/2-.096), 3.078, back+size/2), s*pi/2)
        c.box(0, .201, 0, size, .41, .151, lime, 'wall')
        c.box(0, .42, 0, size+.035, .054, .184, trim)
        if s < 0:
            guard(c.local((0, .437, 0)), size-.043, trim, wood, 'steel', .654)
    # An unbroken natural oak screen folds around the right hand end.
    for j in range(10):
        x0 = right-.132-.094*j
        p.yaw((x0, 4.682, z1-.106), -.21).box(
            0, 0, 0, .055, 2.33, .102, tone(wood, 1.035+.103*cos(j*1.645)), 'wood', bevel=.006)
    for j in range(12):
        zc = z0+.052+.111*j
        p.yaw((right-.104, 4.682, zc), pi/2-.24).box(
            0, 0, 0, .062, 2.33, .099, tone(wood, .972+.081*cos(j)), 'wood', bevel=.005)
    for yc in (3.932, 5.345):
        p.box(2.861, yc, z1-.166, .941, .048, .043, trim)
        p.box(right-.17, yc, z-.048, .041, .048, d-.093, trim)
    # Roof over the terrace and a narrow water collector.
    ceiling = p.local((x, 5.914, z))
    ceiling.box(0, -.02, 0, w+.105, .144, d+.082, lime, 'wall', bevel=.011)
    ceiling.box(0, .06, 0, w+.164, .074, d+.142, trim, bevel=.006)
    ceiling.box(0, .038, d/2+.072, w+.177, .039, .033, tone(trim, 1.35), bevel=.004)
    for j in range(12):
        ceiling.box(0, -.095, d*((j+.5)/12-.5), w+.021, .014, d/12-.005,
                    tone(wood, .95+.112*sin(j)), 'wood')
    p.box(.416, 4.655, z1-.121, .071, 2.368, .079, trim, bevel=.006)
    shelf = q.local((-.511, .737, .195))
    shelf.box(0, 0, 0, 1.249, .043, .32, trim, bevel=.005)
    for s in (-1, 1):
        u = .423*s
        shelf.box(u, .023, -.181, .046, .21, .09, trim)
        shelf.pipe((u, -.133, -.182), (u, -.032, .122), .014, trim, n=7)
    planter(shelf.local((0, .022, 0)), A, 1.132, rail=True)
    site.solid(.245, 3.473, 3.016, 4.618, 2.786, 3.108)
    site.solid(.293, 3.407, 4.318, 4.589, 3.071, 4.186)
    site.solid(.703, 1.969, 4.474, 4.829, 3.764, 4.147)
    site.solid(2.369, 3.402, 4.297, 4.55, 4.18, 5.897)
    site.solid(3.161, 3.393, 3.02, 4.541, 3.071, 5.897)
    site.solid(.192, 3.503, 2.945, 4.648, 5.809, 6.014)


def bay_face(p):
    trim, wood = A['trim'], A['wood']
    facade(p, A, -3.27, .496, 6.116, [
        light(-1.506, .892, 2.526, 2.421, 3, .284, pull=.44, light=True, transom=True),
        panel(-1.563, 3.531, 2.195, 5.498, room_window, house='A')])
    foot(p, -3.27, .496, A, vent=True)
    tiles(p, -3.251, .031, .389, .722, JADE, 3, width=.424)
    # Run the full-height pier up to the underside of the rake.
    tiles(p, .074, .461, .374, 5.803, JADE, 22, width=.193, stagger=False)
    p.box(.041, 3.106, .016, .033, 5.443, .056, trim)
    # Deep outer sun frame, timber inner reveal, fixed vertical side blades.
    q = p.local((-1.563, 4.512, 0))
    q.rim(0, 0, .185, 2.85, 2.521, .158, .411, A['upper'], 'wall', .012)
    q.box(0, 1.265, .211, 2.932, .056, .464, trim, bevel=.005)
    q.box(0, -1.253, .209, 2.886, .041, .439, tone(trim, 1.391), bevel=.005)
    for s in (-1, 1):
        q.box(s*1.247, 0, .17, .045, 2.235, .327, wood, 'wood', bevel=.004)
    for j in range(6):
        q.yaw((-1.17+.098*j, 0, .286), .284).box(
            0, 0, 0, .057, 2.23, .143, tone(wood, .942+.096*sin(2.8*j)), 'wood', bevel=.005)
    for sign in (-1, 1):
        q.box(-.927, sign*.749, .212, .681, .039, .041, trim)
    # Narrow ledge continues the balcony soffit over the downstairs glazing.
    q = p.local((-1.414, 2.905, 0))
    q.box(0, 0, .291, 3.409, .149, .618, A['upper'], 'wall', bevel=.009)
    q.box(0, .074, .302, 3.449, .042, .652, trim, bevel=.005)
    q.box(0, -.055, .596, 3.425, .041, .039, trim, bevel=.004)
    for j in range(5):
        q.box(0, -.079, .067+.112*j, 3.342, .021, .108, tone(wood, .916+.078*cos(j)), 'wood')


def residence():
    site = Site('A', -212.95, -169.62, -.058, 6.54, 7.24)
    p, trim, wood = site.root, A['trim'], A['wood']
    west = p.yaw((-3.27, 0, 0), -pi/2)
    east = p.yaw((3.27, 0, 0), pi/2)
    rear = p.yaw((0, 0, -3.62), pi)
    face = p.local((0, 0, 3.62))
    porch = p.local((0, 0, 3.03))
    bay_face(face)
    facade(porch, A, .496, 3.27, 5.804, [
        panel(1.71, .184, 1.28, 2.409, joined_door, house='A'),
        light(1.894, 3.129, 2.112, 5.469, 7, pull=.397, light=True, transom=True)])
    foot(porch, .496, 1.009, A)
    foot(porch, 2.411, 3.27, A)
    boards(porch, 2.517, 3.259, .368, 2.837, .002, .047, .088, wood, 3)
    entry_tile(porch.local((2.789, 0, .044)), A)
    lamp(porch.local((.813, 1.938, 0)), trim)
    boards(porch, .514, 3.252, 2.466, 2.813, .001, .037, .094, wood, 8)
    site.entry(1.71, .59, 1.97, .86, 0xBCB6AA)
    # The reveal facing the private deck and the long clerestory above the short wing.
    seam = p.yaw((.496, 0, 0), pi/2)
    facade(seam, A, -3.62, -3.03, 6.137, [])
    boards(seam, -3.619, -3.034, .368, 5.811, .002, .036, .085, wood, 2)
    foot(seam, -3.62, -3.03, A)
    facade(seam, A, -3.03, 3.62, 6.137, [], floor=5.674)
    # One unbroken party wall, exposed only at the two stepped returns.
    facade(west, A, -3.62, 3.62, 6.667, [
        panel(2.803, 3.724, .569, 5.368, fixed, cols=1, rows=3, frosted=True)])
    foot(west, -3.62, -2.16, A)
    foot(west, 2.548, 3.62, A)
    boards(west, -3.607, -2.163, .373, 6.531, .003, .031, .121, wood, 4)
    boards(west, 2.552, 3.601, .372, 2.834, .003, .043, .103, wood, 6)
    west.box(3.426, 4.759, .035, .059, 3.53, .074, trim, bevel=.004)
    facade(east, A, -3.03, 3.62, 5.804, [
        light(-1.337, .91, 1.752, 2.396, 7, .37, pull=.292, hood=True, light=True),
        panel(1.449, 1.576, 1.93, 2.316, fixed, cols=3, frosted=True),
        light(-1.234, 3.673, 1.739, 5.357, 4, .513, pull=.222),
        light(1.472, 4.095, 1.589, 5.361, 1, paper=True)])
    east.box(.295, 2.998, .021, 6.782, .093, .114, trim, bevel=.006)
    meter(east.local((.071, 0, 0)), A)
    drain(east.local((3.357, 0, 0)), 5.82, .078, trim)
    for q, l, r in ((east, -3.03, 3.62), (rear, -3.27, 3.27)):
        foot(q, l, r, A, vent=True)
    facade(rear, A, -3.27, -.496, 5.804, [
        panel(-1.81, 1.52, 1.608, 2.288, fixed, frosted=True),
        light(-1.839, 3.798, 1.597, 5.253, 2, .351, pull=.038)])
    facade(rear, A, -.496, 3.27, 6.116, [
        light(1.413, 1.118, 1.96, 2.369, 4, .326, pull=.145, light=True),
        light(1.43, 3.686, 2.041, 5.388, 8, pull=.346, transom=True)])
    boards(rear, -.657, -.253, .366, 5.794, .001, .041, .081, wood, 5)
    terrace(site)
    # A vented standing-seam roof slopes toward the catchment above the deck.
    for q, l, r, h0, h1 in ((face, -3.27, .496, 6.699, 6.172),
                            (rear, -.496, 3.27, 6.172, 6.699)):
        q.face([(l, 6.116, 0), (r, 6.116, 0), (r, h1, 0), (l, h0, 0)],
               A['lime'], 'wall', shade=[.53, .53, .391, .391])
        angle = atan((h1-h0)/(r-l))
        q.roll(((r+l)/2, (h0+h1)/2-.084, .042), angle).box(
            0, 0, 0, (r-l)/cos(angle)+.089, .159, .124, trim, bevel=.004)
    pitch = atan(.14)
    x = (-3.654+.738)/2
    roof = p.yaw((x, 6.79-.14*(x+3.27), 0), pi/2).tilt((0, 0, 0), pitch)
    pitched(roof, 7.81, 4.392/cos(pitch), A, 19)
    p.box(.772, 6.141, 0, .145, .135, 7.849, trim, bevel=.005)
    p.box(.833, 6.181, 0, .054, .075, 7.885, tone(trim, 1.229))
    p.box(-3.312, 6.557, 0, .105, .213, 7.427, trim)
    cap(p, .524, 3.27, -3.62, 3.03, 5.804, A)
    site.solid(-3.27, .496, -3.62, 3.62, -.042, 6.145)
    site.solid(.496, 3.27, -3.62, 3.03, -.042, 5.792)
    site.solid(-3.693, .862, -3.933, 3.933, 6.048, 6.919)
    site.solid(.492, 3.385, -3.732, 3.147, 5.683, 6.098)
    site.solid(-3.157, .321, 3.608, 4.249, 2.814, 3.014)
    site.solid(-3.047, -.075, 3.613, 4.083, 3.211, 5.807)
    add_row(site, A)
    terrace_finish(p, A)
    return site
