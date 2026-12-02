"""Metre-scale editable geometry and restrained materials for the V2 environments."""
import bpy, math
from mathutils import Vector

scene=None
collections={}
created=[]
M={}
PREFIX='Mio'
_cache={}

def srgb(h):
    h=h.lstrip('#');vals=[int(h[i:i+2],16)/255 for i in (0,2,4)]
    return tuple(v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4 for v in vals)

PALETTE={
'plaster_warm':'C9C5B8','plaster_cool':'9AA9AB','oak':'A57D54','oak_edge':'987149','walnut':'594635',
'paint_ivory':'CECFC5','paint_blue':'405866','ink':'26363D','steel':'414C51','metal':'667780',
'silver':'AEB4B3','brass':'A68B58','glass':'A7C9CF','ceramic':'DBD7C4','paper':'DDD8C6',
'paper_edge':'BDB9A7','fabric_blue':'294668','fabric_cream':'B3B7AA','fabric_gray':'7E8787','linen':'C7BCA6',
'sage':'7C9184','coral':'B87865','book_red':'924D50','book_blue':'53798C','book_olive':'949075',
'leaf':'54725B','leaf_light':'759260','soil':'453B31','screen':'203748','emissive':'FFE0A6',
'rubber':'22282C','black':'141D25','keycap':'BBC4C5','white':'E7E5DA','plastic':'5C6B73',
'tile':'A9B4B0','grout':'77837D','blush':'B58C83','navy':'283F58','teal':'527E81','cream':'CCB789',
'terracotta':'A47661','water':'839EAA','sky_day':'87B4C5','sky_night':'162D50',
'city_wall':'93A1A6','city_roof':'4C626C','grass':'78866A'}

def make_material(key,color,roughness=.72,metallic=0,emission=0):
    mat=bpy.data.materials.get('SP2_'+key)
    if mat is not None:return mat
    mat=bpy.data.materials.new('SP2_'+key);mat.use_nodes=True
    rgb=srgb(color) if isinstance(color,str) else color
    mat.diffuse_color=(*rgb,1);mat['base_srgb_hex']=color if isinstance(color,str) else ''
    mat['asset_color_linear']=list(rgb);mat['asset_roughness']=roughness;mat['asset_metallic']=metallic
    p=mat.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=(*rgb,1)
    p.inputs['Roughness'].default_value=roughness
    p.inputs['Metallic'].default_value=metallic
    p.inputs['Specular IOR Level'].default_value=.18
    if emission:
        p.inputs['Emission Color'].default_value=(*rgb,1);p.inputs['Emission Strength'].default_value=emission
    return mat

def palette():
    for key,color in PALETTE.items():
        M[key]=make_material(key,color,.77 if key.startswith(('fabric','plaster')) else .62,
                            .7 if key in {'silver','brass','metal'} else .15 if key=='steel' else 0,
                            .8 if key=='emissive' else .16 if key=='screen' else 0)
    for key in ['oak','oak_edge','walnut']:
        m=M[key]
        if m.get('procedural_detail'):continue
        ns=m.node_tree.nodes;ls=m.node_tree.links;p=ns.get('Principled BSDF')
        tex=ns.new('ShaderNodeTexNoise');tex.inputs['Scale'].default_value=3.0;tex.inputs['Detail'].default_value=2.0
        coord=ns.new('ShaderNodeTexCoord');mapping=ns.new('ShaderNodeVectorMath');mapping.operation='MULTIPLY'
        mapping.inputs[1].default_value=(1,16,42);ls.new(coord.outputs['Generated'],mapping.inputs[0]);ls.new(mapping.outputs[0],tex.inputs['Vector'])
        ramp=ns.new('ShaderNodeValToRGB');rgb=tuple(m.diffuse_color[:3])
        ramp.color_ramp.elements[0].position=.15;ramp.color_ramp.elements[0].color=(*(v*.84 for v in rgb),1)
        ramp.color_ramp.elements[1].position=.85;ramp.color_ramp.elements[1].color=(*(min(1,v*1.12) for v in rgb),1)
        ls.new(tex.outputs['Fac'],ramp.inputs[0]);ls.new(ramp.outputs[0],p.inputs['Base Color'])
        bump=ns.new('ShaderNodeBump');bump.inputs['Strength'].default_value=.09;bump.inputs['Distance'].default_value=.0006
        ls.new(tex.outputs['Fac'],bump.inputs['Height']);ls.new(bump.outputs['Normal'],p.inputs['Normal'])
        m['procedural_detail']='Subtle generated-coordinate wood grain; GLB uses the registered base colour.'
    for key in ['fabric_blue','fabric_cream','fabric_gray','linen']:
        m=M[key]
        if m.get('procedural_detail'):continue
        ns=m.node_tree.nodes;ls=m.node_tree.links;p=ns.get('Principled BSDF')
        tex=ns.new('ShaderNodeTexNoise');tex.inputs['Scale'].default_value=230;tex.inputs['Detail'].default_value=1
        bump=ns.new('ShaderNodeBump');bump.inputs['Strength'].default_value=.10;bump.inputs['Distance'].default_value=.00035
        ls.new(tex.outputs['Fac'],bump.inputs['Height']);ls.new(bump.outputs['Normal'],p.inputs['Normal'])
        p.inputs['Sheen Weight'].default_value=.12;m['procedural_detail']='Fine cloth bump.'
    m=M['glass'];p=m.node_tree.nodes.get('Principled BSDF');p.inputs['Alpha'].default_value=.055
    p.inputs['Specular IOR Level'].default_value=.10;m.surface_render_method='BLENDED';m.diffuse_color=(*m.diffuse_color[:3],.055)

