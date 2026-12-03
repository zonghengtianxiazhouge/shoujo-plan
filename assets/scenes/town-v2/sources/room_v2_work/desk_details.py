"""Editable, metre-scale desktop and bedside props used by Mio's V2 room."""

import math
import random

import bpy
from mathutils import Matrix, Vector

import scene_core as C


DESK = 'Desktop'
DECOR = 'Books and plants'


class Geometry:
    """Build one editable multi-material mesh per logical piece of a prop."""

    def __init__(self):
        self.vertices = []
        self.faces = []
        self.face_slots = []
        self.materials = []
        self.smooth = []

    def ring(self, points):
        start = len(self.vertices)
        self.vertices.extend(tuple(point) for point in points)
        return list(range(start, len(self.vertices)))

    def face(self, indices, material, smooth=False):
        material = C.material(material)
        if material not in self.materials:
            self.materials.append(material)
        self.faces.append(tuple(indices))
        self.face_slots.append(self.materials.index(material))
        self.smooth.append(smooth)

    def polygon(self, points, material):
        self.face(self.ring(points), material)

    def bridge(self, lower, upper, material, smooth=False):
        for index in range(len(lower)):
            after = (index + 1) % len(lower)
            self.face((lower[index], lower[after], upper[after], upper[index]), material, smooth)

    def solid(self, lower_points, upper_points, material):
        lower = self.ring(lower_points)
        upper = self.ring(upper_points)
        self.face(reversed(lower), material)
        self.bridge(lower, upper, material)
        self.face(upper, material)

    def block(self, cx, cy, cz, width, depth, height, material):
        corners = [(cx - width / 2, cy - depth / 2), (cx + width / 2, cy - depth / 2),
                   (cx + width / 2, cy + depth / 2), (cx - width / 2, cy + depth / 2)]
        self.solid([(x, y, cz - height / 2) for x, y in corners],
                   [(x, y, cz + height / 2) for x, y in corners], material)

    def lathe(self, rings, mapper, materials, sides=40, cap_ends=True):
        loops = []
        for radius, height in rings:
            points = [mapper(radius * math.cos(math.tau * index / sides),
                             radius * math.sin(math.tau * index / sides), height)
                      for index in range(sides)]
            loops.append(self.ring(points))
        if cap_ends:
            self.face(reversed(loops[0]), materials[0])
        for index, (lower, upper) in enumerate(zip(loops, loops[1:])):
            self.bridge(lower, upper, materials[index], True)
        if cap_ends:
            self.face(loops[-1], materials[-1])

    def finish(self, name, collection=DESK):
        ob = C.mesh(name, self.vertices, self.faces, self.materials[0], collection)
        for material in self.materials[1:]:
            ob.data.materials.append(material)
        for poly, index, smooth in zip(ob.data.polygons, self.face_slots, self.smooth):
            poly.material_index = index
            poly.use_smooth = smooth
        return ob


def rounded_rect(width, height, radius, steps=4):
    hw, hh = width / 2, height / 2
    radius = min(radius, hw, hh)
    points = []
    for cx, cy, angle in [(hw - radius, hh - radius, 0), (-hw + radius, hh - radius, 90),
                           (-hw + radius, -hh + radius, 180), (hw - radius, -hh + radius, 270)]:
        for index in range(steps + 1):
            phase = math.radians(angle + 90 * index / steps)
            points.append((cx + radius * math.cos(phase), cy + radius * math.sin(phase)))
    return points


def cubics(points, samples=6):
    """Interpolated points for a hand-placed flex, handle, stem or pencil stroke."""
    points = [Vector(point) for point in points]
    result = [points[0]]
    for index in range(len(points) - 1):
        a, b = points[index:index + 2]
        previous = points[max(0, index - 1)]
        following = points[min(len(points) - 1, index + 2)]
        for step in range(1, samples + 1):
            t = step / samples
            result.append(.5 * (2 * a + (-previous + b) * t +
                                (2 * previous - 5 * a + 4 * b - following) * t * t +
                                (-previous + 3 * a - 3 * b + following) * t * t * t))
    return result


def cable(name, controls, radius=.0017, material='rubber', collection=DESK):
    return C.curve(name, cubics(controls), radius, material, collection)


def surface_rect(g, map_point, u, v, width, height, mat):
    g.polygon([map_point(u - width / 2, v - height / 2), map_point(u + width / 2, v - height / 2),
               map_point(u + width / 2, v + height / 2), map_point(u - width / 2, v + height / 2)], mat)


def stroke(g, mapper, points, width, material):
    for (ax, ay), (bx, by) in zip(points, points[1:]):
        dx, dy = bx - ax, by - ay
        length = math.hypot(dx, dy)
        if length < 1e-8:
            continue
        nx, ny = -dy * width / (2 * length), dx * width / (2 * length)
        g.polygon([mapper(ax + nx, ay + ny), mapper(ax - nx, ay - ny),
                   mapper(bx - nx, by - ny), mapper(bx + nx, by + ny)], material)


