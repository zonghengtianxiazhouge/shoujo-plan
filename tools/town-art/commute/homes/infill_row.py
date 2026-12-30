"""Narrow middle dwelling and the tapered service wing joining the existing workshop."""
from math import atan, cos, pi, sin, tan

from infill_eaves import gallery_finish
from envelope import boards, drain, guard
from infill_parts import DARK, entry_tile, facade, fixed, foot, lamp, light, panel, pitched, tiles
from model import Frame, dot, sub, tone
from infill_joinery import entry as joined_door
from infill_rooms import display


D = dict(id=5, lime=0xEEE3CB, upper=0xF4EBD9, frame=0x56463B, trim=0x454F50,
         wood=0x996344, base=0xABA498, roof=0x546467, crest=0x98634D, glass=0x8AA7AC,
         cloth=(0xCDC5B0, 0xC4C1B4, 0xA2B1B2), blades=(0xC2B49E, 0xADBAAE, 0xD2AD81))
L, R, BACK, FRONT, GALLERY = -7.35, -3.27, -2.16, 2.548, 2.096


def service_wing(site):
    """An angled zinc cap bridges the two survey axes and sheds water to the street."""
    p, trim, wood = site.root, D['trim'], D['wood']
    # Use the shop's actual eastern wall line. The axes differ by .12 rad.
    shop = Frame().yaw((-224.10, 0, -168.20), .062)
    offset = sub(shop.point((2.875, 0, 0)), site.xyz)
    u, v = dot(offset, site.at.x), dot(offset, site.at.z)
    def edge(z):
        return u+(z-v)*tan(.062-site.yaw)
    b, f = -.98, FRONT
    for z, s in ((b, -1), (f, 1)):
        local = sub(site.at.point((edge(z), 0, z)), shop.at)
        assert abs(dot(local, shop.x)-2.875) < .00001
        assert abs(dot(local, shop.z)-(.83422 if s>0 else -2.71933)) < .00002
        q = p.yaw((.5*(edge(z)+L), 0, z), 0 if s>0 else pi)
        w = L-edge(z)
        facade(q, D, -w/2, w/2, 2.477, [], colour=0x604B38, kind='wood')
        foot(q, -w/2, w/2, D)
        boards(q, -w/2+.01, w/2-.01, .364, 2.409, .003, .045, .11, wood, 4)
        if s>0:
            # A shaded ventilation grille above a flush cedar access hatch.
            q.rim(0, 1.105, .052, w-.106, 1.287, .037, .034, D['frame'], 'wood', .004)
            q.box(.196, 1.117, .074, .037, .134, .046, trim, bevel=.006)
            q.box(0, 2.047, .056, w-.154, .416, .033, DARK)
            for j in range(7):
                q.tilt((0, 1.899+.048*j, .09), -.325).box(
                    0, 0, 0, w-.184, .028, .079, tone(wood, 1.112), 'wood', bevel=.003)
        q.box(0, 2.401, .035, w+.019, .097, .123, D['frame'], 'wood', bevel=.004)
    def lid(z):
        return 2.524-(z-b)*.027
    # A single cut sheet. Flash both edges against the two shared walls.
    for y, c, mat in ((0, D['roof'], 'enamel'), (-.123, wood, 'wood')):
        quad = [(x, lid(z)+y, z) for z,x in
                ((b-.132, edge(b-.132)), (f+.141, edge(f+.141)),
                 (f+.141, L), (b-.132, L))]
        p.face(quad if y==0 else quad[::-1], c, mat)
    for z in (b-.132, f+.141):
        p.box((edge(z)+L)/2, lid(z)-.052, z, L-edge(z)+.018, .148, .044, trim, bevel=.004)
    for t in (0., .34, .68, 1.):
        def seam(z):
            return (t*L+(1-t)*edge(z), lid(z)+.009, z)
        p.pipe(seam(b-.14), seam(f+.134), .024 if t in (0., 1.) else .014, trim, n=8)
    # Carry the workshop attic across the tapered bay. Its little louvred
    # gable is recessed behind the lower apron, closing the slit between
    # the clerestory and the new wall without burying either window.
    attic = GALLERY-.055
    def roof(z):
        return 3.087+.353*(z-b)
    for z, s in ((b, -1), (attic, 1)):
        q = p.yaw((.5*(edge(z)+L), 0, z), 0 if s>0 else pi)
        w = L-edge(z)
        facade(q, D, -w/2, w/2, roof(z), [], floor=2.342, colour=0x775239, kind='wood')
        boards(q, -w/2+.005, w/2-.005, lid(z)+.013, roof(z)-.079, .001, .048, .109, wood, 8)
        q.box(0, roof(z)-.101, .038, w, .082, .119, D['frame'], 'wood', bevel=.007)
        if s>0:
            q.rim(.018, 3.71, .057, w-.144, .547, .053, .095, D['frame'], 'wood', .005)
            q.box(.018, 3.71, .051, w-.193, .464, .026, DARK)
            for i in range(7):
                q.tilt((.018, 3.522+i*.061, .107), -.41).box(
                    0, 0, 0, w-.231, .037, .093, tone(wood, .98+.021*i), 'wood')
    for height, colour, mat in ((0, D['roof'], 'enamel'), (-.109, wood, 'wood')):
        quad = [(x, roof(z)+height, z) for z, x in
                ((b-.109, edge(b-.109)), (attic+.108, edge(attic+.108)),
                 (attic+.108, L), (b-.109, L))]
        p.face(quad if height==0 else quad[::-1], colour, mat)
    for z in (b-.109, attic+.108):
        p.box((edge(z)+L)/2, roof(z)-.044, z, L-edge(z)+.024, .153, .045, trim, bevel=.005)
    for t in (.021, .368, .696, .973):
        def folded(z):
            return (t*L+(1-t)*edge(z), roof(z)+.012, z)
        p.pipe(folded(b-.113), folded(attic+.106), .021, trim, n=7)
    site.solid(edge(b), L, b, attic, 2.375, 4.234, adjoining='InfillB')
    # The broad end overlaps only the sealed wall of the workshop.
    site.solid(edge(b), L, b, f, -.042, 2.567, adjoining='InfillB')


