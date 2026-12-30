"""Four handed kitchens with registered basins, tableware and working surfaces."""
from math import cos, pi, sin

from craft import (BRASS, COAL, COPPER, DARK, INK, IVORY, LIGHT, NICKEL, PAPER, TEAL,
                   WALNUT, bezier, cap, column, disk, edge, lathe, leaf, oval,
                   path, rail, slab)
from ink import preserve
from model import tone

STEEL = 0xAFBDBD
OAT = 0xE5DCCA
BASIN = -.502


def cabinet(p, f, s):
    oak, c = f.oak, f.paint
    # No worktop face bridges the sink opening. Support only the rim.
    slab(p, 0, .069, -.036, 1.73, .138, .529, 0x63594C, 'slate', r=.012)
    p.box(0, .374, 0, 1.767, .51, .609, tone(oak, 1.179), 'wood')
    for side in (-1, 1):
        x = .87*side
        p.box(x, .458, -.008, .026, .706, .592, tone(oak, .947), 'wood', grain='z')
        p.box(x, .739, .257, .028, .118, .073, f.walnut, 'wood')
    # The granite actually overhangs the finished side instead of exposing the
    # plumbing chase and carcass. The player room has a 10 cm wall return.
    for side in (-1,1):
        p.box(.889*side,.458,-.004,.019,.673,.629,tone(oak,1.042),
              'wood',bevel=.002,grain='y')
        p.box(.885*side,.763,-.003,.017,.039,.629,f.walnut,'wood',bevel=.002,grain='z')
    if not f.index:
        p.box(0,1.181,-.374,1.763,2.255,.126,0xCFB288,'wood',grain='y')
    p.box(0, .713, -.267, 1.747, .175, .066, f.walnut, 'wood')
    p.box(0, .713, .261, 1.747, .175, .068, tone(f.walnut, .611), 'wood')
    # The three veranda kitchens share a track 345 mm behind the worktop
    # centre. Rebate only the back edge, clearing the sliding 22 mm stile
    # by 4 mm. Keep the basin opening, tiles, front lip and player flat fixed.
    rebate = .0125 if f.index else 0.
    for l, r in ((-.904, BASIN-.235), (BASIN+.235, .904)):
        x = s*(l+r)/2
        p.box(x, .818, rebate/2, r-l, .062, .663-rebate, OAT, 'stone', bevel=.004)
        p.box(x, .708, 0, r-l-.01, .169, .481, oak, 'wood')
    for a in (-1, 1):
        cut = rebate if a<0 else 0.
        p.box(s*BASIN, .818, .28325*a+cut/2, .47, .062, .0965-cut, OAT, 'stone', bevel=.004)
    p.box(0, .806, .331, 1.8, .014, .008, tone(OAT, .834), 'stone', bevel=.002)
    for i in range(4):
        x = s*(i-1.5)*.432
        spans = ((.14, .455), (.461, .648), (.654, .784)) if i == 2 else ((.14, .784),)
        for b, t in spans:
            face = p.local((x, (b+t)/2, .316))
            height = t-b
            leaf(face, 0, 0, 0, .425, height, .038, c, 'enamel', r=.011)
            # Routed centre and sheltered edge. Rina has a painted raised field.
            if height > .5:
                face.rim(0, -.015, .021, .382, height-.072, .013, .009,
                         tone(c, 1.197), 'enamel', .003)
                if f.index == 2:
                    leaf(face, 0, -.015, .022, .331, height-.121, .012,
                         tone(c, 1.097), 'enamel', r=.009)
            cy = .656-(b+t)/2 if len(spans) == 1 else 0
            rail(face.local((0, cy, .018)), .156, reach=.034, r=.008)
        # Upper cabinet: planked oak or a soft eggshell enamel, recessed rails,
        # discrete brass pulls over tenons at the lower edge.
        upper = (0xD4AE7F, 0xB57C4D, 0xF1DDC8, 0x805842)[f.index]
        mat = 'enamel' if f.index == 2 else 'wood'
        p.box(x, 1.991, -.151, .431, .617, .334, tone(upper, .736), mat)
        m = p.local((x, 1.991, .028))
        leaf(m, 0, 0, 0, .426, .622, .036, upper, mat, r=.011, vertical=False)
        if f.index == 3 and i in (0, 1):
            # Smoked reed fronts over the tea cupboard.
            leaf(m, 0, .017, .021, .332, .486, .01, 0x897353, 'reed', vertical=True)
            for j in range(7):
                m.box((j-3)*.042, .017, .03, .012, .485, .014, upper, 'wood')
        else:
            leaf(m, 0, .017, .015, .31, .46, .018, tone(upper, .916),
                 mat, r=.009, vertical=True)
        m.rim(0, .017, .029, .363, .52, .018, .017, tone(upper, 1.128), mat, .004)
        rail(m.local((0, -.272, .019)), .121, f.walnut, .029, .007)
    p.box(0, 1.66, -.127, 1.756, .041, .358, f.walnut, 'wood', bevel=.005)
    p.box(0, 2.312, -.118, 1.771, .036, .381, f.walnut, 'wood', bevel=.004)
    p.box(0, 2.286, .073, 1.768, .028, .041, tone(oak, .86), 'wood', bevel=.004)
    # Full-height grout bed and a tile course wrapping the light rail.
    p.box(0, 1.248, -.322+rebate/2, 1.811, .802, .018-rebate, 0xB5AC9C, 'stone')
    for j in range(6):
        for i in range(14):
            x = (i-6.5)*.129
            glaze = (0xD9D6C4, 0xC3D1C8, 0xE3DFCB, 0xC6D0D4, 0xD4D6CC)
            colour = glaze[(7*i+j*j+3*i*j+f.index)%5]
            p.box(x, .915+j*.132, -.303, .126, .129, .023, colour, 'clay', bevel=.003)
    # Original crockery and the tea tins remain exactly on the top face.
    u = s*-.238
    slab(p, u, 1.331, -.166, .965, .036, .256, oak, r=.011, bevel=.004)
    for a in (-1, 1):
        x = u+a*.433
        p.box(x, 1.247, -.291, .036, .158, .022, TEAL, 'metal', bevel=.004)
        p.pipe((x, 1.19, -.287), (x, 1.313, -.073), .008, BRASS, 'satin', n=8)


