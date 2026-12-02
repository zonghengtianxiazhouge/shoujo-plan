"""Build the Mio FK rig from its original Tripo FBX with Blender 4.3+.

blender -b -t 4 -P build_mio_rig.py -- --source MODEL.fbx --output mio_basic_rig.blend --glb mio_basic_rig.glb
The FBX's original .fbm texture directory must be beside it.
Optional --qa-dir DIRECTORY writes raw coordinates for independent deformation checks.
"""
import argparse
import json
import math
from pathlib import Path
import sys

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from scipy import sparse
from scipy.sparse.csgraph import connected_components, dijkstra

LOCAL = Path(__file__).resolve().parent
parser = argparse.ArgumentParser()
parser.add_argument('--source', type=Path)
parser.add_argument('--output', type=Path, default=LOCAL/'mio_basic_rig.blend')
parser.add_argument('--report', type=Path)
parser.add_argument('--glb', type=Path, help='Optional self-contained glTF 2.0 binary export.')
parser.add_argument('--qa-dir', type=Path)
args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
source = args.source or next((LOCAL.parent/'source').glob('*.fbx'))
report_path = args.report or args.output.with_name('rig_profile.json')
args.output.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=str(source.resolve()))
mesh, = [ob for ob in bpy.context.scene.objects if ob.type == 'MESH']
if any(ob.type == 'ARMATURE' for ob in bpy.context.scene.objects):
    raise ValueError('The input already has an armature; this builder expects the supplied static FBX.')
me = mesh.data
n = len(me.vertices)
if n != 26514:
    raise ValueError('Unexpected source topology. Anatomical landmarks and regions are scoped to this Mio FBX.')
me.calc_loop_triangles()
tris = np.array([tri.vertices[:] for tri in me.loop_triangles], dtype=np.int32)
source_positions = np.array([tuple(mesh.matrix_world @ vertex.co) for vertex in me.vertices])
scale = 1.51 / np.ptp(source_positions[:, 2])
target_matrix = Matrix(((0, scale, 0, 0), (-scale, 0, 0, 0), (0, 0, scale, -source_positions[:, 2].min()*scale), (0, 0, 0, 1)))
me.transform(target_matrix @ mesh.matrix_world)
mesh.matrix_world = Matrix.Identity(4)
me.update()
mesh.name = 'Mio_Mesh'
me.name = 'Mio_OriginalGeometry'
v = np.array([vertex.co[:] for vertex in me.vertices], dtype=np.float64)
x,y,z = v.T
cx = 0.00335
edges = np.array([e.vertices[:] for e in me.edges], dtype=np.int32)
edge_length = np.linalg.norm(v[edges[:, 0]] - v[edges[:, 1]], axis=1)
g = sparse.coo_matrix((edge_length, (edges[:, 0], edges[:, 1])), shape=(n,n)).tocsr()
g = g + g.T
_, labels = connected_components(g, directed=False)
parts = sorted((np.where(labels == label)[0] for label in np.unique(labels)), key=len, reverse=True)
if [len(part) for part in parts[:7]] != [8350,7663,2080,1758,1071,1046,678]:
    raise ValueError('Unexpected mesh islands. Recheck the source version before binding.')
def regions(ids):
    _, groups = connected_components(g[ids][:,ids],directed=False)
    return sorted((ids[groups==i] for i in np.unique(groups)), key=len, reverse=True)

def smooth(lo,hi,vals):
    t=np.clip((vals-lo)/(hi-lo),0,1)
    return t*t*(3.-2.*t)

sides = {'L':1, 'R':-1}
bones = {}
def add(name,head,tail,parent=None,family='Body',deform=True):
    bones[name] = dict(head=np.asarray(head,dtype=float),tail=np.asarray(tail,dtype=float),parent=parent,family=family,deform=deform)
def at(a,b,c):
    return (cx+a,b,c)
