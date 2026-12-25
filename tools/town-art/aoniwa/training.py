"""Aoniwa PE kit. Run with Blender --background --factory-startup.
Refit our uniform pattern to Mio's armature. A separate GLB keeps the
original portrait, expressions, animations and classroom mesh intact.
"""
import bpy, os, json, math, struct
from mathutils import Matrix
from pathlib import Path
import numpy as np

assert bpy.app.background and not bpy.data.filepath
root=Path(__file__).resolve().parents[3]
out=Path(os.environ['AONIWA_OUT']).resolve()
out.mkdir(exist_ok=True,parents=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.edit.use_global_undo=False
bpy.context.preferences.filepaths.save_version=0
bpy.context.preferences.filepaths.file_preview_type="NONE"
sc=bpy.context.scene
sc.name='青庭 · 朝倉 澪 · 冬季体操服'
sc.unit_settings.system='METRIC'

class Suit:
 def __init__(self,model):
  binary=(root/'assets/life3d'/model).read_bytes()
  length=struct.unpack_from('<I',binary,12)[0]
  doc=self.doc=json.loads(binary[20:length+20])
  data=self.data=memoryview(binary)[28+length:]
  def read(index):
   a=doc['accessors'][index];v=doc['bufferViews'][a['bufferView']]
   n={'MAT4':16,'SCALAR':1,'VEC4':4,'VEC3':3}[a['type']]
   dt={5126:'<f4',5123:'<u2',5121:'u1',5125:'<u4'}[a['componentType']]
   return np.frombuffer(data,dtype=dt,count=a['count']*n,offset=v.get('byteOffset',0)+a.get('byteOffset',0)).reshape(-1,n)
  self.read=read
 def parts(self,name):
  doc=self.doc;node=next(n for n in doc['nodes'] if n.get('name')==name)
  skin=doc['skins'][node['skin']]
  self.bones=[doc['nodes'][k]['name'] for k in skin['joints']]
  self.bind={b:Matrix(m.reshape(4,4).T).inverted() for b,m in zip(self.bones,self.read(skin['inverseBindMatrices']))}
  for p in doc['meshes'][node['mesh']]['primitives']:
   def attr(key):return self.read(p['attributes'][key])
   yield attr('POSITION'),attr('NORMAL'),attr('JOINTS_0'),attr('WEIGHTS_0'),self.read(p['indices']).reshape(-1,3)

mio=Suit('mio.glb')
uniform=Suit('characters/chinatsu/rigged.glb')
source=next(mio.parts('Mio_Mesh'))
assert len(source[0])==35771
# The school pattern was cut for the former 1005 mm chest. Follow the new
# bind above the spine, not a uniform scale of the runner or her shoe soles.
refit=tuple(a-b for a,b in zip(mio.bind['chest'].translation,(.00335,1.005,.012)))
pattern=json.loads((root/'src/life3d/wardrobe-data.json').read_text(encoding='utf8'))
def c(p):return float(p[0]),-float(p[2]),float(p[1])
def color(h):
 return tuple(((v/255+.055)/1.055)**2.4 if v>10 else v/3294.6 for v in bytes.fromhex(h))+(1.,)
def ease(t):
 t=max(0,min(1,t));return t*t*(3-2*t)

rig=bpy.data.armatures.new('Mio · 衣装用')
arm=bpy.data.objects.new('Mio_Training',rig)
sc.collection.objects.link(arm);bpy.context.view_layer.objects.active=arm
arm.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
up=Matrix.Rotation(math.pi/2,4,'X')
nodes=mio.doc['nodes']
parent={nodes[k].get('name'):n.get('name') for n in nodes for k in n.get('children',[])}
for name,bind in mio.bind.items():
 # The PE kit has no skirt, cardigan or seated compression layer.
 if name.startswith(('pivot.skirt.','pivot.rib.','skirt.pleat.','coat.hem.','coat.button.','seat.pad.')):continue
 b=rig.edit_bones.new(name)
 b.tail=(0,.065,0);b.matrix=up@bind
for b in rig.edit_bones:
 if parent.get(b.name) in rig.edit_bones:b.parent=rig.edit_bones[parent[b.name]]
bpy.ops.object.mode_set(mode='OBJECT')
arm.show_in_front=True;rig.display_type='STICK'
wool=bpy.data.materials.new('青庭・起毛ジャージ');wool.use_nodes=True
tree=wool.node_tree
col=tree.nodes.new('ShaderNodeVertexColor');col.layer_name='Fibre'
bsdf=tree.nodes.get('Principled BSDF')
tree.links.new(col.outputs['Color'],bsdf.inputs['Base Color'])
bsdf.inputs['Roughness'].default_value=.89
wool.use_backface_culling=False
cloth=[]
def build(name,vertices,faces,weights,paint,normals=None):
 me=bpy.data.meshes.new(name)
 me.from_pydata([c(p) for p in vertices],[],faces);me.update()
 for f in me.polygons:f.use_smooth=True
 if normals:me.normals_split_custom_set_from_vertices([c(n) for n in normals])
 layer=me.color_attributes.new(name='Fibre',type='BYTE_COLOR',domain='POINT')
 for px,clr in zip(layer.data,paint):px.color=color(clr)
 o=bpy.data.objects.new(name,me);sc.collection.objects.link(o);me.materials.append(wool)
 groups={}
 for i,row in enumerate(weights):
  for b,v in row.items():
   if not v:continue
   assert b in rig.bones,b
   if b not in groups:groups[b]=o.vertex_groups.new(name=b)
   groups[b].add([i],v,'REPLACE')
 mod=o.modifiers.new(name='Mio',type='ARMATURE');mod.object=arm;o.parent=arm
 cloth.append(o)
def skin(joints,weights,bones,coat=False):
 d={}
 for j,w in zip(joints,weights):
  if w==0:continue
  b=bones[j]
  if b=='coat.hem' and coat:b='spine'
  d[b]=d.get(b,0.)+float(w)
 return d
def sleeve(point,row,side):
 # Fit the band to the wrist rather than the outside of the donor's hand.
 # The last ring ends at the joint. Its flex follows the same half-turn
 # link as the inner wrist, including at the top of a running arm swing.
 wrist=np.array(mio.bind['hand.'+side].translation)
 axis=wrist-np.array(mio.bind['forearm.'+side].translation)
 axis/=np.linalg.norm(axis)
 sign=1 if side=='L' else -1
 normal=np.cross([0,0,1],axis)
 normal*=sign/np.linalg.norm(normal)
 front=np.cross(axis,normal)*sign
 t,u,v=(point-wrist)@np.stack([axis,normal,front]).T
 fit=ease((t+.164)/.131)
 v+=fit*.003
 u+=fit*(.0168+(u+.009)*.27)
 t-=.0175*ease((t+.108)/.123)
 if t>-.054:
  flex=ease((t+.019)/.027)
  row={'forearm.'+side:1-flex,'arc.hand.'+side:flex*.83,'hand.'+side:flex*.17}
 return wrist+axis*t+normal*u+front*v,row

def garment(name,panels):
 vertices=[];triangles=[];weights=[];paint=[];normals=[]
 for panel,(xyz,n,joints,mix,faces) in enumerate(uniform.parts(name)):
  for a,b,d in faces:triangles.append((int(a)+len(vertices),int(b)+len(vertices),int(d)+len(vertices)))
  for (x,y,z),ns,j,w in zip(xyz,n,joints,mix):
   x,y,z=float(x),float(y),float(z)
   if name=='Training_Top':
    reach=ease((abs(x)-.143)/.221)
    hem=ease((.931-y)/.136)*(1-ease((abs(x)-.138)/.046))
    x=.00335+x*(.983-reach*.063)*(1+hem*.056)
    y=y-.011-.0137*reach-.039*hem
    z=z*1.051+.016-.024*reach+hem*.004
   else:
    x=.00335+.982*x
    y=.719+(y-.7393)*.963
    z=.016+1.026*z
   row=skin(j,w,uniform.bones,True)
   ink=panels[panel]
   # The lower rib lies over the waistband on a different hip pivot.
   if name=='Training_Top' and abs(x)<.176 and y<.908:
    a=ease((.91-y)/.125)
    row={b:(1-a)*v for b,v in row.items()}
    row['hips']=row.get('hips',0)+a
    if panel==2:ink='435574'
   if name=='Training_Shorts' and panel==2 and y>.72:ink='304163'
   if name=='Training_Top':
    # Cuffs follow the hands completely. The torso eases into the unaltered
    # waistband using its skin weights rather than a horizontal cut.
    upper=sum(w for key,w in row.items() if key not in ('hips','spine'))
    x+=upper*refit[0];y+=upper*refit[1];z+=upper*refit[2]
    if abs(x-.00335)>.182:
     (x,y,z),row=sleeve(np.array([x,y,z]),row,'L' if x>.00335 else 'R')
    else:
     # Leave space at the throat when the chin drops, and over the hips.
     neck=ease((y-1.067)/.07)*ease((z-.009)/.035)
     # Curve the centre front under the chin; retain the high back collar.
     y-=.016*neck*ease((y-1.15)/.052)
     z+=.016*neck
     x+=(x-.00335)*.035*hem
   else:
    # The waistband sits inside the jacket. Do not drag it outside with
    # the high knee as the forward leg takes the load.
    tuck=ease((y-.652)/.078)
    x-=(x-.00335)*.125*tuck;z-=(z-.029)*.125*tuck
    row={b:(1-tuck)*v for b,v in row.items()}
    row['hips']=row.get('hips',0)+tuck
   vertices.append((x,y,z));normals.append(ns)
   weights.append(row);paint.append(ink)
 build(name,vertices,triangles,weights,paint,normals)
 return vertices,triangles,weights

jacket=garment('Training_Top',['34476a','60678d','ebeee8','253650'])
garment('Training_Shorts',['293958','545f83','e1e6ee','233253'])
# Fine knit under the shorts and running shoes. Reuse her own shoe last,
# ankle weights and tread dimensions so her stance still fits the stairs.
xyz,ns,joints,mix,_=source
for piece in ['legs','slippers']:
 faces=np.array(pattern[piece]).reshape(-1,3)
 if piece=='legs':faces=faces[np.max(xyz[faces,1],axis=1)<.69]
 keep,remap=np.unique(faces,return_inverse=True)
 pts=xyz[keep].copy();paints=[]
 for x,y,z in pts:
  if piece=='legs':paint='293653' if y<.175 else '3d4c69'
  else:
   side=abs(abs(x-.00335)-.054)
   paint='eef1ed'
   if y<.012:paint='4a5470'
   elif y<.022:paint='f1eddb'
   elif z<-.041 or abs(z+y*.705-.075)<.012 and side>.03:paint='7581a4'
   elif z>.087 and y<.037:paint='d5d9de'
  paints.append(paint)
 build('Knit' if piece=='legs' else 'Runners',list(pts),remap.reshape(-1,3).tolist(),
       [skin(joints[i],mix[i],mio.bones) for i in keep],paints,list(ns[keep]))

# Use each of the other three rigs' shoe lasts, including Rina's shorter
# outsole. Their bind positions differ; runtime binding is by joint name.
for actor,accent in [('chinatsu','497881'),('rina','ae5f65'),('new_friend','737f98')]:
 donor=Suit('characters/'+actor+'/rigged.glb')
 xyz,ns,joints,mix,faces=next(donor.parts('Shoes'))
 paints=[];front=xyz[:,2].max();back=xyz[:,2].min()
 for x,y,z in xyz:
  t=(z-back)/(front-back)
  side=abs(abs(x)-.061)
  ink='e9e9e3'
  if y<.01:ink='435370'
  elif y<.02:ink='f9f6e9'
  elif t<.117 or side>.03 and abs((t-.52)+y*2.8)<.093:ink=accent
  elif .58<t<.88 and side>.029:ink='c4cbd0'
  paints.append(ink)
 build('Runners_'+actor,list(xyz),faces.tolist(),[skin(j,w,donor.bones) for j,w in zip(joints,mix)],paints,list(ns))
 cloth[-1].hide_set(True)

# Sew a short placket and two leaves onto the deformed front of the
# jacket. Barycentric weights follow the actual cloth under the stitches.
P,F,W=jacket
V=[];C=[];I=[];B=[]
def stitch(x,y,clr,bias=.0016):
 y+=refit[1]*ease((y-.88)/.125)
 front=None
 for f in F:
  (a,b,h),(d,e,k),(l,m,n)=(P[i] for i in f)
  det=(e-m)*(a-l)+(l-d)*(b-m)
  if abs(det)<1e-10:continue
  u=((e-m)*(x-l)+(l-d)*(y-m))/det
  v=((m-b)*(x-l)+(a-l)*(y-m))/det;t=1-u-v
  if min(u,v,t)<-1e-5:continue
  z=u*h+v*k+t*n
  if front is None or z>front[0]:front=(z,f,[u,v,t])
 assert front and front[0]>.024,(x,y,front)
 z,f,amount=front
 V.append([x,y,z+bias]);C.append(clr)
 row={}
 for idx,p in zip(f,amount):
  for bone,val in W[idx].items():row[bone]=row.get(bone,0)+max(0,p)*val
 row=sorted(row.items(),key=lambda p:-p[1])[:4]
 B.append({b:s/sum(u for _,u in row) for b,s in row})
def band(rows,clr,bias):
 prev=None
 for x,y,w in rows:
  i=len(V);stitch(x-w,y,clr,bias);stitch(x+w,y,clr,bias)
  if prev is not None:I.extend([(prev,prev+1,i),(i,prev+1,i+1)])
  prev=i
band([(.00335,.972+k*.006,.0036) for k in range(35)],'1e2c48',.00165)
band([(.00335,.973+k*.006,.0009) for k in range(35)],'a5b2ba',.00205)
band([(.00335,1.15+k*.005,.0032) for k in range(4)],'e9ede0',.0028)
for sign in (-1,1):
 band([(.073+sign*.014*t,1.055+.030*t,.0001+.0078*math.sin(math.pi*t)) for t in np.linspace(0,1,12)],'edeede',.002)
band([(.073,1.045+k*.003,.0016) for k in range(9)],'edeede',.002)
build('Ginkgo',V,I,B,C)
for o in cloth+[arm]:
 o.hide_set(False)
 o.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(out/'training.glb'),export_format='GLB',use_selection=True,
 export_normals=True,export_skins=True,export_animations=False,export_yup=True,export_texcoords=False,
 export_vertex_color='MATERIAL',export_lights=False,export_cameras=False)
for o in cloth:
 if o.name.startswith('Runners_'):o.hide_set(True)
arm.hide_set(True)
bpy.ops.wm.save_as_mainfile(filepath=str(out/'澪的青庭运动服.blend'),compress=True)
print('KIT',[(o.name,len(o.data.vertices)) for o in cloth])
