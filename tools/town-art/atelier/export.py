"""Open one saved Blender project in background and bake its render batches."""
from pathlib import Path
from collections import defaultdict
import bpy,json
base=Path(__file__).resolve().parents[3]
assert bpy.app.background and bpy.data.filepath
key=Path(bpy.data.filepath).stem
path=base/'assets/life3d/places'/(key+'-art.glb')
assert (base/'assets/life3d/places'/(key+'.glb')).is_file()
sc=bpy.context.scene
bpy.ops.object.select_all(action='DESELECT')
parts=[o for o in sc.objects if o.get('atelier') and not o.hide_render]
assert parts
for o in parts:o.select_set(True)
bpy.context.view_layer.objects.active=parts[0]
bpy.ops.object.convert(target='MESH')
batches=defaultdict(list)
for o in list(bpy.context.selected_objects):
 if o.type!='MESH':continue
 mat=o.data.materials[0]
 cell=round(o.location.x/16) if key=='street' and not (29<o.location.x<37) else 0
 batches[mat.name,cell].append(o)
bpy.ops.object.select_all(action='DESELECT')
done=[]
for (name,cell),group in batches.items():
 ob=group[0];ob.name='Detail_'+name+'_'+str(cell)
 if len(group)>1:
  with bpy.context.temp_override(active_object=ob,object=ob,selected_editable_objects=group,selected_objects=group):
   bpy.ops.object.join()
 done.append(ob)
for o in done:o.select_set(True)
bpy.context.view_layer.objects.active=done[0]
bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',use_selection=True,export_apply=True,export_materials='EXPORT',export_texcoords=key not in ('street','field','rooftop'),export_normals=True,export_animations=False,export_lights=False,export_cameras=False,export_yup=True,export_vertex_color='MATERIAL')
b=path.read_bytes();g=json.loads(b[20:20+int.from_bytes(b[12:16],'little')])
triangles=sum(g['accessors'][p['indices']]['count']//3 for m in g['meshes'] for p in m['primitives'])
assert all(node['name'].startswith('Detail_') for node in g['nodes'])
if key in ('room','classroom','library','canteen','rooftop'):
 groups={m['name'].split('_')[0] for m in g['materials'] if m['name'].startswith('Bay')}
 assert groups=={'BayPort','BayGrove','BayRidge','BayLight','BayCloud','BayWater'},groups
else:
 assert any(m['name'].startswith('BayCloud_') for m in g['materials'])
for m in g['meshes']:
 for p in m['primitives']:
  material=g['materials'][p['material']]
  if not material['name'].startswith('Bay'):continue
  assert 'Texture' not in json.dumps(material),material
  attrs=p['attributes']
  assert 'COLOR_0' in attrs and not any(k.startswith('TEXCOORD') for k in attrs),attrs
  acc=g['accessors'][attrs['POSITION']]
  assert all(b-a>.3 for a,b in zip(acc['min'],acc['max'])),acc
if key in ('street','field','rooftop'):
 assert not g.get('images') and not g.get('textures'), 'Outdoor models must contain geometry only'
for m in g['materials']:
 if 'normalTexture' in m:assert m['normalTexture'].get('texCoord',0)==0 and 'baseColorFactor' in m['pbrMetallicRoughness'],m
print('Baked:',key,len(g['meshes']),'meshes',len(g.get('images',[])),'images',triangles,'tris',len(b),'bytes')
