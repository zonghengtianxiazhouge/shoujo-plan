"""Original full-scale park, riverside reach and neighbourhood cinema for 少女计划."""

import math
import random

import bpy
from mathutils import Vector

import town_kit as K


PI = math.pi
TAU = math.tau


def _material(name, color, roughness=.82, metal=0, glow=0):
    return K.C.make_material(name, color, roughness, metal, glow)


def _glow(name, color, intensity=1):
    mat = _material(name, color, 1, glow=intensity)
    if not mat.get('self_luminous_surface'):
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        em = nodes.new('ShaderNodeEmission')
        em.inputs['Color'].default_value = (*K.C.srgb(color), 1)
        em.inputs['Strength'].default_value = intensity
        links.new(em.outputs[0], nodes.get('Material Output').inputs['Surface'])
        mat['self_luminous_surface'] = True
    return mat


def _batch(name, vertices, faces, slots, mats, group):
    obj = K.mesh(name, vertices, faces, mats[0], group)
    for mat in mats[1:]:
        obj.data.materials.append(K.C.material(mat))
    if slots:
        for poly, index in zip(obj.data.polygons, slots):
            poly.material_index = index
    return obj


def _band(name, a, b, mat, group='Landscape'):
    vertices = [p for pair in zip(a, b) for p in pair]
    faces = [(2*i, 2*i+2, 2*i+3, 2*i+1) for i in range(len(a)-1)]
    return K.mesh(name, vertices, faces, mat, group)


def _path(name, points, width, z, material, edge):
    def banks(w, h):
        left, right = [], []
        for i, point in enumerate(points):
            before = Vector(points[max(0,i-1)])
            after = Vector(points[min(len(points)-1,i+1)])
            tangent = (after-before).normalized()
            n = Vector((-tangent.y, tangent.x)) * (w/2)
            p = Vector(point)
            left.append((p.x+n.x,p.y+n.y,h))
            right.append((p.x-n.x,p.y-n.y,h))
        return left,right
    left,right = banks(width+.15,z)
    _band(name+'_curb',right,left,edge)
    left,right = banks(width,z+.007)
    _band(name+'_surface',right,left,material)
    return left,right


def _surface(name, x0, x1, y0, y1, z, mat, group='Landscape'):
    return K.mesh(name,[(x0,y0,z),(x1,y0,z),(x1,y1,z),(x0,y1,z)],[(0,1,2,3)],mat,group)


def _lathe(name, x, y, rings, mat, group='Furniture', count=64, caps=True):
    v = [(x+r*math.cos(TAU*i/count),y+r*math.sin(TAU*i/count),z)
         for r,z in rings for i in range(count)]
    f = [tuple(reversed(range(count)))] if caps else []
    for j in range(len(rings)-1):
        for i in range(count):
            a, b = j*count+i, j*count+(i+1)%count
            f.append((a,b,b+count,a+count))
    if caps:f.append(tuple(range(len(v)-count,len(v))))
    return K.mesh(name,v,f,mat,group)


def _sun(sc, name, direction, energy, color, softness):
    data=bpy.data.lights.new(name,'SUN'); data.energy=energy; data.color=color; data.angle=softness
    ob=K.C.register(bpy.data.objects.new(name,data), name, None, 'Lighting')
    ob.rotation_euler=Vector(direction).to_track_quat('-Z','Y').to_euler()


def _sky(name, bottom, horizon, top):
    K.C.scene['sky_gradient_colors'] = [bottom, horizon, top]


def _world_sky(sc, ambient, strength):
    K.C.set_world(sc, ambient, strength)
    nt=sc.world.node_tree; ns,links=nt.nodes,nt.links
    light=ns.get('Background'); output=ns.get('World Output')
    tex=ns.new('ShaderNodeTexCoord'); sep=ns.new('ShaderNodeSeparateXYZ')
    scale=ns.new('ShaderNodeMapRange'); scale.inputs['From Min'].default_value=-.12;scale.inputs['From Max'].default_value=.65
    cr=ns.new('ShaderNodeValToRGB'); colors=sc['sky_gradient_colors']
    cr.color_ramp.elements[0].color=(*K.C.srgb(colors[0]),1);cr.color_ramp.elements[1].color=(*K.C.srgb(colors[2]),1)
    cr.color_ramp.elements.new(.22).color=(*K.C.srgb(colors[1]),1)
    camera=ns.new('ShaderNodeBackground');camera.inputs['Strength'].default_value=1.05
    rays=ns.new('ShaderNodeLightPath'); mix=ns.new('ShaderNodeMixShader')
    links.new(tex.outputs['Generated'],sep.inputs[0]);links.new(sep.outputs['Z'],scale.inputs['Value']);links.new(scale.outputs['Result'],cr.inputs[0]);links.new(cr.outputs[0],camera.inputs[0])
    links.new(rays.outputs['Is Camera Ray'],mix.inputs[0]);links.new(light.outputs[0],mix.inputs[1]);links.new(camera.outputs[0],mix.inputs[2]);links.new(mix.outputs[0],output.inputs['Surface'])


def _cloud(name, x, y, z, width, height, mat, yaw=0):
    axis=Vector((math.cos(yaw),math.sin(yaw),0)); c=Vector((x,y,z))
    peaks=[(.20,.075,.51),(.35,.06,.83),(.46,.10,.62),(.65,.085,1),(.80,.08,.32)]
    a=[]; b=[]
    for i in range(65):
        t=i/64; cover=math.sin(PI*t)**.55
        high=.10+sum(amplitude*math.exp(-((t-pos)/spread)**2) for pos,spread,amplitude in peaks)
        p=c+axis*((t-.5)*width)
        a.append((p.x,p.y,p.z+height*high*cover))
        b.append((p.x,p.y,p.z+height*(-.07+.045*math.sin(t*9))*cover))
    _band(name,b,a,mat,'Backdrop')


def _foliage_mats():
    return [_material('Park_leaf_Shade','405F55'),_material('Park_leaf_Middle','587A59'),
            _material('Park_leaf_Light','73935F'),_material('Park_leaf_Tips','8EA570')]