def post(p):
    """Brushed brass slot with a projecting rain lip and a working-scale call plate."""
    trim = D['trim']
    entry_tile(p, D)
    p.box(0, 1.236, .041, .175, .242, .091, trim, bevel=.011)
    p.box(0, 1.281, .097, .147, .094, .023, DARK, bevel=.006)
    p.pipe((0, 1.279, .106), (0, 1.279, .126), .031, 0x768588, n=12)
    p.pipe((0, 1.279, .124), (0, 1.279, .13), .022, 0x273A3B, n=12)
    for i in range(3):
        p.box(0, 1.197+.009*i, .089, .11, .005, .013, DARK)
    p.box(0, 1.156, .096, .104, .05, .022, 0xC7AD81, bevel=.004)
    p.box(0, .927, .041, .402, .128, .093, trim, bevel=.008)
    p.box(0, .927, .091, .358, .067, .016, DARK, bevel=.003)
    p.tilt((0, .963, .093), -.463).box(0, -.026, .014, .376, .061, .022,
                                        0xAE895F, bevel=.005)
    for x in (-.159, .159):
        p.pipe((x, .97, .081), (x, .97, .113), .008, 0xDDD1AF, n=7)


def awning(site, adjacent):
    p, trim, wood = site.root, adjacent['trim'], D['wood']
    # Return the existing lintel along the change of frontage. Both decks
    # share a level eaves line; the entrance itself remains free of columns.
    for x0, x1, z0, z1 in ((-5.803, -3.557, FRONT-.035, 3.237),
                           (-3.557, R+.004, FRONT-.035, 4.219),
                           (R+.004, -3.1185, 3.607, 4.219)):
        x, z, w, d = (x0+x1)/2, (z0+z1)/2, x1-x0, z1-z0
        p.box(x, 2.905, z, w, .149, d, D['upper'], 'wall', bevel=.006)
        p.box(x, 2.979, z, w, .042, d+.041, trim, bevel=.004)
        p.box(x, 2.85, z1-.006, w, .041, .039, trim, bevel=.003)
        count = round(d/.108)
        for j in range(count):
            p.box(x, 2.826, z0+(j+.5)*d/count, w-.006, .021, d/count-.004,
                  tone(wood, .97+.059*sin(j)), 'wood')
    p.box(-3.551, 2.945, 3.729, .037, .087, 1.003, trim, bevel=.004)
    p.box(-3.551, 2.853, 3.725, .036, .041, .975, trim, bevel=.004)
    p.box(-4.86, 2.808, 3.032, .692, .027, .128, trim, bevel=.006)
    p.box(-4.86, 2.791, 3.032, .641, .016, .084, 0xECD5AA, 'light', bevel=.004)
    site.solid(-5.806, R, FRONT, 3.267, 2.779, 3.002)
    site.solid(-3.583, -3.117, 3.267, 4.247, 2.811, 3.003)


