"""Build, render, export and validate the full-size Mio apartment art sample."""
import argparse,json,math,os,sys
from pathlib import Path
import bpy
from mathutils import Vector

HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
OUT=HERE.parent/'room_v2' if HERE.name!='sources' else HERE.parent

def camera_workspace(sc):
    bpy.context.window.scene=sc
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type=='VIEW_3D':
                sp=area.spaces.active;sp.use_local_camera=False
                sp.region_3d.view_perspective='CAMERA';sp.shading.color_type='MATERIAL'
                sp.overlay.show_overlays=False

def manifest(out,day,night):
    bpy.context.window.scene=day;bpy.context.view_layer.update();deps=bpy.context.evaluated_depsgraph_get()
    cams=[]
    for o in day.objects:
        if o.type=='CAMERA':
            cams.append({'name':o.name,'position_m':list(o.evaluated_get(deps).matrix_world.translation),'lens_mm':o.data.lens})
    data={'project':'少女计划','asset_version':'Mio V2','location_id':'room','blender_version':bpy.app.version_string,
          'interior_dimensions_m':[5,6,2.75],'interior_area_m2':30,'bathroom_included':True,'balcony_area_m2':round(3.05*1.08,3),
          'has_characters':False,'has_interaction_logic':False,'native':'mio_apartment_v2.blend','gltf':'mio_apartment_v2.glb',
          'scenes':['Mio_Day','Mio_Night'],'cameras':cams,'native_objects':len(day.objects),
          'scope_zh':'完整30㎡公寓美术样板；白天和夜晚共用几何。布局为美术草案。',
          'export_zh':'GLB保留公寓、阳台、家具、门窗和机位；排除窗外远景与照明。GLB使用基础PBR材质。程序木纹、布纹、Eevee分段漫反射与昼夜配光保留在Blender，进入游戏引擎后须按该引擎重建。'}
    (out/'asset_manifest.json').write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')

def build(out):
    import scene_core as C,apartment,lighting,art_shading
    bpy.ops.wm.read_factory_settings(use_empty=True);initial=list(bpy.data.scenes)
    bpy.context.preferences.filepaths.save_version=0
    day=apartment.build();day,night=lighting.setup(day);art_shading.apply()
    bpy.context.window.scene=day
    for s in initial:
        if s.name not in ['Mio_Day','Mio_Night']:bpy.data.scenes.remove(s)
    camera_workspace(day);bpy.context.view_layer.update()
    out.mkdir(exist_ok=True,parents=True);(out/'renders').mkdir(exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(out/'mio_apartment_v2.blend'),compress=True)
    manifest(out,day,night)
    print('ROOM_V2_BUILT',len(day.objects),'day objects',flush=True)

def render(out,quality):
    jobs=[('Mio_Day','Mio__Desk_Hero','mio_day'),('Mio_Night','Mio__Desk_Hero','mio_night'),
          ('Mio_Day','Mio__Room_Wide','mio_wide'),('Mio_Day','Mio__Bed_Quiet','mio_bed')]
    for sid,cam,name in jobs:
        sc=bpy.data.scenes[sid];bpy.context.window.scene=sc;sc.camera=sc.objects[cam]
        sc.render.resolution_percentage=50 if quality=='draft' else 100
        sc.eevee.taa_render_samples=32 if quality=='draft' else 128
        target=out/('review' if quality=='draft' else 'renders');target.mkdir(exist_ok=True)
        sc.render.filepath=str(target/(name+'.png'));bpy.ops.render.render(write_still=True)
        print('ROOM_V2_RENDER',name,flush=True)

def export(out):
    sc=bpy.data.scenes['Mio_Day'];bpy.context.window.scene=sc;bpy.context.view_layer.update()
    excluded={'Exterior','ExteriorNight','SkyDay','SkyNight','DayLights','NightLights','Guides'}
    objs=[]
    for ob in sc.objects:
        ob.select_set(False)
        groups={c.name.split('__')[-1] for c in ob.users_collection}
        if not groups.intersection(excluded) and ob.type in {'MESH','CURVE','FONT','EMPTY','CAMERA'}:
            objs.append(ob)
    for ob in objs:ob.select_set(True)
    bpy.context.view_layer.objects.active=next(o for o in objs if o.type=='MESH')
    # glTF understands standard PBR. Keep original wood/fabric shader networks in the saved .blend.
    mats={};processed_data=set()
    for ob in objs:
        if not hasattr(ob.data,'materials'):continue
        if ob.data.as_pointer() in processed_data:continue
        processed_data.add(ob.data.as_pointer())
        for i,mat in enumerate(ob.data.materials):
            if not mat:continue
            if mat.name not in mats:
                cp=mat.copy();cp.name=mat.name+'_PBR'
                p=cp.node_tree.nodes.get('Principled BSDF') if cp.use_nodes else None
                if p:
                    for inp in ['Base Color','Normal']:
                        for link in list(p.inputs[inp].links):cp.node_tree.links.remove(link)
                    rgb=mat.get('asset_color_linear')
                    if rgb is not None:p.inputs['Base Color'].default_value=(*rgb,1)
                    outnode=next((n for n in cp.node_tree.nodes if n.type=='OUTPUT_MATERIAL'),None)
                    if outnode:
                        for link in list(outnode.inputs['Surface'].links):cp.node_tree.links.remove(link)
                        cp.node_tree.links.new(p.outputs[0],outnode.inputs['Surface'])
                mats[mat.name]=cp
            ob.data.materials[i]=mats[mat.name]
    bpy.ops.export_scene.gltf(filepath=str(out/'mio_apartment_v2.glb'),export_format='GLB',use_selection=True,
        use_active_scene=True,export_apply=True,export_extras=True,export_cameras=True,export_lights=False,
        export_animations=False,export_skins=False,export_morph=False)
    print('ROOM_V2_EXPORTED',len(objs),'objects',flush=True)

def main():
    p=argparse.ArgumentParser();p.add_argument('--out',type=Path,default=OUT);p.add_argument('--render',choices=['draft','final']);p.add_argument('--export',action='store_true');p.add_argument('--existing',action='store_true')
    args=p.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    out=args.out.resolve()
    if not args.existing:build(out)
    elif not bpy.data.filepath:bpy.ops.wm.open_mainfile(filepath=str(out/'mio_apartment_v2.blend'))
    if args.render:render(out,args.render)
    if args.export:export(out)

if __name__=='__main__':main()
