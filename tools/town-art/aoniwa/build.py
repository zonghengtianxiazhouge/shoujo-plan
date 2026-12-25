"""Aoniwa: build in a separate, empty, background Blender. All dimensions in metres.
Local x/east, y/up, z/south. A component is a mesh with many linked placements.
The walkable plan and the Blender assembly are produced by the same calls.
"""
import bpy, os, math, json, random, sys
from math import pi,cos,sin,sqrt,atan2
from pathlib import Path
from mathutils import Vector
from contextlib import contextmanager
from functools import lru_cache
import numpy as np
assert bpy.app.background and not bpy.data.filepath
here=Path(__file__).resolve().parent
out=Path(os.environ['AONIWA_OUT']).resolve()
out.mkdir(exist_ok=True,parents=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.edit.use_global_undo=False
bpy.context.preferences.filepaths.save_version=0
bpy.context.preferences.filepaths.file_preview_type='NONE'
sc=bpy.context.scene;sc.unit_settings.system='METRIC';sc.name='青庭町 · 1:1'
random.seed(829)
U=random.uniform;pick=random.choice
@lru_cache(None)
def color(hexcode):
 return tuple(((v/255+.055)/1.055)**2.4 if v>10 else v/3294.6 for v in bytes.fromhex(hexcode))
def tint(c,f):
 return tuple(min(1,v*f) for v in c)
def C(p):return p[0],-p[2],p[1]
# Artist-facing surface tags stay on Blender mesh vertices. One draw per
# architecture batch can still shade lime, oak, glass, water and copper differently.
plaster,timber,enamel,glazing,foliage,bulb,grainY,asphalt,paver,porcelain,grass,metal,fabric,slate,fluorescent,copper,pond,sprayWater=range(18)
# Wheel radii are encoded as 18 + metres. Lamps on a parked car stay dark.
tyre,headLamp,tailLamp,indicatorL,indicatorR,blossom,bark,flyingCloth,carPaint,vehicleGlass,railSeat=range(18,29)
finishes={}
def paint(mode,*tones):
 for c in tones:finishes[c]=mode
paint(timber,'986047','cf9963','684335','c69366','d19f72','c39161','c99869','7e5941','816249','6c614a','916b42','a87a50','cda475','be8052')
paint(enamel,'246364','be4838','d8a45c','557654','395277','3c8783','903832')
paint(glazing,'608597','4e7281','567582','62778d','476878','345362','497080','628795','7998a4','90b8c5','94b4bf')
paint(metal,'374757','767e83','858c8c','9ca8a9','8d8e90','465c6c','4f646d','426882','385467','587a7c')
paint(grainY,'725c48','695343','655140','765950','634a3f')
paint(bulb,'ffe39a','ffe5af','fff2c4','fff4cd','ffeebd')
paint(fluorescent,'fffef0','fffcee')
paint(grass,'789962','99a574','93a470','98ac74','789663','809f6a','a7b976','9caf6d')
paint(asphalt,'737775','766f69')
paint(paver,'bfbaa5','b2ab93','b4ad9f','b8b1a3','b3ada2','c9c4b9','b6a893','c2b49f','beae95','b6af9d','b5ad9e','bcb49e','bdb7ac','c2b39a','d5bc95','c6b194')
def coat(hexcode,style):return (hexcode,style)
class Part:
 def __init__(self,name):
  self.name=name;self.v=[];self.f=[];self.c=[];self.tags=[];self.collider=[];self.kids=[];self.hatches=[];self.pads=[];self.lamps=[];self.flights=[]
 def geo(self,v,f,c,grad=.84):
  off=len(self.v);self.v.extend(C(x) for x in v);self.f.extend(tuple(i+off for i in face) for face in f)
  if type(c)==tuple and len(c)==2:c,style=c
  else:style=finishes.get(c,plaster)
  self.tags.extend([style]*len(v))
  col=color(c) if type(c)==str else c
  lo=min(x[1] for x in v);hi=max(x[1] for x in v)
  a=(1-grad)/max(.001,hi-lo)
  self.c.extend(tint(col,grad+(p[1]-lo)*a) for p in v)
parts={};plan={'items':[],'walls':[],'sites':{},'visits':{},'steps':[],'flights':[],'floors':[],'streets':[],'water':[],'traffic':[],'tracks':[],'pads':[],'doors':[],'lamps':[]}
@contextmanager
def model(name):
 global P
 old=globals().get('P')
 assert name not in parts,name
 parts[name]=P=Part(name)
 yield
 P=old
def solid(x,z,w,d,y=0,h=2.2):
 P.collider.append((x,z,w,d,y,h))
def attach(name,x,y,z,a=0):
 P.kids.append((name,x,y,z,a))
def door(name,x,y,z,travel,a=0):
 P.hatches.append((name,x,y,z,travel,a))
def glow(x,y,z,dist,strength,shade=0,radius=0):
 # A positive radius marks a downward task light and its emitting area.
 P.lamps.append((x,y,z,dist,strength,shade,radius))
def pad(x,z,w,d,y):
 P.pads.append((x,z,w,d,y))
def stairFlight(start,base,half,run,rise,n):
 # Measure from the low end of this flight in local -Z. Transform the
 # heading together with its treads when stamping the building on the map.
 P.flights.append((start,base,half,run,rise,n))
# Record complete workshop assemblies before placing them on the surveyed plan.
# Only roots are copied; a kitchen, sliding door or desk moves with its parent.
_building_roots=[]
def place(name,x,y,z,a=0,child_part=False):
 if not child_part and _building_roots is not None:_building_roots.append((sys._getframe(1).f_code.co_filename,name,x,y,z,a))
 plan['items'].append([name,x,y,z,a])
 ca,sa=round(cos(a),6),round(sin(a),6)
 for child,X,Y,Z,A in parts[name].kids:
  place(child,x+X*ca+Z*sa,y+Y,z-X*sa+Z*ca,a+A,True)
 for child,X,Y,Z,travel,A in parts[name].hatches:
  plan['doors'].append([child,x+X*ca+Z*sa,y+Y,z-X*sa+Z*ca,a+A,travel])
 for X,Y,Z,distance,power,hue,radius in parts[name].lamps:
  plan['lamps'].append([x+X*ca+Z*sa,y+Y,z-X*sa+Z*ca,distance,power,hue,radius])
 for start,base,half,run,rise,n in parts[name].flights:
  plan['flights'].append([x+start*sa,y+base,z+start*ca,-sa,-ca,half,run,rise,n])
 for X,Z,w,d,H in parts[name].pads:
  plan['pads'].append([x+X*ca+Z*sa,z-X*sa+Z*ca,w,d,y+H,a])
 for X,Z,w,d,H,b in parts[name].collider:
  # A rotated 10 m wall must not swallow the doorway in front of it.
  plan['walls'].append([x+X*ca+Z*sa,z-X*sa+Z*ca,w,d,y+H,y+H+b,a])
def site(k,x,z,y=0,a=0):plan['sites'][k]=[x,y,z,a]
def visit(k,x,z,y=0,a=0):plan['visits'][k]=[x,y,z,a]
def box(x,y,z,w,h,d,c,hit=False,a=0,tilt=0,roll=0):
 ca,sa,ct,st,cr,sr=cos(a),sin(a),cos(tilt),sin(tilt),cos(roll),sin(roll)
 v=[]
 for l in [-d/2,d/2]:
  for j in [-h/2,h/2]:
   for i in [-w/2,w/2]:
    A=i*cr-j*sr;B=i*sr+j*cr;D=B*st+l*ct
    v.append((x+A*ca+D*sa,y+B*ct-l*st,z-A*sa+D*ca))
 P.geo(v,[(4,5,7,6),(1,0,2,3),(5,1,3,7),(0,4,6,2),(6,7,3,2),(0,1,5,4)],c,.88 if h<.7 else .72)
 if hit:solid(x,z,w,d,y-h/2,h)
def post(p,q,r,c,end=None,n=8):
 u=Vector(p);v=Vector(q);a=(v-u).normalized();b=a.orthogonal().normalized();d=a.cross(b)
 vs=[x+t*(b*cos(i*2*pi/n)+d*sin(i*2*pi/n)) for x,t in ((u,r),(v,end if end!=None else r)) for i in range(n)]
 P.geo(vs,[(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)]+[tuple(reversed(range(n))),tuple(range(n,2*n))],c)
def cyl(x,y,z,r,h,c,r2=None,n=12):post((x,y,z),(x,y+h,z),r,c,r2,n)
def ball(x,y,z,w,h,d,c,n=9,m=5,k=0):
 v=[];f=[]
 for j in range(m+1):
  b=j*pi/m-pi/2
  for i in range(n):
   a=i*2*pi/n;t=cos(b)*(1+k*sin(a*5+j*3)*cos(a*7-j))
   v.append((x+w*cos(a)*t,y+h*sin(b),z+d*sin(a)*t))
   if j<m:
    l=j*n+i;o=j*n+(i+1)%n;f.append((l,l+n,o+n,o))
 P.geo(v,f,c,.48)
def corner(x,y,z,w,h,d,c,r=.018,hit=False):
 # Mitred edge, square mortise, two highlight facets on the top and bottom.
 r=min(w*.15,h*.326,d*.15,r);A=w*.5;B=d*.5
 vs=[];fs=[]
 for level,(Y,offset) in enumerate([(-h*.5,.72*r),(r*.66-h*.5,0),(h*.5-r*.66,0),(h*.5,.72*r)]):
  a=A-offset;b=B-offset;t=max(.001,r-offset*.8)
  for X,Z in [(-a+t,b),(a-t,b),(a,b-t),(a,-b+t),(a-t,-b),(-a+t,-b),(-a,-b+t),(-a,b-t)]:
   vs.append((x+X,y+Y,z+Z))
  if level:
   for k in range(8):
    i=level*8+k;j=level*8+(k+1)%8
    fs.append((i-8,j-8,j,i))
 fs.extend([tuple(reversed(range(8))),tuple(range(24,32))])
 P.geo(vs,fs,c,.765 if h>.45 else .914)
 if hit:solid(x,z,w,d,y-h*.5,h)
def frame(x,y,z,w,h,t,d,c):
 for s in [-1,1]:
  box(x+s*(w-t)/2,y,z,t,h,d,c)
  box(x,y+s*(h-t)/2,z,w-2*t,t,d,c)
iron='374757';tile='465c6c';jade='246364';ivory='fff1cf';wood='986047';oak='cf9963';walnut='684335';white='f8f3e5';red='be4838';gold='d8a45c';glass='608597';sea='54899a'
font=bpy.data.fonts.load(os.getenv('ATELIER_FONT','C:/Windows/Fonts/YuGothB.ttc'))
@lru_cache(None)
def glyph(s):
 f=bpy.data.curves.new('文字','FONT');f.body=s;f.font=font;f.resolution_u=2;f.extrude=.007
 o=bpy.data.objects.new('outline',f);me=o.to_mesh()
 vs=[v.co[:] for v in me.vertices];fs=[tuple(p.vertices) for p in me.polygons]
 mins=[min(col) for col in zip(*vs)];span=[max(col)-low for col,low in zip(zip(*vs),mins)]
 norm=[tuple((v[i]-mins[i])/span[i]-.5 for i in range(3)) for v in vs]
 o.to_mesh_clear();bpy.data.objects.remove(o);bpy.data.curves.remove(f)
 return norm,fs
def word(s,x,y,z,w,h,c=ivory,a=0):
 vs,fs=glyph(s)
 P.geo([(x+u*w*cos(a)+r*.012*sin(a),y+v*h,z-u*w*sin(a)+r*.012*cos(a)) for u,v,r in vs],fs,c,1)
def inkOnPaper(s,x,y,z,w,h,c):
 # The deep letterforms of a station sign would stand 12 mm proud of
 # the page. The relief on a sheet of paper is less than half a millimetre.
 vs,fs=glyph(s)
 P.geo([(x+u*w,y+v*h,z+t*.00038) for u,v,t in vs],fs,c,1)
def board(s,x,y,z,w,h,c=jade,ink=ivory):
 box(x,y,z,w,h,.085,c)
 frame(x,y,z+.048,w-.039,h-.039,.013,.012,gold)
 word(s,x,y,z+.061,min(w*.83,len(s)*h*.73),h*.54,ink)
def read(name):exec(compile((here/(name+'.py')).read_text(encoding='utf8'),name+'.py','exec'),globals())
for file in ['details','joinery','shops','traffic','paving','houses','facades','market','school','streets','waterfront','pilgrimage','paddies','approaches','stall','roji','signage','verges','rainwear','sparrows','neighbors','classmates','millrace','lumber','railsides','wickets','brigade','rear','trackclub','tackle','rojiCat','duty']:read(file)
for roadside in outerGreen:place(*roadside)
read('district')
bpy.data.fonts.remove(font)
def clean(s):
 if isinstance(s,float):return round(s,5)
 if isinstance(s,(list,tuple)):return [clean(t) for t in s]
 if isinstance(s,dict):return {k:clean(v) for k,v in s.items()}
 return s
assert len(plan['sites'])==22,plan['sites'].keys()
(out/'plan.json').write_text(json.dumps(clean(plan),ensure_ascii=False,separators=(',',':')),encoding='utf8')
if os.environ.get('AONIWA_PLAN_ONLY'):
 print('Collision survey complete',len(plan['items']),len(plan['walls']),flush=True)
 sys.exit(0)
mat=bpy.data.materials.new('青庭 · 顶点釉彩');mat.use_nodes=True
nt=mat.node_tree;node=nt.nodes.new('ShaderNodeVertexColor');node.layer_name='Color'
nt.links.new(node.outputs[0],nt.nodes.get('Principled BSDF').inputs[0])
library=bpy.data.collections.new('原型 · 不随场景重复导出');sc.collection.children.link(library)
templates={}
for name,part in parts.items():
 if not part.v:raise ValueError(name)
 me=bpy.data.meshes.new(name);me.from_pydata(part.v,[],part.f);me.update()
 attr=me.color_attributes.new(name='Color',type='FLOAT_COLOR',domain='POINT')
 attr.data.foreach_set('color',[x for c in part.c for x in (*c,1.)])
 surface=me.attributes.new(name='_surface',type='FLOAT',domain='POINT')
 surface.data.foreach_set('value',np.array(part.tags,dtype=np.float32))
 me.materials.append(mat)
 obj=bpy.data.objects.new(name,me);library.objects.link(obj);templates[name]=obj
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=str(out/'town.glb'),export_format='GLB',use_selection=True,export_yup=True,export_attributes=True,export_texcoords=False,export_normals=False,export_vertex_color='MATERIAL',export_animations=False,export_cameras=False,export_lights=False)
# The alternate single-room renderer also needs a surface for the new
# lunch activity. Export this same Blender object, not a second design.
bpy.ops.object.select_all(action='DESELECT')
templates['deckTable'].select_set(True)
bpy.ops.export_scene.gltf(filepath=str(out/'deck-table.glb'),export_format='GLB',use_selection=True,export_yup=True,export_texcoords=False,export_normals=True,export_vertex_color='MATERIAL',export_animations=False,export_cameras=False,export_lights=False)
read('palette16')
library.hide_render=True;library.hide_viewport=True
# Single-location builds get the same physical display, bench and window.
# The full town does not pay for a duplicate shop front.
bakeryParts=[]
cells={}
for name,x,y,z,a in plan['items']:
 k='街区 %d · %d'%(x//48,z//48)
 if k not in cells:
  cells[k]=bpy.data.collections.new(k);sc.collection.children.link(cells[k])
 obj=templates[name].copy();cells[k].objects.link(obj);obj.location=C((x,y,z));obj.rotation_euler.z=a
# The legacy single-location camera has its own fixed local coordinate system.
for name,x,y,z,a in bakeryKit:
 obj=templates[name].copy();sc.collection.objects.link(obj);obj.location=C((x,y,z));obj.rotation_euler.z=a
 bakeryParts.append(obj)
# Export only the near surroundings for the alternate single-room renderer.
# These are the same vertex-coloured objects as the continuous street.
bpy.ops.object.select_all(action='DESELECT')
for tile in bakeryParts:tile.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(out/'bakery.glb'),export_format='GLB',use_selection=True,export_yup=True,export_attributes=False,export_texcoords=False,export_normals=True,export_vertex_color='MATERIAL',export_animations=False,export_cameras=False,export_lights=False)
for tile in bakeryParts:bpy.data.objects.remove(tile,do_unlink=True)
for name,x,y,z,a,span in plan['doors']:
 obj=templates[name].copy();sc.collection.objects.link(obj);obj.location=C((x,y,z));obj.rotation_euler.z=a