add('root',(0,0,0),(0,0,.12),family='Root',deform=False)
add('hips',at(0,-.012,.72),at(0,-.010,.844),'root')
add('spine',bones['hips']['tail'],at(0,-.012,1.005),'hips')
add('chest',bones['spine']['tail'],at(0,-.009,1.157),'spine')
add('neck',bones['chest']['tail'],at(0,-.014,1.224),'chest')
add('head',bones['neck']['tail'],at(0,-.020,1.488),'neck')
for side,s in sides.items():
    suf='.'+side
    shoulder=at(s*.108,-.010,1.143)
    elbow=at(s*.219,-.001,.943)
    wrist=at(s*.339,.005,.764)
    add('clavicle'+suf,at(s*.018,-.010,1.145),shoulder,'chest')
    add('upper_arm'+suf,shoulder,elbow,'clavicle'+suf)
    add('forearm'+suf,elbow,wrist,'upper_arm'+suf)
    add('hand'+suf,wrist,at(s*.374,.014,.710),'forearm'+suf)
    hip=at(s*.073,-.009,.742)
    knee=at(s*.055,-.012,.454)
    ankle=at(s*.055,.014,.084)
    ball=at(s*.055,-.094,.031)
    add('thigh'+suf,hip,knee,'hips')
    add('shin'+suf,knee,ankle,'thigh'+suf)
    add('foot'+suf,ankle,ball,'shin'+suf)
    add('toe'+suf,ball,at(s*.055,-.145,.025),'foot'+suf)
for part,fhead,midpoint,tip in [('back',at(0,.084,1.260),at(0,.125,1.041),at(0,.145,.798)),
    ('front.L',at(.078,-.071,1.260),at(.078,-.108,1.067),at(.076,-.124,.922)),
    ('front.R',at(-.078,-.071,1.260),at(-.078,-.108,1.067),at(-.076,-.124,.922))]:
    add('hair.'+part+'.upper',fhead,midpoint,'chest','Hair')
    add('hair.'+part+'.lower',midpoint,tip,'hair.'+part+'.upper','Hair')
for side,s in sides.items():
    for panel,d in [('front',-1),('back',1)]:
        add('skirt.'+panel+'.'+side,at(s*.070,-.010+d*.063,.762),at(s*.105,-.010+d*.095,.607),'thigh.'+side,'Skirt')

rigdata=bpy.data.armatures.new('Mio_Humanoid')
rig=bpy.data.objects.new('Mio_Rig',rigdata)
bpy.context.collection.objects.link(rig)
bpy.context.view_layer.objects.active=rig
rig.select_set(True)
mesh.select_set(False)
rig.show_in_front=True
rigdata.display_type='STICK'
for family in ('Root','Body','Hair','Skirt'):
    rigdata.collections.new(family)
bpy.ops.object.mode_set(mode='EDIT')
for name,spec in bones.items():
    b=rigdata.edit_bones.new(name); b.head=spec['head']; b.tail=spec['tail']; b.use_deform=spec['deform']
    if spec['parent']:
        b.parent=rigdata.edit_bones[spec['parent']]
        b.use_connect=bool(np.linalg.norm(bones[spec['parent']]['tail']-spec['head'])<1e-5)
    b.align_roll(Vector((0,-1,0)) if abs((b.tail-b.head).normalized().y)<.88 else Vector((0,0,1)))
    for collection in list(b.collections):collection.unassign(b)
    rigdata.collections[spec['family']].assign(b)
bpy.ops.object.mode_set(mode='OBJECT')
for b in rigdata.bones:
    fam=bones[b.name]['family']
    b.color.palette={'Root':'THEME04','Body':'DEFAULT','Hair':'THEME09','Skirt':'THEME03'}[fam]

names=[name for name,spec in bones.items() if spec['deform']]
wi={name:i for i,name in enumerate(names)}
W=np.zeros((n,len(names)), dtype=float)
def setweight(ids,name,values):
    W[ids,wi[name]] += values

def torso(ids,amount=1):
    spine=smooth(.796,.891,z[ids]); chest=smooth(.951,1.052,z[ids])
    setweight(ids,'hips',amount*(1-spine))
    setweight(ids,'spine',amount*spine*(1-chest))
    setweight(ids,'chest',amount*spine*chest)

def along(ids,name):
    b=bones[name]
    direction=b['tail']-b['head']
    return (v[ids]-b['head']) @ (direction / np.linalg.norm(direction))