def _tree(name,x,y,z,h,seed,group='Landscape'):
    """Irregular, interlocking leaf groups on tapered woody branches, in metres."""
    rng=random.Random(seed); bverts=[]; bfaces=[]; bslots=[]
    bark=[_material('Park_bark','594F47'),_material('Park_bark_light','6D6050')]
    def limb(points,radii):
        n=9; start=len(bverts)
        for j,p in enumerate(points):
            p=Vector(p); tangent=(Vector(points[min(len(points)-1,j+1)])-Vector(points[max(j-1,0)])).normalized()
            ref=Vector((1,0,0)) if abs(tangent.x)<.84 else Vector((0,1,0))
            side=tangent.cross(ref).normalized(); cross=tangent.cross(side).normalized()
            for i in range(n):
                a=TAU*i/n; offset=(side*math.cos(a)+cross*math.sin(a))*radii[j]*(1+.045*math.sin(i*4.3))
                bverts.append(tuple(p+offset))
            if j:
                lo=start+(j-1)*n
                for i in range(n):
                    k=(i+1)%n; bfaces.append((lo+i,lo+k,lo+k+n,lo+i+n)); bslots.append(int(i==2))
        bfaces.append(tuple(reversed(range(start,start+n)))); bslots.append(0)
        bfaces.append(tuple(range(len(bverts)-n,len(bverts)))); bslots.append(0)
    lean=Vector((rng.uniform(-.045,.045)*h,rng.uniform(-.035,.035)*h,0))
    base=Vector((x,y,z)); fork=base+lean*.49+Vector((0,0,.42*h)); center=base+lean+Vector((0,0,.77*h))
    limb([base,base+Vector((.02,0,h*.14)),fork,center],[h*.026,h*.021,h*.015,h*.004])
    tips=[]; spread=rng.uniform(.28,.36)*h
    for j in range(12):
        a=j*2.4+rng.uniform(-.23,.23); r=spread*rng.uniform(.42,1); az=rng.uniform(.62,.88)*h
        end=base+lean+Vector((r*math.cos(a),r*math.sin(a),az))
        start=base+lean*.46+Vector((0,0,h*(.37+.19*(j%4)/3))); knee=start.lerp(end,.58)+Vector((rng.uniform(-.032,.032)*h,rng.uniform(-.032,.032)*h,-h*.032))
        limb([start,knee,end],[h*.008,h*.005,h*.0016]); tips.append(end)
    _batch(name+'_trunk_and_branches',bverts,bfaces,bslots,bark,group)
    tips.extend([center+Vector((.14*h,0,.10*h)),center+Vector((-.13*h,.06*h,.12*h)),center+Vector((0,0,.15*h))])
    verts=[]; faces=[]; slots=[]; smooth=[]; mats=_foliage_mats()
    for j,p in enumerate(tips):
        rx=rng.uniform(.13,.20)*h; ry=rx*rng.uniform(.85,1.24); rz=rng.uniform(.092,.145)*h
        n=13; start=len(verts); yaw=rng.random()*TAU; ringmods=[rng.uniform(.84,1.16) for _ in range(n)]
        verts.append(tuple(p+Vector((0,0,-rz*.82))))
        for layer,(radius,lift) in enumerate(((.63,-.66),(1,-.12),(.86,.53),(.46,.87))):
            for i in range(n):
                a=TAU*(i+.16*(layer%2))/n+yaw
                r=radius*ringmods[i]*rng.uniform(.93,1.07)
                verts.append((p.x+rx*r*math.cos(a),p.y+ry*r*math.sin(a),p.z+rz*(lift+rng.uniform(-.16,.16))))
        top=len(verts); verts.append((p.x-rx*.1,p.y+ry*.08,p.z+rz))
        start_faces=len(faces)
        for i in range(n):
            k=(i+1)%n; faces.append((start,start+1+k,start+1+i)); slots.append(0)
            for layer in range(3):
                lo=start+1+layer*n; faces.append((lo+i,lo+k,lo+k+n,lo+i+n)); slots.append(min(2,(j%4==0)+int(layer>0)))
            lo=start+1+3*n; faces.append((lo+i,lo+k,top)); slots.append(2 if j%3 else 1)
        smooth.extend(range(start_faces,len(faces)))
        for _ in range(155):
            a=rng.uniform(0,TAU); elev=rng.uniform(-.47,.74); q=math.sqrt(1-elev*elev)
            hull=ringmods[int(((a-yaw)%TAU)/TAU*n)]*rng.uniform(1.04,1.17)
            t=Vector((p.x+rx*q*hull*math.cos(a),p.y+ry*q*hull*math.sin(a),p.z+rz*elev))
            le=h*rng.uniform(.012,.025); v=Vector((math.cos(a+.7),math.sin(a+.7),rng.uniform(-.4,.55)))*le
            w=Vector((-math.sin(a+.7),math.cos(a+.7),rng.uniform(-.3,.45)))*le*.55
            off=len(verts); verts.extend(tuple(vv) for vv in [t-v,t-v*.45+w,t+v*.43+w*.8,t+v,t+v*.16-w,t-v*.67-w*.6]); faces.append(tuple(range(off,off+6))); slots.append(rng.choice([1,2,2,3]))
    ob=_batch(name+'_leaf_clusters',verts,faces,slots,mats,group)
    for i in smooth:ob.data.polygons[i].use_smooth=True


def _grass(name,centers,seed,flowers=False):
    rng=random.Random(seed); vs=[]; fs=[]; slots=[]
    materials=[_material('Park_grass_blade_dark','6A805F'),_material('Park_grass_blade_light','8F9B68'),
               _material('Park_fine_flower','D5BB82'),_material('Park_white_flower','E1DBBE')]
    for x,y,z in centers:
        h=rng.uniform(.10,.28)
        for i in range(rng.randrange(7,15)):
            angle=rng.uniform(0,TAU); side=Vector((math.cos(angle),math.sin(angle),0)); cross=Vector((-side.y,side.x,0))
            p=Vector((x,y,z))+side*rng.uniform(.01,.11); wid=rng.uniform(.009,.021); le=h*rng.uniform(.6,1.3)
            mid=p+side*(le*.28)+Vector((0,0,le*.65)); end=p+side*(le*.86)+Vector((0,0,le*.88)); k=len(vs)
            vs.extend(tuple(q) for q in [p-cross*wid*.4,mid-cross*wid*.58,end,mid+cross*wid*.66,p+cross*wid*.4]); fs.append(tuple(range(k,k+5))); slots.append(i%2)
        if flowers and rng.random()<.58:
            for j in range(rng.randrange(3,7)):
                angle=rng.uniform(0,TAU); px=x+rng.uniform(-.08,.08); py=y+rng.uniform(-.08,.08); zz=z+h*rng.uniform(.68,1.08); k=len(vs)
                vs.extend([(px,py,zz+.018)]+[(px+.024*math.cos(angle+i*TAU/8),py+.024*math.sin(angle+i*TAU/8),zz+.010*(i%2)) for i in range(8)])
                for i in range(8):fs.append((k,k+1+i,k+1+(i+1)%8)); slots.append(2+j%2)
    _batch(name,vs,fs,slots,materials,'Landscape')


def _lamp(name,x,y,ground,height=3.15,lit=False):
    body=_material('Park_pole_ink','45575A',.62,.25)
    _lathe(name+'_pole',x,y,[(.115,ground),(.115,ground+.048),(.082,ground+.075),(.074,ground+.16),(.056,ground+.18),(.047,ground+height-.25)],body,count=22)
    _lathe(name+'_diffuser',x,y,[(.057,ground+height-.28),(.12,ground+height-.18),(.148,ground+height-.06)],_glow('Park_lamp_glow','F2CE94',.95) if lit else 'ceramic',count=32)
    _lathe(name+'_cap',x,y,[(.16,ground+height-.066),(.175,ground+height-.042),(.139,ground+height+.010),(.067,ground+height+.052)],body,count=32)


def _park_x(y):
    return -.80+2.65*math.sin(y*.104+.14)+.024*y