def sink(p, s):
    """Tapered pressed basin, rolled lip, strainer, aerator and pump soap."""
    m = p.local((s*BASIN, 0, 0))
    steps = ((.249, .847, .019), (.246, .855, .023), (.233, .859, .033),
             (.219, .854, .041), (.213, .844, .043), (.198, .701, .053),
             (.188, .685, .063), (.174, .678, .071))
    rows = []
    for i, (a, y, r) in enumerate(steps):
        ring = list(edge(2*a, 2*a, r, 7))
        rows.append([((x, y, z), (1.026,1.195,1.0,.819,.723,.687,.772,.907)[i])
                     for x,z in ring+[ring[0]]])
    m.patch(rows, STEEL, 'satin')
    cap(m, ring, .678, 0x9DA9AB, 'satin')
    column(m, 0, .677, -.047, .048, .004, NICKEL, 'satin', 20)
    column(m, 0, .68, -.047, .038, .004, INK, 'enamel', 20)
    column(m, 0, .684, -.047, .033, .002, STEEL, 'satin', 20)
    for j in range(9):
        t = j*2*pi/9
        column(m, .023*cos(t), .685, -.047+.023*sin(t), .004, .002, INK, 'metal', 7)
    tap = m.local((-.029*s, .849, -.26))
    lathe(tap, [(0,.035),(.011,.035),(.016,.029),(.049,.027),(.11,.024),
                (.128,.021),(.132,.017)], STEEL, 'satin', 20, True)
    column(tap, 0, .107, 0, .026, .009, tone(TEAL,.66), 'enamel', 18)
    stem = [(0, .129, 0), (0, .171, 0)]
    for i in range(23):
        a = i*pi/22
        stem.append((0, .209+.159*sin(a), .165-.165*cos(a)))
    stem.extend(((0,.186,.33),(0,.171,.33)))
    path(tap, stem, .014, STEEL, 'satin', 12)
    column(tap, 0, .162, .33, .018, .031, STEEL, 'satin', 14)
    column(tap, 0, .159, .33, .015, .004, INK, 'metal', 14)
    tap.pipe((0,.08,0),(.058*s,.086,.008),.019,STEEL,'satin',n=14)
    tap.pipe((.058*s,.086,.008),(.068*s,.104,.106),.009,STEEL,'satin',n=10)
    disk(tap,.068*s,.104,.104,.007,.004,0x618C9B,'enamel',8)
    bottle = m.local((s*.174,.849,-.242))
    lathe(bottle, [(0,.027),(.005,.032),(.091,.032),(.122,.028),(.133,.011)],
          0x789D93, 'clay', 16, True)
    column(bottle, 0, .126, 0, .016, .027, IVORY, 'enamel')
    bottle.box(.016, .158, 0, .061, .011, .016, IVORY, 'enamel', bevel=.003)
    leaf(bottle, 0,.057,.031,.033,.046,.003,IVORY,'fabric',r=.004,bevel=.0006)
    for i in range(3):
        bottle.box(.001,.061-.006*i,.033,.024-.006*i,.002,.0012,TEAL)
    # The folded tea towel wraps the handle instead of hovering in front of it.
    towel = p.local((-.648*s,.656,.368))
    profile = [(-.182,-.017),(-.042,-.017),(-.008,-.017),
               (.009,-.012),(.014,0),(.01,.013),(-.008,.016),
               (-.053,.017),(-.181,.02),(-.214,.023)]
    pieces = []
    for k,(y,z) in enumerate(profile):
        row = []
        for j in range(19):
            t = j/18
            fade = min(1,abs(y)*9)
            row.append((((.12*t-.06), y+.004*sin(6*t)*fade,
                         z+.006*sin(t*19)*fade), .853+.119*cos(t*19)))
        pieces.append(row[::-1])
    towel.patch(pieces, 0xEAE6D7, 'fabric')
    for y in (-.173,-.189):
        pts = [(j*.12/18-.06, y+.004*sin(j/3), .024+.006*sin(j*19/18)) for j in range(19)]
        path(towel, pts, .002, f_col(s), 'fabric', 5)


