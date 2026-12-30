"""Human-scale joinery for the four residential entrances and the workshop transom."""
from math import atan2, cos, hypot, pi, sin

from model import FINISH, tone
from openings import reveal

BRONZE = 0xC89963
PATINA = 0x93744D
SHADE = 0x343130


def frame(p, w, h, t, depth, colour, material='wood', bevel=.004):
    """Twin stiles and haunched rails. Grain follows each separate cut."""
    for sign in (-1, 1):
        p.box(sign*(w-t)/2, 0, 0, t, h, depth, colour, material, bevel=bevel, grain='y')
        p.box(0, sign*(h-t)/2, 0, w-2*t, t, depth, tone(colour, 1.038),
              material, bevel=bevel, grain='x')


def diamond(p, w, h, count, wood):
    """A band of half-lapped diamonds with small scalloped brass catches."""
    a = w/count
    for j in range(count):
        q = p.local(((j-(count-1)/2)*a, 0, 0))
        for s in (-1, 1):
            for k in (-1, 1):
                angle = -s*k*atan2(h, a)
                q.roll((s*a/4, k*h/4, 0), angle).box(
                    0, 0, 0, hypot(a, h)/2+.004, .013, .024, wood, 'wood', bevel=.002, grain='x')
        q.box(0, 0, -.011, .014, h-.006, .023, wood, 'wood')
        if j%2:
            q.roll((0, 0, .003), pi/4).box(0, 0, 0, .037, .037, .015,
                                            PATINA, 'satin', bevel=.003)


def screen(p, w, h, style, warm=True):
    """A thin glazed leaf over a folded reed lining with light bleeding through its edge."""
    trim = style['trim']
    frame(p.local((0, 0, -.045)), w+.025, h+.025, .031, .041, trim, 'metal')
    p.plane(0, 0, -.054, w-.031, h-.031, style['glass'], 'glass',
            shade=[.601, .657, .95, 1])
    frame(p.local((0, 0, -.086)), w, h, .019, .057, tone(trim, .526), 'enamel', .002)
    colour = 0xE4D5B9 if warm else 0xC8CBBE
    p.plane(0, 0, -.22, w+.019, h+.019, colour, 'light',
            shade=[.487, .568, .773, .857], uv=[(.129, .17), (.872, .16), (.858, .834), (.167, .821)])
    n = max(11, round(w/.024))
    rows = []
    for k, y in enumerate((-.489, -.24, .057, .317, .481)):
        row = []
        for j in range(n+1):
            x = (j/n-.5)*(w-.047)
            v = (y+.5)*pi
            z = -.141+.016*sin(v)*cos(4.78*x)-.003*cos(j*.79)
            row.append(((x, y*h, z), .73+.123*sin(j*1.24)+.109*y))
        rows.append(row)
    period = FINISH['reed'][4]
    p.patch(rows, colour, 'reed', lambda v: (-v[1]/period, v[0]/period))
    for sign in (-1, 1):
        p.box(0, sign*(h/2-.026), -.139, w-.036, .037, .04, PATINA, 'satin', bevel=.004)


def pull(p, length, lacquer, antique=False):
    """Cylindrical deadbolt and a sprung pull, mounted at two heights."""
    c = PATINA if antique else lacquer
    l = length/2
    p.box(0, .046, .009, .054, length+.196, .024, c, 'enamel', bevel=.007)
    p.box(0, .044, .019, .042, length+.18, .01, tone(c, 1.21), 'satin', bevel=.003)
    for s in (-1, 1):
        p.pipe((0, s*l, .018), (0, s*l, .046), .025, BRONZE, 'satin', n=12)
        p.pipe((0, s*l, .042), (0, s*l, .092), .014, c, 'satin', n=9)
        p.pipe((0, s*(l+.014), .082), (0, s*(l+.044), .082), .021, BRONZE, 'satin')
    p.pipe((0, -l-.018, .082), (0, l+.018, .082), .017, c, 'satin', n=12)
    lock = p.local((0, l+.089, 0))
    lock.pipe((0, 0, .019), (0, 0, .033), .024, BRONZE, 'satin', n=16)
    lock.pipe((0, 0, .03), (0, 0, .039), .017, tone(PATINA, 1.2), 'satin', n=12)
    lock.box(0, -.002, .04, .004, .018, .005, SHADE, bevel=.001)
    for y in (-l-.033, l+.124):
        p.pipe((0, y, .019), (0, y, .026), .004, BRONZE, 'satin', n=6)


