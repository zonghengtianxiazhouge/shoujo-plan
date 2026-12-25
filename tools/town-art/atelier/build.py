"""Build the editable Aoniwa set in a NEW background Blender, never the live session."""
import bpy, math, random, numpy as np, json, os
from pathlib import Path
from math import sin,cos,pi,sqrt
from mathutils import Vector as V, Matrix
from contextlib import contextmanager
import sys
HERE=Path(__file__).resolve().parent
BASE=HERE.parents[2]
OUT=Path(os.getenv('ATELIER_OUT',str(BASE.parent/'模型'))).resolve()
OUT.mkdir(exist_ok=True,parents=True)
target=sys.argv[sys.argv.index('--')+1]
D=HERE/'media'
tmp=OUT/'textures';tmp.mkdir(exist_ok=True)
assert bpy.app.background and not bpy.data.filepath
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
sc.unit_settings.system='METRIC'
sc.name='青庭 | '+target
sc.view_settings.view_transform='Standard'
bpy.context.preferences.filepaths.save_version=0
bpy.context.preferences.filepaths.file_preview_type='NONE'
bpy.context.preferences.edit.use_global_undo=False
random.seed(4471)
r=random.uniform
pick=random.choice
def rgb(c):
 if isinstance(c,str): c=int(c,16)
 return tuple(((v/255+.055)/1.055)**2.4 if v>10 else v/3294.6 for v in ((c>>16)&255,(c>>8)&255,c&255))
def C(p):return (p[0],-p[2],p[1])
def col(n):
 global layer
 layer=bpy.data.collections.new(n);sc.collection.children.link(layer)
# Real texture assets, generated at modeling time and packed into the master.
def texture(key,ar,linear=False):
 h,w=ar.shape[:2]; im=bpy.data.images.new(key,width=w,height=h,alpha=False,float_buffer=False)
 if linear: im.colorspace_settings.name='Non-Color'
 rgba=np.ones((h,w,4),np.float32);rgba[:,:,:3]=ar
 im.pixels.foreach_set(rgba.flatten());im.update()
 im.filepath_raw=str(tmp/(key+'.png'));im.file_format='PNG';im.save()
 return im
def surface(kind):
 n=512;Y,X=np.mgrid[:n,:n]/n;gen=np.random.default_rng(3621)
 def noise(nx,ny,x=X):
  a=gen.random((ny,nx));xx=x*nx;yy=Y*ny
  i=np.floor(xx).astype(int)%nx;j=np.floor(yy).astype(int)%ny
  f=xx%1;f=f*f*(3-2*f);g=yy%1;g=g*g*(3-2*g)
  k=(i+1)%nx;l=(j+1)%ny
  return (1-f)*((1-g)*a[j,i]+g*a[l,i])+f*((1-g)*a[j,k]+g*a[l,k])-.5
 if kind=='oak':
  bent=X+.024*noise(6,2)+.008*noise(18,4)
  a=.12*noise(41,3,bent)+.18*noise(92,6,bent)+.13*noise(231,13,bent)+.019*np.sin(2*pi*46*bent)+.094*noise(413,94,bent)
 elif kind=='linen':
  a=.145*np.sin(X*2*pi*96)*np.cos(Y*2*pi*96)+.105*noise(83,74)+.09*noise(9,5)
 else:a=.061*noise(5,5)+.055*noise(26,26)+.044*noise(109,109)+.085*noise(409,409)+.037*noise(512,512)
 tint=texture(kind+'_albedo',np.clip(.849+a,.32,1)[:,:,None])
 d=np.stack((-(np.roll(a,-1,1)-np.roll(a,1,1)),-(np.roll(a,-1,0)-np.roll(a,1,0)),np.full_like(a,.57)),2)
 nm=texture(kind+'_normal',d/np.linalg.norm(d,axis=2,keepdims=True)*.5+.5,True)
 return tint,nm