def f_col(s):
    return TEAL if s>0 else 0x758B91


def kettle(p, s):
    # The steam source in the player room is above the lid. In the other
    # three flats it is at the end of the spout on the right-hand element.
    x, z = ((-.39,-.049) if s<0 else (.706,.033))
    q = p.local((x,.87,z))
    colour = 0x9E4B34
    lathe(q, [(0,.084),(.004,.089),(.013,.095),(.036,.102),(.113,.102),
              (.128,.099),(.14,.104),(.146,.105),(.149,.093)], colour, 'enamel', 28, True)
    column(q, 0,.133,0,.105,.009, WALNUT,'metal',28)
    lathe(q, [(.146,.106),(.153,.103),(.161,.079),(.172,.037),
              (.174,.014)], IVORY, 'clay', 28, True)
    column(q, 0,.172,0,.014,.013, NICKEL,'satin',14)
    oval(q, 0,.189,0,.025,.013,.025,WALNUT,'wood',16)
    for sign in (-1, 1):
        q.pipe((sign*.087,.119,0),(sign*.109,.119,0),.019,COAL,'enamel',n=10)
        q.pipe((sign*.097,.119,0),(sign*.116,.119,0),.009,BRASS,'satin',n=10)
    arc = []
    for j in range(23):
        a = j*pi/22
        arc.append((.11*cos(a),.12+.135*sin(a),-.048*sin(a)))
    path(q, arc, .009, INK, 'enamel', 9)
    path(q, arc[6:17], .014, WALNUT, 'wood', 11)
    spout = ((.065,.063,.052), (.103,.057,.097), (.129,.117,.136), (.167,.155,.153))
    path(q, list(bezier(*spout)), .019, colour, 'enamel', 12)
    q.pipe((.162,.15,.151),(.169,.158,.154),.023,NICKEL,'satin',n=12)
    q.pipe((.168,.157,.153),(.17,.159,.155),.016,INK,'metal',n=12)