def gallery(site):
    p, trim, wood = site.root, D['trim'], D['wood']
    front = p.local((0, 0, FRONT))
    facade(front, D, L, R, 2.958, [
        panel(-4.865, .184, 1.248, 2.389, joined_door, house='D'),
        panel(-6.452, 1.036, 1.312, 2.387, display, house='D')])
    foot(front, L, -5.559, D, vent=True)
    foot(front, -4.172, R, D)
    boards(front, -4.14, R-.012, .367, 2.844, .002, .052, .104, wood, 2)
    boards(front, L+.024, -5.601, .364, .923, .001, .042, .108, wood, 1)
    front.box(-6.453, .932, .067, 1.586, .065, .177, D['frame'], 'wood', bevel=.006)
    front.box(-5.647, 1.613, .037, .061, 2.497, .087, D['frame'], 'wood', bevel=.006)
    front.box(-6.455, 2.527, .074, 1.771, .094, .179, trim, bevel=.006)
    front.box(-6.5765, 2.882, .071, 1.547, .164, .184, D['upper'], 'wall', bevel=.009)
    front.box(-6.5765, 2.971, .067, 1.547, .056, .237, trim, bevel=.004)
    post(front.local((-3.822, 0, .051)))
    lamp(front.local((-3.818, 2.106, .051)), trim)
    site.entry(-4.865, 0, 1.808, .78, 0xB8AB95, datum=FRONT)

    # The upper bay steps back below the tree. The copper light shelf and
    # open guard sit on a real knee slab with flashing at the wall return.
    q = p.local((0, 0, GALLERY))
    w, x = R-L, (L+R)/2
    p.box(x, 2.934, (FRONT+GALLERY)/2, w, .117, FRONT-GALLERY+.048, D['upper'], 'wall')
    p.box(x, 3.004, (FRONT+GALLERY)/2, w-.014, .033, FRONT-GALLERY+.047, 0x858981)
    p.box(x, 3.037, GALLERY+.031, w-.016, .072, .075, trim)
    facade(q, D, L, R, 5.61, [
        light(-5.631, 3.248, 2.511, 5.283, 7, .186, pull=.412, light=True, transom=True),
        panel(-3.879, 3.692, .513, 5.233, fixed, cols=1, rows=3, frosted=True)],
        floor=2.931, colour=D['upper'])
    boards(q, -4.254, -4.192, 3.065, 5.478, .001, .039, .059, wood, 2)
    q.box(-5.628, 3.114, .084, 2.977, .154, .176, D['frame'], 'wood', bevel=.007)
    q.box(-5.628, 5.419, .081, 2.967, .119, .176, D['frame'], 'wood', bevel=.007)
    q.box(-5.628, 5.489, .105, 3.058, .047, .231, trim, bevel=.005)
    # Fixed sun screen to one side of the sliding light.
    for i in range(6):
        q.yaw((-7.015+i*.101, 4.276, .146), .316).box(
            0, 0, 0, .059, 2.198, .122, tone(wood, .973+.062*cos(i)), 'wood', bevel=.005)
    q.box(-6.741, 4.389, .061, .615, .038, .05, trim)
    guard(q.local((-5.356, 3.075, .275)), 2.297, trim, wood, 'steel', .818)
    for u in (-6.456, -4.25):
        q.box(u, 3.872, .149, .042, .053, .269, trim)
        q.box(u, 3.141, .176, .046, .048, .234, trim)
        q.box(u, 3.058, .271, .067, .112, .064, trim)
    tiles(q, -7.333, -7.189, 3.063, 5.496, 0x707779, 9, width=.144, stagger=False)
    for s in (-1, 1):
        q.box(-3.882+s*.351, 4.453, .047, .035, 1.775, .135, wood, 'wood', bevel=.004)


