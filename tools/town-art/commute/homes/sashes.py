"""Weathered sills, gravity catches and sliding hardware on the plan houses."""
from math import cos, sin

from model import tone


NICKEL = 0xB6BBAF
BRASS = 0xB58A54
SEAL = 0x282D2C


def crescent(q, trim, timber, near):
    """Half-moon catch on the meeting stile. Pivot at the centre of the boss."""
    plate, handle = (BRASS, 0x9D744E) if timber else (NICKEL, 0x859892)
    q.box(0, 0, .007, .028, .14, .02, tone(trim, 1.388), 'enamel', bevel=.004)
    q.box(.013, .025, .013, .041, .059, .021, plate, 'satin', bevel=.005)
    q.pipe((0, .014, .021), (0, .014, .036), .019, handle, 'satin', n=10)
    q.pipe((0, .014, .035), (0, .014, .039), .01, plate, 'satin', n=8)
    q.roll((-.035, .002, .028), .34).box(
        0, 0, 0, .076, .014, .017, handle, 'satin', bevel=.003)
    q.roll((-.074, -.011, .03), .229).box(
        0, 0, 0, .042, .02, .019, trim, 'enamel', bevel=.004)
    if not near:
        return
    # Rolled crescent and keeper. The lips curl into the opposite leaf.
    q.box(-.026, .013, -.016, .026, .061, .049, handle, 'satin', bevel=.004)
    q.box(-.022, .013, .007, .017, .046, .012, plate, 'satin', bevel=.002)
    arcs = []
    for i in range(9):
        t = -1.237+i*.311
        arcs.append([((r*cos(t), .014+r*sin(t), .029), 1-.085*i/8)
                     for r in (.016, .028-.004*i/8)])
    q.patch(arcs, plate, 'satin')
    for y in (-.052, .057):
        q.pipe((0, y, .016), (0, y, .022), .006, plate, 'satin', n=8)
        q.box(0, y, .022, .008, .002, .001, SEAL)


def runners(p, w, h, style, external, hood):
    """Felt-lined pull pockets, weeps, end stops and a replaceable sill nose."""
    trim, family = style['trim'], style['id']
    # Y is absolute house height inside the authoring frame, before registration.
    near = p.at[1] < 2.72
    sill = -h/2-.041
    timber = family in (5, 7)
    crescent(p.local((.009, -.046, -.058)), trim, timber, near)
    p.box(0, sill+.014, .159, w+.133, .009, .007,
          tone(trim, 1.67), 'metal', bevel=.002)
    p.section(0, sill+.059, .013, w-.047, [(-.016, -.041), (.01, -.041), (.01, .004),
                                          (.001, .028), (-.013, .031)], tone(trim, .647))
    for sign, z in ((-1, -.058), (1, -.094)):
        x = sign*(w/2-.077)
        # A cupped finger pull is recessed in each outer stile.
        grip = p.local((x, -.077, z))
        grip.box(0, 0, .004, .027, .182, .014, tone(trim, 1.412), bevel=.004)
        grip.box(0, 0, .012, .018, .142, .006, SEAL, 'enamel', bevel=.003)
        grip.box(sign*.009, 0, .019, .007, .124, .011,
                 BRASS if timber else NICKEL, 'satin', bevel=.002)
        # Drainage slots are below the outside blind's rail when fully extended.
        u = sign*(w/2-.149)
        p.box(u, sill-.002, .159, .068, .011, .004, SEAL, 'enamel')
        p.box(u, sill+.005, .163, .074, .006, .009, trim, bevel=.002)
        if near:
            p.pipe((x, .002, z+.009), (x, .002, z+.014), .005, NICKEL, 'satin', n=6)
            p.pipe((x, -.157, z+.009), (x, -.157, z+.014), .005, NICKEL, 'satin', n=6)
            p.box(sign*(w/2-.036), sill+.079, -.011, .032, .041,
                  .068, tone(trim, .789), 'enamel', bevel=.004)
            if external:
                # Cassette support cheek and recessed return where the roller enters the track.
                stop = p.local((sign*(w/2+.029), h/2+.008, .098))
                stop.box(0, -.008, .007, .028, .107, .119, trim, 'enamel', bevel=.006)
                stop.pipe((sign*.011, 0, .004), (sign*.02, 0, .004), .031,
                          tone(trim, 1.39), n=12)
                stop.pipe((sign*.017, 0, .004), (sign*.025, 0, .004), .014,
                          NICKEL, 'satin', n=9)
    if hood:
        # Upstand against the wall and returned under-flashing on the existing canopy.
        q = p.tilt((0, h/2+.162, 0), .131)
        q.box(0, .049, .008, w+.433, .081, .021, trim, bevel=.003)
        q.box(0, -.018, .318, w+.438, .019, .027, tone(trim, .616), bevel=.004)
        for sign in (-1, 1):
            a = q.local((sign*(w+.191)/2, -.046, .061))
            a.box(0, -.021, -.032, .064, .094, .059, trim, 'enamel', bevel=.004)
            a.tilt((0, -.044, .029), -.321).box(
                0, 0, 0, .037, .027, .176, trim, 'enamel', bevel=.003)
            if near:
                a.pipe((0, -.052, -.004), (0, -.052, .006), .009, NICKEL, 'satin', n=8)