# Small single-stroke printing for moulded key legends and book jackets.
LETTERS = {
    'A':['00 02 15 26 35 42 40','02 42'], 'B':['00 06 36 45 44 33 03','33 42 41 30 00'],
    'C':['45 36 16 05 01 10 30 41'], 'D':['00 06 26 44 42 20 00'],
    'E':['46 06 00 40','03 33'], 'F':['00 06 46','03 33'], 'G':['45 36 16 05 01 10 30 41 43 23'],
    'H':['00 06','40 46','03 43'], 'I':['06 46','26 20','00 40'], 'J':['16 46 41 30 10 01'],
    'K':['00 06','46 03 40'], 'L':['06 00 40'], 'M':['00 06 23 46 40'], 'N':['00 06 40 46'],
    'O':['10 30 41 45 36 16 05 01 10'], 'P':['00 06 36 45 44 33 03'],
    'Q':['10 30 41 45 36 16 05 01 10','22 40'], 'R':['00 06 36 45 44 33 03','23 40'],
    'S':['45 36 16 05 04 13 33 42 41 30 10 01'], 'T':['06 46','26 20'],
    'U':['06 01 10 30 41 46'], 'V':['06 20 46'], 'W':['06 10 23 30 46'],
    'X':['06 40','00 46'], 'Y':['06 23 46','23 20'], 'Z':['06 46 00 40'],
    '0':['10 30 41 45 36 16 05 01 10','11 35'], '1':['05 26 20','10 30'],
    '2':['05 16 36 45 44 00 40'], '3':['06 36 45 44 33 23','33 42 41 30 00'],
    '4':['36 02 42','36 30'], '5':['46 06 03 33 42 41 30 00'],
    '6':['45 36 16 05 01 10 30 41 42 33 03'], '7':['06 46 20'],
    '8':['10 30 41 42 33 13 04 05 16 36 45 44 33','13 02 01 10'],
    '9':['41 45 36 16 05 04 13 33 44','41 30 10'], '-':['03 43'], '=':['04 44','02 42'],
    '+':['03 43','25 21'], '.':['10 20'], ',':['21 10'], '/':['00 46'], ';':['25 24','21 10'],
    "'":['26 24'], '[':['36 06 00 30'], ']':['16 46 40 10'], '`':['15 24'], '\\':['06 40'],
    '<':['45 03 41'], '>':['05 43 01'], '^':['02 25 42'], 'v':['05 21 45'], '_':['00 40'],
}


def label(g, mapper, word, x, y, height, material, thickness=None):
    scale = height / 6
    thickness = height * .105 if thickness is None else thickness
    for char in word:
        for path in LETTERS.get(char, []):
            coords = [(x + int(point[0]) * scale, y + int(point[1]) * scale) for point in path.split()]
            stroke(g, mapper, coords, thickness, material)
        x += scale * 5.8


def place(objects, rotation, offset):
    offset = Vector(offset)
    for ob in objects:
        ob.location = rotation @ ob.location + offset
        ob.rotation_euler = (rotation @ ob.rotation_euler.to_matrix()).to_euler()


def oriented_map(origin, axis):
    origin, axis = Vector(origin), Vector(axis).normalized()
    right = axis.orthogonal().normalized()
    forward = axis.cross(right).normalized()
    return lambda x, y, z: origin + right * x + forward * y + axis * z


def screen_material(name, color, emission=.30):
    return C.make_material('display_' + name, color, roughness=.76, emission=emission)


def monitor():
    start = len(C.created)
    tilt = math.radians(7)
    up = Vector((0, math.sin(tilt), math.cos(tilt)))
    forward = Vector((0, -math.cos(tilt), math.sin(tilt)))
    right = Vector((1, 0, 0))
    center = Vector((0, 0, .291))

    def point(u, v, d=0):
        return center + right * u + up * v + forward * d

    def front(d):
        return lambda u, v: point(u, v, d)

    shell = Geometry()
    trim = rounded_rect(.549, .322, .006, 5)
    shell.solid([point(u, v, -.0145) for u, v in trim], [point(u, v, 0) for u, v in trim], 'ink')
    back = rounded_rect(.542, .315, .008, 5)
    back_loops = [shell.ring([point(u * scale, v * scale, depth) for u, v in back])
                  for depth, scale in [(-.022, .96), (-.019, .99), (-.014, 1)]]
    shell.face(reversed(back_loops[0]), 'plastic')
    for first, second in zip(back_loops, back_loops[1:]):
        shell.bridge(first, second, 'plastic')
    shell.finish('Monitor | moulded sixteen-by-nine cabinet')

    stand = Geometry()
    sole = [(-.101, -.083), (.101, -.083), (.099, -.069), (.069, .064), (-.069, .064), (-.099, -.069)]
    stand.solid([(x, y, .0020) for x, y in sole], [(x * .97, y, .0085) for x, y in sole], 'steel')
    stand.finish('Monitor | low pressed-steel foot')
    C.box('Monitor | rectangular support column', (0, .032, .123), (.034, .019, .230), 'metal', DESK, .003)
    C.box('Monitor | column cap', (0, .031, .239), (.035, .021, .018), 'steel', DESK, .003)
    C.box('Monitor | rear pivot housing', (0, .025, .249), (.083, .034, .053), 'plastic', DESK, .006)
    rear = Geometry()
    for index in range(19):
        surface_rect(rear, front(-.0226), -.071 + index * .0078, .095, .0034, .014, 'steel')
    for u, w in [(-.062, .012), (-.044, .009), (.051, .008), (.068, .012)]:
        surface_rect(rear, front(-.0227), u, -.090, w, .004, 'black')
    rear.finish('Monitor | rear vent and sockets')

    bg = screen_material('grey_green', '647A78')
    rail = screen_material('files', '344B50')
    rail_ink = screen_material('files_type', 'A9B8A7')
    rail_line = screen_material('files_dim', '738985')
    toolbar = screen_material('header', '38464B')
    page = screen_material('warm_paper', 'C4C7B4', .16)
    page_shadow = screen_material('page_shadow', '576B68')
    heading = screen_material('graphite', '3F504B', .20)
    copy = screen_material('manuscript', '566865', .20)
    rule = screen_material('faint_rule', 'B7B6A0')
    rust = screen_material('cursor', 'A96350')
    interface = Geometry()
    surface_rect(interface, front(.00035), 0, .003, .536, .302, bg)
    surface_rect(interface, front(.00051), -.210, .003, .115, .302, rail)
    surface_rect(interface, front(.00067), 0, .144, .536, .020, toolbar)
    surface_rect(interface, front(.00067), -.210, .079, .100, .017, rail_line)
    surface_rect(interface, front(.00064), .054, -.004, .305, .255, page_shadow)
    surface_rect(interface, front(.00078), .052, -.000, .305, .255, page)
    surface_rect(interface, front(.00091), .052, .068, .231, .0009, rule)
    surface_rect(interface, front(.00091), .052, -.112, .230, .00075, rule)
    surface_rect(interface, front(.00080), .260, -.010, .0012, .231, rail_line)
    surface_rect(interface, front(.00094), .260, .043, .0026, .064, rail_ink)
    for index in range(3):
        surface_rect(interface, front(.00082), -.254 + index * .0094, .144, .0041, .0030, [rust, rail_ink, rail_line][index])
    for index, length in enumerate([.048, .065, .042, .057, .046]):
        v = .098 - index * .018
        surface_rect(interface, front(.00083), -.247, v, .0060, .0075, rail_ink)
        surface_rect(interface, front(.00084), -.238 + length / 2, v, length, .0017, rail_ink if index == 1 else rail_line)
    for index, length in enumerate([.031, .026, .041]):
        surface_rect(interface, front(.00089), .204 + index * .021, .144, length * .39, .0017, rail_ink)
    rng = random.Random(41)
    for row, (v, end) in enumerate(zip([.050, .039, .028, .017, -.004, -.015, -.026, -.047, -.058, -.069],
                                         [.157, .151, .145, .079, .156, .137, .102, .151, .142, .095])):
        u = -.065 + (.007 if row in (0, 4, 7) else 0)
        while u < end - .003:
            width = min(rng.uniform(.008, .030), end - u)
            surface_rect(interface, front(.00093), u + width / 2, v, width, .00145, copy)
            u += width + rng.uniform(.0024, .0045)
    surface_rect(interface, front(.00096), .100, -.069, .0011, .006, rust)
    interface.finish('Monitor | original manuscript editor and file sidebar')

    basis = Matrix((right, up, forward)).transposed().to_euler()
    for name, content, u, v, height, mat in [
            ('document title', 'The east window', -.065, .090, .018, heading),
            ('document folio', '03   /   FIELD NOTES', -.064, .111, .0070, rust),
            ('sidebar heading', 'Draft folder', -.251, .123, .0093, rail_ink),
            ('page counter', '3', .050, -.121, .007, copy)]:
        obj = C.text('Monitor | ' + name, content, point(u, v, .00105), height, mat, basis, DESK)
        obj.data.align_x = 'LEFT'
        obj.data.extrude = 0
    led = Geometry()
    surface_rect(led, front(.00055), .243, -.154, .0043, .00085, 'sage')
    led.finish('Monitor | standby dot')
    C.transform(C.created[start:], (.022, .150, .75), math.radians(-15))
    cable('Monitor | power and display lead', [(.054, .180, .955), (.072, .198, .931), (.060, .214, .867),
          (.041, .230, .800), (.047, .256, .761), (.074, .297, .754), (.118, .322, .754),
          (.133, .345, .752), (.135, .356, .731), (.132, .357, .689), (.117, .355, .622)], .0023)


