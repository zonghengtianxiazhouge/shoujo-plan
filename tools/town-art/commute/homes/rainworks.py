"""Eave outlets, continuous elbows, bargeboard returns and ventilated soffits."""
from math import atan2, cos, pi, sin

from model import tone

ZINC = 0x99A09B
COPPER = 0xBB8956


def elbow(q, start, stop, z0, z1, c):
    """A smooth, constant-radius pipe with vertical tangents at both sockets."""
    # Cubic bend in YZ. Rings rotate with the axis throughout the sweep.
    dif = stop-start
    rows = []
    for j in range(13):
        t = j/12
        u = t*t*(3-2*t)
        y = start+dif*t
        z = z0+(z1-z0)*u
        a = atan2((z1-z0)*6*t*(1-t), dif)
        row = []
        for i in range(13):
            theta = 2*pi*(i/12+.25)
            r = .049*sin(theta)
            xy = (.049*cos(theta), y+r*sin(a), z-r*cos(a))
            row.append((xy, .883+.117*cos(theta*2)))
        rows.append(row)
    q.patch(rows, c, 'metal')


def socket(q, y, z, trim):
    q.pipe((0, y-.036, z), (0, y+.036, z), .057, trim, n=12)
    for s in (-1, 1):
        q.pipe((0, y+s*.022, z), (0, y+s*.032, z), .059,
               tone(trim, 1.44), n=12, caps=False)


def downspout(q, style, reach):
    """The original axis and 124 mm stand-off are shared with the cistern diverter."""
    h, c = style['height'], style['trim']
    family = style['id']
    high = h-(.117 if family in (1, 11) else .244 if family == 3 else .155)
    z = .124
    low = high-(.321 if reach < .3 else .562)
    q.pipe((0, -.024, z), (0, low, z), .049, c, n=12, caps=False)
    elbow(q, low, high, z, reach, c)
    socket(q, low, z, c)
    socket(q, high, reach, c)
    # Each eave has its own transition from the rain head to the lower socket.
    if reach <= .3:
        q.box(0, h-.064, reach-.029, .182, .142, .183, c, 'enamel', bevel=.011)
        q.box(0, h-.029, reach-.017, .199, .029, .191, tone(c, 1.347), bevel=.004)
    else:
        q.pipe((0, high-.004, reach), (0, high+.089, reach), .067, c, n=12)
        q.pipe((0, high+.017, reach), (0, high+.04, reach), .084, tone(c, 1.23), n=12)
    # Cast shoe, capped clean-out and two-part stand-off clips at storey heights.
    q.pipe((0, -.031, z), (0, .274, z), .063, tone(c, .68), 'enamel', n=12)
    q.pipe((0, -.019, z), (0, .034, z), .084, tone(c, 1.34), 'slate', n=12)
    q.pipe((0, .253, z), (0, .285, z), .07, tone(c, 1.09), n=12)
    q.pipe((0, .151, z+.021), (0, .151, z+.074), .044, c, n=12)
    q.pipe((0, .151, z+.071), (0, .151, z+.085), .036, ZINC, 'satin', n=8)
    q.box(0, .151, z+.085, .042, .009, .009, c, bevel=.002)
    for y in (.612, 1.946, 3.577, 5.016, 6.432, 7.952):
        if y > low-.074:
            break
        q.box(0, y, .042, .089, .096, .101, c, bevel=.005)
        q.box(0, y, .101, .142, .038, .026, tone(c, 1.158), bevel=.003)
        q.pipe((0, y-.019, z), (0, y+.019, z), .056, ZINC, n=12)
        for sign in (-1, 1):
            x = sign*.059
            q.pipe((x, y, .112), (x, y, .131), .009, ZINC, 'satin', n=6)
    if family in (3, 10, 11):
        # Actual seal collars where the pipe penetrates the secondary eave.
        for y in ((3.046, 5.923) if family == 11 else (2.992,)):
            q.pipe((0, y-.086, z), (0, y+.027, z), .071, c, n=12)
            q.pipe((0, y+.025, z), (0, y+.047, z), .062, ZINC, n=12)


def trough(m, length, style):
    """Open trough centred over both rain heads. The far lip stays within 581 mm."""
    from infill_eaves import gutter
    c, timber = style['trim'], style['id'] == 7
    gutter(m, length, c, max(6, round(length/.841)))
    for s in (-1, 1):
        q = m.local((s*(length/2-.016), -.041, .077))
        q.box(0, -.019, .005, .037, .116, .166, tone(c, .861), bevel=.006)
        q.pipe((s*.015, -.011, .0), (s*.024, -.011, .0), .026,
               COPPER if timber else ZINC, 'satin', n=10)
    for j in (-1, 1):
        x = j*(style['depth']/2-.289)
        m.box(x, -.117, .089, .181, .041, .136, tone(c, .934), bevel=.006)
        m.box(x, -.061, .143, .193, .074, .039, c, bevel=.007)
        for s in (-1, 1):
            m.pipe((x+s*.07, -.062, .16), (x+s*.07, -.062, .17), .009,
                   ZINC, 'satin', n=7)


