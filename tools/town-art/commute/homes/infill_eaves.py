"""Folded rainwater goods, vented gables and built-in exterior woodwork for the infill."""
from math import atan, cos, hypot, pi, sin

from envelope import boards
from infill_joinery import BRONZE, PATINA, frame, verticals
from infill_parts import tiles
from model import add, mul, sub, tone, unit
from planters import planter

OXIDE = 0x668C85
INK = 0x34413F


def gutter(p, span, trim, hangers=4):
    """An open folded aluminium gutter oriented along X. Origin at the back lip."""
    # Follow the pan outside, around the rolled front lip, back down the pan.
    skin = [(.006, -.008), (-.073, -.008), (-.108, .031), (-.108, .112),
            (-.074, .151), (-.019, .151), (-.016, .172), (.005, .172), (.005, .132),
            (-.062, .132), (-.09, .098), (-.09, .037), (-.065, .009), (.006, .009)]
    for (y0, z0), (y1, z1) in zip(skin, skin[1:]+skin[:1]):
        p.face([(-span/2, y1, z1), (-span/2, y0, z0), (span/2, y0, z0), (span/2, y1, z1)],
               tone(trim, 1.23 if z1>.15 else .883 if z0>.012 else .66))
    for s in (-1, 1):
        p.box(s*span/2, -.051, .076, .021, .119, .166, trim, bevel=.004)
    for i in range(hangers):
        x = (i+.29)*span/(hangers-.42)-span/2
        p.box(x, -.118, .044, .036, .031, .189, tone(trim, .831), bevel=.004)
        p.box(x, -.084, -.028, .043, .142, .05, trim, bevel=.003)
        p.pipe((x, -.117, .131), (x, -.051, .164), .012, trim, n=6)
        p.box(x, -.035, .151, .037, .058, .029, tone(trim, 1.26), bevel=.003)


def shoe(p, x, y, z, trim):
    p.pipe((x, y-.035, z), (x, y+.033, z), .068, trim, n=10)
    p.pipe((x, y+.016, z), (x, y+.027, z), .071, tone(trim, 1.387), n=10)


def leader(p, nodes, trim, *, bottom=True):
    """A continuous downspout. Socketed elbows leave no daylight at the bends."""
    for a, b in zip(nodes, nodes[1:]):
        axis = unit(sub(b, a))
        p.pipe(sub(a, mul(axis, .013)), add(b, mul(axis, .013)), .043, trim, n=10)
        for t in (.033, .054):
            p.pipe(add(a, mul(axis, t)), add(a, mul(axis, t+.014)),
                   .049, tone(trim, 1.141), n=10)
    x, y, z = nodes[-1]
    if bottom:
        p.pipe((x, -.031, z), (x, .274, z), .058, 0x637272, 'enamel', n=10)
        p.pipe((x, -.031, z), (x, .011, z), .091, 0x858785, 'slate', n=12)
        shoe(p, x, .253, z, trim)
    shoe(p, *nodes[0], trim)


def fastener(p, x, y, z, trim):
    p.box(x, y, z*.462, .097, .089, z*.917, trim, bevel=.005)
    p.pipe((x, y-.021, z), (x, y+.021, z), .05, tone(trim, 1.194), n=10)
    p.pipe((x, y, z+.047), (x, y, z+.061), .01, BRONZE, 'satin', n=6)