for name,x,y,z,a in plan['cats']:
 obj=templates[name].copy();sc.collection.objects.link(obj);obj.location=C((x,y,z));obj.rotation_euler.z=a
for x,y,z,a,X,Y,Z in plan['sparrows']:
 obj=templates['sparrow'].copy();sc.collection.objects.link(obj);obj.location=C((x,y,z));obj.rotation_euler.z=a
for walk in plan['promenades']:
 u,v=walk['path'][:2]
 obj=templates[walk['model']].copy()
 sc.collection.objects.link(obj);obj.scale=(walk['scale'],)*3
 obj.location=C([a+(c-a)*walk['start'] for a,c in zip(u,v)][:3])
 obj.rotation_euler.z=atan2(v[0]-u[0],v[2]-u[2])
workLayer=bpy.data.collections.new('街角 · 当班');sc.collection.children.link(workLayer)
for worker,where,name,x,y,z,a,scale in plan['work']:
 if worker=='teacher' and where=='library':continue
 obj=templates[name].copy();workLayer.objects.link(obj);obj.scale=(scale,)*3
 obj.location=C((x,y,z));obj.rotation_euler.z=a
schoolLife=bpy.data.collections.new('教室 · 上课');canteenLife=bpy.data.collections.new('食堂 · 午休')
for layer in [schoolLife,canteenLife]:sc.collection.children.link(layer)
for name,x,y,z,a in plan['schoolSeats']:
 obj=templates[name].copy();(schoolLife if name.startswith('pupil') else canteenLife).objects.link(obj)
 obj.location=C((x,y,z));obj.rotation_euler.z=a
