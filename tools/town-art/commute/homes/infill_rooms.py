"""Recessed interiors seen from the shopfront, street bay and northern lane."""
from math import cos, pi, sin
from random import Random

from infill_joinery import BRONZE, PATINA, diamond, frame
from model import tone
from openings import reveal
from planters import leaf, shoot
from rooms import curtain, lamp, stack, vessel

TEAL = 0x597F79
INK = 0x222D32
PEWTER = 0xB7BBAC


def pendant(p, drop, shell, radius=.176):
    """Spun steel shade with a rolled lip and its own frosted diffuser."""
    p.pipe((0, -.047, 0), (0, .008, 0), .055, 0x5A5246, n=12)
    p.pipe((0, -.031, 0), (0, -.05-drop, 0), .007, INK, 'fabric', n=6)
    q = p.local((0, -.18-drop, 0))
    q.pipe((0, .101, 0), (0, .177, 0), .029, BRONZE, 'satin', n=12)
    vessel(q, [(0, radius*.991), (.009, radius), (.016, radius*.973),
               (.035, radius*.823), (.096, radius*.35), (.122, .033)], shell, 'enamel', 20)
    q.pipe((0, -.002, 0), (0, .009, 0), radius*.942, 0xF4D4A8, 'light', n=20)
    vessel(q, [(-.066, .016), (-.054, .044), (-.032, .055), (.004, .053)],
           0xF8D7A7, 'light', 12)


def planting(p, seed):
    """A ficus in a slip-cast pot. Tilt the outer leaves toward the glass."""
    rng = Random(seed)
    vessel(p, [(0, .092), (.014, .092), (.03, .105), (.173, .13), (.216, .134),
               (.222, .116), (.204, .115)], 0xC5AE8A, 'clay', 14)
    p.pipe((0, .175, 0), (0, .201, 0), .118, 0x514231, 'stone', n=14)
    for i in range(4):
        a = i*2.4+seed
        stem = shoot(p, (0, .191, 0), (.12*cos(a), rng.uniform(.288, .554), .108*sin(a)),
                     (.042*sin(a), .039, -.021), 0x76664A, 8, .007)
        for j, base in enumerate(stem[3:]):
            angle = a+(1.183 if j%2 else -.991)
            branch = shoot(p, base, (.043*cos(angle), .046, .044*sin(angle)),
                           (.005, .015, .001), 0x688150, 2, .004)
            leaf(p, branch[-1], angle, rng.uniform(.094, .177), rng.uniform(-.338, .46),
                 rng.choice((0x53774D, 0x46663F, 0x759756, 0x87A761)), rng, False)


def source(p, w, h, d, colour):
    """Broad shaded backdrop. The return panels close the space at oblique angles."""
    reveal(p, w, h, d, tone(colour, .638), 'wood')
    p.plane(0, 0, -d, w, h, colour, 'light', shade=[.319, .453, .755, .643],
            uv=[(.064, .175), (.928, .118), (.927, .775), (.084, .846)])