def working_end(p, f, s):
    q = p.local((s*.588, 0, 0))
    slab(q, 0,.856,0,.563,.016,.464,0x263740,'enamel',r=.022,bevel=.003)
    for x in (-.121,.121):
        column(q,x,.863,.013,.109,.003,NICKEL,'metal',32)
        column(q,x,.866,.013,.105,.002,0x354049,'enamel',32)
        for j in range(22):
            a, b = j*2*pi/22, (j+.526)*2*pi/22
            q.pipe((x+.091*cos(a),.869,.013+.091*sin(a)),
                   (x+.091*cos(b),.869,.013+.091*sin(b)),.0012,
                   0x8CA09A,'enamel',n=4,caps=False)
        for i in range(7):
            q.box(x+(i-3)*.015,.865,.19,.01,.002,.009,
                  0xB78C54 if i < 3 else 0x677D80,'enamel')
        for k in (-1,1):
            column(q,x+.082*k,.864,.19,.012,.002,NICKEL,'metal',12)
            column(q,x+.082*k,.866,.19,.009,.001,INK,'enamel',12)
            q.box(x+.082*k,.867,.19,.009,.001,.0016,IVORY,'enamel')
            if k>0:
                q.box(x+.082*k,.867,.19,.0016,.001,.009,IVORY,'enamel')
    kettle(p,s)
    board = p.local((-.117*s, .849, -.017))
    slab(board,0,.015,0,.286,.03,.453,0xBD8A57,'wood',r=.018,bevel=.005,crossgrain=True)
    groove = [(x,.03,z) for x,z in edge(.247,.416,.026,5)]
    path(board,groove,.002,0x8F6746,'wood',5,True)
    for i in range(3):
        board.box((i-1)*.047,.03,0,.003,.001,.38,tone(f.oak,1.32),'wood')
    bin = p.local((.815*s,.849,-.177))
    lathe(bin, [(0,.037),(.094,.046),(.101,.047),(.101,.041),
                (.094,.039),(.018,.032)], 0xB8AB8C,'clay',17)
    for y,r in ((.036,.041),(.049,.042)):
        lathe(bin,[(y,r),(y+.006,r+.001)],TEAL,'clay',17)
    column(bin, 0,.079,0,.039,.008,COAL,'enamel',16)
    for i in range(9):
        a = i*2.392
        bin.pipe((0,.024,0),(.049*cos(a),.234+.031*sin(a),.046*sin(a)),.004,
                 WALNUT if i<6 else 0x973E28,'wood',n=7)
    hood = p.local((.561*s,1.585,-.024))
    slab(hood,0,0,0,.634,.118,.573,0x5B6F72,'enamel',r=.014,bevel=.006)
    leaf(hood,0,.002,.286,.603,.076,.018,0x374548,'enamel',r=.006)
    hood.box(0,-.071,.023,.558,.018,.279,INK,bevel=.004)
    for i in range(13):
        hood.box(0,-.082,-.101+i*.019,.539,.012,.009,STEEL,bevel=.003)
    hood.box(0,-.066,.207,.533,.027,.047,0xC6D0C5,'metal',bevel=.006)
    hood.box(0,-.079,.211,.489,.009,.029,LIGHT,'light',bevel=.002)
    for j in range(4):
        leaf(hood,(.141+j*.04)*s,.001,.296,.034,.026,.015,
             NICKEL if j<3 else BRASS,'satin',r=.004,bevel=.002)
    for j in range(3):
        disk(hood,s*(-.226+.019*j),0,.294,.005,.004,
             0xCEDFA4 if j==0 else STEEL,'enamel',8)


