"""The writing surface, lamp, display and keyboard keep the seated rig's datums."""
from math import sin, cos, pi

from craft import (BRASS, INK, IVORY, NICKEL, PAPER, TEAL, WALNUT, bezier, column,
                   cushion, disk, lathe, leaf, oval, path, rail, slab)
from ink import preserve
from model import tone


def writing_table(p, f):
    a, b = f.oak, f.walnut
    # Quarter-sawn front edge, radiused solid top and a thinner shadow fascia.
    slab(p, 0, .697, .061, 1.734, .046, .769, a, r=.044, bevel=.006)
    slab(p, 0, .664, .051, 1.694, .023, .732, tone(a, .772), r=.036, bevel=.003)
    p.box(0, .698, .445, 1.628, .009, .003, tone(a, 1.326), 'wood')
    p.box(0, .632, -.264, 1.536, .093, .049, b, 'wood')
    # A routed cable trough ends at the outlet, without crossing the knees.
    p.box(0, .284, -.244, 1.518, .038, .128, b, 'wood', bevel=.005)
    p.box(0, .316, -.291, 1.523, .098, .037, a, 'wood', bevel=.004)
    for s in (-1, 1):
        u = s*.763
        for side in (-1, 1):
            z = .055+side*.299
            foot = p.roll((u, 0, z), s*.036).tilt((0, 0, 0), -side*.036)
            lathe(foot, [(.012, .027), (.042, .03), (.543, .04),
                         (.588, .042), (.658, .041)], b, 'wood', 12, True)
            column(foot, 0, .005, 0, .03, .038, BRASS, 'satin', 12)
            column(foot, 0, 0, 0, .029, .007, INK, 'enamel', 12)
        p.box(u-.008*s, .214, .055, .046, .049, .603, a, 'wood', bevel=.004, grain='z')
        p.box(u-.008*s, .251, -.242, .063, .117, .069, b, 'wood', bevel=.007)
        for q in (-1, 1):
            p.box(s*.603+.174*q, .604, .056, .029, .103, .616, b, 'wood')
        p.box(s*.603, .557, .056, .384, .016, .623, tone(a, .664), 'wood')
        leaf(p, s*.603, .602, .372, .396, .1, .027, tone(a, .943), r=.013)
        rail(p.local((s*.603, .6, .385)), .148, reach=.024, r=.005)
        disk(p, s*.766, .602, .384, .009, .004, BRASS, 'satin', 9)
    # The tall drying board, photographs, pinboard, camera, stationery
    # and books on the upper shelf are retained, supported at their exact levels.
    for i, y in enumerate((1.345, 1.706)):
        slab(p, .549, y, -.247, .614, .028, .227, a, r=.011, bevel=.003)
        for u in (.302, .806):
            p.box(u, y-.107, -.35, .043, .214, .026, f.hue, 'enamel', bevel=.004)
            p.box(u, y-.023, -.251, .041, .019, .204, f.hue, 'enamel', bevel=.004)
            p.pipe((u, y-.19, -.342), (u, y-.026, -.17), .008, BRASS, 'satin', n=8)
            disk(p, u, y-.151, -.337, .008, .006, NICKEL, 'satin', 7)
    x = .263
    volumes = (0x9D7D5B, 0xB28F77, 0x606F81, 0x71746B, 0x9C7357)
    for i in range(15):
        w = (.026, .044, .036, .021, .038)[i%5]
        height = .19+.095*abs(cos(i*1.654+f.index))
        col = volumes[(i+f.index)%5]
        q = p.local((x+w/2, 1.359, -.237+.012*sin(i*.979)))
        q.box(0, height/2, 0, w-.002, height, .171, col, 'fabric', bevel=.002)
        q.box(0, height-.003, -.002, w-.006, .008, .164, PAPER, 'fabric')
        q.box(0, height*.687, .086, w*.624, .041, .003, IVORY, 'fabric')
        for y in (.025, height-.024):
            q.box(0, y, .087, w-.002, .004, .003, BRASS, 'satin')
        x += w


