"""Threshold assembly for the eight plan houses. +Z faces out, Y=0 at the sill."""
from math import atan2, cos, hypot, pi, sin

from infill_joinery import BRONZE, PATINA, SHADE, frame, pull, screen, verticals
from model import tone
from openings import reveal

NICKEL = 0xCABFA8
STEEL = 0x858E88


def service(q, w, h, style):
    """Rear utility leaf. Two individually beaded sliders over a vented kickboard."""
    c = style['trim']
    warm = style.get('name') == 'Home1Bend'
    finish = tone(c, 1.49) if warm else tone(c, 1.76)
    plain = 0x7D8786 if warm else 0x88A09B
    bot = .498 if warm else .414
    rail = h*.586
    frame(q.local((0, h/2, -.053)), w, h, .087, .086, finish, 'enamel', .006)
    width = w-.153
    for i, (b, t) in enumerate(((bot, rail-.023), (rail+.023, h-.071))):
        a = q.local((0, (b+t)/2, -.046-i*.025))
        screen(a, width, t-b, style, warm=warm)
        frame(a, width+.018, t-b+.014, .026, .058, plain, 'enamel', .004)
    q.box(0, rail, -.033, width, .067, .069, finish, 'enamel', bevel=.005)
    q.box(0, rail-.018, .013, .218, .024, .036, plain, bevel=.006)
    q.box(0, rail-.019, .033, .191, .01, .006, c)
    # Inset catches register into each sash. End stiles carry the outside guard.
    for s in (-1, 1):
        x = s*(w/2-.061)
        q.box(x, rail, -.004, .039, .13, .023, STEEL, 'satin', bevel=.005)
        q.pipe((x, rail+.027, .006), (x, rail+.027, .014), .011, c, n=10)
        for y in (bot+.056, h-.146):
            q.box(x, y, .012, .04, .065, .051, c, 'enamel', bevel=.005)
            q.pipe((x, y, .037), (x, y, .044), .007, NICKEL, 'satin', n=8)
    for y in (bot+.056, h-.146):
        q.box(0, y, .049, width+.041, .024, .028, plain, bevel=.004)
    if warm:
        for j in range(-2, 3):
            q.box((width-.052)*j/5, (bot+h-.09)/2, .061, .018, h-.178-bot,
                  .028, c, 'enamel', bevel=.003)
    else:
        for j in range(1, 5):
            q.box(0, bot+.056+j*(h-bot-.202)/5, .06, width-.104, .018, .027,
                  plain, 'enamel', bevel=.003)
        for s in (-1, 1):
            q.box(s*(width-.115)/2, (bot+h-.09)/2, .049, .021, h-.192-bot,
                  .024, c, bevel=.003)
    q.box(0, bot/2, -.062, width, bot, .083, finish, 'enamel', bevel=.007)
    a = q.local((0, (bot+.066)/2, -.018))
    a.box(0, 0, 0, width-.126, .19, .01, 0x343E3F)
    frame(a.local((0, 0, .014)), width-.101, .218, .018, .039, plain, 'metal')
    for j in range(5):
        a.tilt((0, (j-2)*.034, .018), -.593).box(0, 0, 0, width-.141,
                                                  .033, .024, finish, 'enamel', bevel=.003)
    q.box(0, bot-.018, -.016, width+.001, .063, .063, plain, 'enamel', bevel=.008)
    # Back door has a keyed lever, offset from the slats.
    a = q.local((w/2-.043, .929, -.011))
    a.box(0, 0, .014, .068, .191, .028, c, 'enamel', bevel=.007)
    for y in (-.048, .043):
        a.pipe((0, y, .024), (0, y, .046), .027, NICKEL, 'satin', n=16)
    a.box(0, .043, .047, .005, .019, .004, SHADE)
    a.pipe((0, -.048, .044), (0, -.048, .112), .017, STEEL, 'satin', n=12)
    a.box(-.066, -.048, .103, .164, .031, .031, NICKEL, 'satin', bevel=.008)
    a.box(-.135, -.048, .094, .026, .025, .029, STEEL, 'satin', bevel=.006)