def keyboard():
    start = len(C.created)
    case = Geometry()
    perimeter = rounded_rect(.338, .137, .008, 5)
    top_z = lambda y: .0113 + y * .041
    foot = case.ring([(x * .98, y * .98, .001) for x, y in perimeter])
    seam = case.ring([(x, y, .0045) for x, y in perimeter])
    lip = case.ring([(x, y, top_z(y) - .0012) for x, y in perimeter])
    top = case.ring([(x * .992, y * .985, top_z(y)) for x, y in perimeter])
    case.face(reversed(foot), 'rubber')
    case.bridge(foot, seam, 'ink'); case.bridge(seam, lip, 'plastic'); case.bridge(lip, top, 'metal')
    case.face(top, 'plastic'); case.finish('Keyboard | tapered compact case')

    pitch, unit_start = .01905, -.1544
    key_shapes = {}
    legends = Geometry()
    rows = [
        (.046, [(0,'ESC',1),(1.48,'F1',1),(2.48,'F2',1),(3.48,'F3',1),(4.48,'F4',1),
                (5.62,'F5',1),(6.62,'F6',1),(7.62,'F7',1),(8.62,'F8',1),
                (9.77,'F9',1),(10.77,'F10',1),(11.77,'F11',1),(12.77,'F12',1),(14,'DEL',1),(15.28,'INS',1)]),
    ]
    row_defs = [
        (.0234,[('`',1)]+[(s,1) for s in '1234567890-=']+[('BACK',2)],'HOME'),
        (.0048,[('TAB',1.5)]+[(s,1) for s in 'QWERTYUIOP[]']+[('\\',1.5)],'PGU'),
        (-.0138,[('CAPS',1.75)]+[(s,1) for s in "ASDFGHJKL;'"]+[('ENTER',2.25)],'PGD'),
        (-.0324,[('SHIFT',2.25)]+[(s,1) for s in 'ZXCVBNM,./']+[('SHIFT',1.75),('^',1)],'END'),
        (-.0510,[('CTL',1.25),('SYS',1.25),('ALT',1.25),(' ',6.25),('ALT',1),('FN',1),('<',1),('v',1),('>',1)],None),
    ]
    for cy, values, end in row_defs:
        position = 0
        row = []
        for legend, units in values:
            row.append((position, legend, units)); position += units
        if end:
            row.append((15.28, end, 1))
        rows.append((cy, row))

    for row_index, (cy, row) in enumerate(rows):
        for column, token, units in row:
            cx = unit_start + (column + units / 2) * pitch
            depth = .0142 if row_index == 0 else .0169
            width = units * pitch - .0020
            mod_key = token != ' ' and (len(token) > 1 or token in ('^','<','v','>'))
            color = 'coral' if token == 'ESC' else 'paint_blue' if mod_key else 'keycap'
            key = (round(width, 6), depth, color)
            name = 'Keyboard | key ' + (token if token.strip() else 'space')
            if key in key_shapes:
                cap = C.register(bpy.data.objects.new(name, key_shapes[key]), name, None, DESK)
            else:
                geo = Geometry()
                bottoms = rounded_rect(width, depth, .00175, 3)
                edges = rounded_rect(width-.0018, depth-.0016, .0019, 3)
                tops = rounded_rect(width-.0026, depth-.0023, .0019, 3)
                low = geo.ring([(x,y,0) for x,y in bottoms]); mid = geo.ring([(x,y,.0038) for x,y in edges])
                high = geo.ring([(x,y,.00435) for x,y in tops]); geo.face(reversed(low), color)
                geo.bridge(low, mid, color); geo.bridge(mid, high, color); geo.face(high, color)
                cap = geo.finish(name); key_shapes[key] = cap.data
            cap.location = (cx, cy, top_z(cy) + .00017)
            cap.rotation_euler.x = math.atan(.041)
            if token.strip():
                height = .00265 if len(token)>1 else .00385
                x = cx - width/2 + .00325
                y = cy - .0005
                mapper = lambda u,v: (u,v,top_z(v) + .00465)
                label(legends, mapper, token, x, y, height, 'white' if mod_key else 'steel')
    surface_rect(legends, lambda u,v: (u,v,top_z(v)+.00022), .145, -.051, .006, .0017, 'sage')
    legends.finish('Keyboard | individual printed legends')
    C.transform(C.created[start:], (-.011, -.094, .75), math.radians(-2))
    cable('Keyboard | USB flex', [(.082,-.030,.758),(.092,-.008,.755),(.115,.008,.754),
          (.133,.034,.753),(.136,.062,.753),(.116,.090,.753),(.103,.123,.753),(.103,.169,.754)], .00145)