def workshop_room(p, w, h, style):
    """One room behind both sliding leaves, extending to a wall of cabinetmaking tools."""
    wood, dark = style['wood'], style['frame']
    d = 1.547
    source(p, w, h, d, 0xBA9C75)
    # A low bench for a frame in progress, laid out diagonally below the glass.
    bench = p.local((0, -.291, -.716))
    bench.box(0, -.121, 0, w-.204, .151, .359, dark, 'wood')
    bench.box(0, 0, 0, w-.089, .123, .541, wood, 'wood', bevel=.009)
    for i in range(9):
        x = (i-4)*.219
        bench.pipe((x, .058, .154), (x, .063, .154), .014, 0x4D3628, 'wood', n=8)
    door = bench.yaw((-.583, .459, -.014), .224).tilt((0, 0, 0), -.158)
    frame(door, .751, .796, .049, .047, 0xC99F6D)
    diamond(door.local((0, .209, .009)), .663, .187, 4, 0xC99F6D)
    for i in range(5):
        door.box((i-2)*.107, -.121, -.003, .019, .489, .028, 0xC6A47B, 'wood', grain='y')
    door.box(0, .103, -.001, .662, .029, .034, 0xB98C59, 'wood')
    for x in (-.841, -.328):
        bench.pipe((x, .067, -.179), (x, .407, -.032), .016, dark, 'wood', n=6)
    # Dovetailed wall cabinet with turned tool hafts standing clear of their blades.
    rear = p.local((0, 0, -d))
    rear.box(0, .634, .027, w-.061, .069, .077, dark, 'wood')
    rear.box(0, -.163, .136, w-.183, .058, .306, dark, 'wood', bevel=.004)
    rear.box(.214, .321, .081, .909, .081, .14, wood, 'wood', bevel=.005)
    for j in range(6):
        x = -.118+j*.131
        end = .498+.064*sin(2*j)
        r = .023+.004*(j%3)
        q = rear.local((x, .336, .153))
        q.box(0, -.025, .007, .082, .045, .013, PATINA, 'satin', bevel=.004)
        q.box(0, -.196, -.037, .026+.006*(j%4), .296+.071*sin(j), .019, 0x7C8788, 'metal')
        q.pipe((0, -.077, -.037), (0, .026, -.037), .016, BRONZE, 'satin', n=8)
        vessel(q.local((0, .013, -.037)),
               [(0, .018), (.024, r), (end-.378, r*1.07), (end-.339, r*.861)],
               tone(0xA26542, .94+.181*(j%3)), 'wood', 8)
        q.pipe((0, end-.325, -.037), (0, end-.311, -.037), r*.935, INK, n=8)
    for j in range(4):
        rear.box(-1.056+j*.193, .246, .105, .159, .771, .158,
                 tone(wood, .866+.12*sin(j*2)), 'wood', bevel=.004, grain='y')
    for j in range(3):
        rear.box(.978, .323+j*.268, .089, .461, .036, .244, dark, 'wood')
        for k in (-1, 1):
            rear.box(.977+k*.097, .413+j*.268, .12, .177, .129, .172,
                     0xAD896B if j!=1 else 0x718379, 'reed', bevel=.009)
    for j in range(4):
        q = bench.yaw((.589+.019*sin(j), .081+.042*j, -.016), .127*sin(4*j))
        q.box(0, 0, 0, .737-.071*j, .04, .181, tone(wood, .86+.137*j), 'wood', bevel=.004)
    pendant(p.local((.493, h/2, -.592)), .129, 0x4B645B, .202)
    # Clamping jaw and a bronze lead screw at the end of the bench.
    bench.box(.832, .065, .133, .167, .131, .167, INK, bevel=.006)
    bench.pipe((.832, .076, .206), (.832, .076, .309), .021, PEWTER, n=9)
    bench.pipe((.798, .017, .309), (.88, .162, .309), .009, BRONZE, 'satin', n=7)


def casing(p, w, h, style, cols, transom, wood):
    c = style['trim']
    mat = 'wood' if wood else 'metal'
    frame(p.local((0, 0, -.105)), w, h, .047, .109, tone(c, .734), mat)
    frame(p.local((0, 0, -.026)), w-.046, h-.046, .034, .056, c, mat)
    frame(p.local((0, 0, .016)), w+.114, h+.101, .069, .053,
          style['frame'] if wood else c, mat, .006)
    frame(p.local((0, 0, .041)), w+.102, h+.092, .014, .011, tone(c, 1.202), mat, .002)
    for j in range(1, cols):
        x = (j/cols-.5)*(w-.08)
        p.box(x, 0, -.056, .048 if j==1 else .033, h-.073, .089, c, mat,
              bevel=.004, grain='y')
        p.box(x, 0, -.012, .021, h-.088, .024, tone(c, 1.386), mat, bevel=.003)
    # One plane shared by all matching lights. Applied bars sit on the exterior.
    p.plane(0, 0, -.099, w-.084, h-.084, style['glass'], 'glass', shade=[.592, .623, .987, .962])
    if transom:
        p.box(0, h/2-transom, -.038, w-.071, .042, .084, c, mat, bevel=.004)
    p.box(0, -h/2-.033, .038, w+.16, .049, .171, c, mat, bevel=.005)
    p.box(0, -h/2-.045, .124, w+.183, .027, .022, tone(c, 1.352), bevel=.003)
    for s in (-1, 1):
        p.box(s*(w/2+.071), -h/2-.027, .049, .022, .064, .185, c)


