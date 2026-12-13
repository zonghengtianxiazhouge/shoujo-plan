"""Run in Blender 5.3: blender -b dist/rig/mio_life_rig.blend -P tools/mio-motion/build.py."""
import argparse
from importlib import import_module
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
import articulation
from mio_pose import correct, fingers

FPS = 24
BASE_SECONDS = {n:seconds for n,_,seconds,_,_ in poses.SPECS}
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


def capture(r,spec,pose,finish=None):
    name,label,seconds,posture,facilities = spec
    family = name.split("__")[0]
    handoff = name.startswith(("arrive_","leave_"))
    density = 2 if family in ("walk","jog") or handoff else 1
    frames = round(seconds*FPS*density)
    data = np.zeros((len(r.bones),frames+1,10),dtype=np.float32)
    reach = {}
    props = set()
    for f in range(frames+1):
        pose(r,name,posture,f/frames)
        for side,s in poses.SIDES:
            fingers(r.rig,side,pose=r.hands[side])
        for (digit,side),amount in r.open_digits.items():
            for i in (1,2,3):
                joint=r.bones[f"{digit}.{i:02d}.{side}"]
                joint.rotation_quaternion=joint.rotation_quaternion.slerp(Quaternion(),amount)
        correct(r.rig)
        if finish:finish(r,name,f/frames)
        articulation.finish(r,name,f/frames,seconds)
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
            precise = family in ("write","draw","read","lesson","flip","cook_prep","make_bed")
            keys = reduce_keys(vals,tolerance * (.095 if handoff else .25 if precise else 1.))
            tracks[b.name,channel] = np.array(keys)/density,vals[keys]
    return tracks,dict(label=label,posture=posture,loop=family not in poses.ONCE,
        seconds=seconds,stride=poses.STRIDE[family]*seconds/BASE_SECONDS[family] if family in poses.STRIDE else 0,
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
        if bone.startswith("sheet") and 'prop_'+bone.split('.')[0] not in info['props']:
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


def share_samples(doc,payload):
    """Keep every channel (including explicit resets). Blender 5.3 puts the
    packed float animation accessors after the materials, skin and geometry.
    Share identical samples there, leaving the rest of the GLB untouched.
    """
    accessors=doc["accessors"]
    views=doc["bufferViews"]
    indices={s[k] for a in doc["animations"] for s in a["samplers"] for k in ("input","output")}
    tail={accessors[i]["bufferView"] for i in indices}
    assert indices==set(range(min(indices),len(accessors))) and tail==set(range(min(tail),len(views)))
    out=bytearray(payload[:views[min(tail)]["byteOffset"]])
    doc["accessors"]=accessors[:min(indices)]
    doc["bufferViews"]=views[:min(tail)]
    table={}
    remap={}
    for i in sorted(indices):
        acc=accessors[i]
        view=views[acc["bufferView"]]
        pos,size=view["byteOffset"],view["byteLength"]
        assert acc["componentType"]==5126 and not acc.get("byteOffset") and "byteStride" not in view
        data=payload[pos:pos+size]
        key=(acc["type"],acc["count"],data)
        if key not in table:
            table[key]=len(doc["accessors"])
            doc["accessors"].append(dict(acc,bufferView=len(doc["bufferViews"])))
            doc["bufferViews"].append(dict(view,byteOffset=len(out)))
            out.extend(data)
        remap[i]=table[key]
    for a in doc["animations"]:
        slots,rows={},[]
        for channel in a["channels"]:
            s=a["samplers"][channel["sampler"]]
            x,y=remap[s["input"]],remap[s["output"]]
            key=(x,y,s.get("interpolation","LINEAR"))
            if key not in slots:
                slots[key]=len(rows)
                rows.append(dict(s,input=x,output=y))
            channel["sampler"]=slots[key]
        a["samplers"]=rows
    doc["buffers"][0]["byteLength"]=len(out)
    return out


def pack_animation(path,first):
    """No props at rest in glTF viewers; the actions key scale explicitly."""
    data=path.read_bytes()
    size=struct.unpack_from('<I',data,12)[0]
    doc=json.loads(data[20:20+size])
    for node in doc['nodes']:
        if node.get('name','').startswith('mount_'):
            node['scale']=[.00001]*3
    doc['animations'].sort(key=lambda a:a['name']!=first)
    binary=share_samples(doc,data[28+size:])
    chunk=json.dumps(doc,separators=(',',':')).encode()
    chunk+=b' '*(-len(chunk)%4)
    path.write_bytes(data[:8]+struct.pack('<II',28+len(binary)+len(chunk),len(chunk))
                     +b'JSON'+chunk+struct.pack('<I4s',len(binary),b'BIN\0')+binary)
    print(f"PACK {len(doc['animations'])} actions: {len(data):,} → {path.stat().st_size:,} bytes",flush=True)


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
    library = {spec[0]:(spec,poses) for spec in poses.SPECS}
    metadata = []
    for key in args.module:
        if key=="poses":
            continue
        module = import_module(key)
        if hasattr(module,"meta"):
            metadata.append(module.meta)
        for spec in module.CLIPS:
            if spec[0] in library:
                raise ValueError("Duplicate clip: "+spec[0])
            library[spec[0]] = (spec,module)
    if args.only and set(args.only)-library.keys():
        raise ValueError(f"Unknown clips: {set(args.only)-library.keys()}")
    for name,(spec,module) in library.items():
        if args.only and name not in args.only:
            continue
        if not args.only and "poses" not in args.module and module==poses:
            continue
        clips[name],infos[name] = capture(r,spec,module.pose,getattr(module,"finish",None))
        for meta in metadata:
            infos[name].update(meta(name))
        print("CAPTURE",name,len(clips[name]),flush=True)
    r.reset()
    channels = sorted({("mount_"+n,"scale") for n in mounts}.union(*(c.keys() for c in clips.values())))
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
        # Keep the packed source portable. Do not ship the workstation's
        # absolute path in either the image or its internal packed copy.
        for im in bpy.data.images:
            if im.packed_file:
                im.filepath_raw = '//' + bpy.path.basename(im.filepath)
                for packed in im.packed_files:
                    packed.filepath = im.filepath_raw
        bpy.ops.wm.save_as_mainfile(filepath=str(source), compress=True,relative_remap=False)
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
        export_attributes=True,export_jpeg_quality=94)
    pack_animation(out/'mio.glb',primary)
    manifest = json.dumps(dict(version=2,clips=infos),ensure_ascii=False,indent=2)
    (out / 'motions.json').write_text(manifest+'\n',encoding='utf-8')


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    modules=["poses","study","daily","quiet","notes","strides","casual","lounge","desk"]
    p.add_argument("--module",nargs="+",choices=modules,default=modules)
    p.add_argument("--only",nargs="+")
    p.add_argument("--out",default="assets/life3d")
    p.add_argument("--preview",action="store_true")
    main(p.parse_args(sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []))
