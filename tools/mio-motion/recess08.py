"""Attach the studio's 08-baked recess takes to the matching 304-action master.

blender -b mio.blend -P tools/mio-motion/recess08.py -- --base DIR --baked FILE.glb --out NEW
The base is the unextended 08 game pair. The 19 takes can come straight from
the integrated game GLB. No studio simulations are needed to rebuild the pair.
"""
import argparse
import json
import re
import sys
from pathlib import Path

import bpy
import numpy as np

sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parent))
from recess import CLIPS, breakfast_prop, build, extend, glb, tray


def decode(rig, doc, buffer, names):
    # The game stores local transforms inclusive of bind; Blender F-curves
    # drive the delta from each bone's own rest basis, including helper joints.
    def array(index):
        a=doc['accessors'][index]
        view=doc['bufferViews'][a['bufferView']]
        assert a['componentType']==5126 and 'byteStride' not in view
        offset=view.get('byteOffset',0)+a.get('byteOffset',0)
        width={'SCALAR':1,'VEC3':3,'VEC4':4}[a['type']]
        return np.frombuffer(buffer,'<f4',a['count']*width,offset).reshape(-1,width).astype(float)
    rest={}
    for bone in rig.data.bones:
        relative=bone.parent.matrix_local.inverted()@bone.matrix_local if bone.parent else bone.matrix_local
        w,x,y,z=relative.to_quaternion().inverted()
        rest[bone.name]=(np.array(relative),np.array([[w,-x,-y,-z],[x,w,-z,y],[y,z,w,-x],[z,-y,x,w]]))
    fields={'rotation':'rotation_quaternion','translation':'location','scale':'scale'}
    for a in doc['animations']:
        if a['name'] not in names:continue
        tracks={}
        for c in a['channels']:
            target=c['target']
            name=doc['nodes'][target['node']]['name']
            kind=fields[target['path']]
            s=a['samplers'][c['sampler']]
            assert s.get('interpolation','LINEAR')=='LINEAR'
            times=np.round(build.FPS*array(s['input'])[:,0],4)
            values=array(s['output'])
            basis,inv=rest[name]
            if kind=='location':
                values=(values-basis[:3,3])@basis[:3,:3]
                if rig.data.bones[name].use_connect:
                    assert np.max(abs(values))<.00001,(a['name'],name)
            elif kind=='rotation_quaternion':
                values=values[:,[3,0,1,2]]@inv.T
                # glTF slerps q and -q on the short arc. Blender evaluates
                # component curves, so adjacent keys must share a hemisphere.
                if values[0,0]<0:values*=-1
                dots=np.sum(values[1:]*values[:-1],axis=1)
                values[1:]*=np.cumprod(np.where(dots<0,-1.,1.))[:,None]
            assert np.all(np.isfinite(values))
            tracks[name,kind]=(times,values)
        yield a['name'],tracks


def display(rig,notes):
    # All three props share mount_bento. Switch the authored geometry with
    # the action as well, so scrubbing the .blend never stacks bread on lunch.
    rig['meal_prop']=0.
    for action in bpy.data.actions:
        props=notes[action.name]['props']
        value=2 if 'prop_slice' in props else 1 if 'prop_tray' in props else 0
        curves=action.layers[0].strips[0].channelbags[0].fcurves
        curves.new('["meal_prop"]',index=0).keyframe_points.insert(0,value)
    for obj,hide in ((breakfast_prop(),'meal != 2'),(tray(),'meal != 1'),(bpy.data.objects['prop_bento'],'meal == 2')):
        for path in ('hide_viewport','hide_render'):
            d=obj.driver_add(path).driver
            var=d.variables.new()
            var.name='meal'
            var.targets[0].id=rig
            var.targets[0].data_path='["meal_prop"]'
            d.expression=hide


def main():
    parser=argparse.ArgumentParser()
    for option in ['base','baked','out']:parser.add_argument('--'+option,required=True,type=Path)
    args=parser.parse_args(sys.argv[sys.argv.index('--')+1:])
    dest=args.out.resolve()
    if dest.exists():raise ValueError('Choose a fresh destination')
    rig=bpy.data.objects['Mio_Rig']
    assert bpy.app.background and len(rig.data.bones)==565 and len(bpy.data.actions)==304
    assert bpy.context.scene.render.fps==build.FPS
    manifest=Path(__file__).resolve().parents[2]/'assets/life3d/motions.json'
    notes=json.loads(manifest.read_bytes())['clips']
    info={key:notes[key] for key,*_ in CLIPS}
    assert not set(info).intersection(bpy.data.actions.keys())
    src=args.baked
    doc,buf=glb(src)
    takes=dict(decode(rig,doc,buf,info))
    del doc,buf
    assert takes.keys()==info.keys()
    for key,tracks in takes.items():
        assert ('pivot.skirt.08','rotation_quaternion') in tracks,key
        assert ('coat.hem.000','location') in tracks,key
        if info[key]['posture']!='stand':
            assert any(n.startswith('seat.pad.') for n,_ in tracks),key
    # Explicitly reset unused helpers when selecting a clip in the editor.
    channels=set().union(*(p.keys() for p in takes.values()))
    for fc in bpy.data.actions['walk'].layers[0].strips[0].channelbags[0].fcurves:
        match=re.fullmatch(r'pose\.bones\["(.+?)"\]\.(\w+)',fc.data_path)
        if match:channels.add(match.groups())
    for key,tracks in takes.items():
        props=info[key]['props']
        if 'prop_slice' in props:props=props+['prop_bento']
        build.make_action(rig,key,tracks,dict(info[key],props=props),sorted(channels))
    dest.mkdir(parents=True)
    extend(args.base,src,dest,info)
    assert json.loads((dest/'motions.json').read_bytes())['clips']==notes
    assert set(notes)==set(bpy.data.actions.keys())
    display(rig,notes)
    doc=bpy.data.texts['使用说明 · 澪08']
    doc.cursor_set(len(doc.lines)-1,character=len(doc.lines[-1].body))
    doc.write('\n青庭町：另加手机、面包、饮品、托盘共 19 段，合计 323 段。裙褶、衣摆和承压骨随动作切换。\n'
              '面包与餐盘共用 mount_bento。meal_prop 控制预览：0 原便当，1 午餐托盘，2 面包。\n')
    bpy.context.preferences.filepaths.save_version=0
    bpy.context.scene.frame_set(bpy.context.scene.frame_current)
    bpy.ops.wm.save_as_mainfile(filepath=str(dest/'mio.blend'),compress=True,relative_remap=False)
    print('Mio 08 + recess:',len(notes),'actions',len(rig.data.bones),'bones')


if __name__=='__main__':
    main()
