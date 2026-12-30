"""Front and tail assemblies of the parked blue runabout. No external typeface."""
from math import cos, pi, sin
from van_shape import (ALLOY, BLUE, CHROME, INK, LENS, O, PAINT, PEWTER, SEAL,
                       TRIM, orb, ring, soft, tone, turn)
from van_body import panels


def plate(q):
    """Enamel plate, folded rim, mounting bolts and our own small raised numerals."""
    q = q.local((0, .489, 1.716))
    soft(q, 0, 0, -.019, .359, .189, .048, SEAL, TRIM, .015)
    soft(q, 0, 0, .008, .344, .175, .014, 0xC08A2C, ALLOY, .009)
    soft(q, 0, 0, .016, .331, .162, .005, 0xF0C461, TRIM, .006, steps=2)
    for x in (-.091, .091):
        q.pipe((x, .057, .017), (x, .057, .023), .008, 0x78693D, ALLOY, n=8)
        q.box(x, .057, .024, .009, .002, .002, INK, TRIM)
    # Plate number 63-16. Strokes have a constant physical width.
    signs = {
        '6': [[(.71, .43), (.45, .52), (-.25, .52), (-.65, .401), (-.81, .16),
               (-.81, -.267), (-.62, -.449), (-.27, -.52), (.34, -.52), (.718, -.41),
               (.811, -.25), (.741, -.089), (.38, .015), (-.27, .015), (-.766, -.122)]],
        '3': [[(-.741, .45), (-.387, .52), (.39, .52), (.78, .398), (.78, .186),
               (.46, .061), (-.159, .014)],
              [(.31, .04), (.742, -.053), (.812, -.258), (.696, -.416),
               (.344, -.516), (-.36, -.516), (-.776, -.414)]],
        '-': [[(-.494, .012), (.493, .012)]],
        '1': [[(-.547, .324), (.071, .521), (.071, -.52)], [(-.503, -.52), (.58, -.52)]]}
    for i, char in enumerate('63-16'):
        x = (i-2)*.057
        for line in signs[char]:
            pts = [(x+u*.024, -.008+v*.076, .02) for u, v in line]
            for a, b in zip(pts, pts[1:]):
                ux, uy = b[0]-a[0], b[1]-a[1]
                k = .0055/(ux*ux+uy*uy)**.5
                dx, dy = -k*uy, k*ux
                q.face([(v[0]+s*dx, v[1]+s*dy, .0203) for v,s in
                        ((a, -1), (b, -1), (b, 1), (a, 1))], INK, TRIM)
            for u, v, _ in pts:
                q.face([(u+.00546*cos(j*pi/4), v+.00546*sin(j*pi/4), .0205)
                        for j in range(8)], INK, TRIM)


def bumper(q, front):
    # The fender corners curl with the pressing. The full width face is
    # discretised along the bend, so no single triangle spans both corners.
    rows = [(.227, 1.605, .672), (.238, 1.677, .697), (.258, 1.707, .706),
            (.279, 1.718, .714), (.36, 1.716, .721), (.412, 1.704, .719),
            (.429, 1.695, .714), (.438, 1.673, .708), (.442, 1.612, .703)]
    us = [(j-12)/12 for j in range(25)]
    panels(q, [[(u*w, y, z-.121*abs(u)**6) for u in us] for y, z, w in rows], 1)
    for s in (-1, 1):
        edge = [(s*w, y, z-.121) for y,z,w in rows]
        panels(q, [[(x-s*.071, y, z-.015), (x, y, z)] for x,y,z in edge], s)
        fog = q.yaw((s*.508, .333, 1.699), s*.167)
        soft(fog, 0, 0, 0, .271, .096, .05, SEAL, TRIM, .043)
        if front:
            lamp = fog.local((s*.027, 0, .025))
            ring(lamp, 0, 0, .003, .035, .0054, PEWTER, ALLOY, 18, 6)
            orb(lamp, 0, 0, .002, .03, .03, .011, 0xDAE2DA, LENS)
            for i in (-1, 0, 1):
                fog.box(-s*.056, i*.015, .027, .065, .006, .007, 0x475162, TRIM)
        else:
            soft(fog, 0, 0, .026, .207, .041, .014, 0xA92927, LENS, .018, back=False)
    soft(q, 0, .242, 1.68, 1.143, .042, .059, 0x2C3641, TRIM, .017)
    if front:
        soft(q, 0, .314, 1.709, .677, .117, .034, 0x101920, TRIM, .036)
        for y in (.287, .314, .341):
            q.box(0, y, 1.727, .621, .008, .008, 0x3C4852, TRIM, bevel=.002)
        for x in (-.251, -.132, .132, .251):
            q.box(x, .317, 1.729, .007, .073, .011, 0x344044, TRIM)
    plate(q)