# The cardigan and the sleeves share topology. Pick separated low cross-sections and
# blend their surface distances into shoulder anatomy across the armpit.
ids=parts[0]
low=regions(ids[z[ids]<.99])
central=[cc for cc in low if abs(x[cc].mean()-cx)<.03 and len(cc)>100]
armseed=[cc for cc in low if abs(x[cc].mean()-cx)>.18 and len(cc)>100]
dt=dijkstra(g,indices=np.concatenate(central),directed=False,min_only=True)[ids]
da=dijkstra(g,indices=np.concatenate(armseed),directed=False,min_only=True)[ids]
surface=smooth(-.074,.074,dt-da)
higher=smooth(1.005,1.095,z[ids])
offset=np.abs(x[ids]-cx)+.12*(z[ids]-1.10)
spatial=smooth(.066,.162,offset)
arm=(1-higher)*surface+higher*spatial
torso(ids,1-arm)
for side,s in sides.items():
    suf='.'+side
    pos=(x[ids]-cx)*s>0
    vv=ids[pos]; strength=arm[pos]
    upper=smooth(-.037,.070,along(vv,'upper_arm'+suf))
    elbow=smooth(-.048,.048,along(vv,'forearm'+suf))
    setweight(vv,'clavicle'+suf,strength*(1-upper))
    setweight(vv,'upper_arm'+suf,strength*upper*(1-elbow))
    setweight(vv,'forearm'+suf,strength*upper*elbow)

# Below the jaw the original mesh has separate branches for the rear curtain, two
# front locks and the shirt/skin. Recover their labels before applying hair weights.
ids=parts[1]
cut=1.269
lower=regions(ids[z[ids]<cut])
core=next(cc for cc in lower if .85<z[cc].min()<.91 and abs(x[cc].mean()-cx)<.045)
upper=ids[z[ids]>=cut]
setweight(upper,'head',1)
neck=smooth(1.154,1.191,z[core])
jaw_boost=.020*smooth(.040,.095,-y[core])
head=smooth(1.201,1.243,z[core]+jaw_boost)
torso(core,(1-neck)*(1-head))
setweight(core,'neck',neck*(1-head))
setweight(core,'head',head)
back_ids=[];front_ids=[]
for cc in lower:
    if cc is core:continue
    is_back=y[cc].mean()>.003 or z[cc].min()<.85
    part='back' if is_back else ('front.L' if x[cc].mean()>cx else 'front.R')
    (back_ids if is_back else front_ids).append(cc)
    follow=.035+.965*smooth(1.003,cut,z[cc])
    split=1.041 if is_back else 1.067
    tip=1-smooth(split-.039,split+.039,z[cc])
    setweight(cc,'head',follow)
    setweight(cc,'hair.'+part+'.upper',(1-follow)*(1-tip))
    setweight(cc,'hair.'+part+'.lower',(1-follow)*tip)
back_ids=np.concatenate(back_ids);front_ids=np.concatenate(front_ids)

# Both legs share a single shell above the crotch. Blend across the center only
# inside the pelvis. The individual leg shafts have no cross-leg influences.
ids=parts[2]
pelvis=smooth(.675,.771,z[ids])
setweight(ids,'hips',pelvis)
band=.001+.048*smooth(.680,.750,z[ids])
left=smooth(-band,band,x[ids]-cx)
for side,s in sides.items():
    suf='.'+side
    side_weight=left if s>0 else 1-left
    thigh=smooth(.402,.502,z[ids])
    foot=1-smooth(.053,.113,z[ids])
    load=side_weight*(1-pelvis)
    setweight(ids,'thigh'+suf,load*thigh)
    setweight(ids,'shin'+suf,load*(1-thigh)*(1-foot))
    setweight(ids,'foot'+suf,load*(1-thigh)*foot)

# The waist anchors to the pelvis. Four FK panels inherit the corresponding
# thigh. The center of the hem interpolates between both thighs; animators can
# translate or rotate each panel relative to that follow.
ids=parts[3]
free=.80*(1-smooth(.680,.800,z[ids]))
left=smooth(-.055,.055,x[ids]-cx)
front=smooth(-.078,.078,-y[ids]-.009)
setweight(ids,'hips',1-free)
for side,s in sides.items():
    fraction=left if s>0 else 1-left
    setweight(ids,'skirt.front.'+side,free*fraction*front)
    setweight(ids,'skirt.back.'+side,free*fraction*(1-front))

