"""A single parked blue kei, authored for the carport. Does not replace moving traffic."""
from math import pi
from van_shape import (ALLOY, AXLE, CHROME, CLOTH, FLOOR, INK, LENS, O, PEWTER, SEAL,
                       TRIM, Frame, orb, path, ring, soft, tone, wheel)
from van_body import body
from van_glass import upper
from van_lights import hatch, nose

ANCHOR = (-189.93318, .024, -160.57004, -.238)


def seat(p, rear):
    """Sculpted backrest, contrasting bolsters, separate horseshoe headrest and posts."""
    upholstery = 0x635F5B if rear else 0x776C61
    inset = 0x988B79 if rear else 0xAB9C88
    base = p.tilt((0, .535, .13), -pi/2)
    soft(base, 0, 0, 0, .531, .421, .141, upholstery, CLOTH, .067)
    soft(base, 0, 0, .063, .381, .362, .045, inset, CLOTH, .049)
    back = p.tilt((0, .55, -.081), -.172)
    soft(back, 0, .337, 0, .532, .752, .158, upholstery, CLOTH, .098)
    soft(back, 0, .388, .069, .384, .606, .059, inset, CLOTH, .099)
    for i in range(4):
        soft(back, 0, .448+.052*i, .099, .27, .013, .008, 0x948474, CLOTH,
             .005, steps=2, back=False)
    for sign in (-1, 1):
        roll = back.roll((sign*.204, .324, .096), sign*.047)
        soft(roll, 0, 0, 0, .091, .628, .114, tone(upholstery, 1.09), CLOTH, .044)
        back.pipe((sign*.077, .666, 0), (sign*.077, .828, 0), .009, PEWTER, ALLOY, n=7)
        path(back, [(sign*x, y, z) for x,y,z in ((.171, .123, .123), (.164, .456, .119),
                                                 (.153, .604, .121), (.123, .651, .096))],
             .004, 0xC4B59F, CLOTH, n=5)
    head = back.tilt((0, .851, .006), .212)
    soft(head, 0, 0, 0, .328, .209, .159, tone(upholstery, 1.12), CLOTH, .075, bevel=.054)
    soft(head, 0, -.003, .068, .274, .16, .039, inset, CLOTH, .071)
    soft(head, 0, -.004, -.071, .262, .144, .028, upholstery, CLOTH, .062)


def dashboard(p):
    # A right-hand driver's seat lies on -X, seen from the street looking at the nose.
    sx = -.337
    soft(p, 0, .831, .877, 1.319, .343, .437, 0x38434C, TRIM, .094)
    shelf = p.tilt((0, .981, .866), -pi/2)
    soft(shelf, 0, 0, .034, 1.341, .536, .064, 0x414D53, TRIM, .061)
    # Hooded instruments, visible through the front pane, with detail on the driver's face.
    brow = p.yaw((sx, 1.019, .712), pi)
    soft(brow, 0, 0, 0, .448, .201, .264, 0x313C44, TRIM, .094, bevel=.054)
    soft(brow, 0, -.009, .124, .389, .139, .024, INK, TRIM, .051, back=False)
    for u in (-.082, .082):
        ring(brow, u, -.004, .139, .052, .004, PEWTER, ALLOY, 16, 4)
        brow.roll((u, -.004, .14), .82).box(0, .017, 0, .005, .039, .004, 0xD36A4E, LENS)
    hub = p.yaw((sx, 1.071, .442), pi).tilt(O, -.383)
    hub.pipe((0, 0, -.251), (0, 0, -.015), .042, SEAL, TRIM, n=12)
    ring(hub, 0, 0, 0, .168, .021, 0x222D34, TRIM, 32, 9)
    soft(hub, 0, -.004, 0, .172, .129, .083, 0x323C44, TRIM, .047)
    for angle in (-pi/2, pi/2, pi):
        arm = hub.roll(O, angle)
        soft(arm, 0, .109, 0, .047, .109, .029, 0x373F43, TRIM, .019, steps=2)
        arm.box(0, .111, .015, .022, .097, .009, PEWTER, ALLOY)
    hub.box(0, .001, .043, .04, .011, .006, CHROME, ALLOY)
    panel = p.yaw((0, .951, .653), pi)
    soft(panel, 0, 0, 0, .259, .229, .055, 0x1C252D, TRIM, .025)
    panel.box(0, .041, .029, .217, .092, .009, 0x293E4C, LENS)
    for s in (-1, 1):
        panel.pipe((s*.081, -.066, .023), (s*.081, -.066, .042), .02, PEWTER, ALLOY, n=9)
        for j in range(4):
            panel.box(s*.562, .015+j*.013, 0, .112, .008, .029, 0x1C2027, TRIM)
    p.pipe((.028, .584, .28), (.018, .718, .249), .012, PEWTER, ALLOY)
    orb(p, .018, .731, .247, .031, .043, .039, SEAL, TRIM)