def mouse():
    mat_g = Geometry()
    pad = rounded_rect(.177, .167, .012, 5)
    mat_g.solid([(x,y,0) for x,y in pad], [(x,y,.0022) for x,y in pad], 'fabric_gray')
    pad_ob = mat_g.finish('Mouse | felt pad')
    pad_ob.location = (.258, -.097, .75025); pad_ob.rotation_euler.z = math.radians(2)
    shell_start = len(C.created)

    body = Geometry()
    def contour(scale, z, crown=0):
        coords=[]
        for i in range(48):
            a=math.tau*i/48; u,v=math.cos(a),math.sin(a)
            x=math.copysign(abs(u)**.82,u)*(.0316+.0020*(-v))*scale
            y=math.copysign(abs(v)**.78,v)*.052*scale
            coords.append((x,y,z+crown*(-v)*.0017))
        return coords
    rings = [body.ring(contour(s,z,crown)) for s,z,crown in [( .89,.0005,0),(1,.006,0),(.992,.013,1),
                                                             (.866,.021,1.7),(.63,.028,2.2),(.34,.0315,1.1)]]
    body.face(reversed(rings[0]), 'rubber')
    for i,(a,b) in enumerate(zip(rings,rings[1:])):
        body.bridge(a,b,'ink' if i<2 else 'paint_blue',True)
    body.face(rings[-1], 'paint_blue', True); body.finish('Mouse | low asymmetric shell')
    wheel_axis=(math.pi/2,0,math.pi/2)
    C.cylinder('Mouse | rubber scroll wheel',(0,.017,.028),.006,.0065,'rubber',DESK,32,wheel_axis)
    cable('Mouse | split between buttons',[(0,.047,.016),(0,.040,.019),(0,.030,.024),(0,.023,.0275)],.00065,'ink')
    cable('Mouse | switch tail',[(0,.010,.031),(0,.001,.032),(0,-.005,.032)],.00055,'ink')
    C.transform(C.created[shell_start:], (.248,-.102,.7525), math.radians(-7))


LAMP_JOINT = Vector((.522, -.031, 1.305))
LAMP_AIM = Vector((-.51, -.31, -.805)).normalized()
LAMP_EMITTER = LAMP_JOINT + LAMP_AIM * .088


def lamp():
    base = (.682, .112)
    form = Geometry()
    base_map = lambda x,y,z: (base[0]+x,base[1]+y,.7502+z)
    rings = [(.051,0),(.057,.0015),(.058,.005),(.057,.0085),(.056,.010),(.047,.0116)]
    form.lathe(rings,base_map,['rubber','ink','paint_blue','paint_blue','paint_blue'],48)
    form.finish('Lamp | low weighted foot')
    C.cylinder('Lamp | swivel socket',(*base,.7755),.018,.027,'steel',DESK,32)
    C.cylinder('Lamp | swivel bearing',(*base,.790),.015,.007,'brass',DESK,32)
    low = Vector((*base,.799)); elbow = Vector((.730,.149,1.050))
    joints = [low,elbow,LAMP_JOINT]
    for index,(bottom,top) in enumerate(zip(joints,joints[1:])):
        direction=(top-bottom).normalized()
        for side in [-1,1]:
            offset=Vector((0,.0075*side,0)); a=bottom+offset; b=top+offset
            bar=C.box('Lamp | paired arm %d %s'%(index+1,'inside' if side==1 else 'outside'),
                      (a+b)*.5,(.0090 if index==0 else .0100,.0042,(b-a).length),
                      'paint_blue',DESK,.0010)
            bar.rotation_euler=direction.to_track_quat('Z','Y').to_euler()
    for index,joint in enumerate(joints):
        axis=Vector((0,1,0)); rad=[.0127,.0127,.0105][index]
        C.rod('Lamp | joint sleeve '+str(index+1),joint-axis*.011,joint+axis*.011,rad,'steel',DESK)
        C.rod('Lamp | exposed pivot cap '+str(index+1),joint-axis*.0128,joint-axis*.0114,rad*.68,'silver',DESK)
        offset=Vector((rad*.31,0,rad*.22))
        C.rod('Lamp | pivot slot '+str(index+1),joint-axis*.0131-offset,joint-axis*.0131+offset,.00065,'steel',DESK)

    for side in [-1,1]:
        anchor=low+(elbow-low)*.085+Vector((-.008,.0128*side,0))
        end=low+(elbow-low)*.945+Vector((-.011,.0128*side,0))
        line=end-anchor; axis=line.normalized(); ux=axis.cross(Vector((0,1,0))).normalized(); uy=axis.cross(ux)
        coil=[anchor,anchor+line*.105]
        for i in range(115):
            fraction=i/114; phase=math.tau*12*fraction
            coil.append(anchor+line*(.105+fraction*.765)+.0030*(ux*math.cos(phase)+uy*math.sin(phase)))
        coil.extend([anchor+line*.90,end]); C.curve('Lamp | counterbalance spring',coil,.00070,'metal',DESK)

    back = LAMP_JOINT - LAMP_AIM*.016
    C.rod('Lamp | swivelling lampholder',back,LAMP_JOINT+LAMP_AIM*.015,.0135,'steel',DESK)
    shade = Geometry()
    rings = [(.014,.003),(.021,.008),(.026,.018),(.030,.031),(.037,.048),(.048,.068),
             (.058,.085),(.061,.092),(.0618,.095),(.0603,.0964),(.0586,.0954),
             (.057,.089),(.048,.073),(.035,.052),(.028,.035),(.023,.020),(.014,.012)]
    shade.lathe(rings,oriented_map(LAMP_JOINT,LAMP_AIM),
                ['paint_blue']*8+['metal','paint_ivory']+['ceramic']*6,64)
    shade.finish('Lamp | flared steel shade with enamel lining')
    diffuser=Geometry()
    diffuser.lathe([(.019,.036),(.022,.047),(.027,.056),(.028,.066),(.025,.073),(.019,.078),(.008,.080)],
                   oriented_map(LAMP_JOINT,LAMP_AIM),['paint_ivory','ceramic','emissive','emissive','emissive','emissive'],48)
    diffuser.finish('Lamp | opal diffuser')
    disk=Geometry(); disk.lathe([(.0048,0),(.005,.0012),(.0046,.0025)],
                                lambda x,y,z: (base[0]-.024+x,base[1]-.025+y,.7620+z),
                                ['steel','ink'],24); disk.finish('Lamp | foot switch')
    cable('Lamp | braided flex',[(.705,.155,.757),(.698,.186,.754),(.700,.225,.753),
          (.726,.265,.753),(.742,.298,.753),(.744,.332,.753),(.734,.347,.750),
          (.729,.357,.733),(.722,.359,.699),(.704,.356,.665)],.0016)