def _dappled_ground(trees, finishes):
    """An original packed canopy-value mask shares one world projection over the three finishes."""
    import numpy as np
    width,height=896,644
    mask=np.zeros((height,width),dtype=np.float32);rng=random.Random(768)
    for x,y,h in trees:
        px=x-.53*h;py=y+.68*h;rad=h*.48
        x0=max(0,int((px-rad+32)/64*width));x1=min(width,int((px+rad+32)/64*width)+1)
        y0=max(0,int((py-rad+23)/46*height));y1=min(height,int((py+rad+23)/46*height)+1)
        if x1<=x0 or y1<=y0:continue
        yy,xx=np.mgrid[y0:y1,x0:x1].astype(np.float32);xx=(xx+.5)*64/width-32;yy=(yy+.5)*46/height-23
        local=np.zeros_like(xx)
        for k in range(10):
            a=k*2.4;r=rng.uniform(.03,.24)*h;cx=px+r*math.cos(a);cy=py+r*math.sin(a)
            rx=h*rng.uniform(.084,.18);ry=h*rng.uniform(.080,.15)
            d=np.sqrt(((xx-cx)/rx)**2+((yy-cy)/ry)**2)
            wav=.19*np.sin(8.1*xx+3.2*yy)+.12*np.cos(11.8*yy-2.9*xx)+.095*np.cos(16*xx+12*yy)
            local=np.maximum(local,np.clip((1-d+wav)*4.3,0,1))
        grain=.72+.17*np.sin(9.2*xx+5.3*yy)*np.cos(5.1*xx-11.3*yy)+.12*np.sin(16.7*yy-6.8*xx)
        patch=local*grain
        mask[y0:y1,x0:x1]=np.maximum(mask[y0:y1,x0:x1],patch)
    image=bpy.data.images.new('Park | original filtered canopy shadows',width=width,height=height,alpha=True)
    image.colorspace_settings.name='Non-Color'; rgba=np.ones((height,width,4),dtype=np.float32);rgba[:,:,:3]=mask[:,:,None]
    image.pixels.foreach_set(rgba.ravel());image.update();image.pack()
    for mat,shade in finishes:
        nt=mat.node_tree;ns,links=nt.nodes,nt.links;p=ns.get('Principled BSDF')
        position=ns.new('ShaderNodeNewGeometry');offset=ns.new('ShaderNodeVectorMath');offset.operation='ADD';offset.inputs[1].default_value=(32,23,0)
        scale=ns.new('ShaderNodeVectorMath');scale.operation='MULTIPLY';scale.inputs[1].default_value=(1/64,1/46,0)
        tex=ns.new('ShaderNodeTexImage');tex.image=image;tex.extension='CLIP';mix=ns.new('ShaderNodeMixRGB');mix.inputs[1].default_value=p.inputs['Base Color'].default_value;mix.inputs[2].default_value=(*K.C.srgb(shade),1)
        links.new(position.outputs['Position'],offset.inputs[0]);links.new(offset.outputs[0],scale.inputs[0]);links.new(scale.outputs[0],tex.inputs[0]);links.new(tex.outputs['Color'],mix.inputs[0]);links.new(mix.outputs[0],p.inputs['Base Color'])


def _tree_horizon(name,y,width,height,mat,seed):
    rng=random.Random(seed);xs=[-width/2+i*.5 for i in range(int(width/.5)+1)];hills=[]
    for j in range(28):hills.append((rng.uniform(-width/2,width/2),rng.uniform(2,8),rng.uniform(.9,3.3)))
    a=[];b=[]
    for x in xs:
        zz=height+max(amp*math.exp(-((x-center)/w)**2) for center,w,amp in hills)+.10*math.sin(x*2.4)+.12*math.sin(x*1.22)
        a.append((x,y,-.15));b.append((x,y,zz))
    _band(name,a,b,mat,'Backdrop')


def _fountain(x,y):
    stone=_material('Park_fountain_limestone','B8B6A4'); rim=_material('Park_fountain_rim','D2CDB7')
    _lathe('Fountain_outer_stone',x,y,[(1.35,.085),(1.43,.11),(1.45,.16),(1.43,.512),(1.47,.538),(1.47,.582),(1.44,.601),(1.28,.601),(1.25,.578),(1.25,.25)],stone,'Fountain')
    _lathe('Fountain_honed_lip',x,y,[(1.466,.565),(1.468,.579),(1.44,.60),(1.28,.60),(1.265,.59)],rim,'Fountain',caps=False)
    K.cyl('Fountain_basin_surface',(x,y,.526),1.26,.012,_material('Park_fountain_water','79A6A3',.3,glow=.16),'Fountain',80)
    _lathe('Fountain_bowl',x,y,[(.26,.50),(.29,.56),(.19,.70),(.19,.83),(.31,.84),(.51,.93),(.68,1.035),(.67,1.07),(.60,1.05),(.27,.94)],stone,'Fountain')
    K.cyl('Fountain_upper_water',(x,y,1.025),.55,.009,_material('Park_fountain_water','79A6A3',.3,glow=.16),'Fountain',60)
    K.cyl('Fountain_bronze_nozzle',(x,y,1.07),.044,.08,'brass','Fountain',28)
    for i in range(5):
        a=i*TAU/5+.27; pts=[]
        for j in range(23):
            t=j/22; r=.044+.94*t
            pts.append((x+r*math.cos(a),y+r*math.sin(a),1.096+.87*t-1.43*t*t))
        K.curve('Fountain_falling_jet',pts,.009,_material('Park_water_jet','B1D4CB',.28,glow=.20),'Fountain')
        xx,yy,_=pts[-1]
        for r0 in [.051,.092]:
            rip=[(xx+r0*math.cos(a+j*.24),yy+r0*math.sin(a+j*.24),.5335) for j in range(22)]
            K.curve('Fountain_splash_ring',rip,.0024,_material('Park_water_jet','B1D4CB',.28,glow=.20),'Fountain')


def build_park():
    sc=K.begin('park','小镇公园',64,46,9.0,True)
    lawn=_material('Park_lawn','829468'); fine=_material('Park_bound_gravel','BDAA85'); border=_material('Park_path_stone','A39E88')
    _surface('Public_lawn_64x46',-32,32,-23,23,0,lawn)
    _surface('Neighbourhood_green_context',-125,125,-130,125,-.025,lawn,'Backdrop')
    ys=[-36+i for i in range(75)]; main=[(_park_x(y),y) for y in ys]
    _path('Main_all_weather_walk',main,3.18,.018,fine,border)
    xs=[-33+i*.75 for i in range(89)]
    branch=[(x,3.9+.93*math.sin((x+5)*.17)) for x in xs]
    _path('Cross_garden_walk',branch,2.12,.032,fine,border)
    fx,fy=-4.10,3.72
    K.cyl('Fountain_court_edge',(fx,fy,.047),3.17,.04,border,'Landscape',80)
    K.cyl('Fountain_court_finish',(fx,fy,.065),3.09,.026,fine,'Landscape',80)
    _fountain(fx,fy)
    for i,(y,sgn) in enumerate([(-4.4,1),(7.6,1),(12.2,-1),(-15.7,-1)]):
        x=_park_x(y)+sgn*2.13
        facing=-PI/2-.15*math.cos(y*.12) if sgn==1 else PI/2-.15*math.cos(y*.12)
        K.box('Bench_paved_apron',(x,y,.011),(1.35,2.48,.020),border,'Landscape',.002)
        K.bench('Park_seat_'+str(i+1),x,y,facing)
    for i,y in enumerate([-17,8.2,15.8,22.2]):
        x=_park_x(y)+(-2.24 if i in (1,2) else 2.30)
        _lamp('Promenade_luminaire_'+str(i+1),x,y,.024)
    tree_sites=[(-6.1,-7.8,6.9),(.35,-6.9,6.0),(3.65,-2.1,7.4),(-5.6,-1.6,6.7),
                (5.35,6.2,7.5),(-7.6,7.4,6.7),(5.9,13.8,7.6),(8.3,14.2,6.4),
                (-8,14.4,7.2),(10,-6.6,6.5),(-14,-1.9,7.0),(5,-14.1,6.6),(-8.5,-16.0,7.8)]
    rng=random.Random(24)
    for a in [-25,-18,15,23,29]:
        for b in [-18,-10,0,10,19]:
            yy=b+rng.uniform(-2,2)
            if abs(yy-(3.9+.93*math.sin((a+5)*.17)))<2.1: yy+=3
            tree_sites.append((a+rng.uniform(-1.8,1.8),yy,rng.uniform(5.6,8.4)))
    for i,(x,y,h) in enumerate(tree_sites):_tree('Deciduous_tree_%02d'%i,x,y,0,h,1103+i)
    _dappled_ground(tree_sites,[(lawn,'64785C'),(fine,'8D9484'),(border,'818A79')])
    _tree_horizon('Far_blue_green_wood',76,160,3.4,_glow('Garden_far_green','A6BFB0',.89),302)
    _tree_horizon('Near_hedge_and_brush',60,140,.20,_material('Garden_hedge','829483',glow=.47),258)
    for i in range(16):
        x=-47+i*6.5+rng.uniform(-1,1);y=27+rng.uniform(2,14)
        if abs(x-_park_x(y))>3:_tree('Distant_grove_%02d'%i,x,y,-.03,rng.uniform(5.1,7.3),303+i,'Backdrop')
    centers=[]
    for i in range(420):
        yy=rng.uniform(-19,21); side=rng.choice([-1,1]); xx=_park_x(yy)+side*rng.uniform(1.77,5.5)
        if abs(yy-3.9-.93*math.sin((xx+5)*.17))>1.2 and math.hypot(xx-fx,yy-fy)>3.21:centers.append((xx,yy,.005))
    _grass('Unmown_verges_and_spring_flower_heads',centers,14,True)
    ex,ey=_park_x(-21),-21
    for dx in [-2.22,2.22]:
        K.box('Entry_stone_pier',(ex+dx,ey,.67),(.45,.48,1.34),'concrete','Architecture',.012)
        K.box('Entry_pier_coping',(ex+dx,ey,1.34),(.49,.52,.06),border,'Architecture',.007)
    K.add_sign('Park_entry','PARK',(ex+2.22,ey-.255,.94),.37,.18,.078)
    K.empty('leisure_area_shared_entrance',(ex,ey,.04));K.empty('park_plaza',(fx+2.0,fy-1.25,.082))
    _sky('Garden','C3DFDA','B9DED9','478CCA')
    for args in [(-12,91,10,29,3.5),(27,110,14,31,4.1)]:_cloud('Garden_cumulus',*args,_glow('Garden_cloud','E3E9D8',.94))
    K.camera('Wide_garden_walk',(-8.7,-12.0,1.67),(-1.0,4.0,1.35),31)
    K.camera('Fountain_seat',(-7.2,1.75,1.28),(fx+.4,fy,1.03),44)
    sc=K.finish((-1.40,-9.20,1.45),(-.94,1.40,1.16),35,light=False,sky=False)
    _world_sky(sc,'#B6D3E3',.32)
    _sun(sc,'Sun_between_branches',(-.58,.78,-.86),2.05,(1,.88,.69),.045)
    K.area('Open_sky',(-3,-4,11),(0,0,0),3300,23,(.64,.79,1),'Lighting')
    sc['primary_path_width_m']=3.18;sc['fountain_basin_diameter_m']=2.94
    return sc


