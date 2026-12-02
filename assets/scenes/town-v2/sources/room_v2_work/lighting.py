"""Directional morning and lamp-lit night, sharing one real room model."""
import bpy, math, random
from mathutils import Vector
import scene_core as C

def sky(name,colors,group,strength=1):
    mat=C.make_material(name,colors[0],1)
    ns=mat.node_tree.nodes;ls=mat.node_tree.links
    ns.clear();out=ns.new('ShaderNodeOutputMaterial');em=ns.new('ShaderNodeEmission');em.inputs['Strength'].default_value=strength
    tex=ns.new('ShaderNodeTexCoord');sep=ns.new('ShaderNodeSeparateXYZ');r=ns.new('ShaderNodeValToRGB')
    r.color_ramp.elements[0].position=.0;r.color_ramp.elements[0].color=(*C.srgb(colors[0]),1)
    r.color_ramp.elements[1].position=1.;r.color_ramp.elements[1].color=(*C.srgb(colors[-1]),1)
    if len(colors)>2:r.color_ramp.elements.new(.40).color=(*C.srgb(colors[1]),1)
    ls.new(tex.outputs['Generated'],sep.inputs[0]);ls.new(sep.outputs['Z'],r.inputs[0]);ls.new(r.outputs[0],em.inputs['Color']);ls.new(em.outputs[0],out.inputs[0])
    C.box(name,(0,82,18),(250,.1,70),mat,group,0)

def city(night=False):
    # Distant façades retain normal floor and window heights, not dollhouse dimensions.
    random.seed(193)
    group='ExteriorNight' if night else 'Exterior'
    suffix='night' if night else 'day'
    wall_mats=[C.make_material('City_'+suffix+str(i),c,.95,emission=.08 if night else .40) for i,c in enumerate(
        ['263C59','334D67','3D5970'] if night else ['8AAFC2','B4D0D6','C5DADC'])]
    roof_mat=C.make_material('Roof_'+suffix,'263A53' if night else '789AAE',.9,emission=.07 if night else .22)
    window_mat=C.make_material('City_glass_'+suffix,'223349' if night else '88ACBE',.8,emission=.05 if night else .25)
    lit_mat=C.make_material('Lived_in_windows','FFD28B',.9,emission=1.4)
    sill_mat=C.make_material('Sill_'+suffix,'40546C' if night else 'B5C6CC',.9,emission=.05 if night else .22)
    for row in range(2):
        yy=26+row*28
        for i in range(10):
            x=-36+i*8.2+row*1.4;w=5.0+(i%3)*1.1;d=6.0;h=5.5+(i%4)*1.15
            base=-8.0-row*1.3
            C.box('Distant_building',(x,yy,h/2+base),(w,d,h),wall_mats[min(row+1,2)],group,.015)
            C.box('Roof_parapet',(x,yy,h+base+.05),(w+.12,d+.14,.14),roof_mat,group,.006)
            floors=max(1,int(h/2.8));cols=max(2,int(w/1.7))
            for j in range(floors):
                for k in range(cols):
                    xx=x+(k-(cols-1)/2)*1.6;z=base+1.35+j*2.8
                    wm=lit_mat if night and (i*3+j*7+k*5)%11 in [1,4] else window_mat
                    C.box('City_window',(xx,yy-d/2-.012,z),(.86,.025,1.12),wm,group,0)
                    C.box('City_window_sill',(xx,yy-d/2-.045,z-.60),(.98,.16,.07),sill_mat,group,0)
            if i%3==0:
                C.box('Rooftop_water_tank',(x+.8,yy,h+base+.7),(1.0,1.2,1.1),roof_mat,group,.025)
    # Close balcony across the lane gives a second depth reference.
    C.box('Opposite_house',(10.2,17.2,-1.7),(5.2,5.2,7.8),wall_mats[0],group,.008)
    C.box('Opposite_roof',(10.2,17.2,2.26),(5.5,5.5,.12),roof_mat,group,.008)
    C.rod('Roof_antenna',(9.2,16.4,2.3),(9.2,16.4,3.45),.018,roof_mat,group)
    for z,w in [(3.10,.72),(3.29,.44)]:C.rod('Antenna_crossbar',(9.2-w,16.4,z),(9.2+w,16.4,z),.010,roof_mat,group)
    for k,x in enumerate([8.7,10.25,11.8]):
        for j,z in enumerate([-4.0,-1.2,1.6]):
            wm=lit_mat if night and (k,j) in [(0,1),(1,2)] else window_mat
            C.box('Opposite_window',(x,14.578,z),(.95,.025,1.22),wm,group,0)
            C.box('Opposite_window_sill',(x,14.52,z-.64),(1.07,.23,.06),sill_mat,group,.002)
    # A little foliage below window level, without spherical toy canopies.
    C.rod('Exterior_branch',(1.8,6.8,-.9),(2.1,6.5,.8),.035,'walnut',group)
    for k in range(24):
        a=k*2.4;z=-.6+(k%9)*.13;x=2.02+.34*math.cos(a);y=6.6+.22*math.sin(a)
        C.rod('Exterior_twig',(2.0,6.6,z-.09),(x,y,z),.004,'walnut',group)
        o=C.sphere('Exterior_leaf',(x,y,z),(.16,.052,.009),'leaf_light' if k%3 else 'leaf',group)
        o.rotation_euler=(.2,-.4,a)