def book(name, thickness, height, depth, covers, foil, title, style, collection):
    g=Geometry(); t=thickness; h=height; d=depth; board=.00125
    g.block(0,.0023,h/2,t-board*2,d-.0060,h-.004,'paper_edge')
    for side in (-1,1):
        g.block(side*(t-board)/2,.0007,h/2,board,d-.0014,h,covers)
    front_edge=[(-t/2,-d/2+.0018)]
    for i in range(13):
        q=math.pi*(1-i/12)
        front_edge.append((math.cos(q)*t*.50,-d/2+.0007-.0020*math.sin(q)))
    front_edge.append((t/2,-d/2+.0018))
    g.solid([(x,y,.0002) for x,y in front_edge],[(x,y,h-.0002) for x,y in front_edge],covers)
    def spine(x,z):
        return (x,-d/2+.0007-.0020*math.sqrt(max(0,1-(x/(t*.50))**2))-.00018,z)
    def jacket(u,v):
        return (-t/2-.00017, -u, v)

    band_pos=[.16,.74,.24,.67][style%4]*h
    surface_rect(g,spine,0,band_pos,t*.97,.0045,foil)
    surface_rect(g,spine,0,band_pos+.0041,t*.97,.00105,foil)
    surface_rect(g,jacket,0,band_pos,d*.985,.0045,foil)
    surface_rect(g,jacket,0,band_pos+.0041,d*.985,.00105,foil)
    def spine_letter(u,v):
        return spine(t*.10-v,u)
    label(g,spine_letter,title[:8],h*.31,0,min(.0054,t*.32),foil)
    surface_rect(g,spine,0,.019,t*.45,.0013,foil)
    surface_rect(g,spine,0,.0158,t*.32,.00075,foil)
    label(g,jacket,title,-d*.38,h*.83,.0095,foil)
    surface_rect(g,jacket,-d*.20,h*.795,d*.35,.0010,foil)
    surface_rect(g,jacket,-d*.25,h*.78,d*.25,.0007,foil)
    cx,cz = -.05*d,.50*h
    if style%3==0:
        for rad in [d*.27,d*.215,d*.162]:
            arc=[(cx+rad*math.cos(math.pi*i/24),cz+.91*rad*math.sin(math.pi*i/24)) for i in range(25)]
            stroke(g,jacket,arc,.00115,foil)
        stroke(g,jacket,[(cx-d*.32,cz-.002),(cx+d*.32,cz-.002)],.0012,foil)
    elif style%3==1:
        for k in range(4):
            pts=[(-d*.35+i*d*.70/20,cz+(i-10)*.0014+.005*math.sin(i*.45+k*.55)-k*.006) for i in range(21)]
            stroke(g,jacket,pts,.00105,foil)
    else:
        for i in range(6):
            width=d*(.53-i*.055)
            surface_rect(g,jacket,0,cz+i*.0040,width,.0010,foil)
        for u in [-.16*d,.16*d]:
            stroke(g,jacket,[(u,cz+.025),(u,cz-.023)],.0010,foil)
    edge = lambda x,z:(x,d/2-.00059,z)
    for k in range(6):
        x=-t*.35+k*t*.135
        surface_rect(g,edge,x,h*.50,.00022,h*.93,'paper')
    ob=g.finish(name,collection)
    ob['title']=title.title()
    return ob


def desk_books():
    start=len(C.created)
    titles=[
        ('HOURS',.024,.216,.146,'book_red','paper',.326,.231,.012),
        ('FOLIO',.016,.192,.137,'paper','ink',.349,.229,-.012),
        ('MOSS', .026,.173,.124,'book_olive','ink',.377,.229,.018),
        ('TIDE', .031,.222,.153,'book_blue','paper',.414,.233,.010),
        ('SILL', .018,.205,.142,'paint_blue','sage',.447,.235,-.012),
        ('WALKS',.025,.185,.130,'paper','book_red',.488,.235,-.074),
    ]
    for i,(title,t,h,d,color,print_color,x,y,lean) in enumerate(titles):
        volume=book('Desk books | '+title.title(),t,h,d,color,print_color,title,i,DESK)
        volume.rotation_euler.y=lean
        volume.location=(x,y,.7502+abs(math.sin(lean))*t/2)
    C.box('Bookend | folded foot',(.471,.232,.7514),(.088,.111,.0023),'metal',DESK,.0007)
    # The rounded wire upright disappears behind the end volume at the foot.
    C.curve('Bookend | bent wire frame',cubics([(.514,.185,.753),(.516,.185,.799),
        (.516,.193,.857),(.516,.203,.866),(.516,.258,.866),(.516,.269,.857),
        (.516,.275,.800),(.514,.275,.753)]),.0025,'metal',DESK)
    angle=Matrix.Rotation(math.radians(-23),3,'Z')
    offset=Vector((.49,-.028,0))-angle@Vector((.406,.232,0))
    place(C.created[start:],angle,offset)