def display(p, w, h, style, *, house):
    """Glazed display opening. Shelf, deck and shelves have independent depth."""
    wood = style['wood']
    shop = house=='B'
    d = .933 if shop else .742
    casing(p, w, h, style, 3 if shop else 2, .212 if shop else .242, shop)
    source(p, w, h, d, 0xB6AD92 if shop else 0xB7AA96)
    q = p.local((0, -h/2, -.437))
    q.box(0, .041, -.014, w-.034, .082, .384, wood, 'wood', bevel=.006)
    if shop:
        # Several finishes of the same turned form, visible through the joinery.
        for j in range(4):
            x = (j-1.5)*.33
            a = q.local((x, .084, -.059+.053*sin(j*3.749)))
            color = (0xB37042, 0x7EAB9E, 0xB59369, 0xBEA274)[j]
            if j in (0, 3):
                for k in range(1 if j==0 else 3):
                    vessel(a.local((0, .04*k, 0)),
                           [(0, .056), (.021, .057), (.037, .086), (.064, .108),
                            (.112, .119), (.114, .102), (.061, .072)],
                           tone(color, .93+.076*k), 'wood', 14)
            elif j == 1:
                vessel(a, [(0, .056), (.021, .071), (.037, .085), (.094, .103),
                           (.152, .096), (.194, .063), (.209, .052), (.281, .052),
                           (.283, .042), (.261, .042)], color, 'clay', 14)
            else:
                vessel(a, [(0, .113), (.087, .113), (.095, .105), (.134, .109),
                           (.141, .104), (.144, .041), (.171, .048)], color, 'wood', 14)
                a.pipe((0, .169, 0), (0, .172, 0), .048, PATINA, 'satin', n=14)
        q.box(0, .517, -.293, w-.024, .038, .261, 0x77553D, 'wood')
        for j in range(4):
            q.box(.14+.096*j, .661, -.311, .081, .24, .129,
                  tone(TEAL, .686+.194*j), 'reed')
    else:
        # Breakfast nook. Offset crockery and a low brass pendant under the shelf.
        q.box(0, .668, -.133, w-.025, .044, .298, tone(wood, .836), 'wood')
        for j in range(3):
            m = q.local((-.377+.225*j, .691, -.142))
            vessel(m, [(0, .041), (.011, .059), (.021, .082), (.111, .093),
                       (.122, .086), (.125, .076)], 0x9BBAAB if j==1 else 0xD1B48D, 'clay')
        lamp(q.local((.267, .083, 0)))
        stack(q.local((-.238, .083, -.02)), 4)
        p.box(0, -.099, -.031, w-.087, .034, .062, style['frame'], 'wood')