def gable_trim(u, angle, run, rise, style):
    """Boarding under the rakes and wrapped end-grain protection at both verges."""
    family, wood, c = style['id'], style['wood'], style['frame']
    tiled = family == 7
    metal = style['trim']
    # Cedar lining follows the gable in two bands. The joint sits behind the
    # horizontal tie, clear of each building's different attic ventilator.
    for s in (-1, 1):
        q = u.roll((0, rise, 0), -s*angle)
        for j in range(4):
            q.box(s*(run/2-.023), -.158, .069+j*.105,
                  run-.062, .019, .102, tone(wood, .713+.083*j), 'wood', grain='x')
        # Boxed tail, verge drip return and a parallel rolled soffit edge.
        q.box(s*(run/2-.018), -.167, .548, run-.046, .039, .022,
              tone(c, .913), 'wood', bevel=.004)
        q.box(s*(run/2-.011), -.094, .554, run-.054, .013, .022,
              tone(metal, 1.482), bevel=.002)
        q.box(s*(run-.136), -.061, .563, .189, .212, .037,
              metal, 'enamel', bevel=.009)
        for y in (-.122, -.014):
            q.pipe((s*(run-.142), y, .581), (s*(run-.142), y, .593),
                   .016, COPPER if tiled else ZINC, 'satin', n=9)
        if tiled:
            # Individual ceramic verge tiles with a returned nose, aligned to
            # the courses of the pan tiles. No straight metal rib imitates the course.
            n = round(run/.244)
            step = (run-.156)/n
            for j in range(n):
                x = s*(.081+step*(j+.5))
                col = tone(style['roof'], .947+.08*cos(j*2.52))
                q.section(x, .023, .536, step-.004,
                          [(-.059, -.007), (.019, -.033), (.041, -.021), (.054, .026),
                           (.049, .058), (.028, .074), (-.051, .074), (-.063, .064)], col, 'clay')
                q.box(x+s*(step-.031)/2, .021, .613, .024, .102, .013,
                      tone(col, 1.282), 'clay', bevel=.004)
        else:
            # Expansion clips across the joints of the folded metal flashing.
            for k in range(5):
                x = s*(.329+k*(run-.898)/4)
                q.box(x, .026, .562, .039, .077, .074, tone(metal, 1.34), bevel=.005)
                q.pipe((x, .012, .595), (x, .012, .602), .009, ZINC, 'satin', n=7)
        # Purlin bearings emerge from the wall to the rake and receive a
        # cap and pin. These replace the impression of a floating thin roof.
        for x in ((.722, 2.319, 3.579) if family == 7 else (1.023, 2.247, 3.496)):
            y = rise-x*(sin(angle)/cos(angle))-.251
            if y <= -.078:
                continue
            bracket = u.local((s*x, y, 0))
            bracket.box(0, .002, .183, .125, .164, .387, wood, 'wood', grain='z', bevel=.006)
            bracket.box(0, -.019, .376, .137, .123, .039, c, 'wood', bevel=.007)
            bracket.pipe((0, -.019, .392), (0, -.019, .403), .017, COPPER, 'satin', n=8)
            bracket.box(0, -.086, .062, .103, .123, .142, c, 'wood', bevel=.006)
    if family == 10:
        # Curved hood on the oculus with a copper lip over the existing bevel.
        center = u.local((0, rise*.446, .252))
        strips = []
        for r, z in ((.36, -.027), (.373, -.021), (.374, .011), (.368, .023), (.339, .024)):
            strips.append([((r*cos(t*pi/24), r*sin(t*pi/24), z), 1-.097*sin(t*pi/24))
                           for t in range(25)])
        center.patch(strips, tone(metal, 1.49), 'metal')
        for sign in (-1, 1):
            center.pipe((sign*.356, 0, .022), (sign*.356, 0, .032), .013,
                        COPPER, 'satin', n=10)
    if not tiled:
        crown = u.local((0, rise, .552))
        crown.box(0, .004, .026, .289, .189, .083, style['roof'], bevel=.011)
        crown.box(0, -.117, .005, .129, .223, .068, metal, bevel=.009)
        crown.pipe((0, -.132, .037), (0, -.132, .058), .032, ZINC, 'satin', n=12)
        crown.pipe((0, -.132, .057), (0, -.132, .066), .022, metal, n=8)


def soffit(deck, width, style, depth=.224, reach=1.071):
    """Lapped clear cedar courses with a folded zinc fascia."""
    wood, c = style['wood'], style['trim']
    deck.box(0, -depth+.013, reach/2, width-.064, .03, reach, tone(wood, .424), 'wood')
    n = max(6, round((reach-.064)/.093))
    length = (reach-.064)/n
    for j in range(n):
        deck.box(0, -depth-.004, .043+(j+.5)*length, width-.111, .017,
                 length-.006, tone(wood, .946+.139*cos(j*2.731)), 'wood', grain='x')
    deck.box(0, -depth, reach-.008, width-.052, .036, .052, c, bevel=.005)
    deck.box(0, -depth-.009, reach+.013, width-.074, .011, .025, tone(c, 1.423), bevel=.002)
    for s in (-1, 1):
        x = s*(width/2-.074)
        deck.box(x, -depth, reach/2, .045, .049, reach-.032, c, bevel=.005)
        deck.box(x, -depth+.026, reach+.006, .129, .098, .036, c, bevel=.005)
        deck.pipe((x, -depth+.025, reach+.022), (x, -depth+.025, reach+.033),
                  .011, ZINC, 'satin', n=8)
    for j in range(1, round(width/1.321)):
        x = width*(j/round(width/1.321)-.5)
        deck.box(x, -depth-.012, reach/2, .033, .023, reach-.037, tone(c, .727), bevel=.004)