def oak(q, w, h, style):
    """Contemporary entrance with glazed side panel, flush veneer and recessed pulls."""
    f, name = style['id'], style.get('name')
    c, wood = style['trim'], style['wood']
    east, bend = name == 'Home1East', name == 'Home1Bend'
    slot = .194 if bend else .266 if east else .236
    swing = -1 if east else 1
    glaze = q.local((swing*(w-slot)/2, h/2, -.049))
    screen(glaze, slot-.027, h-.08, style, warm=bend or f == 11)
    frame(glaze, slot, h, .034, .082, c, 'enamel', .005)
    if bend:
        verticals(glaze.local((0, 0, .041)), slot-.059, .023-h/2, h/2-.026,
                  .045, .013, .029, wood)
    elif east:
        # A square clerestory above three staggered square muntins.
        for y in (-.528, -.471, .328, .774):
            glaze.box(0, y, .024, slot-.054, .026, .041, wood, 'wood', bevel=.004)
    else:
        for y in ((-.656, .432, .532, .632) if f == 11 else (-.41, -.357, -.304, .719)):
            glaze.box(0, y, .017, slot-.014, .018, .031, tone(c, 1.18), bevel=.003)
    a = w-slot-.005
    door = q.local((-swing*(slot+.005)/2, 0, -.038))
    frame(door.local((0, h/2, -.032)), a, h, .032, .09, c, 'enamel')
    door.box(0, h/2, -.071, a-.049, h-.037, .084, tone(wood, .353), 'wood', grain='y')
    front = door.local((0, 0, -.003))
    if east or f == 11:
        length = a-.065
        cut = length*.647
        field = swing*(length-cut)/2
        count = 5 if east else 8
        for i in range(count):
            x = field + ((i+.5)/count-.5)*cut
            front.box(x, h/2, 0, cut/count-.004, h-.068, .058,
                      tone(wood, .912+.106*sin(i*3.7)), 'wood', bevel=.003, grain='y')
        x = -swing*cut/2
        front.box(x, h/2, .003, length-cut-.008, h-.069, .069,
                  tone(wood, 1.16), 'wood', bevel=.005, grain='y')
        front.box(x+swing*((length-cut)/2-.016), h/2, .038, .012, h-.071, .01,
                  NICKEL, 'satin', bevel=.002)
        if f == 11:
            for y in (.393, 1.517):
                front.box(field, y, .03, cut, .021, .013, NICKEL, 'satin', bevel=.002)
    elif bend:
        # A quarter-cut cedar rail set between two recessed groups of tongue-and-groove.
        for k in (-1, 1):
            front.box(k*(a-.193)/2, h/2, .001, .126, h-.069, .067,
                      tone(wood, .794), 'wood', grain='y', bevel=.004)
        for b, t in ((.038, .492), (.566, h-.037)):
            for j in range(4):
                span = (a-.323)/4
                front.box((j-1.5)*span, (b+t)/2, -.003, span-.006, t-b, .054,
                          tone(wood, .97+.08*cos(2.1*j)), 'wood', grain='y', bevel=.004)
        front.box(0, .529, .009, a-.302, .073, .052, c, 'enamel', bevel=.005)
    else:
        # Long plank ends stop against a full-height oiled oak lock rail.
        for i in range(12):
            y = .036+(i+.5)*(h-.072)/12
            front.box(.084, y, -.002, a-.235, (h-.072)/12-.006, .055,
                      tone(wood, 1.01+.094*sin(i*.887)), 'wood', bevel=.003, grain='x')
        front.box(-a/2+.114, h/2, .002, .164, h-.067, .066, tone(wood, .765),
                  'wood', bevel=.004, grain='y')
        front.box(-a/2+.189, h/2, .036, .011, h-.071, .013, BRONZE, 'satin', bevel=.002)
    # Pull returns, satin shoe and a small optical viewer with a dark pupil.
    x = -swing*(a/2-(.105 if bend else .119))
    pull(front.local((x, .974, .03)), .582 if east else .362 if bend else .496, c, bend)
    front.box(0, .071, .036, a-.072, .073, .012, tone(c, 1.46), 'satin', bevel=.003)
    for r, z, col in ((.016, .033, PATINA), (.011, .039, NICKEL), (.007, .044, SHADE)):
        front.pipe((0, 1.454, z-.011), (0, 1.454, z), r, col, 'satin', n=12)