def start(name='Mio_Day'):
    global scene,collections,created,PREFIX
    scene=bpy.data.scenes.new(name);bpy.context.window.scene=scene
    scene.unit_settings.system='METRIC';scene.unit_settings.scale_length=1;scene.unit_settings.length_unit='METERS'
    collections={};created=[];palette();return scene

def material(key):return M[key] if isinstance(key,str) else key

def collection(name):
    if name not in collections:
        coll=bpy.data.collections.new(PREFIX+'__'+name);scene.collection.children.link(coll);collections[name]=coll
    return collections[name]

def register(obj,name,mat=None,collection='Furniture'):
    obj.name=PREFIX+'__'+name
    for coll in list(obj.users_collection):coll.objects.unlink(obj)
    globals()['collection'](collection).objects.link(obj)
    if mat is not None and hasattr(obj.data,'materials') and not obj.data.materials:obj.data.materials.append(material(mat))
    created.append(obj);return obj

def mesh(name,vertices,faces,mat='oak',collection='Furniture'):
    me=bpy.data.meshes.new(PREFIX+'__'+name);me.from_pydata(vertices,[],faces);me.update()
    return register(bpy.data.objects.new(name,me),name,mat,collection)

def bevel(obj,width=.002,segments=2):
    if width>0:
        mod=obj.modifiers.new('Edge bevel','BEVEL');mod.width=width;mod.segments=segments
        norm=obj.modifiers.new('Weighted corner normals','WEIGHTED_NORMAL');norm.keep_sharp=True
    return obj