# Bare wrists carry a short overlap under the cuffs. Fashion details follow the
# same torso bands as the underlying cardigan so buttons stay with their fabric.
for ci in (4,5):
    ids=parts[ci]; side='L' if x[ids].mean()>cx else 'R'
    u=along(ids,'hand.'+side)
    hand=smooth(-.018,.023,u)
    setweight(ids,'forearm.'+side,1-hand)
    setweight(ids,'hand.'+side,hand)
for ci in (7,8):
    ids=parts[ci];side='L' if x[ids].mean()>cx else 'R'
    toe=smooth(.071,.121,-y[ids])
    setweight(ids,'foot.'+side,1-toe)
    setweight(ids,'toe.'+side,toe)
for ci in [6,*range(9,len(parts))]:
    ids=parts[ci]
    if z[ids].mean()>1.20:setweight(ids,'head',1)
    else:torso(ids)

if np.min(W.sum(1))<.999999 or np.max(W.sum(1))>1.000001:
    raise ValueError('Unbalanced authoring weights: '+str((W.sum(1).min(),W.sum(1).max())))
W= np.maximum(W,0)
order=np.argsort(-W,axis=1,kind='stable')
W[np.repeat(np.arange(n),W.shape[1]-4),order[:,4:].ravel()]=0
W[W<1.e-5]=0
W/=W.sum(1,keepdims=True)
for i,name in enumerate(names):
    group=mesh.vertex_groups.new(name=name)
    nonzero=np.flatnonzero(W[:,i]>0)
    for index in nonzero:group.add([int(index)],float(W[index,i]),'REPLACE')
mesh.parent=rig
modifier=mesh.modifiers.new('Mio FK skin','ARMATURE')
modifier.object=rig
# Linear skinning matches the runtime GLB result.
modifier.use_deform_preserve_volume=False
for image in bpy.data.images:
    if image.source=='FILE' and image.size[0]>0:
        if not image.packed_file:image.pack()
        image.filepath='//'+Path(image.filepath).name
bpy.context.scene.unit_settings.system='METRIC'
bpy.context.scene.unit_settings.scale_length=1.0
rig['height_m']=1.51
rig['forward_blender']='-Y'
rig['anatomical_left_blender']='+X'
rig['source']='Tripo FBX, original topology and UV'
rig['secondary_motion']='Manual hair and skirt FK'
mesh['model_units']='metres'
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        space=area.spaces.active
        space.region_3d.view_rotation=Quaternion((1,0,0),math.radians(90))
        space.region_3d.view_distance=2.51
        space.region_3d.view_location=(0,0,.76)
        space.region_3d.view_perspective='ORTHO'
        space.shading.color_type='TEXTURE'
bpy.context.view_layer.objects.active=rig
rig.select_set(True)
mesh.select_set(False)
bpy.context.preferences.filepaths.save_version=0


# Exercise the actual Blender modifier. Bone deltas use axes expressed in the
# armature's rest coordinate frame, including when their parent has been posed.
def coords():
    bpy.context.view_layer.update()
    ev=mesh.evaluated_get(bpy.context.evaluated_depsgraph_get())
    flat=np.empty(n*3,dtype=np.float32)
    ev.data.vertices.foreach_get('co',flat)
    return flat.reshape(-1,3).astype(float)
def rotation(name,axis,degrees):
    pb=rig.pose.bones[name]
    basis=pb.bone.matrix_local.to_quaternion()
    pb.rotation_mode='QUATERNION'
    pb.rotation_quaternion=basis.inverted()@Quaternion(Vector(axis).normalized(),math.radians(degrees))@basis
def reset():
    for b in rig.pose.bones:b.matrix_basis=Matrix.Identity(4)
def measure(delta,ids):
    d=np.linalg.norm(delta[ids],axis=1)
    return dict(max_m=round(float(d.max()),7),median_m=round(float(np.median(d)),7),p95_m=round(float(np.percentile(d,95)),7))