def kumiko(q, w, h, style):
    """Translucent genkan panels. The large cedar muntins are tenoned, not decals."""
    f, wood, trim = style['id'], style['wood'], style['frame']
    bot = {3: .628, 5: .379, 7: .337, 10: .538}[f]
    top = h-(.388 if f == 7 else .279 if f == 3 else .088)
    width = w-.198
    face = q.local((0, 0, -.054))
    frame(face.local((0, h/2, -.01)), w, h, .106, .103, trim)
    field = face.local((0, (top+bot)/2, .002))
    screen(field, width, top-bot, style, warm=f != 3)
    if f in (7, 3):
        ty = h-.087
        c = face.local((0, (top+ty)/2+.016, -.008))
        screen(c, width, ty-top-.027, style)
        face.box(0, top+.009, .01, width+.011, .055, .076, wood, 'wood', bevel=.004)
        if f == 7:
            # Four overlapping, mitred lozenges in the shallow transom.
            span = (width-.039)/4
            ht = ty-top-.058
            for j in range(4):
                center = (j-1.5)*span
                for s in (-1, 1):
                    for k in (-1, 1):
                        arm = c.roll((center+s*span/4, k*ht/4, .021), -s*k*atan2(ht, span))
                        arm.box(0, 0, 0, hypot(ht, span)/2+.005, .016, .029, wood, 'wood', bevel=.002)
                c.box(center, 0, .004, .013, ht, .023, trim, 'wood')
                c.roll((center, 0, .022), pi/4).box(
                    0, 0, 0, .032, .032, .022, BRONZE, 'satin', bevel=.004)
        else:
            verticals(c.local((0, 0, .029)), width-.042, (top-ty)/2+.023,
                      (ty-top)/2-.026, .082, .023, .048, wood)
    # Lower leaves use different weights and spacing for related woodwork.
    if f in (5, 7):
        verticals(face.local((0, 0, .014)), width-.049, bot-.012, top+.006,
                  .077 if f == 7 else .083, .024 if f == 7 else .031, .053, wood)
        for y in ((bot+.331, top-.193) if f == 7 else (bot+.205, top-.278, top-.202, top-.126)):
            face.box(0, y, .005, width-.018, .027, .032, trim, 'wood', bevel=.003)
        if f == 5:
            for j in (-1, 1):
                face.box(j*width*.189, (top+bot)/2, .042, .026, top-bot-.031, .027,
                         tone(wood, .84), 'wood', bevel=.004)
    else:
        n = 5 if f == 3 else 4
        for j in range(1, n):
            x = width*(j/n-.5)
            face.box(x, (bot+top)/2, .016, .044, top-bot+.013, .054,
                     wood, 'wood', bevel=.004, grain='y')
        for y in ((bot+.231, top-.314) if f == 3 else (bot+.436, top-.451)):
            face.box(0, y, .01, width-.021, .036, .042, wood, 'wood', bevel=.003)
        if f == 10:
            for y in (top-.288, top-.239):
                face.box(0, y, -.007, width-.012, .016, .026, trim, 'wood')
    face.box(0, bot/2, -.048, width, bot-.005, .081, tone(trim, .73), 'wood')
    face.box(0, bot-.036, .025, width+.012, .079, .064, wood, 'wood', bevel=.006)
    if f in (10, 5):
        n = 5 if f == 10 else 3
        for j in range(n):
            face.box((width-.023)*((j+.5)/n-.5), (bot+.011)/2, .009, (width-.023)/n-.012,
                     bot-.169, .044, tone(wood, .91+.089*sin(j*1.7)), 'wood', bevel=.007, grain='y')
    else:
        face.box(0, (bot+.017)/2, .004, width-.032, bot-.168, .039, wood, 'wood', bevel=.009)
        frame(face.local((0, (bot+.017)/2, .023)), width-.095, bot-.214, .018, .022,
              tone(wood, .763))
    face.box(0, .068, .044, width+.169, .034, .014, PATINA, 'satin', bevel=.004)
    pull(face.local((-(w-.106)/2, .965, .038)), .433 if f == 7 else .38, trim, True)