def verticals(p, w, b, t, pitch, width, depth, wood, twist=0):
    count = max(1, round(w/pitch))
    for k in range(count):
        x = (k-(count-1)/2)*w/count
        q = p.yaw((x, (t+b)/2, 0), twist)
        q.box(0, 0, 0, width, t-b, depth, tone(wood, 1+.086*cos(k*2.97)),
              'wood', bevel=.002, grain='y')


def lattice(p, w, h, style, traditional):
    # The middle house has a linked transom and close-spaced bars. The north
    # lane uses a wide glazed field over a panelled, ribbed apron.
    wood, dark = style['wood'], style['frame']
    inner = w-.16
    low = .316 if traditional else .676
    top = h-.361 if traditional else h-.094
    front = p.local((0, 0, -.038))
    frame(front.local((0, h/2, 0)), w, h, .092, .092, tone(wood, .861))
    q = front.local((0, (low+top)/2, -.001))
    screen(q, inner, top-low, style, warm=traditional)
    if traditional:
        front.box(0, top+.02, .006, inner, .07, .084, dark, 'wood', bevel=.005)
        height = h-.137-top
        m = front.local((0, top+.053+height/2, 0))
        screen(m, inner, height, style)
        diamond(m.local((0, 0, .013)), inner-.044, height-.023, 5, tone(wood, 1.149))
        verticals(front.local((0, 0, .011)), inner-.041, low, top, .079, .025, .048, wood)
        for y in (low+.157, top-.126):
            front.box(0, y, -.006, inner-.019, .026, .029, dark, 'wood', grain='x')
        front.box(0, 1.069, -.017, inner-.021, .012, .024, PATINA, 'satin')
    else:
        # A stationary broad muntin runs between three narrower slats.
        for j in range(-3, 4):
            x = j*(inner-.035)/8
            front.box(x, (low+top)/2, .007, .031 if j%2 else .019,
                      top-low, .056, wood, 'wood', bevel=.003, grain='y')
        for y in (low+.264, top-.322):
            front.box(0, y, .019, inner-.037, .032, .036, dark, 'wood', bevel=.003)
    # Raised lower panel, toe kick and returned stiles.
    front.box(0, low/2, -.038, inner, low, .083, dark, 'wood')
    front.box(0, low-.034, .028, inner+.008, .079, .062, wood, 'wood', bevel=.006)
    if traditional:
        front.box(0, low/2, .012, inner-.047, low-.159, .039, wood, 'wood', bevel=.007)
        front.box(0, .097, .025, inner-.119, .014, .016, PATINA, 'satin', bevel=.003)
    else:
        verticals(front.local((0, 0, .022)), inner-.042, .105, low-.068,
                  .088, .079, .039, tone(wood, .825))
        front.box(0, .109, .044, inner-.015, .041, .037, dark, 'wood', bevel=.005)
    pull(front.local((-w/2+.047, 1.037, .044)), .401 if traditional else .452, dark, traditional)