def task_light(p, f):
    """Weighted base, articulated parallel arms, knuckles, cable and spun reflector."""
    c = (0x34625A, 0x754937, 0x915862, 0x345560)[f.index]
    base = p.local((-.779, .72, -.165))
    slab(base, 0, .022, 0, .143, .044, .166, c, 'enamel', r=.032)
    column(base, 0, .043, .007, .031, .023, BRASS, 'satin', 16)
    column(base, .029, .043, .052, .011, .007, NICKEL, 'satin', 10)
    joints = ((-.779, .785, -.158), (-.817, 1.21, -.222), (-.592, 1.408, -.055))
    for i, (a, b) in enumerate(zip(joints, joints[1:])):
        for sign in (-1, 1):
            arm = p.local((sign*.017, 0, 0))
            arm.pipe(a, b, .008, tone(c, .927), 'metal', n=9)
        p.pipe(a, b, .004, BRASS, 'satin', n=8)
    for x, y, z in joints:
        p.pipe((x-.031, y, z), (x+.031, y, z), .021, c, n=12)
        p.pipe((x-.034, y, z), (x+.034, y, z), .011, BRASS, 'satin', n=10)
        p.pipe((x-.036, y, z), (x+.036, y, z), .007, INK, n=6)
    cable = list(bezier((-.781, .722, -.226), (-.843, .591, -.422),
                        (-.797, .287, -.348), (-.699, .314, -.254), 16))
    path(p, cable, .004, INK, 'enamel', 6)
    lamp = p.local((-.592, 1.206, -.053))
    lathe(lamp, [(.008, .127), (.011, .135), (.023, .136), (.037, .129), (.132, .077),
                 (.148, .066), (.157, .051), (.198, .039), (.208, .024)], c, 'enamel', 28, True)
    column(lamp, 0, .011, 0, .137, .009, BRASS, 'satin', 32)
    column(lamp, 0, .005, 0, .126, .007, IVORY, 'enamel', 28)
    column(lamp, 0, -.001, 0, .111, .0065, 0xFFEBB3, 'light', 28)
    for i in range(10):
        t = i*2*pi/10
        q = lamp.yaw((0, .162, 0), t)
        q.box(0, .009, .048, .006, .019, .004, INK, 'enamel', bevel=.001)


def display(p, f):
    """Monitor face leaves the original authored plant plate and captions unobstructed."""
    m = p.local((-.12, 1.061, -.227))
    ink = tone(f.hue, .413)
    slab(p, -.097, .73, -.206, .289, .02, .158, ink, 'metal', r=.023, bevel=.004)
    leaf(p, -.107, .84, -.257, .069, .218, .039, tone(ink, 1.443), 'metal', r=.012)
    p.box(-.104, .87, -.228, .021, .117, .019, NICKEL, 'satin', bevel=.002)
    leaf(m, 0, 0, -.022, .548, .344, .052, ink, 'enamel', r=.018)
    leaf(m, 0, .005, .005, .53, .304, .011, 0x172324, 'metal', r=.011)
    m.box(0, .005, .013, .517, .293, .007, 0x456069, 'enamel')
    m.box(.054, -.002, .021, .394, .273, .01, 0xB8CFC3, 'enamel')
    m.box(.058, -.002, .0315, .287, .25, .012, 0xEADBBE, 'enamel', bevel=.001)
    m.box(.141, .091, .038, .029, .064, .002, 0xC26A56, 'fabric')
    for i in range(4):
        m.box(-.222, .09-.027*i, .018, .047, .005, .003, 0xE5CEA4, 'enamel')
        m.box(-.251, .09-.027*i, .018, .007, .008, .003, 0xDFA066, 'enamel')
    for i in range(4):
        disk(m, .219-i*.012, -.159, .003, .0026, .003,
             0xC8D9B0 if i==0 else NICKEL, 'enamel', 7)
    # Real rear vent, VESA back and cable to the wall channel.
    leaf(m, 0, 0, -.054, .238, .187, .033, ink, 'metal', r=.022)
    for i in range(23):
        m.box((i-11)*.015, .126, -.049, .006, .031, .004, INK)
    wire = list(bezier((-.128, .826, -.264), (-.118, .761, -.441),
                       (.086, .28, -.326), (.289, .294, -.244), 18))
    path(p, wire, .0047, INK, 'enamel', 6)