def doorway(p, w, h, style, back):
    """Housing and stops occupy the previous opening. No exterior slab covers the return."""
    trim, f = style['trim'], style['id']
    timber = f in (3, 5, 7, 10) and not back
    c = style['frame'] if timber else trim
    center = p.local((0, h/2, 0))
    reveal(center, w, h, .372, tone(style['lime'], .659), 'wall')
    center.plane(0, 0, -.372, w, h, 0x736958, 'reed', shade=[.297, .344, .499, .637])
    frame(center.local((0, 0, -.156)), w, h, .049, .195, tone(c, .697), 'enamel')
    frame(center.local((0, 0, -.036)), w-.053, h-.047, .034, .063, tone(c, .514), 'enamel')
    frame(center.local((0, 0, -.006)), w+.156, h+.151, .081, .096,
          c, 'wood' if timber else 'metal', .007)
    frame(center.local((0, 0, .029)), w+.048, h+.036, .026, .046, tone(c, 1.412),
          'wood' if timber else 'enamel', .005)
    leaf = service if back else kumiko if timber else oak
    leaf(p.local((0, .046, 0)), w-.112, h-.107, style)
    # Steps, sill and hinges meet their respective jambs.
    p.box(0, .021, .036, w+.125, .047, .207, tone(style['base'], 1.143),
          'slate', bevel=.007)
    p.box(0, .044, .021, w-.027, .019, .137, c, 'enamel', bevel=.004)
    for z in (.105, .122):
        p.box(0, .045, z, w-.078, .006, .008, STEEL, 'satin')
    if back:
        hinge = -(w/2-.054)
    elif timber:
        hinge = w/2-.054
    elif style.get('name') == 'Home1East':
        hinge = -(w/2-.327)
    else:
        hinge = w/2-(.255 if style.get('name') == 'Home1Bend' else .297)
    for y in (.252, h/2+.087, h-.279):
        p.box(hinge, y, -.009, .097, .089, .021, trim, 'enamel', bevel=.004)
        p.pipe((hinge, y-.059, .004), (hinge, y+.059, .004), .016, tone(trim, 1.664), n=9)
        for sign in (-1, 1):
            p.pipe((hinge, y+sign*.031, .004), (hinge, y+sign*.043, .004),
                   .017, PATINA if timber else NICKEL, 'satin', n=9)


def steps(p, style):
    """Two risers on the original slabs. Rebated slate tread, nosing and anti-slip inlay."""
    warm = style['id'] in (5, 7, 10) or style.get('name') == 'Home1Bend'
    c = 0xB3A28B if warm else 0xAAAFAA
    for i, (h, w, d, edge) in enumerate(((.094, 1.72, 1.197, .874), (.178, 1.628, .89, 0))):
        p.box(0, h/2-.021, d/2-.019, w-.036, h+.007, d-.021,
              tone(c, .614), 'stone', bevel=.008)
        p.box(0, h-.038, d-.028, w-.028, .024, .014, tone(c, .344), 'slate')
        n = 4 if warm else 5
        if i == 0:
            for s in (-1, 1):
                p.box(s*.838, h-.015, edge/2, .042, .03, edge-.004, c, 'slate', bevel=.003)
        rows = 3 if i else 1
        for k in range(rows):
            start = edge+(d-edge)*k/rows
            end = edge+(d-edge)*(k+1)/rows
            count = n if k != 1 else n+1
            for j in range(count):
                l = max(0, (j-.5 if k == 1 else j)/n)
                r = min(1, (j+.5 if k == 1 else j+1)/n)
                x = w*((r+l)/2-.5)
                span = w*(r-l)
                p.box(x, h-.015, (start+end)/2, span-.005, .03, end-start-.005,
                      tone(c, .983+.088*sin(3.111*j+k+i)), 'slate', bevel=.003)
                if k == rows-1:
                    for dz in (.036, .058):
                        p.box(x, h, d-dz, span-.014, .004, .009, tone(c, .586), 'slate')