def flush(p, w, h, style, east):
    """Inset vertical reed sidelight and ash pivot door, with offset ribs on the east."""
    wood, trim = style['wood'], style['trim']
    slot = .187 if east else .245
    leaf = w-slot
    q = p.local((-slot/2, 0, -.046))
    q.box(0, h/2, -.067, leaf-.013, h-.025, .092, tone(wood, .429), 'wood')
    frame(q.local((0, h/2, -.014)), leaf-.009, h-.013, .046, .071, trim, 'enamel')
    if east:
        q.box(.076, h/2, -.003, leaf-.239, h-.099, .059, tone(wood, .765),
              'wood', grain='y', bevel=.004)
        verticals(q.local((.169, 0, .041)), leaf-.431, .054, h-.054, .051, .033, .036, wood, -.09)
        q.box(-leaf/2+.195, h/2, .011, .283, h-.099, .063,
              tone(wood, 1.084), 'wood', bevel=.006, grain='y')
        q.box(-leaf/2+.347, h/2, .028, .015, h-.101, .039, PATINA, 'satin')
    else:
        count = 10
        for j in range(count):
            y = .048+(h-.098)*(j+.5)/count
            q.box(0, y, .002, leaf-.094, (h-.098)/count-.006, .051,
                  tone(wood, .98+.111*sin(j*1.812)), 'wood', bevel=.004, grain='x')
        q.box(-leaf/2+.128, h/2, .03, .012, h-.102, .009, 0xB79564, 'satin')
    pull(q.local((-leaf/2+.176, 1.04, .039 if east else .027)), .598 if east else .677, trim)
    window = p.local((leaf/2, h/2, -.035))
    screen(window, slot-.022, h-.071, style, warm=not east)
    frame(window, slot+.007, h, .031, .091, trim, 'enamel')
    for y in ((-.677, .044, .787) if east else (-.473, -.407, .847)):
        window.box(0, y, .031, slot-.042, .018, .036, wood, 'wood', bevel=.002)


def entry(p, w, h, style, *, house):
    """Facade callback. Origin at the centre of the clear wall opening."""
    q = p.local((0, -h/2, 0))
    trim, wood = style['trim'], style['wood']
    modern = house in ('A', 'E')
    reveal(p, w, h, .301, tone(trim, .479), 'slate')
    p.plane(0, 0, -.301, w, h, 0x5D5347, 'reed', shade=[.44, .49, .754, .724])
    frame(p.local((0, 0, -.144)), w, h, .051, .155, tone(wood, .621))
    frame(p.local((0, 0, -.06)), w-.035, h-.041, .043, .115, tone(trim, .57), 'enamel')
    material = 'slate' if modern else 'wood'
    frame(p.local((0, 0, .021)), w+.172, h+.135, .091, .099,
          style['base'] if modern else style['frame'], material, .008)
    frame(p.local((0, 0, .059)), w+.039, h+.024, .027, .052, trim, 'metal')
    inner = q.local((0, .045, 0))
    if modern:
        flush(inner, w-.117, h-.104, style, house=='E')
    else:
        lattice(inner, w-.117, h-.104, style, house=='D')
    q.box(0, .042, .012, w-.034, .049, .142, trim, 'enamel', bevel=.007)
    q.box(0, .019, .039, w+.134, .038, .209, tone(style['base'], 1.128),
          'slate', bevel=.006)
    for z in (.086, .115):
        q.box(0, .038, z, w-.112, .005, .009, PATINA, 'satin')
    # Fix each hinge to the moving leaf, not to the jamb beyond a fixed light.
    x = (w-.117)/2-{'A': .245, 'E': .187}.get(house, 0)
    for y in (.331, 1.15, h-.263):
        q.box(x, y, -.009, .069, .081, .026, trim, 'enamel', bevel=.004)
        q.pipe((x, y-.05, .011), (x, y+.05, .011), .015, trim, 'metal', n=9)
        q.pipe((x, y+.037, .011), (x, y+.057, .011), .016, BRONZE, 'satin', n=9)
        for s in (-1, 1):
            u = x+s*.025
            q.pipe((u, y, .003), (u, y, .009), .005, BRONZE, 'satin', n=7)