WATER_Z=-1.25
CREST=.94


def _river_side(x,far=False):
    bend=.0046*max(0,x-26)**2-.0035*max(0,-x-29)**2
    return bend+((9.3+.92*math.sin(x*.048+.3)) if far else (-9.1+1.05*math.sin(x*.046)))


def _water_finish():
    mat=_material('River_water_painted_current','6295AA',.34,glow=.22)
    if mat.get('painted_water'):return mat
    nt=mat.node_tree; ns,ls=nt.nodes,nt.links
    p=ns.get('Principled BSDF'); uv=ns.new('ShaderNodeTexCoord'); mapping=ns.new('ShaderNodeVectorMath');mapping.operation='MULTIPLY'
    mapping.inputs[1].default_value=(.22,.85,.35)
    noise=ns.new('ShaderNodeTexNoise');noise.inputs['Scale'].default_value=1.3;noise.inputs['Detail'].default_value=1.4
    ramp=ns.new('ShaderNodeValToRGB');ramp.color_ramp.elements[0].position=.18;ramp.color_ramp.elements[0].color=(*K.C.srgb('62879D'),1)
    ramp.color_ramp.elements[1].position=.84;ramp.color_ramp.elements[1].color=(*K.C.srgb('809DA8'),1)
    ls.new(uv.outputs['Object'],mapping.inputs[0]);ls.new(mapping.outputs[0],noise.inputs['Vector']);ls.new(noise.outputs['Fac'],ramp.inputs[0]);ls.new(ramp.outputs[0],p.inputs['Base Color']);ls.new(ramp.outputs[0],p.inputs['Emission Color'])
    p.inputs['Emission Strength'].default_value=.62;p.inputs['Specular IOR Level'].default_value=.22;mat['painted_water']=True
    return mat


def _river_landscape(xs):
    bank=_material('River_grass_bank','879579'); coarse=_material('River_base_stone','8C9591'); walk=_material('River_walk_concrete','AAA8A0')
    near=[_river_side(x) for x in xs];far=[_river_side(x,True) for x in xs]
    _band('River_water_at_normal_level',[(x,y-.26,WATER_Z) for x,y in zip(xs,near)],[(x,y+.26,WATER_Z) for x,y in zip(xs,far)],_water_finish(),'River')
    for side,values in [(-1,near),(1,far)]:
        def line(offset,z):return [(x,y+side*offset,z) for x,y in zip(xs,values)]
        def strip(name,a,b,mat):_band(name,*( (a,b) if side==1 else (b,a)),mat)
        strip('Submerged_toe',line(0,WATER_Z-.035),line(.62,WATER_Z+.32),coarse)
        strip('Stone_bank_revetment',line(.62,WATER_Z+.32),line(1.92,-.19),coarse)
        strip('Grass_levee',line(1.92,-.19),line(4.06,CREST),bank)
        strip('Levee_crest_cap',line(4.06,CREST),line(4.37,CREST),bank)
        strip('Long_riverside_promenade',line(4.37,CREST+.007),line(7.08,CREST+.007),walk)
        strip('Outer_lawn',line(7.08,CREST-.004),[(x,(ny+fy)/2+side*39,CREST-.004) for x,ny,fy in zip(xs,near,far)],bank)
        for x in range(-60,63,3):
            yy=_river_side(x,side==1); yy1=_river_side(x+.024,side==1)
            _band('Pavement_expansion_joint',[(x,yy+side*4.40,CREST+.011),(x,yy+side*7.05,CREST+.011)],[(x+.015,yy1+side*4.40,CREST+.011),(x+.015,yy1+side*7.05,CREST+.011)],'grout','Promenade')
        joints=[]; faces=[]
        for row in range(3):
            for i in range(95):
                x=-58+i*1.24+(row%2)*.62; off=.61+row*.44; yy=_river_side(x,side==1)
                o=len(joints); zz=WATER_Z+.325+row*.248
                joints.extend([(x,yy+side*off,zz+.004),(x+.018,yy+side*off,zz+.004),(x+.018,yy+side*(off+.445),zz+.252),(x,yy+side*(off+.445),zz+.252)])
                faces.append(tuple(range(o,o+4)))
        K.mesh('Bank_masonry_joints',joints,faces,_material('River_stone_joints','747F80'),'Landscape')
    # Reflective streaks follow the current, keeping most of the water surface open.
    rng=random.Random(224);vs=[];faces=[];slots=[]
    for i in range(425):
        x=rng.uniform(-55,59) if i<330 else rng.uniform(2,30); ny=_river_side(x); fy=_river_side(x,True)
        y=rng.uniform(ny+.22,fy-.22) if i<330 else 1.6-.2*x+rng.uniform(-2.6,2.6)
        dx=rng.uniform(.13,1.00);dy=rng.uniform(.010,.042); k=len(vs)
        vs.extend([(x-dx,y,WATER_Z+.008),(x-.41*dx,y+dy*.60,WATER_Z+.008),(x+.54*dx,y+dy,WATER_Z+.008),(x+dx,y+dy*.31,WATER_Z+.008),(x+.42*dx,y-dy*.32,WATER_Z+.008),(x-.55*dx,y-dy*.38,WATER_Z+.008)])
        faces.append(tuple(range(k,k+6))); warm=x>4 and abs(y-1.6+.2*x)<2.7
        slots.append(2 if warm and rng.random()<.63 else rng.choice([0,0,1]))
    mats=[_glow('River_reflect_deep','7B9BAD',.65),_glow('River_reflect_blue','AEC1C4',.80),_glow('River_reflect_amber','F2C390',.94)]
    _batch('Ripples_and_reflected_sky',vs,faces,slots,mats,'River')