def keyboard(p):
    """Physical stagger, modifier widths, printed key legends and sculpted shell."""
    slab(p, -.105, .729, -.058, .326, .018, .126, 0x334D56, 'enamel',
         r=.009, bevel=.003)
    p.box(-.105, .738, -.058, .319, .003, .12, INK, 'enamel')
    rows = [
        [1]*13+[2],
        [1.5]+[1]*12+[1.5],
        [1.75]+[1]*11+[2.25],
        [2.25]+[1]*10+[2.75],
        [1.25,1.25,1.25,1,5,1,1.25,1.25,.875,.875],
    ]
    for j, widths in enumerate(rows):
        left = -.105-.01905*7.5
        for i, u in enumerate(widths):
            x, z = left+.01905*u/2, -.086+.0198*j
            left += .01905*u
            colour = 0x9B563A if i==0 and j==0 else 0x507479 if 1<u<5 else 0xD7DFD4
            p.tilt((x, .74166, z), -pi/2).box(0, 0, 0, u*.01905-.0015, .0178, .007,
                                            colour, 'enamel', bevel=.0014)
        assert abs(left-(-.105+.01905*7.5))<1.e-6
    for i in range(12):
        x = -.218+.01905*i+.009*(i//4)
        p.box(x, .742, -.107, .0168, .008, .013,
              (0x718987,0xCACEc1,0xA8B5A8)[i//4], 'enamel')
        p.box(x, .746, -.107, .004, .001, .002, INK, 'enamel')
    column(p, .034, .737, -.107, .009, .011, BRASS, 'satin', 14)
    preserve(p, 'legends')
    path(p, list(bezier((-.105, .731, -.115), (-.026, .812, -.152),
                        (-.111, .78, -.199), (-.105, .748, -.22))), .0025, INK, 'enamel', 6)
    slab(p, .169, .7215, -.047, .143, .003, .194, 0x3E626C, 'fabric', r=.013)
    oval(p, .169, .737, -.048, .034, .023, .057, 0xA6AAA0, 'enamel', 18)
    p.pipe((.163, .756, -.069), (.175, .756, -.069), .007, INK, 'enamel', n=12)


def stationery(p):
    # A small flower-folio and pencil at the left. Keep the broad front strip
    # of the desktop clear for the actual writing animation.
    q = p.yaw((-.623, .72, .141), -.046)
    for y in (.003, .021):
        slab(q, 0, y, 0, .168, .006, .219, TEAL, 'fabric', r=.008)
    q.box(0, .012, 0, .161, .012, .209, PAPER, 'fabric')
    q.box(.058, .018, 0, .009, .018, .222, INK, 'fabric')
    q.box(-.013, .024, -.052, .082, .002, .041, IVORY, 'fabric')
    for i in range(3):
        q.box(-.013, .025, -.06+i*.008, .052-.007*i, .001, .002, 0x8F6245, 'enamel')
    q.box(.011, .014, .122, .008, .002, .043, 0xAC6F42, 'fabric')
    p.pipe((-.481, .725, .061), (-.474, .725, .187), .005, WALNUT, 'wood', n=7)
    p.pipe((-.474, .725, .187), (-.472, .725, .207), .004, BRASS, 'satin', n=7)
    column(p, .431, .72, -.029, .047, .114, 0x596B77, 'enamel', 16)
    column(p, .431, .828, -.029, .049, .009, BRASS, 'satin', 16)
    column(p, .431, .836, -.029, .042, .002, INK, n=16)
    for i in range(10):
        t = i*2.4
        a = (.431+.029*cos(t), .79, -.029+.029*sin(t))
        b = (.431+.059*cos(t), .925+.039*sin(t), -.029+.066*sin(t))
        p.pipe(a, b, .004, (PAPER, TEAL, WALNUT, 0xA95748)[i%4], 'wood', n=6)


def study(f):
    f.assert_footprint('studyTable', 1.734, .762, .72, .061)
    p = f.mount('studyTable')
    writing_table(p, f)
    task_light(p, f)
    display(p, f)
    keyboard(p)
    stationery(p)
    for x, y, z, yaw in f.items['teaSeat']:
        chair(f.root.yaw((x, y, z), yaw), f)


def chair(q, f):
    """A tapered bentwood back returns to the upholstered 433 mm seat."""
    c, wood = f.seat, f.walnut
    slab(q, 0, .349, .041, .404, .049, .379, wood, r=.038, bevel=.004)
    for s in (-1, 1):
        for a in (-1, 1):
            m = q.roll((s*.178, 0, a*.176), .05*s).tilt((0, 0, 0), -.066*a)
            lathe(m, [(.003, .015), (.034, .017), (.282, .021), (.355, .024)], wood, 'wood', 10)
            column(m, 0, 0, 0, .016, .013, INK, 'enamel', 10)
        q.box(s*.162, .258, .004, .019, .022, .334, wood, 'wood', grain='z')
        path(q, list(bezier((s*.167, .317, .144), (s*.158, .499, .178),
                            (s*.181, .708, .243), (s*.172, .848, .221))),
             .019, f.oak, 'wood', 9)
    q.box(0, .257, -.093, .335, .022, .025, wood, 'wood')
    cloth = q.local((0, .401, .051))
    cushion(cloth, .428, .061, .395, c, tone(c, 1.29), radius=.051)
    # A curved laminated plywood back. Narrow end grain bands follow the bend.
    for z in (.196, .233):
        rows = []
        for t in (-1, -.81, .816, 1):
            row = []
            for j in range(19):
                u = j/9-1
                y = .791+t*.067+.008*(1-u*u)
                row.append(((u*.21, y, z-.043*u*u+.009*t), .837+.117*(1-u*u)))
            rows.append(row if z>.2 else row[::-1])
        q.patch(rows, f.oak, 'wood')
    for j in range(18):
        a, b = j/9-1, (j+1)/9-1
        for t in (-1, 1):
            def point(u, z):
                return u*.21, .791+t*.067+.008*(1-u*u), z-.043*u*u+.009*t
            q.face([point(a, .196),point(a, .233),point(b, .233),point(b, .196)][::t],
                   tone(f.oak, 1.11), 'wood')
    for s in (-1, 1):
        q.box(s*.209, .791, .1715, .009, .134, .037, f.oak, 'wood', bevel=.003)
        disk(q, s*.172, .788, .201, .007, .014, BRASS, 'satin', n=9)