def rake(p, style, x0, x1, h0, h1, *, vent=True):
    """Timber sub-fascia follows the exact slope of the pressed seam roof."""
    wood, trim = style['wood'], style['trim']
    dx, dy = x1-x0, h1-h0
    slope = atan(dy/dx)
    q = p.roll(((x0+x1)/2, (h0+h1)/2, .165), slope)
    q.box(0, -.093, 0, hypot(dx, dy)+.158, .102, .158, tone(wood, .85), 'wood',
          bevel=.006, grain='x')
    q.box(0, -.115, .091, hypot(dx, dy)+.176, .049, .033, tone(wood, 1.121), 'wood', bevel=.004)
    for i in range(7):
        x = (i-3)*(dx-.171)/6
        q.box(x, -.059, .081, .083, .131, .093, trim, bevel=.007)
        q.pipe((x, -.085, .124), (x, -.085, .137), .012, PATINA, 'satin', n=8)
    if not vent:
        return
    # The dark slot behind the angled fins is the insect screen. The grain
    # runs along the pitched top rail, not the arbitrary axes of the wall.
    s = 1 if h0 > h1 else -1
    start = x0 if s>0 else x1
    height = max(h0, h1)
    width = 1.536 if height>6.4 else 1.103
    x = start+s*(width/2+.229)
    b = 5.922 if height>6.4 else 5.563
    t = height-abs(dy/dx)*(width+.229)-.213
    if t-b<.158:
        return
    high = t-b
    m = p.local((x, (b+t)/2, .029))
    m.box(0, 0, -.014, width, high, .031, 0x212B2B, 'reed')
    frame(m.local((0, 0, .019)), width+.07, high+.074, .046, .09, wood, 'wood')
    for x in (-width*.35, 0, width*.35):
        m.box(x, 0, .031, .023, high, .041, trim)
    count = max(3, round(high/.065))
    for j in range(count):
        m.tilt((0, high*((j+.5)/count-.5), .077), -.346).box(
            0, 0, 0, width-.044, .026, .079, tone(trim, 1.17+.062*sin(j)), 'enamel', bevel=.003)
    m.box(0, -high/2-.033, .068, width+.141, .024, .135, trim, bevel=.003)


def sill_box(p, w, style, *, family=11):
    """Bracketed flower trough with a drip rail and drain slots, fixed to the wall."""
    trim, wood = style['trim'], style['wood']
    p.box(0, -.023, .186, w+.134, .054, .384, wood, 'wood', bevel=.006, grain='x')
    p.box(0, -.029, .372, w+.185, .061, .034, trim, bevel=.005)
    for s in (-1, 1):
        x = s*(w/2-.103)
        p.box(x, -.149, .028, .048, .292, .061, trim, bevel=.004)
        p.box(x, -.071, .188, .056, .054, .366, trim)
        p.pipe((x, -.242, .033), (x, -.097, .311), .015, trim, n=7)
        for y in (-.252, -.14):
            p.pipe((x, y, .057), (x, y, .065), .012, PATINA, 'satin', n=7)
    planter(p.local((0, .006, .212)), dict(style, id=family), w, rail=True)


def canopy(p, span, trim, wood, reach=.32):
    """A welded metal hood held above the timber recess on triangulated brackets."""
    q = p.tilt((0, 0, 0), .118)
    q.box(0, -.036, reach/2, span-.03, .074, reach+.036, wood, 'wood', bevel=.005)
    q.box(0, .013, reach/2, span+.012, .031, reach+.054, tone(trim, 1.135), 'enamel')
    q.box(0, -.018, reach+.019, span+.057, .082, .039, trim, bevel=.004)
    q.box(0, -.043, reach+.04, span+.059, .018, .012, tone(trim, 1.406), bevel=.002)
    for s in (-1, 1):
        x = s*(span-.164)/2
        q.box(s*span/2, -.031, reach/2, .043, .081, reach+.035, trim, bevel=.004)
        q.box(x, -.093, reach*.433, .064, .055, reach*.91, trim, bevel=.004)
        q.box(x, -.135, .027, .068, .16, .071, trim, bevel=.005)
        q.pipe((x, -.187, .05), (x, -.111, reach*.681), .015, BRONZE, 'satin', n=7)


