"""Run in Blender 5.3: blender -b dist/rig/mio_life_rig.blend -P tools/mio-motion/build.py."""
import argparse
import json
import struct
from pathlib import Path
import sys

import bpy
import numpy as np
from mathutils import Quaternion

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.dont_write_bytecode = True
sys.path[:0] = [str(HERE),str(HERE.parent / 'mio-rig')]
import poses
import props
from mio_pose import correct, fingers

FPS = 24
CHANNELS = ('location','rotation_quaternion','scale')
DEFAULTS = ((0,0,0),(1,0,0,0),(1,1,1))


def reduce_keys(points, tolerance):
    """Keep the fewest samples needed to trace each local movement to tolerance."""
    kept = {0,len(points)-1}
    todo = [(0,len(points)-1)]
    while todo:
        a,b = todo.pop()
        if b-a < 2:
            continue
        line = points[a]+np.arange(1,b-a)[:,None]*(points[b]-points[a])/(b-a)
        error = np.max(np.abs(points[a+1:b]-line),axis=1)
        i = error.argmax()
        if error[i] > tolerance:
            p = a+int(i)+1
            kept.add(p)
            todo.extend(((a,p),(p,b)))
    return sorted(kept)


def capture(r,spec):
    name,label,seconds,posture,facilities = spec
    density = 2 if name in ("walk","jog") else 1
    frames = round(seconds*FPS*density)
    data = np.zeros((len(r.bones),frames+1,10),dtype=np.float32)
    reach = {}
    props = set()
    for f in range(frames+1):
        poses.pose(r,name,posture,f/frames)
        for side,s in poses.SIDES:
            fingers(r.rig,side,pose=r.hands[side])
        correct(r.rig)
        for n in r.mounts:
            mount = 'mount_'+n
            if n in r.props:
                at,q,scale = r.props[n]
                r.bone(mount,at=at,absolute=q)
            else:
                scale = .00001
            r.bones[mount].scale = (scale,)*3
        for key,miss in r.misses.items():
            if miss > .003 and (key not in reach or miss > reach[key][1]):
                reach[key] = (f, round(miss,4))
        props.update(r.props)
        for i,b in enumerate(r.bones):
            q = b.rotation_quaternion.copy()
            q.normalize()
            if (f==0 and q.w<0) or (f and q.dot(Quaternion(data[i,f-1,3:7]))<0):
                q.negate()
            data[i,f] = (*b.location,*q,*b.scale)
    if reach:
        raise ValueError(f'{name}: IK targets out of reach (frame, metres): {reach}')
    tracks = {}
    for i,b in enumerate(r.bones):
        for j,(channel,vals,rest) in enumerate(zip(CHANNELS,np.split(data[i],(3,7),axis=1),DEFAULTS)):
            if np.max(np.abs(vals-np.array(rest))) < .00001:
                continue
            tolerance = (.0002,.00055,.0005)[j]
            keys = reduce_keys(vals,tolerance * (.25 if name in ("write","draw","flip","cook_prep","make_bed") else 1.))
            tracks[b.name,channel] = np.array(keys)/density,vals[keys]
    return tracks,dict(label=label,posture=posture,loop=name not in poses.ONCE,
        seconds=seconds,stride=poses.STRIDE.get(name,0),
        bones=sorted({n for n,path in tracks if not n.startswith('mount_') or n[6:] in props}),
        props=['prop_'+n for n in sorted(props)],facilities=facilities.split())


def make_action(rig,name,tracks,info,channels):
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    action['caption'] = info['label']
    action.use_cyclic = info['loop']
    slot = action.slots.new(id_type='OBJECT', name=rig.name)
    strip = action.layers.new(name='Motion').strips.new(type='KEYFRAME')
    curves = strip.channelbag(slot,ensure=True).fcurves
    for bone,path in channels:
        if bone.startswith("stroke.") and 'prop_ink' not in info['props']:
            continue
        if bone.startswith("leaf.") and 'prop_page' not in info['props']:
            continue
        if bone.startswith("mount_") and path!='scale' and 'prop_'+bone[6:] not in info['props']:
            continue
        part = (bone,path)
        if part in tracks:
            frames,vals = tracks[part]
        else:
            # Exact reset when choosing a different action in Blender's action editor.
            frames = np.array([0,round(info['seconds']*FPS)])
            vals = np.tile(DEFAULTS[CHANNELS.index(path)],(2,1))
        for idx,v in enumerate(vals.T):
            c = curves.new('pose.bones["'+bone+'"].'+path,index=idx,group_name=bone)
            c.keyframe_points.add(len(frames))
            coords = np.column_stack([frames,v]).astype(np.float32)
            c.keyframe_points.foreach_set('co',coords.ravel())
            for k in c.keyframe_points:
                k.interpolation = 'LINEAR'
            c.update()
    return action


