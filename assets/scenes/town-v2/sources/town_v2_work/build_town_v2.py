"""Reproducible headless builder, render driver and independent-scene exporter."""
import argparse,importlib,json,sys
from pathlib import Path
import bpy
from mathutils import Vector
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE));sys.path.insert(0,str(HERE.parent/'room_v2_work'))
MODULES={'residential':'residential_v2','commercial':'commercial_v2','school':'school_v2','leisure':'leisure_v2'}

def workspace(sc):
    bpy.context.window.scene=sc
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type=='VIEW_3D':
                sp=area.spaces.active;sp.use_local_camera=False;sp.region_3d.view_perspective='CAMERA';sp.shading.color_type='MATERIAL';sp.overlay.show_overlays=False

def metadata(sc):
    bpy.context.window.scene=sc;bpy.context.view_layer.update();deps=bpy.context.evaluated_depsgraph_get()
    cameras=[{'name':o.name,'lens_mm':o.data.lens,'position_m':list(o.evaluated_get(deps).matrix_world.translation),'type':o.data.type} for o in sc.objects if o.type=='CAMERA']
    return {'location_id':sc.get('location_id',sc.name),'title_zh':sc.get('title_zh',sc.name),'scene':sc.name,
            'dimensions_m':list(sc.get('dimensions_m',[])),'area_m2':sc.get('area_m2',0),
            'area_definition':sc.get('area_definition','Proposed principal footprint; outdoor scenery may continue beyond it.'),
            'hero_camera':sc.camera.name if sc.camera else None,'cameras':cameras,
            'objects':len(sc.objects),'has_characters':False,'has_interaction_logic':False,
            'layout_status':sc.get('layout_status','Editable art proposal'),'native':sc.name+'.blend','gltf':sc.name+'.glb'}

def build(out,group):
    import art_shading
    bpy.ops.wm.read_factory_settings(use_empty=True);initial=list(bpy.data.scenes)
    bpy.context.preferences.filepaths.save_version=0
    mod=importlib.import_module(MODULES[group]);scenes=mod.build_all()
    for sc in initial:
        if sc not in scenes:bpy.data.scenes.remove(sc)
    art_shading.apply();workspace(scenes[0]);bpy.context.view_layer.update()
    out.mkdir(exist_ok=True,parents=True);(out/'scenes').mkdir(exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(out/(group+'_v2.blend')),compress=True)
    for sc in scenes:
        bpy.data.libraries.write(str(out/'scenes'/(sc.name+'.blend')),{sc},fake_user=True,compress=True)
    (out/(group+'_manifest.json')).write_text(json.dumps([metadata(s) for s in scenes],ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print('V2_BUILT',group,[(s.name,len(s.objects)) for s in scenes],flush=True)
    return scenes

def render(out,scenes,quality,extra=False):
    target=out/('review' if quality=='draft' else 'renders');target.mkdir(exist_ok=True)
    for sc in scenes:
        bpy.context.window.scene=sc;hero=sc.camera
        jobs=[(hero,sc.name)]
        if extra:
            for o in sc.objects:
                if o.type=='CAMERA' and o!=hero:jobs.append((o,sc.name+'__'+o.name.split('__')[-1]))
        for cam,name in jobs:
            if cam is None:raise ValueError('Missing camera in '+sc.name)
            sc.camera=cam;sc.render.resolution_x=1600;sc.render.resolution_y=900
            sc.render.resolution_percentage=50 if quality=='draft' else 100
            sc.eevee.taa_render_samples=24 if quality=='draft' else 96
            sc.render.filepath=str(target/(name+'.png'));bpy.ops.render.render(write_still=True)
            print('V2_RENDER',name,flush=True)
        sc.camera=hero

def export(out,scenes):
    dest=out/'scenes';dest.mkdir(exist_ok=True)
    processed=set();mats={}
    for sc in scenes:
        bpy.context.window.scene=sc;bpy.context.view_layer.update();selected=[]
        for ob in sc.objects:
            ob.select_set(False)
            suffixes={c.name.split('__')[-1] for c in ob.users_collection}
            if ob.type in {'MESH','CURVE','FONT','EMPTY','CAMERA'} and not suffixes.intersection({'Backdrop','Lighting','Guides'}):selected.append(ob)
        for ob in selected:
            ob.select_set(True)
            if not hasattr(ob.data,'materials') or ob.data.as_pointer() in processed:continue
            processed.add(ob.data.as_pointer())
            for i,mat in enumerate(ob.data.materials):
                if mat is None:continue
                if mat.name not in mats:
                    cp=mat.copy();cp.name=mat.name+'_PBR'
                    p=cp.node_tree.nodes.get('Principled BSDF') if cp.use_nodes else None
                    outnode=next((n for n in cp.node_tree.nodes if n.type=='OUTPUT_MATERIAL'),None) if cp.use_nodes else None
                    if p:
                        for key in ['Base Color','Normal']:
                            for link in list(p.inputs[key].links):cp.node_tree.links.remove(link)
                        rgb=mat.get('asset_color_linear')
                        if rgb is not None:p.inputs['Base Color'].default_value=(*rgb,1)
                        if outnode:
                            for link in list(outnode.inputs['Surface'].links):cp.node_tree.links.remove(link)
                            cp.node_tree.links.new(p.outputs[0],outnode.inputs['Surface'])
                    mats[mat.name]=cp
                ob.data.materials[i]=mats[mat.name]
        bpy.context.view_layer.objects.active=next(o for o in selected if o.type=='MESH')
        bpy.ops.export_scene.gltf(filepath=str(dest/(sc.name+'.glb')),export_format='GLB',use_selection=True,
             use_active_scene=True,export_apply=True,export_extras=True,export_cameras=True,export_lights=False,
             export_animations=False,export_skins=False,export_morph=False)
        print('V2_EXPORTED',sc.name,len(selected),flush=True)

def main():
    ap=argparse.ArgumentParser();ap.add_argument('--group',choices=MODULES,required=True)
    ap.add_argument('--out',type=Path,default=HERE.parent/'town_scenes_v2')
    ap.add_argument('--render',choices=['draft','final']);ap.add_argument('--extra',action='store_true');ap.add_argument('--export',action='store_true');ap.add_argument('--existing',action='store_true');ap.add_argument('--ids',nargs='*')
    a=ap.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []);out=a.out.resolve()
    if a.existing:
        bpy.ops.wm.open_mainfile(filepath=str(out/(a.group+'_v2.blend')));scenes=list(bpy.data.scenes)
    else:scenes=build(out,a.group)
    if a.ids:scenes=[s for s in scenes if s.name in a.ids]
    if a.render:render(out,scenes,a.render,a.extra)
    if a.export:export(out,scenes)

if __name__=='__main__':main()