def _river_rail(x0,x1):
    steel=_material('Riverside_guardrail','475D64',.58,.28);n=math.ceil((x1-x0)/2.3)
    pts=[]
    for i in range(n+1):
        x=x0+(x1-x0)*i/n; y=_river_side(x)-4.26;pts.append((x,y))
        K.box('Railing_footplate',(x,y,CREST+.015),(.115,.102,.027),steel,'Promenade',.003)
        K.rod('Railing_upright',(x,y,CREST+.022),(x,y,CREST+1.08),.024,steel,'Promenade')
    for h,r in [(.30,.011),(.59,.012),(.81,.012),(1.085,.030)]:K.curve('Railing_continuous_rail',[(x,y,CREST+h) for x,y in pts],r,steel,'Promenade')


def _river_bridge(x):
    near=_river_side(x)-4.5;far=_river_side(x,True)+4.52; span=far-near; w=2.6
    steel=_material('River_bridge_steel','546B71',.58,.25);light=_material('River_bridge_rail','85999C',.55,.24)
    def deck(t):return CREST+.023+.45*math.sin(PI*t)
    for j in range(22):
        t0=j/22;t1=(j+1)/22; ya=near+t0*span;yb=near+t1*span
        za=deck(t0);zb=deck(t1)
        K.mesh('Footbridge_deck_panel',[(x-w/2,ya,za),(x+w/2,ya,za),(x+w/2,yb,zb),(x-w/2,yb,zb)],[(0,1,2,3)],'concrete','Footbridge')
    for side in [-1,1]:
        xx=x+side*(w/2+.045); path=[]
        for i in range(13):
            t=i/12;yy=near+span*t;zz=deck(t);path.append((xx,yy,zz+1.12))
            K.box('Bridge_lattice_post',(xx,yy,zz+.45),(.095,.095,1.38),steel,'Footbridge',.003)
            if i:
                a=(i-1)/12; oldy=near+span*a; oldz=deck(a)
                K.rod('Bridge_edge_beam',(xx,oldy,oldz-.14),(xx,yy,zz-.14),.105,steel,'Footbridge')
                K.rod('Bridge_lattice_diagonal',(xx,oldy,oldz+(.12 if i%2 else .93)),(xx,yy,zz+(.93 if i%2 else .12)),.040,light,'Footbridge')
        K.curve('Bridge_graspable_handrail',path,.037,steel,'Footbridge')
    for yy in [near+.48,far-.48]:K.box('Concrete_abutment',(x,yy,-.28),(w+.68,.85,2.42),'concrete','Footbridge',.007)
    return near,far,deck(.5)


def _reflected_bridge(bx,near,far,hero):
    """Broken silhouettes follow the reflection positions of the beam and its posts."""
    rng=random.Random(377);verts=[];faces=[];slots=[];cx,cy,cz=hero
    def mark(x,y,z,weight):
        t=(cz-WATER_Z)/(cz+z-2*WATER_Z);xx=cx+(x-cx)*t;yy=cy+(y-cy)*t
        if not _river_side(xx)+.32<yy<_river_side(xx,True)-.25:return
        xx+=rng.uniform(-.11,.11);yy+=rng.uniform(-.027,.027);w=rng.uniform(.10,.43)*weight;d=rng.uniform(.012,.048)
        k=len(verts);zz=WATER_Z+.011
        verts.extend([(xx-w,yy,zz),(xx-w*.32,yy+d*.7,zz),(xx+w*.73,yy+d,zz),(xx+w,yy+.10*d,zz),(xx+w*.23,yy-d*.68,zz)])
        faces.append(tuple(range(k,k+5)));slots.append(rng.randrange(3))
    for k in range(300):
        t=rng.random();yy=near+(far-near)*t;zz=CREST+.023+.45*math.sin(PI*t)
        mark(bx-1.34,yy,zz-.14 if k%3 else zz+1.10,1.)
    for j in range(13):
        t=j/12; yy=near+(far-near)*t;zz=CREST+.023+.45*math.sin(PI*t)
        for i in range(19):mark(bx-1.34,yy,zz-.12+i*.065,.80)
    for i in range(160):
        x=rng.uniform(-25,38);mark(x,22+rng.uniform(-1,1),rng.choice([4.6,5.4,6.0])+rng.uniform(-.12,.12),.72)
    _batch('Broken_bridge_and_eaves_reflection',verts,faces,slots,[_glow('River_reflected_steel','6E8798',.70),_glow('River_reflected_facade','8C9EAC',.76),_glow('River_reflected_steel_soft','8098A6',.77)],'River')


def _far_house(name,x,y,z,w,d,h,style):
    palette=['A0ABAA','B2B3A2','A5B1B1','B6AB9E'];wall=_material('Waterfront_house_'+str(style%4),palette[style%4])
    roof=_material('Waterfront_metal_roof','6D7C82',.85); glazing=_material('Waterfront_window','627A87',.65,glow=.19)
    K.box(name+'_plaster_front',(x,y,z+h/2),(w,d,h),wall,'Backdrop',.007)
    if style%3==0:
        K.box(name+'_roof_parapet',(x,y,z+h+.07),(w+.20,d+.18,.15),roof,'Backdrop',.006)
    else:
        dx=w/2+.19;dy=d/2+.22;rise=min(.24*d,1.1)
        v=[(x-dx,y-dy,z+h),(x+dx,y-dy,z+h),(x+dx,y,z+h+rise),(x-dx,y,z+h+rise),(x+dx,y+dy,z+h),(x-dx,y+dy,z+h)]
        K.mesh(name+'_folded_roof',v,[(0,1,2,3),(3,2,4,5),(0,3,5),(1,4,2)],roof,'Backdrop')
    floors=2 if h>4.2 else 1;cols=max(2,int(w/1.7)); fy=y-d/2-.014
    for row in range(floors):
        for i in range(cols):
            xx=x+(i-(cols-1)/2)*w/(cols+.40); zz=z+1.13+row*2.50
            mat=_glow('Waterfront_evening_window','E6C697',.92) if (i+style*2+row)%8==0 else glazing
            K.box(name+'_sash',(xx,fy,zz),(.94,.03,1.10),mat,'Backdrop',.002)
            K.box(name+'_window_meeting_rail',(xx,fy-.021,zz),(.024,.012,1.11),roof,'Backdrop',0)
            K.box(name+'_window_sill',(xx,fy-.062,zz-.56),(1.04,.148,.047),wall,'Backdrop',.003)
            if style%3!=2:K.box(name+'_transom',(xx,fy-.018,zz+.30),(.94,.016,.025),roof,'Backdrop',0)
    xx=x+w*.35;K.rod(name+'_rainwater_pipe',(xx,fy-.08,z+.08),(xx,fy-.08,z+h-.14),.046,roof,'Backdrop')
    K.rod(name+'_eaves_gutter',(x-w*.51,fy-.13,z+h-.07),(x+w*.51,fy-.13,z+h-.07),.058,roof,'Backdrop')
    if style%2==0:
        xx=x-w*.27;K.box(name+'_ac_unit',(xx,fy-.14,z+2.04),(.68,.25,.40),wall,'Backdrop',.009)
        for i in range(4):K.box(name+'_vent',(xx,fy-.273,z+1.918+i*.065),(.50,.007,.014),roof,'Backdrop',0)
    if style%3==1:
        yy=fy-.31;zz=z+2.7;K.box(name+'_balcony_slab',(x,yy,zz),(w*.63,.71,.11),wall,'Backdrop',.004)
        K.rod(name+'_balcony_rail',(x-w*.30,yy-.34,zz+.83),(x+w*.30,yy-.34,zz+.83),.025,roof,'Backdrop')
        for i in range(6):
            xx=x-w*.30+w*.60*i/5;K.rod(name+'_baluster',(xx,yy-.34,zz),(xx,yy-.34,zz+.83),.012,roof,'Backdrop')


