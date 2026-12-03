"""Five metre-scale school interiors and exteriors for the V2 town.

All furniture, fixtures, artwork, planting and pitches are editable, original scene geometry.
"""
from math import cos, sin, pi, ceil, sqrt, radians, tau
import random

from mathutils import Vector

import town_kit as K

C = K.C
ARCH, FURN, DECOR, LAND, SIGNS = 'Architecture', 'Furniture', 'Details', 'Landscape', 'Signs'
FRONT = (pi / 2, 0, 0)
TAU = tau


def _mesh(name, vertices, faces, material, group):
    return C.mesh(name, vertices, faces, material, group)


def _paths(name, paths, radius, material='metal', group=DECOR, closed=False, sides=8):
    """Editable tubular assemblies. Thin geometry maintains its true bounds in Blender and glTF."""
    vertices, faces = [], []
    for path in paths:
        pts = [Vector(p) for p in path]
        if closed and (pts[0]-pts[-1]).length < 1e-9:
            pts.pop()
        if len(pts) < 2:
            continue
        start, n = len(vertices), len(pts)
        for i, p in enumerate(pts):
            ahead = pts[(i+1)%n] if closed else pts[min(i+1, n-1)]
            behind = pts[(i-1)%n] if closed else pts[max(i-1, 0)]
            tangent = (ahead-behind).normalized()
            ref = Vector((0,0,1)) if abs(tangent.z)<.92 else Vector((0,1,0))
            ax = tangent.cross(ref).normalized()
            ay = tangent.cross(ax).normalized()
            for j in range(sides):
                a = tau*j/sides
                vertices.append(tuple(p + radius*(ax*cos(a) + ay*sin(a))))
        for i in range(n if closed else n-1):
            lo = start+i*sides
            hi = start+((i+1)%n)*sides
            for j in range(sides):
                k=(j+1)%sides
                faces.append((lo+j,lo+k,hi+k,hi+j))
        if not closed:
            faces.extend((tuple(reversed(range(start,start+sides))), tuple(range(start+(n-1)*sides,start+n*sides))))
    obj = _mesh(name, vertices, faces, material, group)
    for poly in obj.data.polygons:
        poly.use_smooth=len(poly.vertices)==4
    return obj