exterior=target in ('street','field','rooftop')
tex={} if exterior else {k:surface(k) for k in ['oak','lime','linen']}
cache={}
def mat(c,kind='paint',raw=None,em=0,alpha=1.,vertex=False):
 if isinstance(c,bpy.types.Material):return c
 key=(c,kind,raw,em,alpha,vertex)
 if key in cache:return cache[key]
 m=bpy.data.materials.new((raw or kind)+'_'+str(c));cache[key]=m;
 nodes=m.node_tree.nodes; link=m.node_tree.links.new
 bs=next(o for o in nodes if o.type=='BSDF_PRINCIPLED')
 def node(t,x,y):
  a=nodes.new(t);a.location=(x,y);return a
 def image(im,x,y):
  t=node('ShaderNodeTexImage',x,y);t.image=im;return t
 color=rgb(c);m.diffuse_color=(*color,alpha)
 rough,metal,k,f={'wood':(.54,.012,'oak',.265),'plaster':(.91,0,'lime',.15),'stone':(.85,0,'lime',.39),'ceramic':(.265,.14,'lime',.06),'iron':(.377,.61,None,0),'brass':(.296,.73,None,0),'fabric':(.932,0,'linen',.168),'print':(.66,0,None,0),'bark':(.92,0,'oak',.62)}.get(kind,(.83,0,None,0))
 bs.inputs['Roughness'].default_value=rough;bs.inputs['Metallic'].default_value=metal
 bs.inputs['Base Color'].default_value=(*color,1);bs.inputs['Alpha'].default_value=alpha
 if alpha<1:m.surface_render_method='BLENDED'
 if vertex:
  v=node('ShaderNodeVertexColor',-450,320);v.layer_name='Color';link(v.outputs[0],bs.inputs[0])
 if k and not exterior:
  t=image(tex[k][0],-930,370);mul=node('ShaderNodeMix',-515,350);mul.data_type='RGBA';mul.blend_type='MULTIPLY';mul.inputs[0].default_value=1
  mul.inputs[7].default_value=(*[min(1,v*1.186) for v in color],1)
  link(t.outputs[0],mul.inputs[6]);link(mul.outputs[2],bs.inputs['Base Color'])
  nt=image(tex[k][1],-930,16);nm=node('ShaderNodeNormalMap',-515,15)
  nm.inputs['Strength'].default_value=f;link(nt.outputs[0],nm.inputs['Color']);link(nm.outputs[0],bs.inputs['Normal'])
 if raw:
  assert not exterior,'Exterior cannot load artwork: '+raw
  t=image(bpy.data.images.load(str(D/(raw+'.png')),check_existing=True),-670,350)
  link(t.outputs[0],bs.inputs['Base Color'])
  if em:link(t.outputs[0],bs.inputs['Emission Color'])
 if em:
  bs.inputs['Emission Color'].default_value=(*color,1);bs.inputs['Emission Strength'].default_value=em
 return m
def wood(c):return mat(c,'wood')
def stone(c):return mat(c,'stone')
def metal(c):return mat(c,'iron')
teal=wood('22525a');oak=wood('905537');dark=wood('53352a');cream=mat('efdfbd','plaster')
brass=mat('daa962','brass');iron=metal('263139');zinc=metal('63716e');lit=mat('ffd896','Lantern',em=2.2)
glass=mat('88adc2','ShopGlass',alpha=.194)
trans=Matrix.Identity(4)
@contextmanager
def part(x,y,z,yaw=0,tilt=0,lean=0):
 global trans
 old=trans
 trans=trans@Matrix.Translation((x,y,z))@Matrix.Rotation(yaw,4,'Y')@Matrix.Rotation(tilt,4,'X')@Matrix.Rotation(lean,4,'Z')
 try:yield
 finally:trans=old
def mesh(name,verts,faces,m,uv=None,k=0,smooth=False,colors=None,origin=None):
 me=bpy.data.meshes.new(name)
 pos=V(origin) if origin!=None else sum((V(p) for p in verts),V())/len(verts)
 obj=bpy.data.objects.new(name,me);layer.objects.link(obj);obj.location=C(trans@pos)
 rot=trans.to_3x3()
 me.from_pydata([C(rot@(V(v)-pos)) for v in verts],[],faces)
 me.materials.append(mat(m));me.update()
 if name=='山花':uv=[(verts[i][0]*.61,verts[i][1]*.61) for f in faces for i in f]
 if uv is not None:
  t=me.uv_layers.new(name='UVMap');t.data.foreach_set('uv',np.asarray(uv,dtype='f').ravel())
 if colors is not None:
  attr=me.color_attributes.new(name='Color',type='FLOAT_COLOR',domain='POINT');attr.data.foreach_set('color',np.column_stack((colors,np.ones(len(verts)))).astype('f').ravel())
 if name.startswith('Street_'):me.validate(clean_customdata=False)
 if smooth:me.polygons.foreach_set('use_smooth',np.ones(len(faces),dtype=bool))
 if k:
  be=obj.modifiers.new('Edge radius','BEVEL');be.width=k;be.segments=2;be.harden_normals=True
 return obj
def box(name,x,y,z,w,h,d,m,k=.003):
 vs=[(i*w/2,j*h/2,l*d/2) for l in [-1,1] for j in [-1,1] for i in [-1,1]]
 fs=[(4,5,7,6),(1,0,2,3),(5,1,3,7),(0,4,6,2),(6,7,3,2),(0,1,5,4)]
 uv=[];a,b=r(0,1),r(0,1);material=mat(m);scale=1.72 if material.name.startswith('plaster') else 1.04
 for j,f in enumerate(fs):
  for i in f:
   u,v=vs[i][2 if j in [2,3] else 0],vs[i][1 if j<4 else 2]
   if material.name.startswith('wood') and w>max(h,d):u,v=v,u
   uv.append((u/scale+a,v/scale+b))
 return mesh(name,[(i+x,j+y,l+z) for i,j,l in vs],fs,m,uv,min(k,min(w,h,d)*.25),origin=(x,y,z))