def build_river():
    sc=K.begin('river','河岸步道',80,36,8.0,True)
    xs=[-145+i for i in range(291)];_river_landscape(xs);bx=6.8
    _river_rail(-64,bx-1.62);_river_rail(bx+1.62,64);bridge_start,bridge_end,bz=_river_bridge(bx)
    hero=(-13.1,_river_side(-13.1)-4.69,CREST+1.58);_reflected_bridge(bx,bridge_start,bridge_end,hero)
    rng=random.Random(54)
    for j,x in enumerate([-28,-15.7,-2.5,14.1,27.5]):
        y=_river_side(x)-7.45
        obs=K.bench('Riverside_seat_'+str(j+1),x,y,PI+.02);K.transform(obs,(0,0,CREST),0)
    for j,x in enumerate([-35,-22,-8.4,3.8,17.3,31,44]):
        _lamp('River_walk_lamp_'+str(j),x,_river_side(x)-7.18,CREST,3.12,True)
    for i,x in enumerate([-34,-25,-18,-8,1,13,22,29,37,48]):
        _tree('Far_bank_willow_%02d'%i,x,_river_side(x,True)+7.82,CREST,4.7+rng.random()*1.8,307+i)
    for i,x in enumerate([-34,-17.8,2.1,24.2,36]):
        _tree('Promenade_tree_'+str(i),x,_river_side(x)-8.45,CREST,5.3+rng.random()*.7,620+i)
    for i,x in enumerate(range(-54,58,7)):
        xx=x+rng.uniform(-.5,.5);_far_house('Riverside_home_'+str(i),xx,24+rng.uniform(-.6,2),CREST,5.5+rng.random(),4.0+rng.random(),3.1 if i%4==2 else 5.35,i)
    for i,x in enumerate([59,65,71,79,87,98,-60,-70,-81]):
        far=i%3!=1;sign=1 if far else -1;y=_river_side(x,far)+sign*(6.9+rng.uniform(1,4))
        _tree('Trees_at_the_bend_'+str(i),x,y,CREST,4.0+rng.random()*2.5,1308+i,'Backdrop')
        if i%3!=2:_far_house('Neighbourhood_at_the_bend_'+str(i),x+2.3,_river_side(x,True)+14,CREST,4.8,4.2,3.9,i+2)
    for side in [-1,1]:
        edge=[]
        for i in range(100):
            ang=i*TAU/99; rr=141+4.2*math.sin(ang*7)
            x=rr*math.cos(ang);y=rr*math.sin(ang)
            height=2.3+1.2*math.sin(ang*7+.5)+1.0*math.sin(ang*15)+.31*math.sin(ang*29)
            edge.append((x*side,y*side,height+.6*(side==1)))
        _band('Distant_wooded_skyline',[(x,y,-2.2) for x,y,_ in edge],edge,_glow('River_far_hills_'+str(side),'B7ACA5' if side==1 else 'BDB3B1',.89),'Backdrop')
    reeds=[]
    for i in range(250):
        x=rng.uniform(-42,44);far=i%3!=0;v=_river_side(x,far);sgn=1 if far else -1;off=rng.uniform(.07,.65)
        reeds.append((x,v+sgn*off,WATER_Z+.01+off*.50))
    _grass('Waterside_sedges',reeds,308)
    for i,x in enumerate([-38,-22,2,23,46]):
        z=CREST+6.9+(i%2)*.5; yy=24.0
        K.rod('Telephone_pole',(x,yy,CREST),(x,yy,z),.085,'walnut','Backdrop')
        K.rod('Telephone_crossarm',(x,yy-.75,z-.25),(x,yy+.75,z-.25),.047,'walnut','Backdrop')
        if i:
            last=[-38,-22,2,23,46][i-1]; prev=CREST+6.9+((i-1)%2)*.5
            for off in [-.51,.51]:
                K.curve('Sagging_service_line',[(last+(x-last)*j/16,yy+off,prev+(z-prev)*j/16-.27*math.sin(PI*j/16)) for j in range(17)],.012,'ink','Backdrop')
    _sky('River_twilight','EDC5AC','FFD2AD','7D94C2')
    _cloud('Evening_cloud_strip',47,75,7,35,2,_glow('River_clouds','E4C9C2',.90),-.4)
    _cloud('High_evening_wisp',73,60,16,29,1.05,_glow('River_clouds','E4C9C2',.90),-.65)
    K.empty('river_promenade_entry',(-38,_river_side(-38)-5.7,CREST+.02));K.empty('bridge_midspan',(bx,0,bz))
    K.camera('Wide_embankments',(-23.6,-15.2,CREST+1.69),(9.0,3.7,1.15),29)
    K.camera('From_the_bridge',(bx+.28,-2.2,bz+1.62),(32.0,1.7,.45),41)
    sc=K.finish(hero,(4.35,.66,.49),34,light=False,sky=False)
    _world_sky(sc,'#B8BDD2',.30);_sun(sc,'Low_riverside_sun',(-.40,.76,-.42),1.53,(1,.73,.54),.045)
    K.area('Reflected_evening_sky',(0,-10,16),(0,1,0),5400,32,(.59,.70,.96),'Lighting')
    sc['water_width_m_at_station_zero']=round(_river_side(0,True)-_river_side(0),2);sc['bank_height_above_water_m']=CREST-WATER_Z
    sc['near_and_far_promenade_width_m']=2.71
    sc['area_definition']='80 × 36 m principal reach. The river and banks continue around the downstream bend as sightline context.'
    return sc


def _film_picture(name,x,y,z,w,h,variant=0,poster=False):
    """A flat, original geometric light study, kept as editable pieces of artwork."""
    palettes=[('7B8DB3','BCD0CF','D2AF9D','8CA0B8','536E93','304967'),
              ('778F95','E2C799','CCD2B7','9FAE99','607F80','3F6069'),
              ('8B8199','D6A6A2','E1CFAB','B8A5AF','8A8195','615E77')]
    colors=palettes[variant%3]; brightness=.85 if poster else .98
    source=lambda i:_glow('Film_art_'+str(variant)+'_'+str(i),colors[i],brightness)
    K.box(name+'_ground',(x,y,z),(w,.012,h),source(0),'Artwork',0)
    disc_radius=min(w,h)*(.155 if not poster else .16);cx=x+w*.20;cz=z+h*.15
    n=72;K.mesh(name+'_disc',[(cx+disc_radius*math.cos(TAU*i/n),y-.009,cz+disc_radius*math.sin(TAU*i/n)) for i in range(n)],[tuple(range(n))],source(2),'Artwork')
    for k in range(3):
        low=[];top=[];yy=y-.015-.004*k
        for j in range(81):
            t=j/80; xx=x+(t-.5)*w
            line=.06-.135*k+.07*math.sin(TAU*(t*.92+.09*k)+variant*.7)+.035*math.sin(TAU*(t*2.2+.16*k))
            low.append((xx,yy,z-.499*h));top.append((xx,yy,z+line*h))
        _band(name+'_rolling_band_'+str(k),low,top,source(k+3),'Artwork')
    for j in range(3):
        a=.10+j*.09;end=.40+j*.05;zz=z+h*(.26+j*.039)
        pts=[(x+w*(a-.5+(end-a)*q/17),y-.01,zz+h*.012*math.sin(PI*q/17)) for q in range(18)]
        K.curve(name+'_short_light_trail',pts,.004 if poster else .011,source(1),'Artwork')