def _blocks(name, pieces, group=FURN, bevel=0):
    """One mesh per assembly, with editable solid pieces and per-face colors."""
    coordinates = []
    faces = []
    materials = []
    face_materials = []
    local_faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4),
                   (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    for (x, y, z), (w, d, h), material in pieces:
        a, b, c = w / 2, d / 2, h / 2
        offset = len(coordinates)
        coordinates.extend([(x-a,y-b,z-c), (x+a,y-b,z-c), (x+a,y+b,z-c), (x-a,y+b,z-c),
                            (x-a,y-b,z+c), (x+a,y-b,z+c), (x+a,y+b,z+c), (x-a,y+b,z+c)])
        faces.extend(tuple(offset + i for i in face) for face in local_faces)
        if material not in materials:
            materials.append(material)
        face_materials.extend([materials.index(material)] * 6)
    obj = _mesh(name, coordinates, faces, None, group)
    for material in materials:
        obj.data.materials.append(C.material(material))
    for poly, index in zip(obj.data.polygons, face_materials):
        poly.material_index = index
    if bevel:
        modifier = obj.modifiers.new('Rounded edges', 'BEVEL')
        modifier.width = bevel
        modifier.segments = 2
        modifier = obj.modifiers.new('Corner normals', 'WEIGHTED_NORMAL')
        modifier.keep_sharp = True
    return obj


def _vessel(name, x, y, z, profile, material, group=DECOR, count=24):
    # A turned cross section gives bowls, pots and shades a real rim and inside.
    vertices = [(x + r*cos(TAU*i/count), y + r*sin(TAU*i/count), z + level)
                for r, level in profile for i in range(count)]
    faces = []
    for j in range(len(profile)-1):
        for i in range(count):
            a = j * count + i
            b = j * count + (i + 1) % count
            faces.append((a, b, b+count, a+count))
    faces.extend((tuple(reversed(range(count))),tuple(range(len(vertices)-count,len(vertices)))))
    if profile[1][1] < profile[0][1]:
        faces=[tuple(reversed(face)) for face in faces]
    obj = _mesh(name, vertices, faces, material, group)
    for face in obj.data.polygons:
        face.use_smooth = len(face.vertices)==4
    return obj


def _clock(x, y, z):
    face = (x,y-.064,z)
    K.cyl('Wall_clock_case', (x,y,z), .245,.115,'navy',DECOR,48,FRONT)
    K.cyl('Wall_clock_face', face, .217,.012,'paper',DECOR,48,FRONT)
    marks = []
    for i in range(12):
        a = i*TAU/12
        marks.append([(x+sin(a)*.18,y-.074,z+cos(a)*.18),
                      (x+sin(a)*.202,y-.074,z+cos(a)*.202)])
    _paths('Clock_hour_ticks', marks, .006, 'ink')
    _paths('Clock_hands', [[(x-.09,y-.081,z+.05),(x,y-.081,z),(x+.033,y-.081,z+.144)]],
           .010,'navy')
    K.cyl('Clock_pin',(x,y-.087,z),.016,.014,'brass',DECOR,16,FRONT)


def _noticeboard(name,x,y,z,w,h):
    K.box(name+'_frame',(x,y,z),(w,.085,h),'walnut',SIGNS,.025)
    K.box(name+'_cork',(x,y-.049,z),(w-.075,.020,h-.075),'fabric_gray',SIGNS,.01)
    pieces = []
    for i,(ox,oz,c) in enumerate([(-.25,.09,'paper'),(.03,.12,'cream'),(.27,.08,'paint_ivory'),
                                   (-.18,-.19,'paint_ivory'),(.17,-.16,'paint_blue')]):
        wp, hp = w*.225, h*.35
        xx, zz = x+ox*w, z+oz*h
        pieces.append(((xx,y-.067,zz),(wp,.009,hp),c))
        pieces.append(((xx,y-.075,zz+hp*.42),(.028,.012,.026),'coral'))
        for j in range(2):
            pieces.append(((xx-.008,y-.077,zz+hp*(.18-j*.22)),
                           (wp*(.60-.12*j),.002,.008),'metal'))
    _blocks(name+'_paper_and_pins',pieces,SIGNS)


def _open_book(name,x,y,z,w=.40,d=.25):
    verts = [(x-w/2,y-d/2,z+.013),(x,y-d/2,z+.028),(x+w/2,y-d/2,z+.013),
             (x-w/2,y+d/2,z+.013),(x,y+d/2,z+.028),(x+w/2,y+d/2,z+.013)]
    K.box(name+'_cover',(x,y,z+.004),(w+.012,d+.015,.008),'navy',DECOR,.003)
    _mesh(name+'_spread',verts,[(0,1,4,3),(1,2,5,4)],'paper',DECOR)
    lines=[]
    for side in (-1,1):
        for j in range(4):
            yy=y-d*.32+j*d*.15
            lines.append([(x+side*w*.10,yy,z+.026),(x+side*w*.39,yy,z+.018)])
    _paths(name+'_printed_lines',lines,.0015,'ink')


def _meal_tray(name,x,y,z):
    K.box(name+'_tray',(x,y,z+.018),(.45,.315,.024),'sage',DECOR,.018)
    _vessel(name+'_rice_bowl',x-.09,y+.015,z+.034,
            [(.04,0),(.072,.023),(.082,.061),(.073,.062),(.056,.031)],'paint_ivory')
    K.sphere(name+'_rice',(x-.09,y+.015,z+.082),(.071,.067,.022),'paper')
    _vessel(name+'_soup_bowl',x+.09,y+.053,z+.034,
            [(.025,0),(.050,.019),(.058,.054),(.050,.055),(.038,.025)],'book_red')
    K.cyl(name+'_soup',(x+.09,y+.053,z+.078),.048,.004,'walnut',DECOR)
    for i in range(2):
        K.rod(name+'_chopstick',(x-.14,y-.101+i*.012,z+.038),
              (x+.105,y-.101+i*.012,z+.038),.0035,'walnut')


def _kitchen_pan(i,x,y):
    K.box('Bain_marie_pocket_%d'%i,(x,y,1.02),(.57,.36,.035),'metal',FURN,.034)
    K.box('Bain_marie_food_%d'%i,(x,y,1.043),(.49,.28,.018),'walnut',DECOR,.04)
    colors=['brass','leaf_light','coral','cream']
    for j in range(6):
        dx=(j%3-1)*.142
        dy=(j//3-.5)*.116
        K.sphere('Buffet_ingredients_%d_%d'%(i,j),(x+dx,y+dy,1.071),(.084,.061,.038),
                 colors[(i+j//4)%4])
    K.rod('Buffet_utensil_%d'%i,(x+.09,y+.10,1.09),(x+.245,y+.24,1.14),.009,'metal')


def _roof_planter(name,x,y,phase=0):
    K.box(name+'_trough',(x,y,.23),(1.42,.52,.43),'sage',FURN,.027)
    K.box(name+'_earth',(x,y,.45),(1.31,.42,.028),'soil',DECOR,.019)
    colors=['leaf','leaf_light','sage']
    for c in range(3):
        vertices=[]
        faces=[]
        for j in range(22):
            idx=phase+j*7+c*43
            xx=x-.58+(j%8)*.165+.027*sin(idx)
            yy=y-.12+(j//8)*.126+.02*cos(idx)
            direction=idx*2.3999
            dx,dy=cos(direction),sin(direction)
            h=.20+.09*(1+sin(idx*.94))
            rise=.46
            base=len(vertices)
            vertices.extend([(xx,yy,rise),(xx+.07*dx-.023*dy,yy+.07*dy+.023*dx,rise+h*.6),
                             (xx+.23*dx,yy+.23*dy,rise+h),(xx+.07*dx+.023*dy,yy+.07*dy-.023*dx,rise+h*.6)])
            faces.extend([(base,base+1,base+2),(base,base+2,base+3)])
        _mesh(name+'_foliage_%d'%c,vertices,faces,colors[c],DECOR)


def _air_unit(name,x,y,scale=1):
    s=scale
    K.box(name+'_housing',(x,y,.66*s),(1.08*s,.50*s,1.02*s),'paint_ivory',FURN,.040*s)
    for sign in (-1,1):
        K.box(name+'_feet',(x+.35*s*sign,y,.128*s),(.16*s,.62*s,.12*s),'ink',FURN,.018)
    yy=y-.260*s
    K.cyl(name+'_fan_recess',(x-.13*s,yy,.70*s),.308*s,.025*s,'ink',FURN,40,FRONT)
    K.cyl(name+'_rotor',(x-.13*s,yy-.018*s,.70*s),.229*s,.018*s,'navy',FURN,36,FRONT)
    blades=[]
    for i in range(6):
        a=TAU*i/6
        blades.append([(x-.13*s+cos(a)*.07*s,yy-.03*s,.70*s+sin(a)*.07*s),
                       (x-.13*s+cos(a+.45)*.235*s,yy-.03*s,.70*s+sin(a+.45)*.235*s)])
    _paths(name+'_vent_blades',blades,.018*s,'metal',FURN)
    rings=[]
    for r in [.11,.18,.248,.29]:
        rings.append([(x+(-.13+r*cos(TAU*i/36))*s,yy-.041*s,(.70+r*sin(TAU*i/36))*s) for i in range(36)])
    _paths(name+'_fan_guard',rings,.008*s,'metal',FURN,closed=True)
    _blocks(name+'_service_louvres',[
        ((x+.319*s,yy-.013*s,(.49+i*.06)*s),(.20*s,.018*s,.020*s),'metal') for i in range(7)],FURN)
    K.curve(name+'_refrigerant_conduit',[(x+.46*s,y+.22*s,.61*s),(x+.62*s,y+.29*s,.52*s),
                                           (x+.62*s,y+.29*s,.17*s),(x+.86*s,y+.29*s,.13*s)],.027*s,'metal')


def _entry_gate(x,y):
    for sign in (-1,1):
        xx=x+sign*2.58
        K.box('School_gate_masonry_pier',(xx,y,.94),(.57,.62,1.78),'cream',ARCH,.031)
        K.box('School_gate_pier_cap',(xx,y,1.88),(.64,.69,.12),'concrete',ARCH,.024)
    K.box('School_entry_nameplate',(x-2.58,y-.325,1.19),(.44,.029,.33),'navy',SIGNS,.013)
    K.text('School_entry_plaque','SCHOOL',(x-2.58,y-.345,1.19),.095,'paper')
    # Gate leaves fold back along the path, leaving an unobstructed opening.
    for side in (-1,1):
        xx=x+side*2.32
        rails=[[(xx,y+.04,.38),(xx,y+1.69,.38),(xx,y+1.69,1.52),(xx,y+.04,1.52)],
               [(xx,y+.05,1.09),(xx,y+1.68,1.09)]]
        rails.extend([[(xx,y+.17+i*.160,.39),(xx,y+.17+i*.160,1.51)] for i in range(10)])
        _paths('Folded_school_gate',rails,.025,'navy',ARCH)
    for xx in [x-1.55,x+1.55]:
        K.cyl('Entrance_bollard',(xx,y-.89,.38),.076,.70,'ink',ARCH,20)
        K.cyl('Bollard_reflector',(xx,y-.89,.59),.077,.062,'cream',ARCH,20)
    bx=x-5.32
    for xx in [bx-.90,bx+.90]:
        K.box('Campus_notice_legs',(xx,y+.28,.91),(.09,.085,1.68),'navy',SIGNS,.012)
    _noticeboard('Campus_gate_announcements',bx,y+.22,1.56,2.22,1.00)
    K.box('Campus_board_rain_canopy',(bx,y+.185,2.125),(2.37,.47,.073),'sage',SIGNS,.012)


def _skin(name, nx, ny, point, offset, material, invert=False):
    coords=[Vector(point(2*i/nx-1,2*j/ny-1)) for j in range(ny+1) for i in range(nx+1)]
    n=len(coords);delta=Vector(offset);faces=[]
    for j in range(ny):
        for i in range(nx):
            a=j*(nx+1)+i;b=a+1;c=a+nx+2;d=a+nx+1
            faces.extend(((a,b,c,d),(a+n,d+n,c+n,b+n)))
    rim=list(range(nx))+[j*(nx+1)+nx for j in range(ny)]+[ny*(nx+1)+i for i in range(nx,0,-1)]+[j*(nx+1) for j in range(ny,0,-1)]
    for i,a in enumerate(rim):
        b=rim[(i+1)%len(rim)];faces.append((a,a+n,b+n,b))
    if invert:faces=[tuple(reversed(face)) for face in faces]
    ob=_mesh(name,coords+[p+delta for p in coords],faces,material,FURN)
    for p in ob.data.polygons:p.use_smooth=True
    return ob


def _ply_chair(name,x,y,yaw=0,mat='oak',seat_height=.445):
    # Bent-plywood school seating with a 13 mm seat, 11 mm back and 22 mm steel tube legs.
    mark=len(C.created)
    def seat(u,v):
        return (.202*u*(1-.062*abs(u*v)**4),.190*v*(1-.092*abs(u*v)**4),
                seat_height+.005*u*u-.007*(1-v*v)*(1-u*u)-.007*max(v,0)**5)
    def back(u,v):
        z=.727+.086*v+.006*u*u
        return (.201*u*(1-.053*abs(u*v)**4),-.203-.107*(z-.47)+.033*u*u,z)
    _skin(name+'_PressedSeat',10,8,seat,(0,0,-.013),mat)
    _skin(name+'_CurvedBack',10,5,back,(0,-.012,0),mat,True)
    lines=[]
    for s in (-1,1):
        lines.append([(s*.168,.157,.014),(s*.161,.147,.042),(s*.149,.114,.410),
                      (s*.149,.105,.427),(s*.149,-.132,.427),(s*.160,-.158,.393),(s*.178,-.184,.014)])
        lines.append([(s*.149,-.138,.399),(s*.153,-.178,.474),(s*.156,-.212,.683),(s*.156,-.225,.780)])
    lines.extend([[(-.149,.083,.419),(.149,.083,.419)],[(-.149,-.105,.411),(.149,-.105,.411)]])
    _paths(name+'_TubularFrame',lines,.011,'steel',FURN)
    plugs=[((s*.169,.158,.013),(.025,.027,.019),'rubber') for s in (-1,1)]
    plugs.extend(((s*.177,-.185,.013),(.025,.027,.019),'rubber') for s in (-1,1))
    _blocks(name+'_FloorGlides',plugs,FURN,.002)
    K.transform(C.created[mark:],(x,y,0),yaw)


def _student_station(num,x,y):
    # Desk local +Y points at the board; each desk and its individually movable chair share a station ID.
    mark=len(C.created);name=f'StudentDesk_{num:02d}'
    top=K.box(name+'_WritingTop',(0,0,.741),(.675,.466,.026),'oak',FURN,.005)
    top['student_station']=num;top['worktop_height_m']=.754
    tubes=[]
    for sx in (-.272,.272):
        tubes.append([(sx,-.186,.014),(sx,-.178,.051),(sx,-.141,.690),(sx,-.126,.714),
                      (sx,.137,.714),(sx,.157,.688),(sx,.191,.048),(sx,.195,.014)])
        tubes.append([(sx,-.129,.703),(sx,-.129,.615),(sx,.127,.615),(sx,.127,.703)])
    tubes.extend([[(-.270,.139,.696),(.270,.139,.696)],[(-.270,-.130,.697),(.270,-.130,.697)]])
    _paths(name+'_BentSteelFrame',tubes,.013,'metal',FURN)
    _blocks(name+'_UnderdeskTray', [((0,.009,.615),(.540,.298,.005),'sage'),
                                     ((0,.157,.636),(.540,.005,.041),'sage'),
                                     ((-.268,.009,.633),(.005,.299,.038),'sage'),
                                     ((.268,.009,.633),(.005,.299,.038),'sage')],FURN,.001)
    if num in (4,9,13,18,24,28):
        _open_book(name+'_ExerciseBook',-.045,-.011,.754,.252,.173)
        K.rod(name+'_Pencil',(.118,-.081,.759),(.167,.070,.759),.0033,'brass','Details')
    if num in (9,22,29):
        _paths(name+'_Hook',[[(.278,.035,.700),(.346,.035,.666),(.354,.035,.681)]],.0036,'metal',FURN)
        _blocks(name+'_CanvasSatchel',[((.365,.037,.478),(.079,.244,.206),'navy'),((.409,.032,.452),(.013,.189,.100),'paint_blue')],DECOR,.007)
        _paths(name+'_SatchelHandles',[[(.363,-.033,.565),(.359,-.025,.640),(.354,.028,.672),(.360,.080,.641),(.366,.096,.565)]],.005,'ink',DECOR)
    chair_y=-.468-(.043 if num in (4,13,22) else 0)
    _ply_chair(f'StudentChair_{num:02d}',.017 if num%7==0 else 0,chair_y,
               radians(-5 if num%7==0 else (3.2 if num%6==0 else 0)))
    K.transform(C.created[mark:],(x,y,.010),-pi/2)


def _ceiling_lights(xs,ys,h):
    lens=C.make_material('Sch_light_diffuser','D6E0DC',.57,0,.48)
    for row,y in enumerate(ys):
        for col,x in enumerate(xs):
            mark=len(C.created)
            _blocks('CeilingLuminaire', [((0,0,-.027),(1.13,.176,.046),'paint_ivory'),
                                         ((0,-.040,-.052),(1.069,.049,.009),lens),
                                         ((0,.040,-.052),(1.069,.049,.009),lens)],'Ceiling',.003)
            K.transform(C.created[mark:],(x,y,h-.042),0)


def _campus_wing(name,x,y,w,d,height,rows=3):
    pieces=[((x,y,height/2),(w,d,height),'plaster_cool'),((x,y,height+.12),(w+.35,d+.35,.24),'city_roof')]
    for floor in range(rows):
        z=height*(floor+.59)/rows
        pieces.append(((x,y-d/2-.038,z-.67),(w-.65,.09,.12),'paint_ivory'))
        for i in range(max(1,int(w/2.4))):
            xx=x-w/2+1.49+i*2.35
            if xx>w/2+x-.62:continue
            pieces.append(((xx,y-d/2-.039,z),(1.61,.044,1.14),'paint_blue'))
            pieces.append(((xx,y-d/2-.068,z),( .042,.024,1.12),'metal'))
    return _blocks(name,pieces,'Surroundings',.001)


def _interior_views(w,d,h,seed):
    _campus_wing('SchoolWingAcrossCourtyard',4.7,d/2+23,20.4,6.4,7.2,2)
    for i,(x,y,ht) in enumerate([(-w*.42,d/2+7.3,4.15),(w*.30,d/2+10.0,5.10)]):
        K.tree('CourtyardCanopy',x,y,ht,seed+i)


def _direct_sun(sc, direction, energy, colour, angle=.055):
    import bpy
    lamp=bpy.data.lights.new(sc.name+'_DirectionalSun','SUN')
    lamp.energy=energy;lamp.color=colour;lamp.angle=angle
    ob=C.register(bpy.data.objects.new('DirectionalSun',lamp),'Sun',None,'Lighting')
    ob.rotation_euler=Vector(direction).to_track_quat('-Z','Y').to_euler()
    return ob


def _interior_finish(loc,target,lens,bays,bounce,sun):
    sc=K.finish(loc,target,lens,light=False)
    C.set_world(sc,'#AEC7D4',.21)
    _direct_sun(sc,sun,2.8,(1.,.89,.71))
    for number,(at,to,width,height,watts) in enumerate(bays):
        ob=C.area('WindowBay_'+str(number+1),at,to,watts*.88,width,(.81,.90,1.),'Lighting',height)
        ob.data.specular_factor=.12
        ob.data.spread=radians(100)
    at,to,width,height,watts=bounce
    ob=C.area('SoftReflectedWallLight',at,to,watts,width,(1.,.90,.78),'Lighting',height)
    ob.data.specular_factor=.12
    sc.view_settings.exposure=-.02
    return sc


def _exterior_sky(sc,warm=False):
    # Use world direction for the visible sky, so all outdoor lenses see one continuous hemisphere.
    nt=sc.world.node_tree;ns,ls=nt.nodes,nt.links
    ambient=ns.get('Background');out=ns.get('World Output')
    coords=ns.new('ShaderNodeTexCoord');split=ns.new('ShaderNodeSeparateXYZ')
    magnitude=ns.new('ShaderNodeMath');magnitude.operation='ABSOLUTE'
    scale=ns.new('ShaderNodeMath');scale.operation='MULTIPLY';scale.inputs[1].default_value=3.08
    ramp=ns.new('ShaderNodeValToRGB');ramp.name='Horizon to upper sky';ramp.color_ramp.interpolation='EASE'
    ramp.color_ramp.elements[0].color=(*C.srgb('#D5DFD4' if warm else '#CEE0DF'),1)
    ramp.color_ramp.elements[1].color=(*C.srgb('#84A8CD' if warm else '#658FC1'),1)
    visible=ns.new('ShaderNodeBackground');visible.inputs['Strength'].default_value=.95
    lightpath=ns.new('ShaderNodeLightPath');mix=ns.new('ShaderNodeMixShader')
    ls.new(coords.outputs['Normal'],split.inputs[0]);ls.new(split.outputs['Z'],magnitude.inputs[0]);ls.new(magnitude.outputs[0],scale.inputs[0]);ls.new(scale.outputs[0],ramp.inputs[0]);ls.new(ramp.outputs[0],visible.inputs['Color'])
    ls.new(lightpath.outputs['Is Camera Ray'],mix.inputs[0]);ls.new(ambient.outputs[0],mix.inputs[1]);ls.new(visible.outputs[0],mix.inputs[2]);ls.new(mix.outputs[0],out.inputs['Surface'])


def _class_front(d):
    mark=len(C.created)
    # The classroom north-facing windows are at the pupils' left. This local teaching wall faces -Y.
    _blocks('TeachingPlatform',[((0,-.553,.086),(5.84,1.08,.152),'oak'),
                                 ((0,-1.079,.149),(5.85,.034,.028),'oak_edge')],ARCH,.002)
    slate=C.make_material('Sch_matte_chalkboard','315957',.97,0,.045)
    slate.node_tree.nodes.get('Principled BSDF').inputs['Specular IOR Level'].default_value=.04
    _blocks('ChalkboardAndFrames',[((0,-.057,1.785),(4.73,.087,1.245),'metal'),
                                    ((0,-.108,1.785),(4.66,.020,1.184),slate),
                                    ((0,-.165,1.145),(4.76,.167,.029),'silver')],FURN,.002)
    K.text('Blackboard_LinearStudy','y = ax + b',(-1.15,-.121,1.99),.136,'paper',collection=SIGNS)
    _paths('Blackboard_ChalkGraph',[[(-1.09,-.123,1.37),(-1.09,-.123,1.81)],
                                     [(-1.22,-.123,1.47),(-.44,-.123,1.47)],
                                     [(-1.20,-.123,1.39),(-.54,-.123,1.80)],
                                     [(.32,-.123,1.45),(.32,-.123,1.98),(1.05,-.123,1.45),(.32,-.123,1.45)],
                                     [(.32,-.123,1.53),(.40,-.123,1.53),(.40,-.123,1.45)]],.0031,'paper',SIGNS)
    for i,m in enumerate(('paper','cream','coral')):K.rod('Chalk',(-1.40+i*.112,-.196,1.165),(-1.34+i*.112,-.196,1.165),.0056,m,DECOR)
    K.box('Eraser',(.66,-.192,1.170),(.128,.055,.032),'book_blue',DECOR,.003)
    _clock(0,-.064,2.86)
    _noticeboard('ClassNoticeboard',-3.29,-.074,1.77,1.16,.82)
    _blocks('TeachersLectern', [((.14,-.745,.197),(.87,.49,.065),'ink'),
                                 ((-.263,-.745,.576),(.022,.439,.744),'oak_edge'),
                                 ((.543,-.745,.576),(.022,.439,.744),'oak_edge'),
                                 ((.14,-.948,.606),(.806,.021,.655),'oak'),
                                 ((.14,-.745,.972),(.955,.523,.032),'oak')],FURN,.0025)
    _open_book('TeachersNotebook',.16,-.767,.990,.315,.221)
    K.transform(C.created[mark:],(d/2,0,.010),-pi/2)


def build_classroom():
    w,d,h=9.2,8.4,3.24
    sc=K.begin('classroom','高二教室',w,d,h)
    windows={'north':[(-3.99,-.27,.87,2.77,'window'),(.00,3.91,.87,2.77,'window')],
             'south':[(-3.91,-2.91,0,2.10,'door'),(2.99,3.97,0,2.10,'door'),
                      (-2.43,2.50,2.21,2.76,'window')]}
    K.shell(w,d,h,True,windows,door=None)
    _class_front(w)
    xs=(-3.22,-1.93,-.64,.65,1.94);ys=(-3.06,-1.92,-.79,.79,1.92,3.06)
    for row,x in enumerate(xs):
        for col,y in enumerate(ys):_student_station(6*row+col+1,x,y)
    _ceiling_lights((-2.6,0,2.6),(-2.41,0,2.41),h)
    _blocks('RearClassroomCubbies', [((-4.415,2.375,.092),(.32,2.09,.105),'oak_edge'),
             ((-4.415,2.375,.62),(.32,2.09,.021),'oak'),
             ((-4.415,2.375,.351),(.32,2.09,.018),'oak')]+
             [((-4.415,1.34+i*.346,.331),(.32,.018,.58),'oak') for i in range(7)],FURN,.0017)
    _interior_views(w,d,h,17)
    K.camera('LastRow_Seated',(-3.86,-.16,1.25),(2.95,-.45,1.50),34)
    sc['student_desks']=30;sc['seating_rows']=5;sc['desks_per_row']=6
    sc['central_aisle_between_desktops_m']=.905
    bays=[((x,4.09,1.78),(x+.38,-1.20,.87),3.47,1.55,127) for x in (-2.13,1.97)]
    return _interior_finish((-3.94,-2.57,1.54),(3.14,.23,1.40),29,bays,
                            ((-.24,-3.63,1.12),(1.35,1.92,1.67),5.6,1.9,155),(.27,-1,-.35))
def _serving_line():
    cy=2.72
    _blocks('ServingCounter', [((-.95,cy,.10),(10.64,.74,.15),'ink'),((-.95,cy,.515),(10.72,.825,.79),'sage'),
                               ((-.95,cy, .96),(10.82,.887,.057),'metal'),
                               ((-.95,cy-.425,.58),(10.65,.018,.64),'oak')],FURN,.003)
    trim=[((-.95,cy-.441,.827),(10.69,.027,.029),'metal')]
    trim.extend(((-6.18+i*.245,cy-.443,.566),(.012,.018,.49),'oak_edge') for i in range(44))
    _blocks('ServingCounter_FaceDetails',trim,FURN,.0007)
    _paths('Cafeteria_TraySlide',[[(-6.21,cy-.564,.88),(4.30,cy-.564,.88)],
                                   [(-6.21,cy-.649,.88),(4.30,cy-.649,.88)]]+
                                   [[(x,cy-.412,.814),(x,cy-.651,.858),(x,cy-.649,.879)] for x in (-5.9,-3.4,-.9,1.6,4.0)],.012,'silver',FURN)
    for i,x in enumerate((-5.25,-4.45,-3.65,-2.85)):_kitchen_pan(i,x,cy)
    bars=[[(x,cy-.361,.993),(x,cy-.361,1.391),(x,cy-.022,1.596),(x,cy+.148,1.596)] for x in (-5.88,-3.95,-2.06)]
    bars += [[(-5.88,cy-.36,1.389),(-2.06,cy-.36,1.389)],[(-5.88,cy-.02,1.594),(-2.06,cy-.02,1.594)]]
    _paths('WarmService_StainlessGlazingFrame',bars,.0105,'silver',FURN)
    pane=K.box('WarmService_Glass',(-3.97,cy-.19,1.493),(3.80,.007,.385),'glass',FURN,.001)
    pane.rotation_euler.x=-1.024
    for i in range(9):
        K.box('StackedLunchTray',(2.64,cy-.025,1.0+i*.011),(.446,.313,.012),'paint_blue',DECOR,.004)
    for j in range(2):
        for i in range(5):
            K.cyl('PlateStack',(3.38,cy-.135+j*.26,.999+i*.012),.121,.012,'ceramic',DECOR,32)
    _blocks('SelfServiceUtensils',[((1.55,cy,1.076),(.224,.145,.164),'paint_ivory'),
                                   ((1.85,cy,1.067),(.183,.145,.144),'paint_ivory')],DECOR,.003)
    _paths('UtensilHandles', [[(1.477+.022*i,cy-.029,.995),(1.461+.022*i,cy-.047+.011*(i%3),1.205+.012*(i%2))] for i in range(8)],.0035,'silver',DECOR)
    _blocks('ReturnStation',[((6.63,cy,.54),(2.02,.819,.99),'sage'),((6.63,cy,1.054),(2.07,.85,.031),'silver'),
                              ((6.63,cy-.416,.774),(1.26,.014,.250),'ink'),((6.63,cy-.427,.625),(1.37,.022,.041),'metal')],FURN,.003)
    K.text('TrayReturnType','TRAY RETURN',(6.63,cy-.432,.456),.080,'paper',collection=SIGNS)
    # Practical kitchen behind the counter, with a walking route for staff.
    for i,x in enumerate((-6.33,-4.85,-3.37,-1.89,-.41,1.07)):
        _blocks('KitchenServiceCabinet', [((x,5.53,.456),(1.45,.68,.83),'steel'),((x,5.51,.891),(1.48,.73,.036),'silver'),
             ((x-.354,5.179,.486),(.691,.022,.72),'metal'),((x+.354,5.179,.486),(.691,.022,.72),'metal'),
             ((x-.195,5.154,.727),(.16,.027,.016),'ink'),((x+.521,5.154,.727),(.16,.027,.016),'ink')],FURN,.002)
    K.box('TileBacksplash',(-2.60,5.974,1.451),(9.04,.036,1.027),'paint_ivory',ARCH,0)
    grout=[[(-7.11+i*.266,5.950,.955),(-7.11+i*.266,5.950,1.953)] for i in range(34)]
    grout.extend([[(-7.12,5.950,z),(1.91,5.950,z)] for z in (1.14,1.37,1.60,1.83)])
    _paths('Kitchen_TileGrout',grout,.00135,'grout',ARCH,sides=4)
    _blocks('ExtractionHood',[((-4.94,5.57,2.340),(2.97,.80,.18),'metal'),((-4.94,5.81,2.62),(.77,.38,.42),'metal')],FURN,.005)
    for x in (-5.69,-4.79):
        K.cyl('Hob',(x,5.49,.926),.191,.022,'ink',FURN,32)
        _vessel('Stockpot',x,5.49,.938,[(.142,0),(.161,.02),(.167,.209),(.161,.216),(.157,.194)],'silver')
        K.cyl('StockpotLid',(x,5.49,1.163),.170,.015,'metal',DECOR,36)
        K.box('StockpotGrip',(x,5.49,1.183),(.089,.019,.024),'rubber',DECOR,.003)
    for i in range(2):
        x=3.45+i*1.29
        _blocks('KitchenTallChiller',[((x,5.51,1.01),(1.18,.78,1.95),'metal'),
                                      ((x,5.103,1.04),(1.10,.030,1.80),'paint_ivory'),
                                      ((x+.40,5.076,1.01),(.026,.031,.32),'steel')],FURN,.003)
    y=5.938
    _blocks('MenuRail',[((-.70,y,2.532),(4.35,.076,.060),'metal')],SIGNS,.001)
    for i,(title,food,colour) in enumerate((('SET A','CURRY RICE','coral'),('SET B','UDON','book_olive'),('SET C','GRILLED FISH','book_blue'))):
        x=-2.08+i*1.39
        _blocks('LunchMenuPanel',[((x,y-.033,2.231),(1.23,.044,.524),'paper'),
                                   ((x,y-.057,2.425),(1.23,.009,.065),colour)],SIGNS,.0015)
        K.text('MenuSet',title,(x,y-.063,2.284),.104,'ink',collection=SIGNS)
        K.text('MenuDish',food,(x,y-.063,2.135),.080,'ink',collection=SIGNS)


def build_canteen():
    w,d,h=18.,12.,3.65
    sc=K.begin('canteen','学校食堂',w,d,h)
    windows={'north':[(-8.15,-3.89,2.60,3.23,'window'),(-3.45,.70,2.65,3.23,'window'),
                      (1.17,5.78,2.63,3.23,'window'),(7.03,8.03,0,2.12,'door')],
             'west':[(-5.30,-.65,.82,2.98,'window'),(-.25,4.88,.82,2.98,'window')],
             'east':[(-4.96,-1.23,.92,2.89,'window')]}
    K.shell(w,d,h,False,windows,door=(5.83,7.01))
    _serving_line()
    for row,y in enumerate((-3.37,-.43)):
        for col,x in enumerate((-6.34,-2.33,1.49,5.58)):
            n=row*4+col
            K.table(f'DiningTable_{n+1:02d}',x,y,2.04,.775,.748,'oak')
            for sx in (-.68,0,.68):
                for side in (-1,1):
                    _ply_chair('DiningSeat',x+sx,y+side*.582,0 if side<0 else pi,'sage' if n%3 else 'paint_blue',.445)
            if n in (0,2,4,6,7):
                _meal_tray('LunchTray',x-.285,y-.091,.748)
                K.cyl('TeaCup',(x+.035,y-.038,.799),.034,.094,'ceramic',DECOR,24)
    _ceiling_lights((-6.10,-2.1,1.9,5.95),(-3.78,-.25,3.63),h)
    _interior_views(w,d,h,32)
    K.camera('LunchTableView',(-6.41,-3.93,1.23),(-3.65,2.86,1.20),32)
    sc['dining_tables']=8;sc['dining_places']=48
    bays=[((-8.88,y,1.90),(-2.1,y+.64,.96),4.0,1.82,225) for y in (-2.96,2.30)]
    bays.extend([((x,5.87,2.91),(x-.20,1.07,1.75),3.35,.42,55) for x in (-6.10,-1.45,3.48)])
    return _interior_finish((3.61,-3.66,1.51),(-1.93,3.44,1.37),27,bays,
                            ((5.96,-3.78,1.35),(-1.37,2.31,1.71),6.40,2.1,258),(1,-.32,-.43))


def _library_shelf(name,x,y,width,height,rows,yaw,seed,double=False):
    mark=len(C.created);rng=random.Random(seed)
    dep=.64 if double else .331
    case=[((0,0,.059),(width-.036,dep-.043,.112),'walnut')]
    for side in (-1,1):case.append(((side*(width/2-.0105),0,height/2),(.021,dep,height),'oak_edge'))
    case.append(((0,0 if double else dep/2-.006,height/2),(width-.038,.012,height-.07),'oak_edge'))
    for j in range(rows+1):
        z=.116+j*(height-.143)/rows
        case.append(((0,0,z),(width-.029,dep+.008,.020),'oak'))
    _blocks(name+'_Case',case,FURN,.0017)
    shades=['book_blue','paper','book_olive','book_red','navy','teal','coral','walnut','fabric_gray','cream']
    for side in ((-1,1) if double else (-1,)):
        for j in range(rows):
            books=[];z=.116+j*(height-.143)/rows+.0102
            pos=-width/2+.045;idx=0
            while pos<width/2-.102:
                if idx and idx%rng.choice((8,11,13))==0:pos+=rng.uniform(.025,.093)
                bw=rng.uniform(.019,.047);bh=min((height-.143)/rows-.035,rng.uniform(.173,.291));bd=rng.uniform(.153,.217)
                if pos+bw>=width/2-.029:break
                face=side*(dep/2-rng.uniform(.013,.046)); yc=face-side*bd/2;xx=pos+bw/2
                color=shades[(idx//3+j*2+seed)%len(shades)] if idx%4 else rng.choice(shades)
                books.extend([((xx,yc,z+bh/2),(bw-.002,bd-.005,bh-.004),'paper_edge'),
                              ((xx,face,z+bh/2),(bw,.004,bh),color),
                              ((xx-bw/2+.0008,yc,z+bh/2),(.0016,bd,bh),color),
                              ((xx+bw/2-.0008,yc,z+bh/2),(.0016,bd,bh),color),
                              ((xx,face+side*.0024,z+bh*.19),(bw*.80,.0014,.016),'paper')])
                if idx%3!=0:books.append(((xx,face+side*.0024,z+bh*.72),(bw*.61,.0014,.0038),'cream'))
                pos+=bw+rng.uniform(.002,.008);idx+=1
            _blocks(name+f'_Shelf{j+1}_'+('Front' if side<0 else 'Reverse'),books,'Books')
    K.transform(C.created[mark:],(x,y,.010),yaw)


def _reader_lamp(name,x,y,z):
    K.cyl(name+'_Base',(x,y,z+.010),.088,.019,'brass',DECOR,28)
    _paths(name+'_SwanNeck',[[(x,y,z+.014),(x,y,z+.218),(x,y+.012,z+.270),
                               (x,y+.042,z+.299),(x,y+.093,z+.309)]],.0075,'brass',DECOR)
    prof=[(.030,.257),(.081,.227),(.109,.186),(.110,.179),(.105,.180),(.077,.220),(.028,.248)]
    _vessel(name+'_EnamelShade',x,y+.092,z+.051,prof,'dark_green',DECOR,32)
    K.cyl(name+'_Lens',(x,y+.092,z+.235),.090,.005,'paper',DECOR,32)


def build_library():
    w,d,h=16.,12.,3.48
    sc=K.begin('library','学校图书馆',w,d,h)
    windows={'north':[(-7.30,-3.0,.80,2.93,'window'),(-2.67,1.64,.80,2.93,'window'),(2.01,6.73,.89,2.95,'window')],
             'west':[(-4.85,-1.41,.94,2.80,'window'),(-1.12,3.35,.94,2.80,'window')]}
    K.shell(w,d,h,True,windows,door=(-1.79,-.60))
    for i,x in enumerate((2.09,4.17,6.25)):
        for k,y in enumerate((-2.71,.13,2.97)):
            _library_shelf(f'Stack_{i+1}_{k+1}',x,y,2.63,1.566 if i==0 else 1.968,4 if i==0 else 5,pi/2,37+i*11+k,True)
        group=len(C.created);_blocks('StackEndMarker', [((0,0,0),(.267,.018,.16),'navy')],SIGNS,.002)
        K.text('StackRange',('A  B','C  F','G  K')[i],(0,-.012,0),.079,'paper',collection=SIGNS)
        K.transform(C.created[group:],(x,-4.044,1.343),0)
    for i,x in enumerate((-6.03,-3.04)):
        _library_shelf('ReferenceShelves',x,-5.739,2.78,2.019,5,pi,90+i)
    for i,(x,y) in enumerate(((-4.68,3.79),(-1.37,3.79),(-4.53,-.18),(-1.43,-.18))):
        K.table('ReadingDesk',x,y,2.07,.854,.747,'oak')
        for sx in (-.52,.52):
            for side in (-1,1):_ply_chair('LibraryChair',x+sx,y+side*.594,0 if side<0 else pi,'oak_edge')
        _reader_lamp('ReadingLamp',x+.53,y+.055,.748)
        if i in (0,2):_open_book('SelectedVolume',x-.47,y-.117,.749,.353,.234)
        if i==2:_open_book('DeskSideOpenAtlas',x+.793,y-.234,.749,.316,.207)
        if i==3:
            _open_book('WindowReaderEssay',x-.345,y-.198,.749,.307,.202)
            for k,(bw,bd,colour) in enumerate(((.195,.133,'navy'),(.181,.125,'book_red'))):
                K.box('ReadingListPaperbacks',(x+.11,y+.13,.759+k*.023),(bw,bd,.022),colour,DECOR,.0013,rot=.09*k)
    _blocks('LoansDesk', [((-5.70,-3.14,.114),(2.73,.76,.157),'walnut'),((-5.70,-3.14,.550),(2.78,.79,.750),'oak_edge'),
                           ((-5.70,-3.14,.947),(2.88,.873,.038),'oak'),((-5.70,-3.563,.551),(2.52,.019,.614),'sage'),
                           ((-5.03,-3.579,.686),(.43,.014,.095),'ink')],FURN,.0028)
    K.text('LoansDeskSign','LOANS',(-6.24,-3.579,.572),.105,'paper',collection=SIGNS)
    _blocks('LoansDesktopTerminal',[((-6.12,-3.13,.980),(.24,.16,.023),'ink'),((-6.12,-3.12,1.068),(.037,.030,.157),'steel'),
                                    ((-6.12,-3.12,1.216),(.405,.039,.249),'ink'),((-6.12,-3.096,1.216),(.375,.007,.213),'screen')],DECOR,.0015)
    _ceiling_lights((-5.4,-1.8,2.0,5.7),(-3.84,.02,3.93),h)
    _interior_views(w,d,h,50)
    K.camera('StacksBrowsing',(1.07,-4.94,1.59),(2.99,2.34,1.26),33)
    bays=[((x,5.89,1.89),(x+.31,.30,.83),3.72,1.76,136) for x in (-5.16,-.52,4.37)]
    bays.extend([((-7.88,y,1.88),(-1.8,y+.31,.95),3.0,1.51,132) for y in (-3.15,1.10)])
    return _interior_finish((-5.66,-1.67,1.42),(.18,3.14,1.28),30,bays,
                            ((2.7,-4.65,1.06),(-1.50,2.34,1.59),5.8,2.0,192),(.47,-1,-.39))
def _oval(radius,z,half=42.195,steps=180):
    north=[(radius*cos(pi*i/steps),half+radius*sin(pi*i/steps),z) for i in range(steps+1)]
    south=[(radius*cos(pi+pi*i/steps),-half+radius*sin(pi+pi*i/steps),z) for i in range(steps+1)]
    return north+south


def _track_ring(name,inner,outer,z,material):
    outside,inside=_oval(outer,z),_oval(inner,z)
    n=len(outside)
    return _mesh(name,outside+inside,[(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)],material,LAND)


def _pitch():
    half_x,half_y=34.0,52.5
    K.box('FootballPitch_Turf',(0,0,.018),(half_x*2,half_y*2,.012),'grass',LAND,0)
    stripe=C.make_material('Sch_mown_turf','738568',.97)
    for j in range(7):
        yc=-48.75+j*15
        K.box('MownTurfBand',(0,yc,.0250),(67.96,7.50,.0012),stripe,LAND,0)
    def p(x,y):return (x,y,.035)
    lines=[[p(-half_x,-half_y),p(half_x,-half_y),p(half_x,half_y),p(-half_x,half_y),p(-half_x,-half_y)],
           [p(-half_x,0),p(half_x,0)]]
    for sign in (-1,1):
        y=sign*half_y
        for width,depth in ((40.32,16.50),(18.32,5.50)):
            lines.append([p(-width/2,y),p(-width/2,y-sign*depth),p(width/2,y-sign*depth),p(width/2,y)])
        for sx in (-1,1):
            lines.append([p(sx*(half_x-cos(i*pi/22)),sign*(half_y-sin(i*pi/22))) for i in range(12)])
        K.cyl('PenaltySpot',(0,sign*41.50,.035),.110,.004,'white',LAND,24)
        _soccer_goal('SchoolGoal',y,sign)
    _paths('PitchBoundaryAndBoxes',lines,.046,'white',LAND,sides=6)
    ring=[p(9.15*cos(tau*i/112),9.15*sin(tau*i/112)) for i in range(112)]
    _paths('CentreCircle',[ring],.046,'white',LAND,True,6)
    K.cyl('CentreMark',(0,0,.035),.12,.005,'white',LAND,24)


def _soccer_goal(name,y,sign):
    x0,x1=-3.66,3.66;top=2.44;back=y+sign*2.00;roof=y+sign*.83
    frame=[[(x0,y,.036),(x0,y,top),(x1,y,top),(x1,y,.036)],
           [(x0,y,.060),(x0,back,.060),(x1,back,.060),(x1,y,.060)],
           [(x0,y,top),(x0,roof,top),(x0,back,.070)],
           [(x1,y,top),(x1,roof,top),(x1,back,.070)],[(x0,roof,top),(x1,roof,top)]]
    _paths(name+'_EnamelledTube',frame,.048,'paint_ivory',FURN,sides=12)
    net=[]
    for i in range(47):
        x=x0+(x1-x0)*i/46
        net.append([(x,y,top-.042),(x,roof,top-.04),(x,back,.08)])
    for j in range(1,15):
        t=j/15;z=.08+(top-.12)*t;yb=back+(roof-back)*t
        net.append([(x0,yb,z),(x1,yb,z)])
        for x in (x0,x1):net.append([(x,y,z),(x,yb,z)])
    for j in range(1,6):net.append([(x0,y+sign*.83*j/6,top-.04),(x1,y+sign*.83*j/6,top-.04)])
    _paths(name+'_Net',net,.0027,'paper',FURN,sides=5)


def _school_fence(name,a,b,height=1.56,close=False):
    x0,y0=a;x1,y1=b
    length=sqrt((x1-x0)**2+(y1-y0)**2);count=ceil(length/2.9)
    def point(t,z):return (x0+(x1-x0)*t,y0+(y1-y0)*t,z)
    rail=[[point(i/count,.03),point(i/count,height+.04)] for i in range(count+1)]
    rail.extend([[point(0,z),point(1,z)] for z in (.17,height)])
    _paths(name+'_Posts',rail,.019,'steel',LAND)
    wires=[[point(0,z),point(1,z)] for z in (.36,.58,.80,1.02,1.24)]
    if close:
        # Diagonal welded mesh local to the gateway; distant boundary uses a lighter gauge grid.
        for i in range(ceil((length+height)/.23)):
            s=-height+i*.23
            p0=max(s,0);p1=min(s+height-.16,length)
            if p1<=p0+.02:continue
            for rev in (False,True):
                z0=.16+p0-s;z1=.16+p1-s
                if rev:z0=height-z0+.16;z1=height-z1+.16
                wires.append([point(p0/length,z0),point(p1/length,z1)])
    else:
        n=ceil(length/.95)
        wires.extend([[point(i/n,.17),point(i/n,height)] for i in range(1,n)])
    _paths(name+'_Wire',wires,.0034,'metal',LAND,sides=5)


def _bleachers():
    for k,cy in enumerate((-17.,-7.,3.,13.)):
        parts=[]
        for row in range(4):
            x=50.78+row*.874;deck=.22+row*.325
            parts.extend([((x,cy,deck/2),(.88,8.35,deck),'concrete'),
                          ((x+.19,cy,deck+.247),(.315,8.03,.038),'oak'),
                          ((x+.39,cy,deck+.468),(.032,8.04,.176),'paint_blue')])
            for dy in (-3.45,0,3.45):
                parts.append(((x+.19,cy+dy,deck+.119),(.052,.088,.215),'steel'))
        _blocks('TrackStand_Terrace',parts,FURN,.002)
    posts=[]
    for y in (-20.9,-10.9,-.9,9.1,17.2):
        posts.append([(54.48,y,.04),(54.48,y,4.11),(53.96,y,4.29),(50.03,y,4.68)])
        posts.append([(54.46,y,2.89),(53.01,y,4.38)])
    _paths('TrackStand_OverheadFrame',posts,.065,'steel',FURN)
    roof=K.box('TrackStand_Canopy',(52.31,-1.85,4.48),(4.87,39.15,.094),'city_roof',FURN,.002)
    roof.rotation_euler.y=.099


def _field_context():
    distant=C.make_material('Sch_field_surrounding_ground','7F8C76',.96)
    K.box('SurroundingCampusGround',(0,0,-.19),(1400,1400,.23),distant,'Backdrop',0)
    for y in (-114.6,118.9):
        K.box('CommunityRoad',(0,y,-.066),(318,6.6,.018),'asphalt','Backdrop',0)
        for sy in (-1,1):K.box('CommunityWalkway',(0,y+sy*4.23,-.055),(318,1.84,.032),'concrete','Backdrop',0)
    K.box('PublicApproachToGate',(0,-109.9,-.010),(7.43,6.35,.035),'concrete','Surroundings',0)
    K.box('EastServiceRoad',(69.0,0,-.062),(6.40,228,.018),'asphalt','Backdrop',0)
    _campus_wing('NorthAcademicWing',13.1,131.5,31.5,7.3,7.17,2)
    for i,(x,y,w,h) in enumerate(((-48,139,18,5.7),(-20,142,11.5,5.8),(47,144,16.7,6.6),(71,160,20,8.4))):
        _campus_wing('BeyondFieldClassrooms',x,y,w,6.3,h,2)
    for i,x in enumerate((-48,-37,-21,-16,1,25,38,51,61)):
        K.tree('DistantWindbreak',x,111.9+1.5*(i%3),6.3+(i*3%5)*.35,158+i)
    for k,(yy,base,amplitude,colour) in enumerate(((210.,7.8,7.3,'#B3C4C2'),(174.,5.1,4.7,'#A0B2AD'))):
        ridge=C.make_material('Sch_distant_ridge_'+str(k+1),colour,1,0,.49)
        xs=[-258+j*10.75 for j in range(49)]
        top=[(x,yy,base+amplitude*(.66+.34*sin(x*.027+.6*k))+.19*amplitude*sin(x*.093+k)) for x in xs]
        bottom=[(x,yy,-.10) for x in xs]
        _mesh('HazyCampusRidgeline',bottom+top,[(j,j+1,len(xs)+j+1,len(xs)+j) for j in range(len(xs)-1)],ridge,'Backdrop')
    for i,y in enumerate((-27.4,-26.7,-26.0)):
        x=47.74+.12*i
        _paths('StoredTrainingHurdle', [[(x-.50,y+.36,.043),(x-.50,y,.043),(x-.50,y,.777)],
                                        [(x+.50,y+.36,.043),(x+.50,y,.043),(x+.50,y,.777)]],.013,'metal',FURN)
        bars=[((x,y,.799),(1.105,.020,.054),'paint_ivory')]
        bars.extend([((x+dx,y-.011,.799),(.155,.003,.049),'book_red') for dx in (-.40,0,.40)])
        _blocks('TrainingHurdle_StripedBar',bars,FURN,.001)


def build_field():
    w,d,h=128.,220.,9.4
    sc=K.begin('field','学校操场',w,d,h,True)
    K.box('AthleticsGround',(0,0,-.073),(w,d,.146),'grass',LAND,0)
    _track_ring('OutdoorTrack_EightLanes',36.5,36.5+8*1.22,.026,'track')
    _track_ring('TrackOuterDrainageStrip',46.26,46.43,.025,'concrete')
    _track_ring('InsideKerb',36.44,36.50,.037,'paint_ivory')
    # Separate straight sprint lead-in at the east tangent, slightly below the oval finish surface.
    x0,x1=36.5,46.26
    K.box('SprintLeadIn',((x0+x1)/2,(-71.40-42.195)/2,.012),(x1-x0,29.205,.021),'track',LAND,0)
    for j in range(9):
        r=36.5+j*1.22
        _track_ring(f'LaneBoundary_{j:02d}',r-.025,r+.025,.034,'white')
        K.box('SprintLaneExtension',(r,(-71.40-42.195)/2,.027),(.05,29.205,.003),'white',LAND,0)
    for jy in (42.195,-57.805,-67.805):
        K.box('SharedFinishOrSprintStart',(41.38,jy,.039),(9.757,.05,.004),'white',LAND,0)
    starts=[]
    for j in range(8):
        r0=36.5+j*1.22;r1=r0+1.22
        measured=r0+(.30 if j==0 else .20)
        alpha=2*pi*(measured-36.80)/measured
        starts.append([(r0*cos(alpha),42.195+r0*sin(alpha),.040),
                       (r1*cos(alpha),42.195+r1*sin(alpha),.040)])
        K.text(f'LaneNumber_{j+1}',str(j+1),((r0+r1)/2,40.95,.040),.48,'white',rot=(0,0,0),collection=SIGNS)
    _paths('LapStart_StaggerLines',starts,.025,'white',LAND,sides=6)
    _pitch();_bleachers();_field_context()
    # A working campus gate, paved arrival walk, shaded service boundary and an unobstructed infield.
    K.box('ApproachFromSchoolGate',(0,-98.4,.013),(6.34,19.85,.021),'concrete',LAND,0)
    _entry_gate(0,-107.00)
    _school_fence('Gate_West',(-17.4,-107),(-2.83,-107),1.60,True)
    _school_fence('Gate_East',(2.83,-107),(17.4,-107),1.60,True)
    _school_fence('SouthWestBoundary',(-63,-107),(-17.4,-107))
    _school_fence('SouthEastBoundary',(17.4,-107),(63,-107))
    for sx in (-1,1):_school_fence('SideBoundary',(sx*63,-107),(sx*63,106.8))
    _school_fence('NorthBoundary',(-63,106.8),(63,106.8))
    K.box('SchoolWestPath',(-52.25,3.4,.010),(2.80,170.4,.020),'concrete',LAND,0)
    mark=len(C.created)
    _campus_wing('AthleticsHall',0,0,57.,8.7,9.45,3)
    K.transform(C.created[mark:],(-59.4,18.3,0),pi/2)
    for i,y in enumerate((-79,-59,-37,49,66,82)):
        K.tree('TracksideShade',-54.7,y,7.8+.3*(i%3),81+i)
    for i,x in enumerate((-45,-28,-9,11,30,48)):
        K.tree('SchoolBoundaryTrees',x,95+(i%3)*1.8,7.0+(i%3)*.7,91+i)
    for y in (-78.,79.):
        for x in (-48.3,48.3):
            pole=[[(x,y,.03),(x,y,11.0)],[(x-.98,y,11.06),(x+.98,y,11.06)]]
            _paths('TrainingLights_Pole',pole,.075,'metal',LAND,sides=10)
            for dx in (-.73,0,.73):
                K.box('TrainingLight_Hood',(x+dx,y,11.18),(.53,.19,.36),'steel',LAND,.006)
    overview=K.camera('Field_EntireGrounds',(135,-178,158),(0,0,0),27)
    overview.data.shift_x=-.048
    overview.data.shift_y=-.083
    overview.data.clip_start=18.
    overview.data.clip_end=760.
    K.camera('Gate_AtEyeLevel',(-1.54,-115.45,1.57),(-1.26,-105.56,1.29),31)
    sc['straight_length_m']=84.39;sc['inside_radius_m']=36.5;sc['lane_width_m']=1.22;sc['number_of_lanes']=8
    sc['first_lane_measurement_radius_m']=36.8
    sc['first_lane_line_length_m']=2*84.39+2*pi*36.8
    sc=K.finish((45.24,-45.62,1.55),(27.31,45.61,1.31),28,light=False,sky=False)
    C.set_world(sc,'#B1CCD8',.29)
    _direct_sun(sc,(-.55,-.84,-.82),2.62,(1.,.93,.80))
    fill=_direct_sun(sc,(.37,.23,-.98),.32,(.69,.79,1.),.23)
    fill.name=C.PREFIX+'__DiffuseSkyFill';fill.data.use_shadow=False
    sc.camera.data.clip_start=.12
    sc.view_settings.exposure=-.03
    _exterior_sky(sc)
    return sc
def _roof_guard(name,a,b):
    x0,y0=a;x1,y1=b;length=sqrt((x1-x0)**2+(y1-y0)**2)
    def p(s,z):return (x0+(x1-x0)*s/length,y0+(y1-y0)*s/length,z)
    span=ceil(length/1.90)
    posts=[[p(length*i/span,.321),p(length*i/span,1.713)] for i in range(span+1)]
    posts += [[p(0,z),p(length,z)] for z in (.433,1.683)]
    _paths(name+'_TubularPostsAndRails',posts,.018,'steel',ARCH)
    bottom,top=.45,1.657;rise=top-bottom;step=.154
    wires=[]
    for i in range(ceil((length+rise)/step)+1):
        s0=-rise+i*step;lo=max(0,s0);hi=min(length,s0+rise)
        if hi-lo<.015:continue
        for sense in (-1,1):
            z0=bottom+lo-s0;z1=bottom+hi-s0
            if sense<0:z0,z1=top-(z0-bottom),top-(z1-bottom)
            wires.append([p(lo,z0),p(hi,z1)])
    _paths(name+'_GalvanisedMesh',wires,.00225,'metal',ARCH,sides=5)


def _rooftop_skyline():
    rng=random.Random(7934)
    tower_cols=['city_wall','plaster_warm','concrete','plaster_cool']
    for level,depth in enumerate((43.,69.)):
        pieces=[]
        for i in range(18):
            x=-64+i*7.6+rng.uniform(-1.1,1.1)
            w=rng.uniform(4.4,7.9);d=rng.uniform(3.5,8.0);h=rng.uniform(10.4,17.6) if level==0 else rng.uniform(12.5,22.0)
            y=depth+rng.uniform(-2.8,2.6);base=-13.0;z=base+h
            pieces.extend([((x,y,base+h/2),(w,d,h),rng.choice(tower_cols)),
                           ((x,y,z+.054),(w+.085,d+.095,.121),'city_roof')])
            if i%3:
                pieces.extend([((x+.21*w,y,z+.35),(rng.uniform(.82,1.6),1.07,.62),'concrete'),
                               ((x+.21*w,y,z+.685),(1.45,1.16,.060),'city_roof')])
            for row in range(max(0,int((h-1.2)/2.92))):
                for j in range(ceil((w-1.3)/1.65)):
                    wx=x-w/2+.85+1.55*j
                    if wx+w*.04>x+w/2-.40:continue
                    pieces.append(((wx,y-d/2-.018,base+1.66+2.92*row),(.77,.025,.94),'paint_blue'))
        _blocks('Roof_View_Neighbourhood_'+str(level+1),pieces,'Surroundings')
    for i,xy in enumerate(((-37,16),(-34,-5),(-41,-24),(41,12),(43,-15))):
        x,y=xy;h=12.22+(i%3)*1.64
        _blocks('SideCityBlock',[((x,y,-14+h/2),(7.8,6.2,h),'city_wall'),((x,y,-14+h+.04),(8.0,6.4,.12),'city_roof')],'Surroundings')
    _paths('DistantRoofAerials', [[(-16.3,41.0,2.58),(-16.3,41.0,6.52)],
                                   [(-17.11,41.0,5.89),(-15.49,41.0,5.89)],
                                   [(-16.8,41.,6.15),(-15.8,41.,6.15)]],.022,'city_roof','Surroundings')


def _headhouse():
    x,y=-6.43,2.92;w,d,h=3.92,3.02,2.92
    front=y-d/2;door_x=x-.47;door_w=1.016;door_h=2.119
    parts=[((x,y+d/2-.058,h/2),(w,.116,h),'plaster_warm'),
           ((x-w/2+.058,y,h/2),(.116,d,h),'plaster_warm'),((x+w/2-.058,y,h/2),(.116,d,h),'plaster_warm')]
    left=x-w/2;right=x+w/2;da=door_x-door_w/2;db=door_x+door_w/2
    for a,b in ((left,da),(db,right)):
        parts.append((((a+b)/2,front,h/2),(b-a,.126,h),'plaster_warm'))
    parts.extend([((door_x,front,(h+door_h)/2),(door_w,.126,h-door_h),'plaster_warm'),
                  ((x,y,h+.085),(w+.213,d+.204,.17),'city_roof'),
                  ((x,y,h+.185),(w+.093,d+.098,.040),'concrete'),
                  ((door_x,front-.07,.080),(1.13,.359,.092),'concrete')])
    _blocks('Roof_StairwellShell',parts,ARCH,.002)
    _blocks('Stairwell_RebatedDoor', [((door_x,front-.050,door_h/2),(.981,.044,door_h-.024),'sage'),
                ((da+.009,front-.071,door_h/2),(.032,.074,door_h+.012),'steel'),
                ((db-.009,front-.071,door_h/2),(.032,.074,door_h+.012),'steel'),
                ((door_x,front-.071,door_h-.012),(door_w,.074,.042),'steel'),
                ((door_x,front-.074,1.552),(.371,.012,.487),'ink'),
                ((door_x,front-.082,1.552),(.338,.009,.450),'paint_blue'),
                ((door_x+.359,front-.084,.991),(.035,.023,.111),'silver'),
                ((door_x+.317,front-.106,1.012),(.108,.016,.017),'steel'),
                ((door_x,front-.074,.215),(.935,.008,.287),'metal')],ARCH,.0017)
    K.text('Stairwell_Identification','STAIR  B',(door_x,front-.081,1.132),.066,'ink',collection=SIGNS)
    _blocks('Roof_StairwellVent', [((x+1.04,front-.079,1.698),(.673,.026,.54),'ink')]+
            [((x+1.04,front-.109,1.485+j*.055),(.624,.045,.021),'metal') for j in range(9)],ARCH,.0018)
    _blocks('StairLight', [((door_x,front-.091,2.401),(.35,.098,.113),'steel'),
                            ((door_x,front-.142,2.397),(.314,.017,.079),'paper')],ARCH,.003)
    _paths('HeadHouse_Downpipe', [[(x+w/2+.033,y+d/2,2.96),(x+w/2+.081,y+d/2,2.80),
                                    (x+w/2+.081,y+d/2,.210),(x+w/2+.174,y+d/2,.104)]],.032,'metal',ARCH)


def build_rooftop():
    w,d,h=22.,14.,3.14
    sc=K.begin('rooftop','教学楼天台',w,d,h,True)
    K.box('TeachingBuilding_UpperFloor',(0,0,-6.20),(w,d,12.40),'concrete',ARCH,.005)
    K.box('RoofMembrane',(0,0,.017),(w-.070,d-.070,.034),'concrete',ARCH,.003)
    membrane=[]
    for k in range(1,15):
        x=-11+1.5*k;membrane.append([(x,-6.84,.035),(x,6.84,.035)])
    for y in (-3.51,0,3.54):membrane.append([(-10.87,y,.035),(10.87,y,.035)])
    _paths('RoofWaterproofing_Seams',membrane,.0023,'grout',ARCH,sides=5)
    for name,x,y,sx,sy in (('N',0,6.93,w,.14),('S',0,-6.93,w,.14),('E',10.93,0,.14,d),('W',-10.93,0,.14,d)):
        _blocks('Parapet_'+name,[((x,y,.174),(sx,sy,.342),'concrete'),
                                  ((x,y,.353),(sx+.025,sy+.025,.030),'paint_ivory')],ARCH,.0019)
    for name,aa,bb in (('North',(-10.91,6.91),(10.91,6.91)),('East',(10.91,6.91),(10.91,-6.91)),
                       ('South',(10.91,-6.91),(-10.91,-6.91)),('West',(-10.91,-6.91),(-10.91,6.91))):_roof_guard(name,aa,bb)
    _headhouse()
    _air_unit('Inverter_01',6.15,4.65,1.06);_air_unit('Inverter_02',7.51,4.65,.96)
    _paths('Rooftop_SheathedConduits', [[(6.74,4.92,.266),(6.74,5.15,.124),(7.03,5.43,.118),
                                          (8.49,5.43,.118),(8.87,5.77,.118),(10.76,5.77,.118)],
                                         [(8.05,4.94,.264),(8.05,5.20,.155),(8.27,5.48,.153),
                                          (8.57,5.48,.153),(8.89,5.82,.153),(10.76,5.82,.153)]],.019,'metal',ARCH)
    for x,y in ((-1.59,4.32),(.55,4.32)):K.bench('RoofBench',x,y)
    _roof_planter('StudentPlanter_01',2.66,4.25,11)
    _roof_planter('StudentPlanter_02',-3.17,3.81,23)
    for i,(x,y) in enumerate(((8.54,-5.55),(-8.95,-5.55),(4.11,5.61))):
        _blocks('RainwaterGrate', [((x,y,.043),(.31,.28,.013),'ink')]+
                [((x-.125+k*.035,y,.053),(.011,.245,.009),'metal') for k in range(8)],ARCH,.0009)
    _rooftop_skyline()
    K.camera('RoofPerimeterCity',(2.96,3.12,1.59),(-1.40,12.09,1.40),38)
    sc=K.finish((2.04,-3.49,1.51),(-3.49,3.88,1.30),29,sky=False,warm=True)
    sun=next(o for o in sc.objects if o.type=='LIGHT' and o.data.type=='SUN')
    sun.rotation_euler=Vector((-.65,-.44,-.43)).to_track_quat('-Z','Y').to_euler()
    sun.data.energy=2.65;sun.data.color=(1.,.83,.64)
    sc.view_settings.exposure=-.01
    _exterior_sky(sc,True)
    return sc


BUILDERS={'classroom':build_classroom,'canteen':build_canteen,'library':build_library,
          'field':build_field,'rooftop':build_rooftop}


def build_all():
    return [builder() for builder in BUILDERS.values()]
