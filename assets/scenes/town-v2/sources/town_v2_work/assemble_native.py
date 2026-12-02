"""Normalize standalone Blender projects, assemble the master and check the contract."""
import argparse,json,math,sys
from pathlib import Path
import bpy
IDS=['room','chinatsu-home','rina-home','shiori-home','street','classroom','canteen','library','field','rooftop',
     'convenience','supermarket','bookstore','cafe','park','river','cinema']

def setup_workspace(scene):
    bpy.context.window.scene=scene
    for screen in bpy.data.screens:
        for a in screen.areas:
            if a.type=='VIEW_3D':
                sp=a.spaces.active;sp.use_local_camera=False;sp.region_3d.view_perspective='CAMERA'
                sp.shading.color_type='MATERIAL';sp.overlay.show_overlays=False

def relative_render_paths(standalone=False):
    for sc in bpy.data.scenes:
        sid=sc.get('location_id',sc.name)
        suffix='_night' if sc.name=='Mio_Night' else '_day' if sc.name=='Mio_Day' else ''
        sc.render.filepath=('//../renders/' if standalone else '//renders/')+sid+suffix+'.png'

def normalize(out):
    for sid in IDS:
        path=out/'scenes'/(sid+'.blend')
        bpy.ops.wm.open_mainfile(filepath=str(path))
        bpy.context.preferences.filepaths.save_version=0
        target=bpy.data.scenes.get('Mio_Day') if sid=='room' else bpy.data.scenes.get(sid)
        if target is None or target.camera is None:raise ValueError('Missing usable primary scene: '+sid)
        setup_workspace(target);relative_render_paths(True)
        bpy.ops.wm.save_as_mainfile(filepath=str(path),compress=True)
        print('NORMALIZED_NATIVE',sid,flush=True)

def assemble(out):
    bpy.ops.wm.read_factory_settings(use_empty=True);initial=list(bpy.data.scenes)
    bpy.context.preferences.filepaths.save_version=0
    for sid in IDS:
        with bpy.data.libraries.load(str(out/'scenes'/(sid+'.blend')),link=False) as (source,target):
            target.scenes=list(source.scenes)
    for sc in initial:bpy.data.scenes.remove(sc)
    locations={sc.get('location_id',sc.name) for sc in bpy.data.scenes}
    assert locations==set(IDS),(locations,set(IDS)-locations)
    assert len(bpy.data.scenes)==18,len(bpy.data.scenes)
    for sc in bpy.data.scenes:
        assert sc.unit_settings.system=='METRIC' and abs(sc.unit_settings.scale_length-1)<1e-7,sc.name
        assert sc.camera and sc.camera.type=='CAMERA',sc.name
        assert sc.camera.data.type=='PERSP',sc.name
        assert sc.camera.data.clip_start>0 and sc.camera.data.clip_end>sc.camera.data.clip_start,sc.name
    bad=[]
    for me in bpy.data.meshes:
        if any(not all(math.isfinite(float(c)) for c in v.co) for v in me.vertices):bad.append(me.name)
    assert not bad,bad
    external=[]
    for im in bpy.data.images:
        if im.source=='FILE' and not im.packed_file:external.append(im.name)
    assert not external,external
    relative_render_paths();setup_workspace(bpy.data.scenes['Mio_Day']);bpy.context.view_layer.update()
    bpy.ops.wm.save_as_mainfile(filepath=str(out/'shoujo_town_v2_master.blend'),compress=True)
    report={'native_file':'shoujo_town_v2_master.blend','blender_version':bpy.app.version_string,
        'location_count':len(locations),'native_scene_count':len(bpy.data.scenes),
        'objects':len(bpy.data.objects),'mesh_datablocks':len(bpy.data.meshes),
        'native_polygon_count':sum(len(m.polygons) for m in bpy.data.meshes),
        'camera_count':len(bpy.data.cameras),'units':'metres','all_active_cameras':'perspective',
        'invalid_coordinate_meshes':bad,'unpacked_external_images':external,
        'standalone_files_normalized':True,
        'scene_stats':[{'name':sc.name,'location_id':sc.get('location_id',sc.name),'objects':len(sc.objects),'camera':sc.camera.name} for sc in bpy.data.scenes]}
    (out/'native_validation.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print('ASSEMBLED_MASTER',json.dumps({k:v for k,v in report.items() if k!='scene_stats'}),flush=True)

if __name__=='__main__':
    ap=argparse.ArgumentParser();ap.add_argument('--out',type=Path,required=True);ap.add_argument('--skip-normalize',action='store_true')
    args=ap.parse_args(sys.argv[sys.argv.index('--')+1:]);out=args.out.resolve()
    for sid in IDS:assert (out/'scenes'/(sid+'.blend')).is_file(),sid
    if not args.skip_normalize:normalize(out)
    assemble(out)