rest=coords()
qa={'rest':rest}
tests={'rest':{'mesh_delta':measure(rest-v,np.arange(n))}}
domains=dict(hair=back_ids,front_locks=front_ids,shirt_neck_core=core,skirt=parts[3],legs=parts[2],left_hand=parts[4],right_hand=parts[5],left_shoe=parts[8],right_shoe=parts[7])
poses={'arm_elbow':[('upper_arm.L',(0,-1,0),40),('forearm.L',(-.82,0,-.58),55)],
       'knee':[('thigh.L',(1,0,0),-16),('shin.L',(1,0,0),43)],
       'head_turn':[('head',(0,0,1),20)],
       'seated_stress':[(leg+'.'+side,(1,0,0),angle) for side in sides for leg,angle in [('thigh',-78),('shin',88)]]}
for pose,rotations in poses.items():
    reset()
    for bone,axis,degrees in rotations:rotation(bone,axis,degrees)
    p=coords();qa[pose]=p
    tests[pose]={'rotations_deg':[{'bone':bone,'axis':list(axis),'degrees':degrees} for bone,axis,degrees in rotations],
                 'surface_displacements':{region:measure(p-rest,ids) for region,ids in domains.items()}}
reset()
if args.qa_dir:
    args.qa_dir.mkdir(parents=True,exist_ok=True)
    np.savez_compressed(args.qa_dir/'poses.npz',**qa)
    np.savez_compressed(args.qa_dir/'qa_regions.npz',**domains)
    np.savez_compressed(args.qa_dir/'weights.npz',names=np.array(names),weights=W,component=np.array(labels),pose_bones=np.array(list(bones)))
# A lightweight FK acceptance clip, shared by the .blend and the runtime export.
# Its first and final frames use the supplied rest shape.
channel_axes={'upper_arm.L':(0,-1,0),'forearm.L':(-.82,0,-.58),'hand.L':(0,0,1),
              'head':(0,0,1),'thigh.R':(1,0,0),'shin.R':(1,0,0),'foot.R':(1,0,0)}
# The right ankle cancels the combined thigh and shin rotation during the step,
# so the shoe stays level and clears the floor while the left foot stays planted.
key_poses=[
    (1, (0,0,0,0,0,0,0)), (15,(27,33,2,7,0,0,0)), (24,(40,52,-12,13,0,0,0)),
    (31,(40,52,11,13,0,0,0)), (38,(36,46,-7,10,0,0,0)), (49,(0,0,0,0,0,0,0)),
    (61,(0,0,0,-5,-10,26,-16)), (73,(0,0,0,0,0,0,0))]
for frame,angles in key_poses:
    for (name,axis),angle in zip(channel_axes.items(),angles):
        rotation(name,axis,angle)
        rig.pose.bones[name].keyframe_insert(data_path='rotation_quaternion',frame=frame,group=name)
action=rig.animation_data.action
action.name='Mio_BodyCheck_3s'
action.use_fake_user=True
for fc in action.fcurves:
    for key in fc.keyframe_points:
        key.interpolation='BEZIER'
        key.handle_left_type='AUTO_CLAMPED'
        key.handle_right_type='AUTO_CLAMPED'