def box(name,loc,size,mat='oak',collection='Furniture',bevel=.002,rot=0):
    x,y,z=[v/2 for v in size]
    verts=[(-x,-y,-z),(x,-y,-z),(x,y,-z),(-x,y,-z),(-x,-y,z),(x,-y,z),(x,y,z),(-x,y,z)]
    faces=[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
    mat=material(mat);key=(tuple(size),mat.name)
    if key in _cache:ob=register(bpy.data.objects.new(name,_cache[key]),name,None,collection)
    else:
        ob=mesh(name,verts,faces,mat,collection);_cache[key]=ob.data
    ob.location=loc;ob.rotation_euler=rot if hasattr(rot,'__len__') else (0,0,rot)
    globals()['bevel'](ob,min(bevel,min(size)*.42));return ob

def cylinder(name,loc,radius,depth,mat='steel',collection='Furniture',vertices=32,rot=None):
    vs=[(radius*math.cos(i*math.tau/vertices),radius*math.sin(i*math.tau/vertices),z) for z in [-depth/2,depth/2] for i in range(vertices)]
    fs=[tuple(reversed(range(vertices))),tuple(range(vertices,vertices*2))]
    fs += [(i,(i+1)%vertices,(i+1)%vertices+vertices,i+vertices) for i in range(vertices)]
    ob=mesh(name,vs,fs,mat,collection);ob.location=loc
    if rot is not None:ob.rotation_euler=rot
    for p in ob.data.polygons:
        if len(p.vertices)==4:p.use_smooth=True
    return ob

def sphere(name,loc,scale,mat='fabric_blue',collection='Furniture'):
    n=32;rings=16
    vs=[(0,0,scale[2])]
    for j in range(1,rings):
        p=math.pi*j/rings
        vs += [(scale[0]*math.sin(p)*math.cos(i*math.tau/n),scale[1]*math.sin(p)*math.sin(i*math.tau/n),scale[2]*math.cos(p)) for i in range(n)]
    vs.append((0,0,-scale[2]));last=len(vs)-1;fs=[]
    for i in range(n):fs.append((0,1+i,1+(i+1)%n))
    for j in range(rings-2):
        for i in range(n):
            a=1+j*n+i;b=1+j*n+(i+1)%n;fs.append((a,a+n,b+n,b))
    start=1+(rings-2)*n
    for i in range(n):fs.append((start+i,last,start+(i+1)%n))
    ob=mesh(name,vs,fs,mat,collection);ob.location=loc
    for p in ob.data.polygons:p.use_smooth=True
    return ob

def rod(name,a,b,radius,mat='steel',collection='Furniture'):
    a,b=Vector(a),Vector(b);ob=cylinder(name,(a+b)/2,radius,(b-a).length,mat,collection,20)
    ob.rotation_euler=(b-a).to_track_quat('Z','Y').to_euler();return ob

def curve(name,points,radius,mat='steel',collection='Furniture',closed=False):
    data=bpy.data.curves.new(name,'CURVE');data.dimensions='3D';data.bevel_depth=radius;data.bevel_resolution=2;data.resolution_u=2
    sp=data.splines.new('POLY');sp.points.add(len(points)-1)
    for p,co in zip(sp.points,points):p.co=(*co,1)
    sp.use_cyclic_u=closed
    return register(bpy.data.objects.new(name,data),name,mat,collection)

def text(name,text,loc,size=.1,mat='ink',rot=(math.pi/2,0,0),collection='Details'):
    data=bpy.data.curves.new(name,'FONT');data.body=text;data.align_x='CENTER';data.align_y='CENTER';data.size=size;data.extrude=.0002;data.resolution_u=4
    ob=register(bpy.data.objects.new(name,data),name,mat,collection);ob.location=loc;ob.rotation_euler=rot;return ob

def empty(name,loc,collection='Guides'):
    ob=register(bpy.data.objects.new(name,None),name,None,collection);ob.location=loc;ob.empty_display_type='PLAIN_AXES';ob.empty_display_size=.12;return ob

def transform(objects,translation=(0,0,0),yaw=0):
    from mathutils import Matrix
    rotation=Matrix.Rotation(yaw,4,'Z');translation=Vector(translation)
    for ob in objects:
        ob.location=rotation.to_3x3()@ob.location+translation
        ob.rotation_euler=(rotation.to_3x3()@ob.rotation_euler.to_matrix()).to_euler()

def camera(name,loc,target,lens=40,ortho=None,collection='Cameras'):
    data=bpy.data.cameras.new(name);ob=register(bpy.data.objects.new(name,data),name,None,collection)
    ob.location=loc;ob.rotation_euler=(Vector(target)-ob.location).to_track_quat('-Z','Y').to_euler()
    data.lens=lens;data.sensor_width=36;data.clip_start=.04;data.clip_end=500
    if ortho is not None:data.type='ORTHO';data.ortho_scale=ortho
    return ob

def area(name,loc,target,energy,size,color=(1,1,1),collection='DayLights',size_y=None):
    data=bpy.data.lights.new(name,'AREA');data.energy=energy;data.color=color;data.size=size
    if size_y is not None:data.shape='RECTANGLE';data.size_y=size_y
    else:data.shape='DISK'
    ob=register(bpy.data.objects.new(name,data),name,None,collection);ob.location=loc
    ob.rotation_euler=(Vector(target)-ob.location).to_track_quat('-Z','Y').to_euler();return ob

def render_settings(sc):
    sc.render.engine='BLENDER_EEVEE_NEXT';sc.eevee.taa_render_samples=96
    sc.render.resolution_x=1600;sc.render.resolution_y=900;sc.render.resolution_percentage=100
    sc.render.image_settings.file_format='PNG';sc.render.image_settings.color_mode='RGB'
    sc.render.threads_mode='FIXED';sc.render.threads=4
    sc.view_settings.view_transform='Standard';sc.view_settings.look='None';sc.view_settings.exposure=-.15
    sc.eevee.use_fast_gi=True;sc.eevee.fast_gi_method='AMBIENT_OCCLUSION_ONLY'
    sc.eevee.fast_gi_distance=1.5;sc.eevee.fast_gi_quality=.5
    sc.render.film_transparent=False

def set_world(sc,color='#A2B8C8',strength=.22):
    world=bpy.data.worlds.new(sc.name+'_World');world.use_nodes=True;sc.world=world
    p=world.node_tree.nodes.get('Background');p.inputs['Color'].default_value=(*srgb(color),1);p.inputs['Strength'].default_value=strength