def cabin(p):
    dashboard(p)
    for s in (-1, 1):
        seat(p.local((s*.337, 0, .04)), False)
        seat(p.local((s*.311, -.035, -.875)), True)
        side = p.yaw((s*.638, 0, 0), -s*pi/2)
        side.box(-s*.073, 1.246, -.021, .061, .717, .027, 0x4D5356, TRIM, bevel=.005)
        side.box(-s*.096, 1.327, .006, .039, .385, .009, 0x202730, CLOTH)
        side.box(-s*.096, 1.44, .016, .06, .057, .034, PEWTER, ALLOY, bevel=.007)
        side.tilt((0, .888, 0), -.1).box(0, 0, .04, 1.762, .071, .067, SEAL, TRIM)
        q = p.tilt((s*.324, 1.609, .584), -.161)
        soft(q, 0, 0, 0, .435, .042, .176, 0xC4B6A1, CLOTH, .016)
    # Rear-view mirror, paired thin supports and a smoked lens facing the driver.
    p.pipe((0, 1.657, .654), (0, 1.531, .604), .015, SEAL, TRIM)
    rearview = p.yaw((0, 1.521, .598), pi+.118)
    soft(rearview, 0, 0, 0, .274, .081, .036, SEAL, TRIM, .027)
    soft(rearview, 0, 0, .019, .249, .059, .009, 0x90A6AA, LENS, .022, back=False)
    # Luggage shelf and the top of the divided rear seat.
    p.box(0, 1.012, -1.367, 1.293, .046, .381, 0x43464A, CLOTH, bevel=.009)
    p.box(0, .817, -1.006, 1.121, .46, .147, 0x585350, CLOTH, bevel=.027)


def build_van():
    p = Frame()
    body(p)
    upper(p)
    nose(p)
    hatch(p)
    cabin(p)
    for s in (-1, 1):
        for z in (-AXLE, AXLE):
            wheel(p, s, z)
    return p


def append_van(glb, plans):
    near = [a for a in plans if a[0]=='car3' and abs(a[1]-ANCHOR[0])<.002 and abs(a[3]-ANCHOR[2])<.002]
    assert len(near) == 1 and max(abs(x-y) for x,y in zip(near[0][1:5], ANCHOR)) < .00001
    p = build_van()
    for batch in p.batches.values():
        batch.ids.clear()
    # Ground contact, wheelbase and overall parked envelope, without altering plan.walls.
    points = [v[:3] for b in p.batches.values() for v in b.vertices]
    assert abs(min(y for x,y,z in points)-FLOOR) < .000001
    for s in (-1, 1):
        for axle in (-AXLE, AXLE):
            assert any(abs(y-FLOOR) < .00001 and abs(z-axle) < .086 and .56 < s*x < .787
                       for x,y,z in points)
    assert all(abs(x)<=.8855 and abs(z)<=1.7525 and y<=2.014 for x,y,z in points)
    print('ParkedVan', len(p.batches), 'batches', sum(len(b.indices)//3 for b in p.batches.values()), 'triangles')
    glb.house('ParkedVan', list(ANCHOR[:3]), ANCHOR[3], p)