def rack(p, s):
    holder = p.local((-.042*s, 1.283, -.201))
    for x in (-.205,.205):
        holder.pipe((x,0,-.105),(x,0,0),.009,COAL,n=8)
        disk(holder,x,0,-.094,.018,.009,BRASS,'satin',9)
    holder.pipe((-.225,0,0),(.225,0,0),.0085,NICKEL,'satin',n=12)
    for j in range(3):
        q = holder.local(((j-1)*.117,0,.003))
        loop = [(0,.017*cos(k*pi/8),.018*sin(k*pi/8)) for k in range(16)]
        path(q, loop, .0032, BRASS, 'satin', 6, True)
        column(q,0,-.147,0,.009,.133,WALNUT,'wood',9)
        column(q,0,-.179,0,.005,.041,STEEL,'satin',8)
        column(q,0,-.147,0,.01,.015,BRASS,'satin',9)
        if j == 0:
            paddle = q.tilt((0,-.208,0),-.091)
            leaf(paddle,0,0,0,.061,.081,.011,0xB47B46,'wood',r=.016)
            for x in (-.014,0,.014):
                leaf(paddle,x,0,.005,.005,.046,.002,0x724829,'wood',r=.002,bevel=.0004)
        elif j == 1:
            oval(q,0,-.206,0,.031,.042,.012,STEEL,'satin',14)
            oval(q,0,-.207,.006,.023,.035,.008,0x637373,'metal',14)
        else:
            for k in range(4):
                a = k*pi/4
                wires = []
                for i in range(23):
                    t = i/22
                    r = .027*sin(t*2*pi)*sin(t*pi)**.38
                    wires.append((r*cos(a),-.169-.079*sin(t*pi),r*sin(a)))
                path(q,wires,.0017,NICKEL,'satin',5)


def fridge(q, f):
    # All four handwritten notes and the enamel wordmark keep their source geometry.
    body = (0xBDC7C3, 0xC9C7B4, 0xDBD0C3, 0xB4C4BE)[f.index]
    colour = (0xE6E3D8, 0xEEE7D2, 0xF0E5E2, 0xD9DFD4)[f.index]
    slab(q,0,.916,0,.699,1.622,.647,body,'enamel',r=.052,bevel=.024)
    leaf(q,0,.923,.311,.672,1.57,.037,0x717F78,'enamel',r=.037)
    for h,H in ((.364,.454),(1.178,1.121)):
        face = q.local((0,h,0))
        leaf(face,0,0,.364,.673,H,.097,colour,'enamel',r=.044,bevel=.016,sides=6)
        # A recessed edge pull with a brushed bridge on the hinge side.
        handle = face.local((.229,.048,.412))
        leaf(handle,0,0,0,.048,.298,.011,tone(body,.581),'enamel',r=.016)
        rail(handle.roll((0,0,.003),pi/2), .273, NICKEL, .026, .009)
        for y in (-1,1):
            face.box(-.327, y*(H/2-.066),.344,.027,.064,.047,
                     tone(body,.675),'metal',bevel=.007)
    q.box(0,.117,.32,.579,.051,.043,tone(body,.474),'enamel',bevel=.006)
    for j in range(18):
        q.box((j-8.5)*.029,.122,.342,.014,.027,.011,body,'enamel',bevel=.003)
    for s in (-1,1):
        for t in (-1,1):
            column(q, s*.271,.095,t*.244,.038,.042,COAL,'enamel',10)
    preserve(q,'notes')


def galley(f):
    s = 1 if f.index else -1
    key = 'worktop'+str(f.index) if f.index else 'eastKitchen'
    f.assert_footprint(key,1.769,.612,.842)
    f.assert_footprint('fridge',.699,.647,1.727)
    p = f.mount(key)
    cabinet(p,f,s)
    sink(p,s)
    working_end(p,f,s)
    rack(p,s)
    fridge(f.mount('fridge'),f)
    x,y,z,_ = f.item('broadleafHerbs')
    assert all(abs(a-b)<.0002 for a,b in zip((x,y,z),p.point((s*-.795,.852,.132))))