def cloud(name,cx,cz,width,height):
    """Editable distant sky silhouette, built as a thin planar mesh."""
    mat=C.make_material('Cloud_day','#E9F4EC',1,emission=1.1)
    verts=[];n=64
    for i in range(n+1):
        u=i/n;edge=math.sin(u*math.pi)**.45
        lobes=sum(a*math.exp(-((u-c)/s)**2) for c,s,a in [( .15,.09,.37),(.33,.115,.57),(.47,.085,.75),(.64,.12,.42),(.83,.10,.45)])
        top=cz+height*edge*lobes
        bot=cz-height*.12*edge+.012*height*math.sin(u*29)*edge
        verts.extend([(cx+(u-.5)*width,80,bot),(cx+(u-.5)*width,80,top)])
    C.mesh(name,verts,[(i*2,i*2+2,i*2+3,i*2+1) for i in range(n)],mat,'SkyDay')

def sun(name,direction,energy,color,group,angle=.035):
    d=bpy.data.lights.new(name,'SUN');d.energy=energy;d.color=color;d.angle=angle
    o=C.register(bpy.data.objects.new(name,d),name,None,group)
    o.rotation_euler=Vector(direction).to_track_quat('-Z','Y').to_euler();return o

def setup(day):
    from desk_details import LAMP_EMITTER,LAMP_AIM
    from mathutils import Matrix
    rotation=Matrix.Rotation(math.pi/2,3,'Z')
    lamp_location=rotation@Vector(LAMP_EMITTER)+Vector((-2.08,1.65,0))
    lamp_target=lamp_location+rotation@Vector(LAMP_AIM)
    bpy.context.window.scene=day;C.scene=day
    city();sky('Day_sky',['C0E8E5','75BDE0','447CC1'],'SkyDay',1.4)
    cloud('Low_clouds',8,5.0,42,5.3);cloud('High_cloud',-16,14.8,18,1.7)
    C.set_world(day,'#A9BCD1',.18)
    sun('Morning_sun',(-.38,-1,-.44),3.0,(1.0,.87,.70),'DayLights',.018)
    C.area('Window_soft_light',(-.70,2.83,1.76),(-.55,.7,.7),155,2.5,(.66,.83,1.0),'DayLights',1.5)
    C.area('Room_bounced_fill',(.75,.40,2.49),(-.9,1.5,.8),24,3.0,(.60,.73,1.0),'DayLights')
    C.area('Warm_floor_bounce',(-.25,.20,.45),(-1.4,1.8,1.1),10,1.8,(1,.83,.64),'DayLights')
    # Lamp location is deliberately separate from the fixture: a small local pool only.
    C.area('Desk_lamp_day',lamp_location,lamp_target,4,.105,(1,.72,.40),'DayLights')
    C.render_settings(day);day.render.filepath='//renders/mio_day.png'
    shared=[c for c in day.collection.children if not c.name.endswith(('DayLights','SkyDay','Exterior'))]
    night=bpy.data.scenes.new('Mio_Night')
    for coll in shared:night.collection.children.link(coll)
    night.unit_settings.system='METRIC';night.unit_settings.scale_length=1
    for key in day.keys():night[key]=day[key]
    night.camera=day.camera;C.scene=night;bpy.context.window.scene=night
    city(True);sky('Night_sky',['49617C','233D65','132C51'],'SkyNight',.8)
    random.seed(741)
    star=C.make_material('Star_light','#C6D7E3',1,emission=1.1)
    for i in range(55):
        C.sphere('Distant_star',(random.uniform(-52,52),81.75,random.uniform(6,35)),(.055,.009,.055),star,'SkyNight')
    C.set_world(night,'#426182',.08)
    sun('Moonlight',(-.38,-1,-.39),.16,(.36,.57,1),'NightLights',.07)
    C.area('Night_window',(-.72,2.82,1.8),(-1.20,1.1,.8),18,2.5,(.38,.58,1.0),'NightLights',1.4)
    C.area('Night_ambient',(.7,.0,2.45),(-.7,1.4,1.0),12,3.3,(.34,.47,.76),'NightLights')
    C.area('Desk_lamp_night',lamp_location,lamp_target,17,.105,(1,.70,.40),'NightLights')
    C.area('Monitor_glow',(-2.29,1.7,1.04),(-1.45,1.65,1.10),3.5,.35,(.52,.73,1.0),'NightLights',.22)
    C.area('Warm_wall_bounce',lamp_location+Vector((.1,0,.10)),(-1.45,1.5,1.05),3,.6,(1,.70,.42),'NightLights')
    C.render_settings(night);night.render.filepath='//renders/mio_night.png'
    bpy.context.window.scene=day;C.scene=day
    return day,night