def _upholstered_back(name,mat,shell,trim):
    outline=[]
    corners=[(.156,.535,0),(-.156,.535,PI/2),(-.166,.088,PI),(.166,.088,1.5*PI)]
    for cx,cz,a in corners:
        for j in range(7):
            aa=a+PI/2*j/6;outline.append((cx+.079*math.cos(aa),cz+.079*math.sin(aa)))
    verts=[];faces=[];slots=[];n=len(outline)
    for idx,(scale,yoffset) in enumerate([(.98,-.067),(1,-.050),(1,0),(.92,.022)]):
        for x,v in outline:
            zz=.445+v;yy=-.180-.114*(v/.62)**1.30+.020*(x/.25)**2
            verts.append((x*scale,yy+yoffset,zz))
        if idx:
            lo=(idx-1)*n
            for i in range(n):
                j=(i+1)%n;faces.append((lo+i,lo+j,lo+n+j,lo+n+i));slots.append(0 if idx==1 else 1)
    faces.append(tuple(reversed(range(n))));slots.append(0)
    faces.append(tuple(range((len(verts)-n),len(verts))));slots.append(1)
    ob=_batch(name,verts,faces,slots,[shell,mat],'Seats')
    seam=[(xx*(-.95),-.180-.114*(vv/.62)**1.30+.020*(xx/.25)**2-.068,.445+vv) for xx,vv in outline]
    K.curve('Seat_back_shell_binding',seam,.0022,trim,'Seats',True)
    return ob


def _seat_models(rows):
    velvet=_material('Cinema_fabric_carmine','9B525C',.93);shell=_material('Cinema_seat_shell','654550',.77)
    dark=_material('Cinema_seat_pedestal','343946',.70,.21);trim=_material('Cinema_fabric_edge','78444B',.89)
    start=len(K.C.created)
    _upholstered_back('Seat_curved_back',velvet,shell,trim)
    K.box('Seat_folding_cushion',(0,.011,.438),(.466,.438,.100),velvet,'Seats',.035,rot=(.035,0,0))
    K.box('Seat_pan',(0,-.014,.386),(.437,.402,.051),shell,'Seats',.016)
    K.box('Seat_pedestal',(0,-.04,.197),(.152,.155,.34),dark,'Seats',.008)
    K.box('Seat_floor_plate',(0,-.04,.021),(.27,.26,.032),dark,'Seats',.007)
    K.rod('Shared_arm_support',(.286,-.114,.22),(.286,-.098,.594),.021,dark,'Seats')
    K.box('Shared_armrest',(.286,.001,.621),(.056,.323,.050),shell,'Seats',.014)
    models=K.C.created[start:]; initial=[o.location.copy() for o in models]
    seatxs=[-.60-(i+.5)*.585 for i in range(4)]+[.60+(i+.5)*.585 for i in range(4)]
    first=True
    for row,(yy,z) in enumerate(rows,1):
        for col,xx in enumerate(seatxs,1):
            for m,origin in zip(models,initial):
                if first: ob=m
                else: ob=K.C.register(m.copy(),m.get('component_name',m.name.split('__')[-1]),None,'Seats')
                label=m.get('component_name',m.name.split('__')[-1]);ob['component_name']=label
                ob.name='cinema__Row_%02d_Seat_%02d_%s'%(row,col,label)
                ob.location=origin+Vector((xx,yy,z));ob['row_number']=row;ob['seat_number']=col
            first=False
        for bx in [min(seatxs),min(seatxs[4:])]:
            px=bx-.286;K.rod('Outside_arm_support',(px,yy-.114,z+.22),(px,yy-.098,z+.594),.021,dark,'Seats')
            K.box('Outside_padded_armrest',(px,yy+.001,z+.621),(.056,.323,.05),shell,'Seats',.014)


def _lobby(xhalf,y0,y1):
    wall=_material('Cinema_lobby_paint','A9A399');brass=_material('Cinema_brass_trim','B2986B',.54,.33)
    floor=_material('Cinema_foyer_terrazzo','898C88'); green=_material('Cinema_counter_enamel','517173',.72)
    K.box('Foyer_terrazzo',(0,(y0+y1)/2,-.095),(2*xhalf,y1-y0,.19),floor,'Foyer',0)
    for x in [-3,0,3]:K.box('Terrazzo_control_joint',(x,(y0+y1)/2,.002),(.009,y1-y0,.003),brass,'Foyer',0)
    # Lobby and auditorium are separated by full-height acoustic walls and double doors.
    for a,b in [(-6,-4.63),(-3.18,3.76),(5.10,6)]:
        K.box('Auditorium_partition',((a+b)/2,y1,2.55),(b-a,.17,5.1),wall,'Architecture',.001)
    for xa,xb in [(-4.63,-3.18),(3.76,5.10)]:
        center=(xa+xb)/2;w=xb-xa
        K.box('Acoustic_door_lintel',(center,y1,3.65),(w,.17,2.90),wall,'Architecture',.001)
        for sign in [-1,1]:
            xx=center+sign*w/4;K.box('Screen_room_door',(xx,y1,1.085),(w/2-.020,.074,2.15),'paint_blue','Foyer',.003)
            K.box('Door_push_plate',(xx-sign*.20,y1-.045,1.0),(.055,.012,.24),brass,'Foyer',.004)
            K.box('Door_closer',(xx+sign*.17,y1+.044,2.045),(.18,.035,.035),'steel','Auditorium',.003)
        K.add_sign('Door_label','SCREEN  01',(center,y1-.096,2.39),1.14,.21,.091)
    for side in [-1,1]:
        xx=side*.57;K.box('Street_entry_glass',(xx,-9.032,1.10),(1.09,.01,2.13),'glass','Foyer',0)
        for dx in [-.548,.548]:K.box('Street_entry_stile',(xx+dx,-9.033,1.10),(.035,.06,2.18),'paint_blue','Foyer',.002)
        for zz in [.035,2.18]:K.box('Street_entry_rail',(xx,-9.033,zz),(1.13,.06,.045),'paint_blue','Foyer',.001)
        K.rod('Street_entry_pull',(xx-side*.43,-8.991,.88),(xx-side*.43,-8.991,1.27),.014,'silver','Foyer')
    # Staff occupy the clear strip between the counter and the acoustic partition.
    K.box('Ticket_counter_toe',(1.20,-5.78,.082),(2.78,.62,.164),'ink','Foyer',.007)
    K.box('Ticket_counter',(1.20,-5.78,.56),(2.92,.66,.91),green,'Foyer',.006)
    K.box('Ticket_countertop',(1.20,-5.78,1.04),(3.00,.75,.044),'oak','Foyer',.005)
    for i in range(18):K.box('Ticket_counter_reeded_face',(-.15+i*.155,-6.120,.56),(.033,.015,.81),green,'Foyer',.003)
    K.add_sign('Tickets_raised_lettering','TICKETS',(1.16,-6.14,.64),.92,.24,.102)
    K.box('Accessible_ticket_ledge',(-.73,-5.78,.81),(.85,.69,.05),'oak','Foyer',.005)
    K.box('Accessible_ticket_support',(-1.10,-5.78,.39),(.066,.60,.76),green,'Foyer',.003)
    K.box('Ticket_terminal_foot',(.68,-5.76,1.074),(.19,.15,.022),'ink','Foyer',.004)
    K.rod('Ticket_terminal_post',(.68,-5.77,1.08),(.68,-5.77,1.22),.022,'steel','Foyer')
    K.box('Ticket_terminal',(.68,-5.75,1.285),(.335,.033,.211),'ink','Foyer',.006,rot=(-.13,0,0))
    K.box('Ticket_reader',(1.57,-5.99,1.094),(.12,.16,.05),'paint_blue','Foyer',.012)
    K.box('Scanner_glass',(1.57,-6.003,1.124),(.077,.064,.008),_glow('Ticket_scanner','81A6AE',.56),'Foyer',.004)
    for j,x in enumerate([-.44,.62,1.68]):
        K.box('Poster_case',(x,y1-.103,1.88),(.73,.035,1.02),brass,'Foyer',.004)
        _film_picture('Original_lobby_print_'+str(j),x,y1-.127,1.88,.66,.94,j,True)
    for xx in [-.23,2.34]:
        _lathe('Queue_post',xx,-7.16,[(.146,0),(.152,.025),(.130,.044),(.03,.074),(.025,.83),(.057,.84),(.057,.89)],'steel','Foyer',32)
    K.box('Retractable_queue_belt',(1.05,-7.16,.856),(2.51,.011,.055),'navy','Foyer',.002)
    for xx in [-3.6,-.4,2.8]:
        for yy in [y0+.90,y1-.89]:
            K.cyl('Foyer_recessed_downlight',(xx,yy,3.16),.132,.033,_glow('Foyer_warm_lamp','F5D9A6',.96),'Foyer',36)
    K.box('Foyer_suspended_ceiling',(0,(y0+y1)/2,3.23),(12,y1-y0,.12),wall,'Architecture',0)
    K.area('Foyer_soft_downlight',(0,-6.8,2.98),(0,-6.35,.20),340,5,(1,.81,.59),'Lighting',2.5)
    K.area('Foyer_street_fill',(0,-8.82,1.58),(1.2,-5.6,1.10),145,2.3,(.62,.77,1),'Lighting',1.9)