def printface(key,x,y,z,w,h,glow=.1,photo=None,m=None):
 if exterior and m is None:return relief(key,x,y,z,w,h,photo)
 u,v,s,t=0,0,1,1
 if photo!=None:
  u=(photo%3+.012)/3;v=(1-photo//3+.012)/2;s=.976/3;t=.976/2
 return mesh(key,[(x-w/2,y-h/2,z),(x+w/2,y-h/2,z),(x+w/2,y+h/2,z),(x-w/2,y+h/2,z)],[(0,1,2,3)],m or mat('ffffff','print',key,glow),[(u,v),(u+s,v),(u+s,v+t),(u,v+t)])
def lathe(name,x,y,z,prof,m,n=24):
 vs=[];faces=[];uv=[]
 for dy,a in prof:
  for j in range(n):vs.append((x+a*cos(j*2*pi/n),y+dy,z+a*sin(j*2*pi/n)))
 for i in range(len(prof)-1):
  for j in range(n):
   a=i*n+j;b=i*n+(j+1)%n
   faces.append((a,a+n,b+n,b));u=j/n;v=i/(len(prof)-1);t=(i+1)/(len(prof)-1)
   uv.extend([(u,v),(u,t),(u+1/n,t),(u+1/n,v)])
 for offset,step in [(0,1),((len(prof)-1)*n,-1)]:
  faces.append(tuple(offset+(j*step)%n for j in range(n)));uv.extend([(.5+.49*cos(j*2*pi/n),.5+.49*sin(j*2*pi/n)) for j in range(n)])
 o=mesh(name,vs,faces,m,uv,smooth=True,origin=(x,y,z))
 for p in list(o.data.polygons)[-2:]:p.use_smooth=False
 return o
def rod(a,b,R,m,tip=None,n=12,name='管件'):
 global trans
 v=V(b)-V(a)
 with part(*a):
  trans=trans@V((0,1,0)).rotation_difference(v).to_matrix().to_4x4()
  return lathe(name,0,0,0,[(0,R),(v.length,tip if tip!=None else R)],m,n)
def curve(name,pts,radius,m,taper=None):
 cu=bpy.data.curves.new(name,'CURVE');cu.dimensions='3D';cu.resolution_u=4;cu.bevel_depth=radius;cu.bevel_resolution=1;cu.use_fill_caps=True
 sp=cu.splines.new('BEZIER');sp.bezier_points.add(len(pts)-1)
 for j,p in enumerate(sp.bezier_points):
  p.co=C(trans@V(pts[j]));p.handle_left_type=p.handle_right_type='AUTO';p.radius=taper[j] if taper else 1.
 cu.materials.append(mat(m));o=bpy.data.objects.new(name,cu);layer.objects.link(o);return o
def frame(name,x,y,z,w,h,t,d,m):
 for i in [-1,1]:
  box(name,x+i*(w-t)/2,y,z,t,h,d,m)
  box(name,x,y+i*(h-t)/2,z,w-2*t,t,d,m)
def cloth(name,nu,nv,fn,m):
 vs=[fn(i/nu,j/nv) for j in range(nv+1) for i in range(nu+1)]
 fs=[];uv=[]
 for j in range(nv):
  for i in range(nu):
   p=i+j*(nu+1);fs.append((p,p+nu+1,p+nu+2,p+1))
   uv.extend([(i/nu,1-j/nv),(i/nu,1-(j+1)/nv),((i+1)/nu,1-(j+1)/nv),((i+1)/nu,1-j/nv)])
 return mesh(name,vs,fs,m,uv,smooth=True)

# Native plant meshes with folded blades and depth-tinted vertex colours.
plant=mat('ffffff','Foliage',vertex=True)
greens=list(map(rgb,['275449','42693c','54783c','749643','5c833a','48713c','9aa94c']))
violet=list(map(rgb,['7594d8','8688ca','bfb6e6','9279b4','6288c9','d1d5ff']))
corals=list(map(rgb,['f7c783','cf6457','fff5dc','df7a74']))
def tint(c,k):return tuple(min(1,k*a) for a in c)
class Spray:
 def __init__(self):self.v=[];self.f=[];self.c=[]
 def leaf(self,p,size,w,c,a,e,b=0,petal=False):
  v=V((cos(a)*cos(e),sin(e),sin(a)*cos(e)));s=V((-sin(a),0,cos(a)))
  s=(s*cos(b)+v.cross(s)*sin(b))*w
  p=V(p);i=len(self.v)
  if petal:
   self.v.extend([p,p+s+v*size*.68,p+v*size,p-s+v*size*.68])
   self.f.append((i,i+1,i+2,i+3));self.c.extend([tint(c,.61),c,c,c])
  else:
   self.v.extend([p+v*(size*.58),p+s,p+V((0,size*.092,0)),p-s,p-v*(size*.42)])
   self.f.extend([(i,i+1,i+2),(i+2,i+1,i+4),(i,i+2,i+3),(i+3,i+2,i+4)])
   self.c.extend([c,c,tint(c,1.12),c,tint(c,.72)])
 def finish(self,n):
  if self.v:mesh(n,self.v,self.f,plant,colors=self.c,smooth=True)
def bush(x,y,z,R,H,N,fl=False):
 b=Spray();f=Spray()
 for i in range(N):
  u=r(0,2*pi);v=r(-.32,1.54);d=R*cos(v)*r(.27,1.07);h=sin(v)
  b.leaf((x+cos(u)*d,y+H*h*r(.55,1.08),z+sin(u)*d*.87),r(.071,.183),r(.019,.049),tint(pick(greens),.46+.49*h+r(0,.22)),u,r(-1,.98),r(-1,1))
 b.finish('花叶')
 if fl:
  for j in range(7):
   u=2.4*j;v=r(.26,1.37);q=R*r(.204,.291)
   base=V((x+cos(u)*R*cos(v),y+sin(v)*H,z+sin(u)*R*cos(v)*.82))
   colour=pick(corals if H<.3 else violet)
   for i in range(35):
    a=i*2.399;e=math.asin(i/30-.16);t=r(.05,.48)
    c=tuple(((1-t)*k+t*.93)*(.82+sin(e)*.25) for k in colour)
    pos=base+V((cos(a)*cos(e),sin(e),sin(a)*cos(e)))*q*r(.83,1)
    for k in range(4):f.leaf(pos,q*.273,q*.124,c,a+k*pi/2,r(-.35,.7),r(-.9,.9),True)
  f.finish('绣球花')
def tree(x,z,H,s,front):
 def pt(a,b,c):return V((x+a*s,b*H,z+c))
 bark=mat('654c40','bark')
 # Vertical bark grain follows the fluted trunk instead of wrapping in rings.
 vs=[];fs=[];uv=[];sides=36
 for j in range(25):
  t=j/24;centre=pt(.065*sin(t*3.72)-.122*t**4,t*.628,.05*sin(t*2.2))
  for i in range(sides):
   a=2*pi*i/sides
   R=(.157-.091*t+.053*math.exp(-t*15))*(1+.065*sin(7*a+3*t)+.023*cos(13*a-7*t))
   vs.append(centre+V((R*cos(a),0,R*sin(a))))
   if j>0:
    k=(j-1)*sides+i;l=(j-1)*sides+(i+1)%sides;fs.append((k,k+sides,l+sides,l))
    u=i/sides;v=(j-1)/18;uv.extend([(u,v),(u,v+1/18),(u+1/sides,v+1/18),(u+1/sides,v)])
 mesh('樟树主干',vs,fs,bark,uv,smooth=True)
 bark=mat('5b443b','Branches')
 b=Spray()
 # Preserve the prop layout while giving the two balcony trees articulated
 # twigs and smaller leaves seen close up in the moving window shot.
 sprig=Batch('Twig')
 for i in range(7):
  a=i*2.399
  curve('根系',[pt(cos(a)*.29,.006,sin(a)*.28),pt(cos(a)*.142,.046,sin(a)*.141),pt(.042,.163,.048)],.051,bark,[1.25,.88,.24])
  elbow=pt(cos(a)*r(.24,.72),r(.487,.72),sin(a)*r(.32,.67))
  curve('主枝',[pt(.067-.022*i,.292+.026*i,.042),elbow],.068,bark,[1,.51])
  for j in range(6):
   u=a+r(-1.03,1.03);R=r(.53,2.26)
   t=pt(cos(u)*R-.397,r(.768,1.152)-R*.056,sin(u)*R*.74)
   kink=elbow.lerp(t,.51);kink.y-=.117
   curve('末枝',[elbow,kink,t],.034,bark,[1,.49,.13])
   colour=pick(greens);L=r(.57,1.083)
   for k in range(168 if front else 85):
    q=r(0,pi*2);w=r(-1,1);radius=L*r(.393,1.14)*sqrt(1-w*w);h=t.y+w*.531
    tone=tint(pick([colour,pick(greens)]),.55+(h/H-.57)*1.1+w*.218)
    leafx=t.x+radius*cos(q);leafz=t.z+radius*sin(q)
    length=r(.121,.295);width=r(.029,.065);el=r(-1,.74);roll=r(-1.05,1.05)
    if target!='room':
     b.leaf((leafx,h,leafz),length,width,tone,q,el,roll)
    elif k%5==0:
     end=V((leafx,h,leafz))
     sprig.taper(t,end,.009,.002,'6d5940',4)
     for l in range(9):
      aa=q+(-1)**l*(1.28-.085*l)
      size=length*(.57+.134*sin(q+l));e=.57*el+.48*cos(q*11.+l)
      v=V((cos(aa)*cos(e),sin(e),sin(aa)*cos(e)))
      base=t.lerp(end,.41+l*.074)
      b.leaf(base+v*size*.42,size,width*.514,tint(tone,.73+.064*l),aa,e,roll+.373*sin(l))
 if sprig.v:mesh('叶梗',sprig.v,sprig.f,bark)
 b.finish('樟树冠')

def pot(x,y,z,b,H,flower=True,colour='b77455'):
 m=mat(colour,'ceramic')
 lathe('陶钵',x,y,z,[(0,b*.68),(.04*b,b*.72),(b*.91,b*.97),(b*.92,b*1.05),(1.1*b,b*1.07),(1.12*b,b*.94),(b*.97,b*.91)],m,20)
 lathe('盆土',x,y+b,z,[(0,b*.9),(.044*b,b*.91)],'43352c',20)
 with part(x,y+b*1.24,z):
  global trans
  trans=trans@Matrix.Scale(min(1,b/.19),4)
  bush(0,0,0,max(b,.19)*1.46,H/min(1,b/.19),144,flower)
def vine(x,y,z,l,n,seed):
 rng=random.Random(seed)
 b=Spray()
 for k in range(n):
  xx=x+rng.uniform(-.09,.09);zz=z+rng.uniform(-.04,.04);H=rng.uniform(.48,1)*l
  pts=[(xx+.038*sin(j*1.61+k),y-H*j/7,zz+.025*sin(j*.76)) for j in range(8)]
  curve('常春藤',pts,.0028,'52652e')
  for j in range(14):
   i=j//2;p=V(pts[i]).lerp(V(pts[i+1]),.5*(j%2))
   a=j*2.39+k
   b.leaf(p+V((.03*cos(a),-.02,.03*sin(a))),rng.uniform(.069,.126),rng.uniform(.019,.043),pick(greens),a,r(-1.2,.19),r(-1,1))
 b.finish('垂叶')
def postcard(x,y,z,w,k,yaw=0,tilt=0,lean=0,framed=False):
 with part(x,y,z,yaw,tilt,lean):
  h=w*1.14
  box('相纸',0,0,0,w,h,.005,'fcefd6',.001)
  if framed:
   box('相框',0,0,-.013,w*1.1,h*1.1,.018,dark)
   frame('镶边',0,0,.001,w*1.096,h*1.096,w*.044,.014,brass)
  printface('prints',0,h*.036,.003,w*.88,w*.89,.205,photo=k)
def shelf(x,y,z,w,m=oak):
 box('壁架',x,y,z,w,.033,.228,m,.006)
 for s in [-1,1]:
  u=x+s*(w*.5-.064)
  box('角码',u,y-.105,z-.098,.035,.18,.018,iron)
  rod((u,y-.186,z-.093),(u,y-.022,z+.083),.008,brass)
def tiles(x0,y0,z,w,h,n,m,colors):
 box('灰缝',x0+w/2,y0+h/2,z-.011,w,h,.01,stone('bda993'))
 for j in range(m):
  for i in range(n):
   box('釉砖',x0+(i+.5)*w/n,y0+(j+.5)*h/m,z,w/n-.003,h/m-.003,.016,mat(pick(colors),'ceramic'),.002)
def placard(key,x,y,z,w,h,c='405654',yaw=0):
 with part(x,y,z,yaw):
  box('看板',0,0,-.021,w+.036,h+.036,.037,wood(c),.007)
  printface(key,0,0,.001,w,h,.19)
def wire(pts,m=iron,th=.006):
 curve('线',pts,th,m)
def drops(x,y,z,count,span):
 pts=[(x+span*i/8,y-.143*sin(pi*i/8),z) for i in range(9)]
 wire(pts,dark,.003)
 for i in range(count):
  a=(i+.5)/count
  lathe('暖灯',x+span*a,y-.143*sin(pi*a),z,[(-.062,.007),(-.051,.018),(-.028,.018),(-.018,.01)],lit,12)
  rod((x+span*a,y-.143*sin(pi*a),z),(x+span*a,y-.143*sin(pi*a)-.021,z),.009,brass)

# Small repeatable props modelled in metres; no game-time prop primitives.
honey=wood('ae6d43');maple=wood('cb9061');cedar=wood('71422c');smoke=wood('344c50')
chalk=mat('f4e7cc','plaster');creamware=mat('e4dbc7','ceramic')
aqua=mat('447676','ceramic');clothlight=mat('f6e1b9','fabric')
paper='ebd8b0'
def paperback(x,y,z,i,w=.032,h=.208,d=.152,slant=0):
 with part(x,y,z,lean=slant):
  matid=mat('ffffff',raw='spines',em=.045)
  box('书芯',0,h/2,0,w*.87,h-.004,d-.008,paper,.001)
  for s in [-1,1]:box('封面',s*(w-.002)/2,h/2,0,.002,h,d,['334955','496b6b','8c4c36','a86a47'][i%4],0)
  u=(i%16)/16+.0002
  mesh('书脊', [(-w/2,0,d/2),(w/2,0,d/2),(w/2,h,d/2),(-w/2,h,d/2)],[(0,1,2,3)],matid,[(u,0),(u+.062,0),(u+.062,1),(u,1)])
def books(x,y,z,n):
 for i in range(n):
  h=pick([.181,.22,.217,.202,.238,.24]);w=r(.024,.037)
  paperback(x+w*.5,y,z+r(-.009,.009),random.randrange(16),w,h)
  x+=w+.001
def stack(x,y,z,n=3):
 for i in range(n):
  with part(x,y+.017+i*.035,z,r(-.125,.125)):
   box('纸叠',0,0,0,.232,.028,.162,paper,.002)
   ink=pick(['294951','923c2d','c09c5e','376469'])
   for s in [-1,1]:box('硬壳',0,s*.015,0,.236,.003,.166,ink,.001)
   box('书背',0,0,.082,.235,.032,.006,ink)
   for s in [-1,1]:box('金带',s*.096,0,.086,.005,.028,.002,brass)
def daisy(hue):
 b=Spray()
 for i in range(14):
  a=i*2*pi/14
  d=V((cos(a),0,sin(a)));s=V((-sin(a),0,cos(a)))
  c=rgb(hue)
  t=.003*sin(i*2.82)
  for j,(u,w,h) in enumerate([(.005,.001,.003),(.017,.005,.001),(.031,.006,.005),(.039,.004,.01),(.041,.0008,.011)]):
   for k in [-1,0,1]:
    b.v.append(d*u+s*k*w+V((0,h+abs(k)*.0018+t*j*.25,0)));b.c.append(tint(c,.53+.114*j))
    ii=len(b.v)-1
    if j and k>-1:b.f.append((ii-4,ii-1,ii,ii-3))
 b.finish('花瓣')
 lathe('花芯',0,0,0,[(-.006,.008),(.002,.011),(.009,.006)],'c88426',16)
 for j in range(9):
  a=j*2*pi/9
  lathe('花蕊',.006*cos(a),.007,.006*sin(a),[(0,.0015),(.003,.0007)],'ffbd35',5)
def sunflowers(x,y,z,size,heads=7):
 global trans
 with part(x,y,z):
  trans=trans@Matrix.Scale(size,4)
  lathe('花器',0,0,0,[(0,.053),(.008,.056),(.068,.065),(.107,.048),(.138,.029),(.154,.031),(.157,.026),(.144,.024)],aqua,32)
  b=Spray()
  for i in range(heads):
   a=i*2.4;u=.082*cos(a);v=.078*sin(a);h=r(.202,.34)
   wire([(0,.087,0),(.014*cos(a),.162,.014*sin(a)),(u,h,v)],'537143',.0017)
   for j in range(3):b.leaf((u*.57,h*.748+j*.011,v*.61),.09,.016,pick(greens),a+j*2.5,r(-.5,1),.23)
   with part(u,h,v,a,.77+sin(i*6)*.36):daisy(pick(['fff8de','ffebc1','ffdf83']))
  b.finish('野菊')
def lantern(x,y,z):
 lathe('玻璃小灯',x,y,z,[(0,.039),(.009,.052),(.027,.057),(.132,.057),(.143,.051),(.147,.036)],lit)
 for h in [.012,.128]:lathe('边',x,y+h,z,[(0,.058),(.007,.058)],brass)
exec(compile((HERE/'bay.py').read_text(encoding='utf8'),'bay.py','exec'))
def railing(x,y,z,w):
 for j in range(1+round(w/.134)):
  u=x-w/2+w*j/round(w/.134)
  box('细桩',u,y+.524,z,.025,.985,.026,smoke,.002)
 for v in [.135,1.005]:box('扁铁',x,y+v,z,w,.039,.05,iron)
 box('扶手',x,y+1.043,z,w+.04,.038,.068,cedar,.007)
def mug(x,y,z):
 with part(x,y,z,1.019):
  lathe('石瓷杯',0,0,0,[(0,.028),(.006,.029),(.009,.037),(.062,.046),(.084,.046),(.088,.043),(.086,.04),(.06,.04)],creamware,40)
  lathe('青釉圈',0,0,0,[(.012,.038),(.018,.0393)],aqua,40)
  lathe('淡茶',0,0,0,[(.064,.041),(.068,.0415)],mat('904514','ceramic'),40)
  wire([(.041,.069,0),(.068,.078,0),(.076,.05,0),(.060,.024,0),(.039,.024,0)],creamware,.005)
  wire([(-.017,.069,.011),(-.034,.088,.027),(-.038,.081,.03),(-.047,.037,.033)],'f6ddad',.0006)
  with part(-.047,.033,.032,-.72):box('茶牌',0,0,0,.016,.019,.001,'7c924f',0)
def blinds(x0,y,z,width,h,n):
 for i in range(n):
  with part(x0,y-i*h/n,z,tilt=.38):box('百叶',0,0,0,width,.007,h/n*1.03,honey,.002)
 for s in [-.41,.41]:box('拉带',x0+width*s,y-h*.5,z,.007,h,.008,cream)

def school_window(width,z,base,canteen=False):
 city()
 for i in [-1,1]:
  with part(i*width*.795,-2.834,z-3.511):tree(0,0,5.161,i,False)
 for i in range(3):
  wire([(-22,1.451+i*.292,z-10.52),(-6,1.021+i*.271,z-13.421),(19,1.557+i*.311,z-14.201)],iron,.007)
 for x in [-9.412,8.47]:
  rod((x,-6,z-13.888),(x,2.884,z-13.888),.069,zinc)
  for y in [2.333,2.615]:rod((x-.665,y,z-13.888),(x+.665,y,z-13.888),.026,zinc)
 # Thin waxed-oak trim and brass locks on the original wet glass.
 box('窗台',0,base,z+.064,width*2,.043,.386,maple,.003)
 box('收边',0,base-.037,z+.23,width*2,.051,.039,cedar,.002)
 n=round(width*2/1.917)
 for i in range(n):
  w=width*2/n;x=-width+i*w
  for j in range(6):
   box('榫接板',x+(j+.5)*w/6,base*.483,z+.069,w/6-.003,base-.034,.043,wood(pick(['6c6353','69706a','756659','776957'])),.002)
  if i%2:blinds(x+w*.5,2.773,z+.091,w-.035,.473,11)
  if i>0:
   box('竖档',x,(base+2.766)/2,z+.031,.028,2.77-base,.078,smoke)
   rod((x,1.295,z+.088),(x,1.358,z+.088),.012,brass)
  box('横档',x+w/2,2.184,z+.064,w,.037,.062,smoke)
  box('亮边',x+w/2,2.205,z+.096,w,.009,.02,honey)
 for i,u in enumerate([-.784,-.185,.386,.843]):
  x=u*width
  pot(x,base+.023,z+.119,.081,r(.09,.19),i%2==0,pick(['b3634b','ab8769','b4ab92']))
  if i in [1,3]:vine(x,base+.111,z+.262,.362,4,98+i)
 for i in [-1,1]:
  cloth('白纱',48,24,lambda u,t:(i*(width*.898-u*(.655+.176*sin(5*t))-.24*t*t),2.778-t*(2.23-base)+t*.016*sin(27*u),z+.185+.046*cos(u*42+2*t)+.157*t**3),mat('fff3df','Voile',alpha=.395))
 box('压底',0,.057,z+.146,width*2,.119,.061,cedar)
 # Two low tiled roofs close the foreground, clear of the sun into class.
 for i in [-1,1]:
  with part(i*6.61,-1.516,z-9.947,-.131):
   box('灰泥',0,-2.08,0,9.229,4.119,4.232,cream)
   for s in [-1,1]:
    with part(0,.259,1.095*s,tilt=.351*s):
     box('青瓦',0,0,0,9.866,.123,2.421,smoke)
     for j in range(24):box('扣盖',-4.797+j*.416,.074,0,.061,.031,2.42,smoke)
def blossoms():
 global greens
 greens=list(map(rgb,['8e4858','dc8b93','ffd7d0','faafa2','e69a9b','e299a6','ffbfa7','f8b8c3']))
def garden(x,y,z,n=4):
 with part(x,y,z):
  for j in range(n):
   a=j*.899
   box('石砌',a,.197,0,.89,.369,.571,stone('b1a595'),.013)
   box('盆沿',a,.376,0,.894,.048,.594,stone('cdbea3'),.009)
   box('土',a,.405,0,.826,.012,.508,stone('514437'))
   bush(a,.491,.05,.427,r(.326,.537),238,j%2==0)
def flyer(x,y,z,k=0):
 with part(x,y,z,lean=r(-.097,.08)):
  box('传单',0,0,0,.231,.311,.004,paper,0)
  printface('prints',0,.037,.003,.215,.202,.145,k)
  for j in range(6):box('字行',0,-.087-.009*j,.004,r(.091,.186),.003,.001,iron,0)
  rod((0,.124,.005),(0,.124,.017),.009,brass)

if exterior:
 exec(compile((HERE/'lettering.py').read_text(encoding='utf8'),'lettering.py','exec'))
# Build the enhancement collection against the game's real asset. Do not
# re-export base animation channels, camera blockers or the navigation proxy.
exec(compile((HERE/(target+'.py')).read_text(encoding='utf8'),target+'.py','exec'))
if target in ('street','field'):
 with part(19. if target=='street' else 0.,0.,0.):
  cloudscape(random.Random(75).uniform,True)
for obj in list(sc.objects):obj['atelier']=True
bpy.ops.import_scene.gltf(filepath=str(BASE/'assets/life3d/places'/(target+'.glb')),import_shading='NORMALS')
col('00 | 原场景 · 定位参照 · 不重复导出')
for obj in list(sc.objects):
 if obj.get('atelier'):continue
 for co in list(obj.users_collection):co.objects.unlink(obj)
 layer.objects.link(obj);obj.hide_select=True
 if target in ('classroom','canteen','library','rooftop') and obj.name=='Outside':obj.hide_viewport=obj.hide_render=True
 if target in ('street','rooftop') and obj.type=='MESH':
  import bmesh
  name=obj.name
  def mask(f):
   x,nz,y=obj.matrix_world@f.calc_center_median();z=-nz
   if target=='rooftop':
    return (z< -14 and y> -7) or (name in ('Leaf','Studio') and -4.23<z< -3.4 and -4.01<x< -2.302 and y<1.)
   if 2.4<z<14.15 and abs(x-33)<4.39:return True
   if 1.2<z<7.51 and 26<x<39.74 and name in ('Leaf','Scenery','Outside') and y>1.31:return True
   if 1.2<z<5.75 and abs(x-33)<6.38 and y>.17 and name in ('Scenery','Leaf','WoodX','WoodY','WoodZ'):return True
   if 2.52<z<5.4 and abs(x-33)<5.72 and y>.17 and name!='Metal' and x>27.36:return True
   return 2.5<z<5.4 and abs(x-33)<5.72 and name=='Metal' and y<1.56
  bm=bmesh.new();bm.from_mesh(obj.data)
  bmesh.ops.delete(bm,geom=[f for f in bm.faces if mask(f)],context='FACES')
  bm.to_mesh(obj.data);bm.free()
 if target=='room' and obj.type=='MESH':
  import bmesh
  name=obj.name
  if name in ['Outside','LampCity','Leaf','WindowFrame','Curtain','Cloth','Display']:obj.hide_viewport=obj.hide_render=True
  elif not name.startswith(('SleepingDuvet','BeddingCover','ClockHour','ClockMinute','BathDoor','RainWindow','Ceiling')):
   # Keep only the south service area, working inset and the physical linens in the reference.
   bm=bmesh.new();bm.from_mesh(obj.data)
   def keep(f):
    x,nz,y=obj.matrix_world@f.calc_center_median();z=-nz
    if name=='Fabric' and .936<x<2 and -2.53<z<-.4 and .22<y<.661:return True
    if z<-.794:return False
    if name=='WoodZ' and y<.015:return False
    if name=='Fabric' and abs(x)<1.16 and y<.03:return False
    return True
   bmesh.ops.delete(bm,geom=[f for f in bm.faces if not keep(f)],context='FACES')
   bm.to_mesh(obj.data);bm.free()
spots=json.loads((BASE/'assets/life3d/places.json').read_text(encoding='utf8'))['places']
anchor=spots[target]['anchors'][dict(room='desk',classroom='desk',library='desk',canteen='table',field='track',rooftop='bench').get(target,'default')]
if target=='street':anchor.update(camera=(36.69,1.21,-1.093),target=(32.824,1.866,6.027),fov=37)
if target=='room':anchor.update(camera=(-2.258,1.106,-.42),target=(-1.639,1.038,-1.728),fov=43)
col('99 | 机位与预览光')
cam=bpy.data.cameras.new('游戏机位');cam.sensor_fit='VERTICAL';cam.angle_y=math.radians(anchor['fov']);cam.clip_start=.018
co=bpy.data.objects.new('朝仓澪',cam);layer.objects.link(co);co.location=C(anchor['camera']);sc.camera=co
co.rotation_euler=(V(C(anchor['target']))-co.location).to_track_quat('-Z','Y').to_euler()
sun=bpy.data.lights.new('日照','SUN');sun.energy=3.3;sun.color=(1,.83,.64);sun.angle=.064
so=bpy.data.objects.new('日照',sun);layer.objects.link(so);so.rotation_euler=V(C((-.623,-.782,.62))).to_track_quat('-Z','Y').to_euler()
sc.world=bpy.data.worlds.new('天光');sc.world.color=(.43,.53,.68)
sc.render.resolution_x=1920;sc.render.resolution_y=1080
for screen in bpy.data.screens:
 for a in screen.areas:
  if a.type=='VIEW_3D':
   space=a.spaces.active;space.region_3d.view_perspective='CAMERA';space.shading.color_type='TEXTURE';space.overlay.show_overlays=False
bpy.ops.object.select_all(action='DESELECT');bpy.context.view_layer.update()
if exterior:bpy.data.fonts.remove(letter_font)
bpy.ops.file.pack_all()
print('Objects',len(sc.objects),'materials',len(bpy.data.materials))
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/(target+'.blend')),compress=True)