def terrace_finish(p, style):
    """Continuous weathering between the street bay, terrace and east service wall."""
    trim, wood = style['trim'], style['wood']
    front = p.local((0, 0, 3.62))
    rear = p.yaw((0, 0, -3.62), pi)
    east = p.yaw((3.27, 0, 0), pi/2)
    rake(front, style, -3.27, .496, 6.699, 6.172)
    rake(rear, style, -.496, 3.27, 6.172, 6.699)
    # Slate side slips, a shallow rail and a dedicated reading perch set
    # behind the existing white bay projection.
    window = front.local((-1.563, 3.407, 0))
    window.box(0, .021, .272, 2.521, .046, .235, 0x93A29A, 'slate', bevel=.005)
    # A small open screen in front of the lower sash, with an oak handrail.
    for s in (-1, 1):
        window.box(.283+s*.877, .204, .267, .035, .337, .047, trim, bevel=.003)
        window.box(.283+s*.877, .356, .143, .047, .044, .291, trim)
    window.box(.283, .379, .267, 1.818, .047, .059, wood, 'wood', bevel=.005)
    for j in range(12):
        window.box(.283+(j-5.5)*.135, .206, .267, .019, .321, .023, trim)
    # Joined gutter continues over the centre entrance. The leader occupies
    # the corner strip, well clear of the plaque, letter slot and both doors.
    leader(front, [(-3.156, 2.828, .176), (-3.156, 2.676, .107),
                   (-3.156, .102, .107)], trim)
    for y in (.542, 1.943, 2.548):
        fastener(front, -3.156, y, .107, trim)
    for x in (-3.032, -2.236, -1.432, -.627, .165):
        front.box(x, 2.837, .537, .029, .064, .135, tone(trim, 1.117))
    # Narrow sloping overflow from the main collector onto the lower roof.
    gutter(p.local((1.842, 5.975, 4.509)), 3.113, trim, 6)
    leader(p, [(.783, 6.108, 3.693), (.783, 6.029, 3.693)], trim, bottom=False)
    # The return is carried down the outside face. A short cast shoe meets
    # the courtyard grade without running across the recessed doorway.
    leader(p, [(3.382, 5.941, 4.591), (3.41, 5.877, 4.548),
               (3.388, 5.871, 2.741)], trim, bottom=False)
    leader(east, [(-2.742, 5.838, .092), (-2.742, 5.591, .126),
                  (-2.742, .137, .126)], trim)
    for y in (.637, 1.911, 3.376, 5.162):
        fastener(east, -2.742, y, .126, trim)
    east.box(-2.747, 5.87, .058, .291, .151, .166, trim, bevel=.011)
    east.box(-2.747, 5.951, .085, .312, .038, .173, tone(trim, 1.235), bevel=.004)
    # The sidewalk side has its own shade and inset ceramic panels.
    tiles(east, 2.566, 3.116, .373, 2.923, OXIDE, 12, width=.275)
    tiles(east, 2.566, 3.116, 3.065, 5.661, OXIDE, 12, width=.275)
    canopy(east.local((-1.235, 5.582, 0)), 2.032, trim, wood)
    canopy(east.local((1.461, 5.581, 0)), 1.864, trim, wood)
    sill_box(east.local((-1.337, .804, 0)), 1.145, style, family=3)
    for s in (-1, 1):
        east.box(-1.238+s*.913, 3.822, .131, .04, .522, .063, trim)
        east.box(-1.238+s*.913, 4.05, .069, .048, .071, .136, trim)
    east.box(-1.238, 3.566, .108, 1.939, .079, .209, trim, bevel=.006)
    east.box(-1.238, 4.071, .131, 1.927, .053, .069, wood, 'wood', bevel=.006)
    for j in range(13):
        east.box(-1.238+(j-6)*.138, 3.815, .131, .024, .467, .036, trim)
    # The garden wall under the sloping roof runs in clear of the party line.
    canopy(rear.local((1.43, 5.609, 0)), 2.454, trim, wood)
    canopy(rear.local((-1.835, 5.502, 0)), 2.011, trim, wood)
    rear.box(0, 2.927, .046, 6.604, .158, .117, style['upper'], 'wall', bevel=.008)
    rear.box(0, 2.997, .075, 6.639, .052, .157, trim, bevel=.006)