def room_window(p, w, h, style, *, house):
    """The south bay houses a record shelf. Across the lane is a bright reading desk."""
    wood, trim = style['wood'], style['trim']
    south = house=='A'
    # Stop short of the west stairwell and the side reveal of the adjacent volume.
    d = 1.256 if south else 1.114
    casing(p, w, h, style, 2, .324 if south else .261, False)
    source(p, w, h, d, 0xB19F81 if south else 0xB0A998)
    curtain(p, w, h, 0xDCCFBA if south else 0xD3D9CE, 4 if south else 2,
            .52 if south else .574, False)
    mat = style['frame']
    q = p.local((0, -h/2, -.773 if south else -.693))
    q.box(0, .264, 0, w-.152, .055, .435, wood, 'wood', bevel=.007)
    q.box(0, .101, 0, w-.221, .221, .319, tone(wood, .768), 'wood')
    for x in (-.23*w, .23*w):
        q.box(x, .147, .159, .437*w, .141, .033, tone(wood, .903), 'wood', bevel=.005)
        q.box(x, .147, .184, .097, .019, .038, BRONZE, 'satin', bevel=.004)
    rear = p.local((0, 0, -d))
    if south:
        # A wooden speaker, recessed cones and a crate of sleeved records.
        speaker = q.yaw((.23, .296, .014), -.157)
        speaker.box(0, .229, 0, .239, .457, .218, 0x835338, 'wood', bevel=.009)
        speaker.box(0, .228, .111, .209, .423, .017, 0x454749, 'reed', bevel=.007)
        for height, radius in ((.143, .085), (.342, .048)):
            speaker.pipe((0, height, .117), (0, height, .128), radius, 0x957C53, 'satin', n=16)
            speaker.pipe((0, height, .123), (0, height, .131), radius*.867, INK, 'fabric', n=16)
            speaker.pipe((0, height, .129), (0, height, .137), radius*.344, 0x5D6768, n=10)
        crate = q.local((-.154, .293, -.031))
        crate.box(0, .127, 0, .411, .253, .282, 0x705442, 'wood')
        crate.box(0, .18, .144, .166, .038, .014, 0x453D35)
        for j in range(13):
            t = (.022*j-.133)
            sleeve = crate.roll((t, .222, -.009), -.08+.07*cos(j))
            sleeve.box(0, .117, 0, .017, .223+.027*sin(j), .24,
                       (0x9E7555, 0xCCB66E, 0x527F78, 0xBD8261, 0x617077)[j%5], 'fabric')
        planting(q.local((-.571, .295, -.028)), 79)
        pendant(p.local((-.073, h/2, -.683)), .298, TEAL, .19)
        rear.box(.271, .215, .067, .772, .025, .173, trim, 'wood')
        rear.box(.274, .455, .074, .305, .437, .042, 0x996647, 'wood')
        rear.box(.274, .455, .098, .265, .399, .015, 0x9DB19C, 'reed')
        rear.pipe((.242, .539, .106), (.242, .539, .119), .061, 0xE1B989, 'clay', n=18)
    else:
        # A jointed task lamp, upright books, an open folio and an old cabinet.
        arm = q.local((-.397, .292, -.021))
        arm.pipe((0, 0, 0), (0, .031, 0), .099, 0x42645F, 'enamel', n=16)
        pts = [(0, .029, 0), (-.087, .351, -.044), (.157, .564, .031)]
        for a, b in zip(pts, pts[1:]):
            for offset in (-.019, .019):
                arm.local((0, 0, offset)).pipe(a, b, .009, 0x646150, 'metal', n=7)
        for x,y,z in pts:
            arm.pipe((x, y, z-.039), (x, y, z+.039), .024, BRONZE, 'satin', n=9)
        cone = arm.roll((.213, .468, .031), .497)
        vessel(cone, [(0, .127), (.013, .129), (.095, .057), (.147, .034)], 0x608179, 'enamel')
        cone.pipe((0, -.004, 0), (0, .008, 0), .119, 0xEBD193, 'light', n=12)
        stack(q.local((.211, .296, .012)), 5)
        for s in (-1, 1):
            book = q.roll((-.114+s*.094, .318, .032), s*.137)
            book.box(0, 0, 0, .19, .025, .218, 0xE9E1C3, 'fabric', bevel=.003)
        for y in (-.338, .163, .649):
            rear.box(0, y, .101, w-.017, .043, .228, 0x7D5B41, 'wood')
        stack(rear.local((-.258, .186, .104)), 1)
        vessel(rear.local((.232, .192, .089)), [(0, .06), (.129, .076), (.154, .054), (.225, .044)], TEAL)
    # Slim exterior weathering strips are physical, including the rolled ends.
    p.box(0, h/2-.075, .021, w-.041, .039, .07, mat, 'wood', bevel=.004)
    for s in (-1, 1):
        p.box(s*.046, -.196, -.016, .016, .166, .049, trim, bevel=.003)