scene=bpy.context.scene
scene.render.fps=24
scene.frame_start=1;scene.frame_end=73;scene.frame_set(1)
bpy.ops.wm.save_as_mainfile(filepath=str(args.output.resolve()))
print('CANDIDATE READY',args.output,flush=True)
report=dict(source=source.name,blender=bpy.app.version_string,unit='metre',height=1.51,forward='-Y',anatomical_left='+X',ground_z=float(v[:,2].min()),source_bounds=source_positions.min(0).tolist()+source_positions.max(0).tolist(),normalized_bounds=[v.min(0).tolist(),v.max(0).tolist()],mesh_vertices=n,mesh_polygons=len(me.polygons),render_triangles=len(tris),connected_surface_islands=len(parts),uv_layers=len(me.uv_layers),material_count=len(me.materials),images=[{'name':im.name,'size':list(im.size),'packed':bool(im.packed_file)} for im in bpy.data.images if im.source=='FILE'],bone_count=len(bones),deforming_bones=len(names),max_influences=int((W>0).sum(1).max()),unweighted_vertices=int((W.sum(1)==0).sum()),max_weight_sum_error=float(np.max(abs(W.sum(1)-1))),skin='linear blend',bones={k:dict(head=s['head'].tolist(),tail=s['tail'].tolist(),parent=s['parent'],family=s['family'],deform=s['deform'],weighted_vertices=int(np.count_nonzero(W[:,wi[k]])) if k in wi else 0) for k,s in bones.items()},qa=tests)
report['native_action']={'name':action.name,'frame_start':1,'frame_end':73,'fps':24,'seconds':3,'animated_channels':list(channel_axes)}
report['weight_method']='Anatomical regions and surface graph distances, normalized to at most four influences per vertex.'
report['source_heat_comparison']={'operator':'Blender ARMATURE_AUTO on the normalized source and 31 deform bones','weighted_vertices':24668,'unweighted_vertices':1846,'source_vertices':26514}
report['review']={
    'arm_elbow':'40 degree shoulder lift and 55 degree forearm flex. Front and rear hair have zero arm influence.',
    'head_turn':'20 degree yaw. Face, scalp, and accessories turn together. Long hair blends into manual chest-parented hair chains.',
    'knee':'16 degree forward hip lift and 43 degree knee flex. The final panel weighting cleared the conspicuous thigh intersections seen in the first rig in front and front-oblique views.',
    'seated_stress':'At 78 degree hip flexion and 88 degree knee flexion both thighs visibly pass through the skirt. A custom seated garment shape or equivalent pose-specific fitting is required.',
    'controls':'Whole hands. Separate FK hair and skirt panels. No finger chains, facial expression rig, IK, dynamic cloth, or collisions.'
}
native_checks={}
for frame in (1,24,61,73):
    scene.frame_set(frame)
    d=coords()-rest
    native_checks[str(frame)]={key:measure(d,domains[key])['max_m'] for key in ('left_hand','right_hand','left_shoe','right_shoe')}
ground_samples=[]
for quarter in range((scene.frame_end-scene.frame_start)*4+1):
    f=scene.frame_start+quarter/4
    scene.frame_set(int(f),subframe=f-int(f))
    p=coords()
    ground_samples.append((f, p[:,2].min(),p[domains['right_shoe'],2].min(),p[domains['left_shoe'],2].min(),
        np.linalg.norm(p[domains['left_shoe']]-rest[domains['left_shoe']],axis=1).max()))
ground_samples=np.asarray(ground_samples)
ground_check={
    'samples':len(ground_samples),'step_frames':.25,
    'min_all_z_m':float(ground_samples[:,1].min()),'min_right_shoe_z_m':float(ground_samples[:,2].min()),
    'min_left_shoe_z_m':float(ground_samples[:,3].min()),'max_left_shoe_displacement_m':float(ground_samples[:,4].max()),
    'right_sole_z_at_frame_61_m':float(ground_samples[ground_samples[:,0]==61,2][0]),
}
if ground_check['min_all_z_m'] < -1.e-5 or ground_check['max_left_shoe_displacement_m'] > 1.e-5:
    raise ValueError('Acceptance clip failed its foot-ground check: '+str(ground_check))
report['native_action']['ground_check']=ground_check
scene.frame_set(1)
report['native_action']['sampled_max_displacement_m']=native_checks
if args.glb:
    args.glb.parent.mkdir(parents=True,exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(args.glb.resolve()),export_format='GLB',
        export_image_format='AUTO',export_texcoords=True,export_normals=True,export_yup=True,
        export_skins=True,export_def_bones=False,export_leaf_bone=False,export_all_influences=False,
        export_animations=True,export_animation_mode='ACTIONS',export_force_sampling=True,
        export_anim_slide_to_zero=True,export_optimize_animation_keep_anim_armature=False)
    report['glb_filename']=args.glb.name
report_path.write_text(json.dumps(report,indent=2,ensure_ascii=False))
print('PROFILE READY',report_path,flush=True)