def build_book_stack():
    start=len(C.created); floor=0
    for index,(title,t,h,d,color,print_color,x,y,yaw) in enumerate([
        ('LOW TIDE',.026,.226,.151,'paint_blue','paper',.004,.004,-4),
        ('GREEN',.018,.202,.133,'book_olive','paper',-.004,.002,3),
        ('WINDOW',.016,.189,.125,'paper','book_red',.005,-.004,-8),
    ]):
        volume=book('Bedside books | '+title.title(),t,h,d,color,print_color,title,index+1,DECOR)
        rotation=Matrix.Rotation(math.radians(yaw),3,'Z')@Matrix.Rotation(math.pi/2,3,'Y')
        center=Vector((x,y,floor+t/2))-rotation@Vector((0,0,h/2))
        place([volume],rotation,center); floor+=t+.00035
    return C.created[start:]


def coffee_cup():
    start=len(C.created)
    identity=lambda x,y,z:(x,y,z)
    cork=C.make_material('cork_coaster','9A7C5F',.91)
    glaze=C.make_material('mug_oat_glaze','D9D5BD',.33)
    glazed_line=C.make_material('mug_slip_glaze','69837B',.34)
    tea=C.make_material('tea_surface','514034',.23)
    reflection=C.make_material('tea_window_reflection','8A7C67',.39)
    coaster=Geometry()
    coaster.lathe([(.046,0),(.048,.0007),(.048,.0026),(.047,.0031)],identity,[cork]*3,52)
    coaster.finish('Cup | thin cork coaster')

    cup=Geometry()
    profile=[(.025,.0031),(.0263,.0032),(.0268,.0046),(.0294,.0052),(.0310,.0080),
             (.0343,.0200),(.0351,.0240),(.0356,.0264),(.0359,.0280),(.0361,.0291),
             (.0362,.0298),(.0374,.045),(.0395,.072),(.0407,.085),(.0408,.0880),
             (.0403,.0899),(.0392,.0905),(.0383,.0901),(.0379,.0890),(.0378,.0860),
             (.0366,.0720),(.0348,.0460),(.0320,.0210),(.0290,.0120),(.0250,.0105)]
    colors=[glaze]*(len(profile)-1); colors[6]=glazed_line; colors[9]=glazed_line
    cup.lathe(profile,identity,colors,64)
    h_direction=Vector((.17,-.985,0)).normalized(); h_side=Vector((-h_direction.y,h_direction.x,0))
    path=cubics([(.0374,.0690),(.0430,.0720),(.0540,.0729),(.0608,.0660),
                 (.0618,.0520),(.0570,.0370),(.0493,.0275),(.0407,.0255),(.0344,.0270)],4)
    handle=[]
    for i,p in enumerate(path):
        normal=(path[min(i+1,len(path)-1)]-path[max(i-1,0)]).normalized()
        normal3=-normal.y*h_direction+Vector((0,0,normal.x))
        center=h_direction*p.x+Vector((0,0,p.y))
        width=.0043+(.0008 if i in (0,len(path)-1) else 0)
        handle.append(cup.ring([center+h_side*(.0049*math.cos(math.tau*j/10))+normal3*(width*math.sin(math.tau*j/10))
                                for j in range(10)]))
    cup.face(reversed(handle[0]),glaze)
    for a,b in zip(handle,handle[1:]): cup.bridge(a,b,glaze,True)
    cup.face(handle[-1],glaze); cup.finish('Cup | hollow glazed stoneware and pulled handle')
    liquid=Geometry()
    liquid.lathe([(.0351,.0684),(.03575,.0685),(.03625,.06925)],identity,[tea,tea],64,False)
    disc=[(.0351*math.cos(math.tau*i/64),.0351*math.sin(math.tau*i/64),.06842) for i in range(64)]
    liquid.polygon(disc,tea)
    for radius,a1,a2 in [(.0336,.20,1.13),(.0322,.67,1.00)]:
        points=[(radius*math.cos(a1+(a2-a1)*i/18),radius*math.sin(a1+(a2-a1)*i/18)) for i in range(19)]
        stroke(liquid,lambda x,y:(x,y,.06859),points,.00045,reflection)
    liquid.finish('Cup | tea and window reflection')
    C.transform(C.created[start:],(-.231,.040,.7501),math.radians(-8))