def canopy(p, span, style):
    """Zinc standing seams, rear flashing and folded drip edge; no deeper overhang."""
    f = style['id']
    metal, roof, wood = style['trim'], style['roof'], style['wood']
    modern = f in (1, 11)
    length = 1.119
    q = p.tilt((0, 2.627, 0), .045 if modern else .109)
    q.box(0, 0, .498, span, .104, 1.18, style['frame'], 'wood', bevel=.009)
    for j in range(8):
        q.box(0, -.058, (j+.5)*.134, span-.124, .015, .13,
              tone(wood, 1.03+.076*cos(j)), 'wood', grain='x')
    q.box(0, .061, .519, span+.07, .026, 1.22, roof, bevel=.004)
    q.box(0, .089, .026, span+.056, .077, .026, metal, bevel=.003)
    for j in range(6):
        q.box((j-2.5)*(span-.116)/5, .082, .56, .019, .021, 1.112,
              tone(roof, 1.191), 'metal', bevel=.003)
    # Folded metal shadow lip and two returned cheeks frame the recessed underside.
    q.section(0, .004, length, span+.094, [(-.064, -.019), (.066, -.019), (.066, .011),
                                          (.051, .021), (-.057, .021), (-.064, .015)], metal)
    q.box(0, -.042, length+.02, span+.096, .012, .011, tone(metal, 1.488), bevel=.002)
    q.box(0, -.053, 1.079, span-.023, .064, .047, tone(wood, .746), 'wood', bevel=.005)
    for s in (-1, 1):
        q.box(s*(span+.048)/2, .019, .541, .029, .113, 1.161, metal)
        x = s*(span/2-.101)
        q.box(x, -.072, .538, .084, .06, 1.068, wood, 'wood', bevel=.007, grain='z')
        for z in (.122, .879):
            q.box(x, -.093, z, .088, .034, .043, metal, bevel=.003)
            q.pipe((x, -.108, z), (x, -.117, z), .011, NICKEL, 'satin', n=8)
        if modern:
            x = s*.529
            # Bronze reflector, recessed opal light and flush seating ring.
            for y0, y1, r, c, mat in ((-.058, -.076, .077, metal, 'enamel'),
                                      (-.074, -.082, .066, PATINA, 'satin'),
                                      (-.081, -.084, .048, 0xEAD7AE, 'light')):
                q.pipe((x, y0, .692), (x, y1, .692), r, c, mat, n=16)
        else:
            # A housed, mortised bracket meets the actual roof fall.
            p.box(x, 2.295, .056, .079, .464, .081, metal, 'wood', bevel=.007)
            length, rise = .664, .266
            rafter = p.tilt((x, 2.192, .092), -atan2(rise, length))
            rafter.box(0, 0, hypot(rise, length)*.5, .066, .075, hypot(rise, length)+.011,
                       wood, 'wood', bevel=.007, grain='z')
            for z in (.049, hypot(rise, length)-.051):
                rafter.box(0, 0, z, .075, .083, .045, metal, bevel=.003)
                rafter.pipe((-.044, 0, z), (.044, 0, z), .009, BRONZE, 'satin', n=8)