def gallery_finish(p, style):
    trim, wood = style['trim'], style['wood']
    front = p.local((0, 0, 2.548))
    gallery = p.local((0, 0, 2.096))
    rear = p.yaw((0, 0, -2.16), pi)
    rake(gallery, style, -7.35, -3.27, 5.67548, 6.161)
    rake(rear, style, 3.27, 7.35, 6.161, 5.67548)
    # Ashlar door returns protect the porch corner from splashback.
    tiles(front.local((0, 0, .054)), -4.131, -3.286, .375, .656, 0x998978, 2, width=.418)
    front.box(-3.708, .682, .057, .859, .044, .128, trim, bevel=.004)
    for s in (-1, 1):
        x = -4.865+s*.766
        front.box(x, 2.649, .085, .074, .309, .139, tone(wood, .795), 'wood', bevel=.005)
        front.box(x, 2.739, .132, .085, .067, .264, wood, 'wood', bevel=.006)
        front.pipe((x, 2.606, .148), (x, 2.73, .237), .024, trim, n=8)
    front.box(-4.866, 2.575, .088, 1.555, .078, .145, tone(wood, 1.144),
              'wood', bevel=.006, grain='x')
    # Reed roller raised on two flat straps over the staggered upper bay.
    for n, (x, w, height) in enumerate(((-5.885, .887, .43), (-4.866, 1.086, .263))):
        q = gallery.local((x, 5.326, .174))
        q.box(0, -height/2, 0, w, height, .022, tone(0xBD9563, 1+.089*n), 'reed')
        q.pipe((-w/2-.011, -height, .007), (w/2+.011, -height, .007), .039, wood, 'wood', n=10)
        for s in (-1, 1):
            q.box(s*w*.321, -height/2, .018, .021, height+.042, .011, 0x60533F, 'reed')
            q.box(s*w*.321, -.008, -.035, .056, .077, .124, trim, bevel=.004)
    # Standing-seam crossfall into the collector above the shop return.
    west = p.yaw((-7.35, 0, 0), -pi/2)
    for z in (-2.142, -1.266, -.39, .486, 1.362, 2.238):
        west.box(z, 5.661, .205, .042, .064, .323, trim, bevel=.005)
        west.box(z, 5.612, .284, .042, .061, .148, trim)
    # Metal counterflashing at the two-level junction below the louvred head.
    for x in (3.442, 7.183):
        rear.box(x, 3.001, .055, .103, 5.26, .102, style['frame'], 'wood', grain='y')
    canopy(rear.local((5.319, 5.448, 0)), 2.681, trim, wood, .344)
    rear.box(5.321, 3.514, .101, 2.514, .073, .182, trim, bevel=.005)
    rear.box(5.321, 3.892, .135, 2.516, .051, .073, wood, 'wood', bevel=.004)
    for s in (-1, 1):
        rear.box(5.321+1.19*s, 3.714, .084, .054, .377, .181, trim)
    for j in range(15):
        rear.box(5.321+(j-7)*.148, 3.706, .143, .024, .364, .022, trim)