def default_view(rig):
    bpy.context.view_layer.objects.active=rig
    rig.select_set(True)
    for a in bpy.context.screen.areas:
        if a.type=='VIEW_3D':
            v=a.spaces.active
            v.overlay.show_overlays=False
            v.shading.type='MATERIAL'
            v.region_3d.view_perspective='ORTHO'
            v.region_3d.view_rotation=poses.rot(84,0,17)
            v.region_3d.view_location=(0,0,.75)
            v.region_3d.view_distance=2.28
        elif a.type=='DOPESHEET_EDITOR':
            a.ui_type='DOPESHEET'
            a.spaces.active.mode='ACTION'


def default_props(path,first):
    """No props at rest in glTF viewers; the actions key scale explicitly."""
    data=path.read_bytes()
    size=struct.unpack_from('<I',data,12)[0]
    doc=json.loads(data[20:20+size])
    for node in doc['nodes']:
        if node.get('name','').startswith('mount_'):
            node['scale']=[.00001]*3
    doc['animations'].sort(key=lambda a:a['name']!=first)
    chunk=json.dumps(doc,separators=(',',':')).encode()
    chunk+=b' '*(-len(chunk)%4)
    path.write_bytes(data[:8]+struct.pack('<II',len(data)-size+len(chunk),len(chunk))
                     +b'JSON'+chunk+data[20+size:])


def main(args):
    out = ROOT / args.out
    out.mkdir(exist_ok=True,parents=True)
    scene = bpy.context.scene
    rig = bpy.data.objects['Mio_Rig']
    rig.animation_data_clear()
    for action in list(bpy.data.actions):
        bpy.data.actions.remove(action)
    mounts = props.install(rig)
    r = poses.Skeleton(rig,bpy.data.objects['Mio_Mesh'])
    r.mounts = mounts
    scene.render.fps = FPS
    infos,clips = {},{}
    for spec in poses.SPECS:
        name = spec[0]
        if args.only and name not in args.only:
            continue
        clips[name],infos[name] = capture(r,spec)
        print("CAPTURE",name,len(clips[name]),flush=True)
    r.reset()
    channels = sorted(set().union(*(clip.keys() for clip in clips.values())))
    actions = {n:make_action(rig,n,c,infos[n],channels) for n,c in clips.items()}
    primary = next(iter(infos))
    rig.animation_data_create()
    rig.animation_data.action = actions[primary]
    scene.frame_start,scene.frame_end = 0,round(infos[primary]['seconds']*FPS)-1
    scene.frame_set(0)
    if not args.preview:
        bpy.context.preferences.filepaths.save_version=0
        source = ROOT / 'assets/source/mio.blend'
        source.parent.mkdir(parents=True,exist_ok=True)
        default_view(rig)
        bpy.ops.wm.save_as_mainfile(filepath=str(source), compress=True)
    for im in bpy.data.images:
        if im.size[0] > 4096:
            im.scale(4096,4096)
            im.pack()
    # The exporter recovers bone parenting offsets from evaluated matrices.
    # Inverting an almost invisible mount at 1e-5 scale loses millimetres.
    rig.animation_data.action = None
    r.reset()
    bpy.context.view_layer.update()
    bpy.ops.export_scene.gltf(filepath=str(out/'mio.glb'),export_format='GLB',
        export_animations=True,export_force_sampling=False,export_animation_mode='ACTIONS',
        export_anim_single_armature=True,export_optimize_animation_size=False,
        export_morph_animation=False,export_frame_range=False,export_rest_position_armature=True,
        export_jpeg_quality=94)
    default_props(out/'mio.glb',primary)
    manifest = json.dumps(dict(version=1,clips=infos),ensure_ascii=False,indent=2)
    (out / 'motions.json').write_text(manifest+'\n',encoding='utf-8')


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--only",nargs="+")
    p.add_argument("--out",default="assets/life3d")
    p.add_argument("--preview",action="store_true")
    main(p.parse_args(sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []))