def add_row(site, adjacent):
    """Fill the opening west of the terrace without a second wall on the shared edge."""
    p, trim, wood = site.root, D['trim'], D['wood']
    gallery(site)
    gallery_finish(p, D)
    awning(site, adjacent)
    service_wing(site)
    west = p.yaw((L, 0, 0), -pi/2)
    facade(west, D, BACK, FRONT, 2.947, [])
    facade(west, D, BACK, GALLERY, 5.68, [
        panel(1.059, 4.751, 1.556, 5.401, fixed, cols=3, frosted=True)], floor=2.947)
    boards(west, BACK+.041, -.998, .374, 5.493, .001, .046, .144, wood, 3)
    foot(west, BACK, -.98, D)
    drain(west.local((-1.784, 0, .043)), 5.681, .247, trim)
    rear = p.yaw((0, 0, BACK), pi)
    facade(rear, D, -R, -L, 5.61, [
        panel(4.326, 1.436, 1.352, 2.356, fixed, cols=3, frosted=True),
        light(6.241, 1.227, 1.312, 2.333, 2, .39, pull=.101),
        light(5.319, 3.646, 2.315, 5.213, 4, pull=.234, mullions=True)])
    foot(rear, -R, -L, D, vent=True)
    rear.box(5.31, 2.938, .038, 4.077, .108, .104, trim, bevel=.004)
    boards(rear, 6.649, 7.119, 3.024, 5.55, .002, .05, .095, wood, 5)
    # The uphill edge tucks into the existing gable. The downhill collector
    # and elbow lead to the exposed part of the return behind the shop.
    slope = .119
    roof_height = 6.265
    def top(x):
        return roof_height+slope*(x-R)-.104
    for q, l, r, h0, h1 in ((p.local((0, 0, GALLERY)), L, R, top(L), top(R)),
                            (rear, -R, -L, top(R), top(L))):
        q.face([(l, 5.61, 0), (r, 5.61, 0), (r, h1, 0), (l, h0, 0)],
               D['upper'], 'wall', shade=[.57, .57, .421, .421])
        pitch = atan((h1-h0)/(r-l))
        q.roll(((r+l)/2, (h0+h1)/2-.093, .027), pitch).box(
            0, 0, 0, (r-l)/cos(pitch)+.033, .126, .083, trim, bevel=.005)
    eave, ridge = L-.241, R+.017
    mid = (eave+ridge)/2
    roof = p.yaw((mid, roof_height+slope*(mid-R), -.013), -pi/2).tilt((0, 0, 0), atan(slope))
    pitched(roof, 4.781, (ridge-eave)/cos(atan(slope)), D, 13)
    p.box(eave-.039, top(eave)+.019, -.013, .132, .107, 4.837, trim, bevel=.006)
    p.box(R-.031, roof_height+.039, -.017, .081, .147, 4.266, trim, bevel=.005)
    site.solid(L, R, BACK, FRONT, -.042, 3.017)
    site.solid(L, R, BACK, GALLERY, 3.011, 5.683)
    site.solid(eave-.108, R, -2.432, 2.421, 5.557, 6.388)
    site.solid(-6.543, -4.126, GALLERY, GALLERY+.323, 3.022, 3.93)