def workshop_finish(p, style):
    """A deeper folded eave and an open timber truss below the roof lantern."""
    trim, wood, dark = style['trim'], style['wood'], style['frame']
    front = p.local((0, 0, 2.89))
    back = p.yaw((0, 0, -2.89), pi)
    gutter(front.local((0, 2.843, .733)), 6.236, trim, 8)
    gutter(back.local((0, 2.986, .253)), 6.349, trim, 8)
    # Visible sockets at the original downpipe locations.
    for q, x, y, z in ((front, -2.688, 2.742, .796), (back, 2.552, 2.886, .332)):
        shoe(q, x, y, z, trim)
        q.box(x, y-.017, z, .134, .061, .129, tone(trim, 1.157), bevel=.008)
    # Returned posts and eave outriggers, including the sloping zinc tie.
    for x in (-2.805, -.052, 2.816):
        front.box(x, 2.748, .381, .114, .144, .726, dark, 'wood', bevel=.007, grain='z')
        front.box(x, 2.752, .729, .124, .102, .028, PATINA, 'satin', bevel=.005)
        if abs(x)>1:
            q = front.tilt((x, 2.466, .117), -.462)
            q.box(0, 0, .279, .081, .094, .632, wood, 'wood', bevel=.005, grain='z')
            front.pipe((x, 2.48, .114), (x, 2.48, .173), .019, trim, n=8)
    # Pinned upper bearings on the rail at the centre of both sliding leaves.
    for x in (-2.242, -.86, .526):
        front.box(x, 2.619, .134, .059, .249, .055, dark, 'wood', bevel=.004)
        front.pipe((x, 2.643, .155), (x, 2.643, .182), .016, BRONZE, 'satin', n=9)
    top = p.local((0, 0, .53))
    for x in (-2.551, -.837, .837, 2.551):
        top.box(x, 3.986, .109, .082, .757, .098, dark, 'wood', bevel=.005, grain='y')
        top.box(x, 4.283, .194, .081, .104, .262, tone(wood, .91), 'wood', bevel=.005)
        top.pipe((x, 4.097, .142), (x, 4.269, .277), .019, trim, n=7)
    top.box(0, 3.603, .092, 5.659, .083, .195, tone(wood, .754), 'wood', bevel=.007)
    top.box(0, 3.644, .121, 5.774, .024, .224, trim, bevel=.004)
    # A partly rolled summer blind hangs from the eave, above the workbench.
    q = front.local((1.671, 2.682, .221))
    q.box(0, -.218, 0, 1.615, .433, .02, 0xAF865C, 'reed')
    for j in range(9):
        q.box(0, -.017-j*.048, .013, 1.616, .021, .017, tone(wood, .91+.108*cos(j)), 'wood')
    q.pipe((-.839, -.451, .013), (.839, -.451, .013), .049, 0xBE976E, 'reed', n=14)
    for x in (-.568, .568):
        q.box(x, -.228, .029, .027, .474, .012, 0x685442, 'reed')
        q.box(x, .018, -.111, .045, .051, .279, trim, bevel=.005)
        q.pipe((x, -.451, -.011), (x, -.451, .071), .019, PATINA, 'satin')
    # The west wall is visible while turning back from the opposite kerb.
    west = p.yaw((-2.875, 0, 0), -pi/2)
    for x in (-1.415, 1.244):
        span = 1.601 if x<0 else 1.969
        canopy(west.local((x, 2.564, 0)), span+.296, trim, wood)
    west.box(-.472, 3.027, .058, .881, .29, .103, INK)
    for j in range(4):
        west.tilt((-.472, 2.932+.064*j, .116), -.33).box(0, 0, 0, .917, .031, .088, wood, 'wood')
    # Capped end grain below the two clerestory ridge returns.
    for side in (-1, 1):
        p.box(side*3.126, 4.569, .716, .113, .117, .206, trim, bevel=.007)
        p.box(side*3.126, 4.588, .796, .137, .064, .069, tone(trim, 1.357), bevel=.005)


def narrow_finish(p, style):
    """An inset window garden and a slate cheek frame the larger western opening."""
    trim, wood, slate = style['trim'], style['wood'], 0x788C8B
    front = p.local((0, 0, 2.6))
    entrance = p.local((0, 0, 2.26))
    west = p.yaw((-2.30, 0, 0), -pi/2)
    rear = p.yaw((0, 0, -2.6), pi)
    # The sun frame leaves its stone returns exposed even above the flowers.
    front.box(-1.169, 3.181, .108, 2.132, .227, .243, slate, 'slate', bevel=.011)
    front.box(-1.169, 3.057, .137, 2.163, .034, .276, trim, bevel=.004)
    for j in range(5):
        front.box(-1.169+(j-2)*.411, 3.175, .228, .382, .148, .029,
                  tone(slate, .946+.08*cos(j*2)), 'slate', bevel=.006)
    sill_box(front.local((-1.169, 3.484, .119)), 1.464, style, family=11)
    for s in (-1, 1):
        front.box(-1.169+s*.629, 3.32, .103, .071, .281, .217, trim, bevel=.005)
        front.box(-1.169+s*.992, 3.429, .162, .087, .303, .239, trim, bevel=.005)
    # A slatted entry side screen bridges the short projecting wall to the door.
    entrance.box(.122, 1.492, .023, .195, 2.243, .052, 0x667C79, 'slate', bevel=.004)
    verticals(entrance.local((.121, 0, .093)), .157, .402, 2.607, .049, .029, .098, wood)
    for y in (.381, 2.596):
        entrance.box(.121, y, .083, .192, .066, .152, trim, bevel=.004)
    # An upper light shelf, and a louvred band below the parapet coping.
    entrance.box(1.096, 5.824, .056, 2.043, .327, .139, INK, 'enamel')
    for j in range(5):
        entrance.tilt((1.096, 5.701+.059*j, .146), -.257).box(
            0, 0, 0, 2.116, .029, .103, tone(wood, .831+.057*j), 'wood', bevel=.003)
    for x in (.126, 1.088, 2.061):
        entrance.box(x, 5.828, .071, .049, .371, .168, trim)
    entrance.box(1.099, 6.024, .073, 2.183, .051, .215, trim, bevel=.005)
    # Vertical fins at the west stair turn catch the light from the alley.
    canopy(west.local((-.011, 5.463, 0)), 1.923, trim, wood, .269)
    for x in (-1.544, 1.57):
        west.box(x, 3.49, .046, 1.367, .088, .145, trim, bevel=.005)
        for j in range(5):
            west.yaw((x+(j-2)*.237, 3.902, .103), .299).box(
                0, 0, 0, .041, .784, .131, wood, 'wood', bevel=.004, grain='y')
        west.box(x, 4.327, .083, 1.357, .064, .18, trim, bevel=.005)
    # Copper saddle connecting the higher pair of lights to its rear downpipe.
    rear.box(-2.109, 6.148, .09, .206, .184, .156, trim, bevel=.011)
    leader(rear, [(-2.109, 6.131, .141), (-2.109, 5.989, .153),
                  (-2.224, 5.792, .154), (-2.224, .102, .154)], trim)
    for y in (.632, 2.154, 3.594, 5.437):
        fastener(rear, -2.224, y, .154, trim)
    rear.box(-2.109, 6.229, .129, .227, .037, .179, tone(trim, 1.34), bevel=.003)