def notebook():
    start=len(C.created)
    w,d=.108,.0765
    stock=C.make_material('journal_stock','AAAF9A',.87)
    covering=Geometry()
    for side in [-1,1]:
        border=rounded_rect(w+.0034,d*2+.0050,.0031,4)
        xc=side*(w/2+.0008)
        covering.solid([(xc+x,y,.0014) for x,y in border],[(xc+x,y,.0028) for x,y in border],'sage')
    covering.block(0,0,.0022,.006,d*2,.0020,'fabric_gray')
    covering.finish('Notebook | linen binding boards')
    ribbon=Geometry()
    ribbon.polygon([(-.0008,-.068,.0027),(.0035,-.068,.0027),(.009,-.095,.0008),(.0055,-.093,.001)],'book_red')
    ribbon.finish('Notebook | cotton ribbon marker')

    def page_z(x,y):
        a=abs(x)
        bow=.0047*(1-math.exp(-a/.0038))*math.exp(-a/.029)
        flip=(max(0,(y-.035)/.042)**2 if x>0 else .30*max(0,(-y-.039)/.037)**2)
        return .00665+bow+.00036*(a/w)**1.5+.0028*(a/w)**3.8*flip

    pages=Geometry()
    xs=[.0007,.0026,.0053,.0095,.016,.027,.043,.070,.091,w]
    ys=[-d,-.063,-.038,0,.035,.059,.070,d]
    for side in [-1,1]:
        top=[]; bottom=[]
        for x in xs:
            row=[]; low=[]
            for y in ys:
                xx=side*x
                row.append(pages.ring([(xx,y,page_z(xx,y))])[0])
                low.append(pages.ring([(xx,y,.00295+.10*(page_z(xx,y)-.00665))])[0])
            top.append(row); bottom.append(low)
        for i in range(len(xs)-1):
            for j in range(len(ys)-1):
                face=(top[i][j],top[i+1][j],top[i+1][j+1],top[i][j+1]); base=(bottom[i][j],bottom[i+1][j],bottom[i+1][j+1],bottom[i][j+1])
                pages.face(face if side>0 else reversed(face),stock,True)
                pages.face(reversed(base) if side>0 else base,'paper_edge')
        up=top[0][:]+[row[-1] for row in top[1:]]+list(reversed(top[-1][:-1]))+[row[0] for row in reversed(top[1:-1])]
        low=bottom[0][:]+[row[-1] for row in bottom[1:]]+list(reversed(bottom[-1][:-1]))+[row[0] for row in reversed(bottom[1:-1])]
        if side>0: up.reverse(); low.reverse()
        pages.bridge(low,up,'paper_edge')
        for j in [1,2,3]:
            f=j/4
            for ya,yb in zip(ys,ys[1:]):
                x=side*(w+.00007)
                za=.00295+(page_z(x,ya)-.00295)*f; zb=.00295+(page_z(x,yb)-.00295)*f
                pages.polygon([(x,ya,za),(x,yb,zb),(x,yb,zb+.00015),(x,ya,za+.00015)],'paper')
    pages.finish('Notebook | curved open page blocks and deck edges')
    pencil=C.make_material('notebook_graphite','495C55',.85)
    ruling=C.make_material('notebook_hairlines','839183',.85)
    pen_ink=C.make_material('notebook_blue_ink','354B57',.85)
    print_mesh=Geometry()
    paper=lambda x,y:(x,y,page_z(x,y)+.00039)
    label(print_mesh,paper,'MAY 03',-.091,.054,.004,pen_ink)
    stroke(print_mesh,paper,[(-.092,.048),(-.020,.048)],.00052,ruling)
    for y in [.034,.024,.014,-.002,-.012,-.022,-.038,-.048]:
        stroke(print_mesh,paper,[(-.092,y-.0013),(-.017,y-.0013)],.00025,ruling)
    rng=random.Random(7)
    for row,(y,line_length) in enumerate([(.034,.065),(.024,.057),(.014,.044),(-.002,.069),
                                          (-.012,.061),(-.022,.039),(-.038,.061),(-.048,.040)]):
        x=-.090+(.003 if row in (0,3,6) else 0)
        end=-.090+line_length
        while x<end-.0020:
            span=min(end-x,rng.uniform(.006,.014))
            pts=[(x,y)]
            for j in range(1,max(3,int(span/.0016))):
                fraction=j/max(3,int(span/.0016))
                pts.append((x+span*fraction,y+rng.uniform(-.00035,.0020)))
            pts.append((x+span,y+.0005)); stroke(print_mesh,paper,pts,.00072,pen_ink)
            x+=span+rng.uniform(.0020,.0033)
    label(print_mesh,paper,'LEAVES',.018,.054,.004,pencil)
    stroke(print_mesh,paper,[(.017,.047),(.083,.047)],.00042,ruling)
    def sketch(points,thick=.00074):
        stroke(print_mesh,paper,[tuple(p) for p in cubics(points,4)],thick,pencil)
    sketch([(.032,-.017),(.040,.000),(.052,.015),(.063,.035)])
    sketch([(.044,.004),(.033,.006),(.027,.016),(.034,.015),(.041,.011),(.044,.004)])
    sketch([(.050,.013),(.053,.023),(.046,.031),(.044,.020),(.050,.013)])
    sketch([(.054,.019),(.068,.022),(.074,.031),(.065,.029),(.054,.019)])
    sketch([(.039,-.001),(.052,-.003),(.063,.004),(.051,.005),(.039,-.001)])
    sketch([(.062,.033),(.065,.041),(.062,.043),(.059,.037),(.062,.033)])
    sketch([(.026,-.018),(.042,-.019),(.055,-.017)],.0003)
    for i in range(3):
        y=-.033-i*.008
        stroke(print_mesh,paper,[(.018,y),(.021,y),(.021,y+.003),(.018,y+.003),(.018,y)],.00040,pencil)
        sketch([(.025,y+.001),(.028,y+.0015),(.031,y+.0006),(.035,y+.0016),(.041-i*.0013,y+.001)],.00037)
    print_mesh.finish('Notebook | manuscript handwriting and leaf study')

    # A small ticket shows from under the cover, with the clipped edge visible.
    ticket=Geometry(); paper_map=lambda x,y:(x,y,.0010)
    ticket.polygon([(-.113,.044,.0008),(-.059,.057,.0008),(-.067,.088,.0008),(-.119,.076,.0008),(-.121,.073,.0008)],'paper')
    stroke(ticket,paper_map,[(-.118,.072),(-.069,.084)],.0016,'coral')
    for i in range(8):
        x=-.082+i*.0012; stroke(ticket,paper_map,[(x,.076),(x-.0012,.081)],.0004,'plastic')
    ticket.finish('Notebook | tucked paper ticket')

    pen=Geometry(); nib=Vector((.049,-.065,.0092)); axis=Vector((.268,.963,.028)).normalized()
    mapper=oriented_map(nib,axis)
    profile=[(.00034,0),(.00065,.0010),(.00100,.0025),(.0028,.0100),(.0036,.014),(.0037,.018),
             (.0038,.033),(.0037,.035),(.0037,.036),(.0040,.038),(.00380,.103),(.0039,.111),
             (.0039,.122),(.0034,.125),(.0024,.126),(.0024,.129),(.0021,.1305)]
    pen.lathe(profile,mapper,['ink','metal','silver','metal','rubber','rubber','rubber','silver','paint_blue',
                              'paint_blue','paint_blue','paint_blue','metal','steel','steel','metal'],28)
    pen.finish('Notebook | refillable gel pen, grip and metal tip')
    clip=[nib+axis*zz+Vector((.0010,0,up)) for zz,up in [(.122,.0032),(.118,.0047),(.107,.0051),(.096,.0048),(.093,.0036)]]
    cable('Notebook | pen clip',clip,.00072,'silver')
    C.transform(C.created[start:],(-.247,-.238,.75015),math.radians(-9))


