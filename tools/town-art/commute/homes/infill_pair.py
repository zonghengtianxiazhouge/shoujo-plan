"""Two independent front doors under one dog-legged roof, on the northern lane."""
from math import atan2, hypot, pi, sin

from infill_eaves import twin_finish
from envelope import boards, drain, meter
from infill_parts import cap, entry_tile, facade, fixed, foot, lamp, light, panel, tiles
from model import tone
from infill_joinery import entry as joined_door

E = dict(id=11, lime=0xE3E4DE, upper=0xF6F4EA, frame=0x3D505A, trim=0x4C5E65,
         wood=0xAA7252, base=0xABAAA4, roof=0x506574, glass=0x89A9B2, crest=0x536F77,
         cloth=(0xA5B8B7, 0xC7B9A1, 0xBDBABC), blades=(0xD2B893, 0xA7B9B8, 0xC2B9A7))

L, M, R = 2.30, 4.81, 7.25
BACK, FRONT = -2.22, 1.78
PEWTER = 0x788D91


def shared_roof(p, original):
    """One continuous membrane and mitred parapet around the two inner bays."""
    y, trim = 6.212, original['trim']
    for l, r, b, f in ((-.02, L, -2.60, 2.26), (L, M, BACK, FRONT)):
        p.box((l+r)/2, y-.051, (b+f)/2, r-l, .115, f-b, original['upper'], 'wall')
        p.box((l+r)/2, y+.009, (b+f)/2, r-l, .021, f-b, 0x88908D, 'stone')
    path = [(-.02, 2.26), (L, 2.26), (L, FRONT), (M, FRONT),
            (M, BACK), (L, BACK), (L, -2.60), (-.02, -2.60)]
    # The outward mitre at each corner is the sum of the two adjacent unit
    # normals, including the two re-entrant corners of the step in plan.
    edges = []
    for i, (x, z) in enumerate(path):
        x1, z1 = path[(i+1)%len(path)]
        span = hypot(x1-x, z1-z)
        edges.append(((z-z1)/span, (x1-x)/span))
    def edge(i, d, h):
        x, z = path[i]
        nx, nz = edges[i]
        ax, az = edges[i-1]
        return (x+d*(nx+ax), y+h, z+d*(nz+az))
    # Shaded underside, lime return, folded metal drip, then the back face.
    section = [(.076, -.111), (.076, -.079), (.068, -.079), (.068, .239),
               (.101, .239), (.101, .273), (.094, .285), (.083, .289),
               (-.079, .289), (-.082, .246), (-.063, .246), (-.063, -.111)]
    for i, (x, z) in enumerate(path):
        j = (i+1)%len(path)
        x1, z1 = path[j]
        for k, a in enumerate(section):
            b = section[(k+1)%len(section)]
            wall = k in (2, 10)
            colour = original['upper'] if wall else tone(trim, 1.26 if k in (4, 5) else 1.)
            p.face([edge(i, *a), edge(j, *a), edge(j, *b), edge(i, *b)],
                   colour, 'wall' if wall else 'metal', shade=[.87, .87, 1, 1] if wall else None)
        span = hypot(x1-x, z1-z)
        q = p.yaw(((x+x1)/2, y, (z+z1)/2), atan2(z-z1, x1-x))
        for k in range(1, round(span)):
            q.box(span*(k/round(span)-.5), .289, .01, .019, .013, .172, tone(trim, 1.195))


def recessed_entry(site, q):
    """Deep oak soffit, paired bronze edge supports and a warm ceramic sconce."""
    trim, wood = E['trim'], E['wood']
    x = 5.957
    site.entry(x, 0, 1.864, .808, 0xB4B0A6, datum=FRONT)
    boards(q, 6.706, 7.24, .363, 2.663, .002, .051, .111, wood, 2)
    boards(q, M+.024, 5.19, .363, 2.645, .002, .045, .081, wood, 1)
    entry_tile(q.local((6.943, 0, .051)), E)
    lamp(q.local((6.943, 2.07, .051)), trim)
    shade = q.tilt((6.015, 2.705, 0), .052)
    shade.box(0, 0, .427, 2.377, .143, .925, E['upper'], 'wall', bevel=.012)
    shade.box(0, .071, .438, 2.437, .057, .961, trim, bevel=.005)
    shade.box(0, .013, .908, 2.449, .085, .04, tone(trim, 1.198), bevel=.004)
    for j in range(8):
        shade.box(0, -.076, .062+j*.108, 2.271, .018, .104,
                  tone(wood, .923+.093*sin(j)), 'wood')
    for s in (-1, 1):
        u = 1.095*s
        shade.box(u, -.103, .403, .069, .058, .872, trim, bevel=.006)
        shade.box(u, -.171, .046, .069, .232, .094, trim, bevel=.005)
        shade.pipe((u, -.257, .079), (u, -.123, .489), .019, 0xAD8855, n=9)
    shade.box(0, -.091, .507, .723, .016, .081, 0xEBD1AB, 'light')
    site.solid(4.779, 7.248, FRONT, 2.719, 2.403, 2.816)