canteenLife.hide_viewport=True;canteenLife.hide_render=True
# The editable assembly shows the club members at the start of practice.
trackLife=bpy.data.collections.new('陸上競技部 · 放課後');sc.collection.children.link(trackLife)
trackLife.hide_viewport=True;trackLife.hide_render=True
oval=plan['oval']
for name,scale,lane,distance,speed in oval['members']:
 r=oval['inside']+oval['lane']*(lane-.5);L=oval['straight']
 s=distance%(2*(L+pi*r))
 if s<pi*r:
  a=pi+s/r;dx=r*cos(a);dz=-L/2+r*sin(a)
 elif s<pi*r+L:a=0;dx=r;dz=-L/2+s-pi*r
 elif s<2*pi*r+L:
  a=(s-L-pi*r)/r;dx=r*cos(a);dz=L/2+r*sin(a)
 else:a=pi;dx=-r;dz=L/2-(s-2*pi*r-L)
 obj=templates[name].copy();trackLife.objects.link(obj);obj.scale=(scale,)*3
 obj.location=C((oval['x']+dx,.021,oval['z']+dz));obj.rotation_euler.z=-a
for t in plan['traffic']:
 obj=templates[t[0]].copy();sc.collection.objects.link(obj);obj.location=C((t[1],0,t[2]));obj.rotation_euler.z=t[3]
for name,x,y,z,a,u in plan['consist']:
 X,Z,A=survey['railOrigin']
 obj=templates[name].copy();sc.collection.objects.link(obj);obj.location=C((X+x*cos(A)+z*sin(A),y,Z-x*sin(A)+z*cos(A)));obj.rotation_euler.z=a+A
for screen in bpy.data.screens:
 for area in screen.areas:
  if area.type=='VIEW_3D':
   space=area.spaces.active;space.clip_end=3400;space.region_3d.view_location=C((-278,0,-51));space.region_3d.view_distance=916;space.shading.color_type='VERTEX';space.overlay.show_overlays=False
bpy.ops.wm.save_as_mainfile(filepath=str(out/'青庭町.blend'),compress=True)
print('TOWN',len(templates),len(plan['items']),len(plan['walls']),len(plan['sites']))