def build_planter():
    """One compact trailing cutting with separate leaf blades; base on z=0."""
    start=len(C.created); identity=lambda x,y,z:(x,y,z)
    earthen=C.make_material('unglazed_clay','AC7D65',.84)
    bisque=C.make_material('clay_cut_edge','BF9981',.83)
    deep=C.make_material('leaf_shadow','496352',.74)
    saucer=Geometry()
    saucer.lathe([(.047,0),(.051,.001),(.056,.005),(.058,.009),(.057,.0105),
                  (.054,.0101),(.049,.0040),(.044,.0033)],identity,[earthen,earthen,earthen,bisque,earthen,earthen,earthen],48)
    saucer.finish('Window cutting | unglazed saucer',DECOR)
    pot=Geometry()
    pot.lathe([(.035,.0035),(.038,.0040),(.039,.009),(.047,.070),(.049,.073),(.0514,.0743),
               (.0522,.083),(.0514,.0858),(.049,.086),(.0475,.0836),(.0430,.045),(.035,.014)],
              identity,[earthen,earthen,earthen,earthen,earthen,earthen,bisque,bisque,earthen,earthen,earthen],54)
    pot.finish('Window cutting | wheel-thrown flowerpot',DECOR)
    earth=Geometry(); rng=random.Random(27)
    rings=[earth.ring([(.0436*(j/3)*math.cos(i*math.tau/36),.0436*(j/3)*math.sin(i*math.tau/36),
                       .075+(rng.random()-.5)*.0014) for i in range(36)]) for j in [1,2,3]]
    earth.face(rings[0],'soil')
    for r1,r2 in zip(rings,rings[1:]): earth.bridge(r2,r1,'soil')
    earth.finish('Window cutting | potting soil',DECOR)

    shoots=[[(.001,-.006,.074),(.005,-.009,.108),(.018,-.013,.143),(.022,-.015,.177),(.029,-.011,.207)],
            [(-.001,.002,.074),(-.017,.000,.101),(-.025,.010,.135),(-.039,.010,.159)],
            [(.007,.006,.074),(.023,.016,.097),(.038,.025,.116),(.052,.027,.140)],
            [(-.003,-.004,.074),(-.015,-.017,.099),(-.023,-.029,.114),(-.037,-.040,.123)]]
    for i,controls in enumerate(shoots):
        cable('Window cutting | petiole '+str(i+1),controls,.00175 if i==0 else .0012,'leaf',DECOR)

    blade_specs=[((.029,-.011,.207),(.060,.011,.239),.016,.005,'leaf_light'),
                 ((.021,-.015,.176),(-.047,-.029,.175),.020,.011,'leaf'),
                 ((.017,-.013,.143),(.070,-.050,.142),.023,.013,'leaf_light'),
                 ((-.039,.010,.159),(-.100,.031,.153),.026,.017,'leaf'),
                 ((-.026,.010,.135),(-.028,.063,.144),.021,.012,'leaf_light'),
                 ((.052,.027,.140),(.097,.049,.112),.021,.009,'leaf'),
                 ((.038,.025,.116),(.057,.080,.108),.018,.010,'leaf_light'),
                 ((-.037,-.040,.123),(-.078,-.070,.103),.019,.008,'leaf'),
                 ((-.019,-.023,.108),(.001,-.080,.087),.018,.009,'leaf_light')]
    for i,(base,tip,width,rise,mat) in enumerate(blade_specs):
        base,tip=Vector(base),Vector(tip); axis=tip-base
        side=Vector((-axis.y,axis.x,0)).normalized(); side.z=.25*math.sin(i*1.77)
        blade=Geometry(); sections=[]; veins=[]
        for t in [0,.10,.24,.42,.62,.79,.92,1]:
            center=base+axis*t+Vector((0,0,rise*math.sin(math.pi*t)))
            bulge=math.sin(math.pi*t)**.80; world_width=width*bulge*(1.22-.48*t)
            left=center+side*world_width-Vector((0,0,width*.22*bulge)); right=center-side*world_width-Vector((0,0,width*.15*bulge))
            if t in (0,1):
                sections.append(blade.ring([center])); veins.append(center); continue
            sections.append(blade.ring([left,center,right])); veins.append(center+Vector((0,0,.0003)))
        other=deep if mat=='leaf' else 'leaf'
        for j,(a,b) in enumerate(zip(sections,sections[1:])):
            if len(a)==1:
                blade.face((a[0],b[1],b[0]),mat,True); blade.face((a[0],b[2],b[1]),other,True)
            elif len(b)==1:
                blade.face((a[0],a[1],b[0]),mat,True); blade.face((a[1],a[2],b[0]),other,True)
            else:
                blade.face((a[0],a[1],b[1],b[0]),mat,True); blade.face((a[1],a[2],b[2],b[1]),other,True)
        blade.finish('Window cutting | leaf blade '+str(i+1),DECOR)
        C.curve('Window cutting | leaf midrib '+str(i+1),veins,.00034,'sage',DECOR)
    return C.created[start:]


def build_desktop():
    """Desk coordinates face -Y; the standing surface is at z=.75 metres."""
    start=len(C.created)
    monitor(); keyboard(); mouse(); lamp(); desk_books(); coffee_cup(); notebook()
    return C.created[start:]