def build_cinema():
    sc=K.begin('cinema','小镇电影院',12,18,5.1,False)
    carpet=_material('Cinema_fabric_carpet','404353',.96); wall=_material('Cinema_acoustic_wall','383C50',.95)
    ribs=_material('Cinema_wood_ribs','655C64',.86); trim=_material('Cinema_wall_trim','7D7472',.69)
    edge_glow=_glow('Cinema_aisle_light','E9BA75',.85); frame=_material('Cinema_screen_matte','191F2B',.94)
    for side in ['north','west','east']:K.wall(side,12,18,5.1,(),wall)
    K.wall('south',12,18,5.1,[(-4.95,-1.64,.78,2.5,'window'),(-1.15,1.15,0,2.2,'open'),(1.65,4.9,.78,2.5,'window')],'concrete')
    for xx in [-6.06,6.06]:K.box('Recessed_hall_perimeter',(xx,2.4,-.43),(.12,13.2,.86),wall,'Architecture',0)
    K.box('North_lower_wall',(0,9.06,-.43),(12.24,.12,.86),wall,'Architecture',0)
    K.box('Screen_room_ceiling',(0,2.40,5.17),(12.24,13.20,.14),wall,'Architecture',0)
    K.box('Auditorium_ground',(0,2.39,-.88),(12,13.22,.30),carpet,'Auditorium',0)
    rows=[(3.48-i*1.34,-.60+i*.15) for i in range(5)]
    for row,(yy,z) in enumerate(rows):
        K.box('Tier_'+str(row+1),(0,yy,(-.745+z)/2),(11.98,1.34,z+.745),carpet,'Auditorium',.001)
        for xx in [-4.05,0,4.05]:
            K.box('Aisle_step_tread',(xx,yy+.651,z+.003),(1.04,.036,.008),trim,'Auditorium',.001)
            K.box('Recessed_aisle_guide',(xx+.41,yy+.674,z-.056),(.128,.008,.024),edge_glow,'Auditorium',.002)
    rear_y=rows[-1][0]-.67;K.box('Rear_landing',(0,(-4.20+rear_y)/2,-.3715),(12,rear_y+4.20,.743),carpet,'Auditorium',0)
    _seat_models(rows)
    _lobby(6,-9,-4.20)
    K.box('Screen_wall_acoustic_surround',(0,8.88,1.84),(9.0,.10,3.94),frame,'Auditorium',.004)
    K.box('Screen_masking',(0,8.80,1.89),(8.43,.070,3.70),'black','Auditorium',.004)
    _film_picture('Original_projection',0,8.746,1.89,8.15,3.46,0)
    K.box('Screen_stage',(0,7.53,-.54),(10.22,2.63,.38),frame,'Auditorium',.007)
    for side in [-1,1]:
        for j in range(8):
            yy=-3.36+j*1.56;xx=side*5.94
            K.box('Fabric_acoustic_panel',(xx,yy,2.18),(.070,1.39,2.63),wall,'Auditorium',.006)
            for k in range(3):K.box('Acoustic_timber_fin',(xx-side*.046,yy-.47+k*.46,2.18),(.034,.037,2.51),ribs,'Auditorium',.003)
        for j,yy in enumerate([-2.28,1.80,5.64]):
            xx=side*5.82;zz=1.65 if j<2 else 1.44
            K.box('Aisle_wall_sconce',(xx,yy,zz),(.10,.26,.40),ribs,'Auditorium',.007)
            K.box('Sconce_amber_slot',(xx-side*.06,yy,zz),(.011,.151,.21),_glow('Cinema_sconce_lamp','E8BA81',.94),'Auditorium',.002)
            K.area('Sconce_light',(xx-side*.10,yy,zz),(xx-side*2.5,yy,zz-.48),23,.50,(1,.61,.37),'Lighting')
    for xx in [-3.8,0,3.8]:K.box('Ceiling_acoustic_raft',(xx,2.06,4.91),(3.27,10.8,.080),wall,'Auditorium',.008)
    K.box('Projector_housing',(0,-3.65,3.68),(.67,.43,.27),frame,'Auditorium',.018)
    K.cyl('Projector_optics',(0,-3.40,3.70),.066,.115,'glass','Auditorium',36,(PI/2,0,0))
    K.rod('Projector_mount',(0,-3.65,3.82),(0,-3.65,5.05),.032,'steel','Auditorium')
    K.empty('foyer_entry',(0,-8.4,0));K.empty('ticket_counter_queue',(.95,-6.74,0));K.empty('auditorium_front_access',(-4.08,4.50,-.72))
    K.camera('Wide_auditorium',(-4.40,-3.20,1.57),(.10,6.71,1.42),27)
    K.camera('Foyer_ticket_counter',(-3.66,-8.20,1.56),(.75,-5.40,1.37),30)
    sc=K.finish((-3.35,-3.53,1.48),(.70,6.85,1.15),29,light=False,sky=False)
    K.C.set_world(sc,'#3F4E65',.13)
    K.area('Screen_reflected_light',(0,8.62,1.91),(0,-1.75,.60),540,7.8,(.66,.76,1),'Lighting',3.15)
    K.area('Rear_projection_room_bounce',(0,-3.70,3.88),(0,3.5,.2),248,7,(.64,.62,.86),'Lighting',3.5)
    sc['seat_count']=40;sc['rows']=5;sc['seat_pitch_m']=1.34;sc['seat_center_spacing_m']=.585;sc['center_aisle_width_m']=1.20
    sc['screen_width_height_m']=[8.15,3.46];sc['original_screen_artwork']=True
    return sc


BUILDERS={'park':build_park,'river':build_river,'cinema':build_cinema}


def build_all():
    return [builder() for builder in BUILDERS.values()]