def frontage(site, q, original):
    trim, wood = E['trim'], E['wood']
    facade(q, E, L, M, 6.212, [
        light(3.57, .936, 1.767, 2.388, 4, .286, pull=.286, light=True),
        light(3.57, 3.608, 1.724, 5.445, 0, pull=.377, mullions=True)],
        colour=E['upper'])
    facade(q, E, M, R, 5.724, [
        panel(5.957, .184, 1.284, 2.405, joined_door, house='E'),
        light(6.051, 3.608, 1.746, 5.219, 5, .417, pull=.412, light=True, transom=True)])
    foot(q, L, 5.242, E, vent=True)
    foot(q, 6.673, R, E)
    tiles(q, L+.018, M-.016, .371, .754, PEWTER, 2, width=.448)
    tiles(q, L+.056, 2.548, .775, 5.723, PEWTER, 18, width=.253, stagger=False)
    for u in (2.591, 4.564):
        q.box(u, 4.527, .083, .071, 2.199, .171, wood, 'wood', bevel=.006)
    # Louvres are in front of a real pair of glazed sliding lights.
    for j in range(5):
        q.yaw((4.472-.092*j, 4.527, .137), -.238).box(
            0, 0, 0, .049, 2.094, .108, tone(wood, .939+.064*sin(j)), 'wood', bevel=.005)
    for h in (3.426, 5.621):
        q.box(3.569, h, .089, 2.147, .103, .213, trim, bevel=.006)
        q.box(3.569, h+.062, .121, 2.201, .027, .218, tone(trim, 1.286), bevel=.003)
    q.box(3.596, 2.812, .055, 2.562, .132, .167, PEWTER, 'clay', bevel=.007)
    q.box(3.596, 2.744, .074, 2.558, .028, .174, trim, bevel=.004)
    site.root.box(L+.065, 2.812, 2.014, .144, .132, .503, original['trim'], bevel=.005)
    p = q.local((6.051, 3.498, 0))
    p.box(0, 0, .103, 2.021, .079, .228, trim, bevel=.005)
    p.box(0, .445, .198, 2.022, .053, .073, wood, 'wood', bevel=.007)
    for s in (-1, 1):
        p.box(.979*s, .418, .118, .044, .054, .202, trim)
    for j in range(17):
        p.box((j-8)*.122, .212, .181, .029, .435, .042, trim)
    recessed_entry(site, q)


def back_and_return(site):
    p, trim, wood = site.root, E['trim'], E['wood']
    q = p.yaw((0, 0, BACK), pi)
    facade(q, E, -M, -L, 6.212, [
        panel(-3.569, 1.318, 1.546, 2.34, fixed, cols=3, rows=2, frosted=True),
        panel(-3.581, 3.468, 1.531, 5.594, fixed, cols=3, rows=3, lit=True)])
    facade(q, E, -R, -M, 5.724, [
        light(-6.028, 1.107, 1.643, 2.326, 8, pull=.226, light=True),
        light(-6.028, 3.748, 1.605, 5.279, 4, .284, pull=.132)])
    foot(q, -R, -L, E, vent=True)
    q.box(-4.775, 2.881, .044, 4.968, .088, .114, trim, bevel=.005)
    boards(q, -4.994, -4.506, .362, 5.619, .001, .04, .093, wood, 6)
    tiles(q, -4.494, -2.329, .366, .826, PEWTER, 3, width=.444)
    q.rim(-3.581, 4.528, .063, 1.903, 2.524, .085, .153,
          E['upper'], 'wall', .01)
    for j in range(5):
        q.tilt((-3.579, 5.459-.089*j, .132), -.292).box(
            0, 0, 0, 1.714, .037, .127, tone(wood, .94+.042*j), 'wood', bevel=.004)
    for u in (-4.422, -2.736):
        q.box(u, 5.269, .112, .043, .671, .046, trim)
    q.box(-6.038, 2.486, .102, 1.932, .066, .23, trim, bevel=.005)
    q.box(-6.038, 2.443, .103, 1.878, .038, .216, wood, 'wood')
    east = p.yaw((R, 0, 0), pi/2)
    facade(east, E, -FRONT, -BACK, 5.724, [
        panel(-.814, 1.454, 1.132, 2.338, fixed, cols=2, rows=2, frosted=True),
        panel(1.211, 1.513, 1.201, 2.338, fixed, cols=2, frosted=True, lit=True),
        light(.173, 3.582, 2.089, 5.243, 6, .337, pull=.117, transom=True)])
    foot(east, -FRONT, -BACK, E, vent=True)
    boards(east, -1.437, 1.686, 2.626, 3.134, .001, .041, .119, wood, 7)
    east.box(.119, 3.143, .044, 3.246, .068, .127, trim, bevel=.005)
    meter(east.local((.135, 0, 0)), E)
    drain(east.local((2.011, 0, 0)), 5.679, .076, trim)
    # The exposed return above the outer bay rises to the common ridge.
    facade(p.yaw((M, 0, 0), pi/2), E, -FRONT, -BACK, 6.212, [], floor=5.578)


def add_twin(site, original):
    p = site.root
    frontage(site, p.local((0, 0, FRONT)), original)
    back_and_return(site)
    shared_roof(p, original)
    twin_finish(p, E)
    cap(p, M+.011, R, BACK, FRONT, 5.724, E)
    site.solid(L, M, BACK, FRONT, -.042, 6.199)
    site.solid(M, R, BACK, FRONT, -.042, 5.712)
    site.solid(L-.086, M+.111, BACK-.11, FRONT+.11, 6.087, 6.509)
    site.solid(M-.104, R+.111, BACK-.11, FRONT+.11, 5.599, 6.034)