def twin_finish(p, style):
    """Shorter eastern half. A cornice over a sheltered cedar shutter replaces the bare wall."""
    trim, wood = style['trim'], style['wood']
    front = p.local((0, 0, 1.78))
    rear = p.yaw((0, 0, -2.22), pi)
    east = p.yaw((7.25, 0, 0), pi/2)
    # A three-sided apron, making the right half legible behind the existing tree.
    front.box(6.035, 3.127, .021, 2.311, .428, .067, 0x667579, 'slate', bevel=.006)
    for j in range(12):
        front.box(6.035+(j-5.5)*.184, 3.128, .054, .172, .314, .038,
                  tone(0x718689, 1.09+.114*cos(j*1.867)), 'clay', bevel=.006)
    for y in (2.914, 3.341):
        front.box(6.035, y, .079, 2.377, .054, .207, trim, bevel=.005)
    canopy(front.local((6.061, 5.487, 0)), 2.249, trim, wood, .357)
    for s in (-1, 1):
        x = 6.047+s*1.017
        front.box(x, 4.453, .044, .119, 1.873, .107, wood, 'wood', bevel=.006, grain='y')
        for y in (3.638, 5.297):
            front.box(x, y, .107, .139, .073, .052, trim, bevel=.005)
            front.pipe((x, y, .131), (x, y, .148), .011, BRONZE, 'satin', n=7)
    # A compact herb rack on the exterior of the north-facing window guard.
    shelf = front.local((6.243, 3.696, .234))
    shelf.box(0, 0, .152, .944, .037, .309, trim, bevel=.004)
    for s in (-1, 1):
        shelf.box(.327*s, .024, -.026, .039, .256, .078, trim)
        shelf.pipe((.327*s, -.093, -.034), (.327*s, -.022, .245), .013, trim, n=6)
    planter(shelf.local((0, .019, .154)), dict(style, id=5), .834, rail=True)
    # A dark anodised corner return. Water is collected at the side wall.
    front.box(4.791, 4.331, .026, .079, 2.528, .116, trim, bevel=.005)
    canopy(east.local((.176, 5.493, 0)), 2.561, trim, wood, .311)
    for u in (-.811, 1.209):
        east.box(u, 1.362, .081, 1.417, .067, .196, trim, bevel=.005)
    rear.box(-6.034, 3.567, .044, 2.077, .114, .114, trim, bevel=.006)
    canopy(rear.local((-6.024, 5.49, 0)), 2.153, trim, wood, .331)
    rear.box(-4.747, 6.059, .047, .166, .214, .118, trim, bevel=.008)
    for s in (-1, 1):
        rear.box(-3.578+s*1.152, 5.981, .068, .054, .177, .163, trim)
    rear.box(-3.578, 6.042, .062, 2.379, .089, .136, 0x7E8B89, 'slate', bevel=.005)