def lamp(q, s):
    # Shaped headlamp pod, folded black perimeter, silvered reflector cup,
    # projector lens and amber corner repeater. Deliberately unlit in the bay.
    q = q.yaw((s*.514, .735, 1.652), s*.109)
    soft(q, 0, 0, -.009, .351, .191, .127, SEAL, TRIM, .049, bevel=.025)
    soft(q, 0, 0, .049, .328, .168, .029, 0xB7C2C0, ALLOY, .037)
    soft(q, 0, .001, .06, .309, .146, .017, 0x4B5F6F, LENS, .029)
    unit = q.local((-s*.042, .002, .066))
    turn(unit, [(.061, 0), (.064, .008), (.06, .013), (.054, .014),
                (.048, .011), (.033, .004)], CHROME, ALLOY, n=24)
    ring(unit, 0, 0, .013, .059, .0031, 0xF1EECE, LENS, 20, 5)
    orb(unit, 0, 0, .007, .043, .043, .014, 0xB2CBCF, LENS, n=16)
    # Fresnel dimple in the centre of the projector and a short eyebrow.
    orb(unit, 0, 0, .019, .022, .022, .006, 0xEEE9D8, LENS)
    for k in (-1, 1):
        unit.box(-s*.075, k*.028, .008, .028, .027, .012, 0xD6D7CD, LENS, bevel=.005)
    soft(q, s*.092, .026, .071, .104, .069, .012, 0xE5E5D6, LENS, .014, back=False)
    soft(q, s*.094, -.036, .074, .102, .049, .017, 0xE4A040, LENS, .014, back=False)
    for j in range(5):
        x = s*(.061+.017*j)
        q.box(x, -.036, .083, .005, .035, .004, 0xF2C056, LENS)
        q.box(x, .026, .078, .007, .052, .005, 0xB6C3C7, ALLOY)
    q.box(0, .078, .053, .252, .008, .015, CHROME, ALLOY, bevel=.003)


def nose(p):
    bumper(p, True)
    soft(p, 0, .713, 1.675, .723, .247, .074, 0x242E39, TRIM, .051)
    soft(p, 0, .706, 1.711, .671, .206, .015, 0x10181E, TRIM, .036, back=False)
    for i in range(4):
        q = p.tilt((0, .631+.049*i, 1.724), -.146)
        w = .606 if i in (0, 3) else .635
        q.box(0, 0, -.006, w, .023, .019, 0x556775, ALLOY, bevel=.005)
        q.box(0, .007, .004, w-.005, .007, .008, CHROME, ALLOY, bevel=.002)
    for i in (-2, -1, 1, 2):
        p.box(i*.125, .704, 1.717, .008, .179, .014, 0x303B43, TRIM)
    badge = p.local((0, .709, 1.729))
    badge.pipe((0, 0, -.011), (0, 0, .01), .059, 0x263C52, LENS, n=24)
    ring(badge, 0, 0, .009, .054, .006, CHROME, ALLOY, 24)
    for s in (-1, 1):
        badge.roll((s*.018, 0, .011), s*.49).box(0, 0, 0, .014, .056, .008, CHROME, ALLOY, bevel=.003)
        lamp(p, s)


def hatch(p):
    q = p.yaw(O, pi)
    bumper(q, False)
    for s in (-1, 1):
        # The tail lamps follow the rake of the rear corner posts.
        edge = q.tilt((s*.624, 1.043, 1.602), -.226)
        soft(edge, 0, 0, 0, .102, .577, .109, SEAL, TRIM, .036)
        soft(edge, 0, 0, .048, .091, .545, .046, 0xA82622, LENS, .032, back=False)
        soft(edge, 0, .058, .072, .085, .094, .015, 0xDFDFD0, LENS, .019, back=False)
        for j in range(6):
            edge.box(0, -.202+.031*j, .072, .069, .012, .008, 0xD64536, LENS, bevel=.002)
        unit = q.yaw((s*.529, .714, 1.656), s*.11)
        soft(unit, 0, 0, 0, .224, .164, .091, SEAL, TRIM, .033)
        soft(unit, 0, -.027, .042, .205, .089, .032, 0xAF2825, LENS, .02, back=False)
        soft(unit, 0, .045, .041, .196, .046, .027, 0xE2943C, LENS, .014, back=False)
        q.box(s*.395, .713, 1.667, .007, .543, .009, SEAL, TRIM)
    soft(q, 0, .515, 1.67, .463, .158, .042, tone(BLUE, .8), PAINT, .025)
    soft(q, 0, .715, 1.682, .353, .041, .046, PEWTER, ALLOY, .016)
    q.box(0, .694, 1.686, .196, .021, .022, SEAL, TRIM, bevel=.006)
    ring(q, 0, .857, 1.668, .037, .005, CHROME, ALLOY, n=18)
    q.box(0, .857, 1.67, .045, .01, .006, CHROME, ALLOY)
