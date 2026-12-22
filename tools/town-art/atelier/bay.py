"""青庭湾. All vertices (including lamps, whitecaps and cumulus) are made here
in Blender. No image, UV, billboard, panorama or screen-aligned object.
Dimensions are in stage units; the small port is a forced-perspective miniature.
Loaded in build.py's modelling namespace.
"""
class Batch:
 def __init__(self,kind):
  self.v=[];self.f=[];self.c=[];self.kind=kind
 def add(self,vs,fs,tone):
  n=len(self.v);self.v.extend(vs)
  self.f.extend(tuple(i+n for i in f) for f in fs)
  self.c.extend(tone if isinstance(tone,list) else [rgb(tone) if isinstance(tone,str) else tone]*len(vs))
 def obj(self,name,soft=False):
  if self.v:
   # The blocks decrease in size shoreward. Lift the distant water,
   # islands and piers together so they meet the true perspective horizon
   # within the stage camera's finite clip range.
   def place(p):
    x,y,z=p
    if self.kind!='Cloud':
     f=min(1.,max(0.,(math.hypot(x*.632,z)-49.)/49.))
     y+=5.31*(f*f*(3-2*f))
    return (x,y,z)
   self.v=[place(p) for p in self.v]
   obj=mesh(name,self.v,self.f,mat('ffffff','Bay'+self.kind,vertex=True),colors=self.c,smooth=soft,origin=(0,0,0))
   obj['landscape']=True
   self.v=[];self.f=[];self.c=[]
   return obj
 def cloud_bank(self,i,scale):
   # Fuse the cauliflower lobes into one continuous surface. Blender's
   # OpenVDB remesh closes intersections and removes the buried faces.
   ob=self.obj('积云 %02d'%i,True)
   ob.data.remesh_voxel_size=scale*.083
   ob.data.use_remesh_preserve_attributes=False
   with bpy.context.temp_override(active_object=ob,object=ob,selected_editable_objects=[ob],selected_objects=[ob]):
    bpy.ops.object.voxel_remesh()
    mod=ob.modifiers.new('柔化','SMOOTH');mod.factor=.81;mod.iterations=3
    bpy.ops.object.modifier_apply(modifier=mod.name)
    mod=ob.modifiers.new('云缘','DECIMATE');mod.ratio=.468
    bpy.ops.object.modifier_apply(modifier=mod.name)
   me=ob.data
   assert len(me.vertices)>50
   me.polygons.foreach_set('use_smooth',np.ones(len(me.polygons),dtype=bool))
   co=np.empty((len(me.vertices),3),dtype='f')
   me.vertices.foreach_get('co',co.ravel())
   h=co[:,2]
   light=np.clip((h-h.min())/(h.max()-h.min()),0.,1.)**.741
   tint=.41+.59*light
   attr=me.color_attributes.get('Color') or me.color_attributes.new(name='Color',type='FLOAT_COLOR',domain='POINT')
   attr.data.foreach_set('color',np.column_stack((tint,tint,tint,np.ones(len(tint)))).astype('f').ravel())
   me.update()
 def block(self,x,y,z,w,h,d,c,a=0):
  # Stacked courses, each with its own heel darkening.
  ca,sa=cos(a),sin(a)
  vs=[(x+u*ca+v*sa,y+j*h,z-u*sa+v*ca) for j in (0,1) for u,v in [(-w/2,d/2),(w/2,d/2),(w/2,-d/2),(-w/2,-d/2)]]
  c=rgb(c) if isinstance(c,str) else c
  self.add(vs,[(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7),(4,5,6,7),(0,3,2,1)],[tint(c,.73)]*4+[c]*4)
 def taper(self,p,q,w,e,c,n=6):
  p,q=V(p),V(q);axis=(q-p).normalized()
  a=axis.orthogonal().normalized();b=axis.cross(a)
  ring=[a*cos(i*2*pi/n)+b*sin(i*2*pi/n) for i in range(n)]
  self.add([o+k*v for o,k in [(p,w),(q,e)] for v in ring],[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]+[tuple(range(n,2*n))],c)
 def lump(self,x,y,z,s,h,d,c,n=8,m=5,seed=0):
  vs=[];cs=[];fs=[]
  for j in range(m+1):
   v=j*pi/m-pi/2
   for i in range(n):
    a=i*2*pi/n
    k=1+.072*sin(3*a+seed+v)+.093*cos(5*a+2*v+seed)
    if self.kind=='Cloud':k+=.073*sin(8*a+4*v+seed)+.067*cos(5*v+.71*seed)+.057*cos(a*3+8*v)
    elif self.kind=='Grove':k+=.139*sin(7*a+v*4+seed)
    vs.append((x+s*cos(a)*cos(v)*k,y+h*sin(v)*(1.+.185*cos(seed+a)*cos(v)+.053*sin(4*a)*cos(v)),z+d*sin(a)*cos(v)*k))
    cs.append(tint(c,.43+.565*((sin(v)+1)*.5)**.73))
    if j<m:
     l=j*n+i;o=j*n+(i+1)%n
     fs.append((l,l+n,o+n,o))
  self.add(vs,fs,cs)

def bay():
 # Use an isolated stream: adding a boat must never move a prop indoors.
 rng=random.Random(7119);u=rng.uniform;choose=rng.choice
 sea=-6.49
 port=Batch('Port');trees=Batch('Grove');light=Batch('Light')
 hills=Batch('Ridge');water=Batch('Water')
 col('50 | 青庭湾 · 坡道与民居')
 wall=['fde9c7','e9ccb0','cad8df','f5dbbc','ebb996','f6f1e7','b0c7ce','c9957c']
 roofs=['39768b','457086','24516d','ad594c','7a7082','465779','ce6847','597b8d','4a6a7f']
 leaf=list(map(rgb,['218077','488354','749946','467651','459573','86a854']))
 def garden(x,y,z,s):
  for j in range(3):
   w=s*u(.64,1.21)
   trees.lump(x+u(-.51,.55)*s,y+u(.36,.85)*s,z+u(-.5,.48)*s,w,u(.61,1.08)*w,w*.893,choose(leaf),9,6,j)
 def home(x,z,y,w,d,stories,a,high):
  ca,sa=cos(a),sin(a)
  def xy(t,v):return x+ca*t+sa*v,z-sa*t+ca*v
  def course(t,h,v,W,H,D,c,batch=port):
   X,Z=xy(t,v);batch.block(X,y+h,Z,W,H,D,c,a)
  floor=.669 if high else .751
  H=stories*floor
  course(0,-.34,0,w,H+.34,d,choose(wall))
  for j in range(stories):
   h=j*floor
   n=max(2,round(w/.705))
   for k in range(n):
    t=((k+.5)/n-.5)*w
    glass=choose(['90c2ca','6498b1','416083','284f70','6991ab'])
    course(t,h+.268,d/2+.018,w*.68/n,.368,.048,glass)
    if u(0,1)<.67:
     course(t,h+.287,d/2+.044,w*.58/n,.317,.009,choose(['ffefae','ffd483','f5feff','ee9b68']),light)
    if z> -28:course(t,h+.262,d/2+.053,.027,.393,.019,'e5dac1')
   if high or j==1:
    course(0,h+.178,d/2+.076,w*.967,.071,.23,'eee2cf')
    if high:course(0,h+.409,d/2+.185,w*.966,.108,.051,'8f9aa6')
   for k in [-1,1]:
    course(k*(w/2+.013),h+.291,.136,.032,.316,d*.405,'486884')
   if j>=1 and z>-30.:
    for k in [-.42,-.26,-.088,.088,.26,.42]:course(k*w,h+.192,d*.5+.18,.023,.25,.035,'273d5e')
    course(0,h+.44,d*.5+.18,w*.88,.028,.031,'37486a')
  if high:
   course(0,H,0,w+.201,.092,d+.193,'887b7a')
   course(0,H+.093,0,w+.052,.042,d+.045,'d8dfd0')
   course(-w*.18,H+.112,.186,w*.39,.431,d*.401,'e8cfb4')
   course(-w*.18,H+.552,.186,w*.422,.046,d*.451,'57707d')
   course(.29*w,H+.133,.079,.062,.87,.077,'667089')
  else:
   c=choose(roofs)
   for s in [-1,1]:
    # Solid pitched roof including eaves and ridge.
    def pt(t,h,v):
     X,Z=xy(t,v);return X,y+h,Z
    hw=w*.541;hd=d*.565*s
    if s<0:top=H+u(.432,.572)
    vs=[pt(q*hw,h,v) for h,v in [(H,hd),(top,0),(H-.101,hd),(top-.101,0)] for q in [-1,1]]
    port.add(vs,[(0,1,3,2),(4,6,7,5),(4,5,1,0),(0,2,6,4),(3,1,5,7)],c)
    if z> -45:
     for k in [-.857,-.428,0,.428,.857]:
      port.taper(pt(hw*k,H+.009,hd),pt(hw*k,top+.009,0),.019,.019,'9b9186',4)
   course(0,top-.051,0,w*1.096,.097,.123,c)
   if z>-48:
    course(0,H-.074,d*.574,w*1.104,.081,.067,'3e4a5b')
    course(w*.461,-.017,d*.533,.038,H,.046,'87959c')
    if sin(x*23.+z)>.23:
     course(-.251*w,H+.16,.276,.446,.327,.287,'ac9483')
     course(-.251*w,H+.493,.276,.494,.064,.346,'516573')
    if cos(x*61.+z)>.21:
     course(-.321*w,.09,.5*d+.178,.418,.267,.27,'dddcd2')
     for j in range(4):course(-.321*w,.143+.052*j,.5*d+.316,.342,.024,.011,'64737c')
   if u(0,1)<.33:
    course(.231*w,H+.261,-.114,.029,.993,.029,'334766')
    for j in [0,1]:course(.231*w,H+.976+.134*j,-.114,.564,.019,.019,'53647a')
 port.block(0,sea-1.47,-4.33,118,3.188,23.32,'596e72')
 for side in [-1,1]:
  for i in range(26):
   s=side*(16.8+i*1.55)
   home(s,-10.532,sea+2.35,1.432,1.793,2,.02,False)
   garden(s,sea+1.82,-9.674,1.032)
   garden(s-.44,sea+1.81,-12.863,1.64)

 for j in range(7):
  z=-16.9-j*4.83
  base=sea+2.43-j*.347
  port.block(0,sea-1,z,120,base-sea+.97,4.91,'727a78')
  x=-53.4
  while x<53.:
   w=u(1.813,2.87)
   high=u(0,1)<.18
   if high:w+=.74
   xc=x+w*.5
   high=high and j>1 and abs(xc)>6.8
   high=high and abs(xc+12) > 4.1
   if u(0,1)<.14: garden(xc,base,z,u(.91,1.39))
   else:
    home(xc,z+u(-.276,.276),base,w,u(2.132,2.964),rng.randint(4,7) if high else choose([1,2,2,2,3]),u(-.184,.18),high)
    if u(0,1)<.51:garden(xc+.433*w,base,z+1.331,u(.473,.96))
   x+=w+u(.344,.781)
  port.obj('住宅与坡地 %02d'%j);light.obj('窗灯 %02d'%j)
 trees.obj('街巷树冠',True)
 # Road, seawall and breakwaters.
 col('51 | 海堤 · 码头 · 白灯台')
 port.block(0,sea-.527,-49.442,121,.956,2.21,'778897')
 for x in [-48,-13,12,33]:
  port.block(x,sea-.101,-55,1.259,.361,10.212,'b0aa96')
  port.block(x+2.811,sea-.103,-60.11,6.76,.496,1.013,'aeaba1')
  for j in range(5):
   port.block(x-.489,sea+.24,-50.81-j*2.129,.051,1.003,.062,'566269')
   light.block(x-.489,sea+1.232,-50.81-j*2.129,.127,.121,.109,'ffda83')
 def beacon(x,z,b):
  def ring(h,H,a,r,c,layer=port):
   layer.taper((x,sea+h*b,z),(x,sea+H*b,z),a*b,r*b,c,14)
  ring(.22,4.18,.749,.389,'fff0da')
  ring(2.11,2.666,.597,.544,'ea5541')
  ring(4.14,4.364,.71,.71,'ba4030')
  ring(4.33,5.009,.36,.36,'384759')
  ring(4.507,4.954,.368,.368,'ffdd77',light)
  ring(5.,5.343,.589,.021,'d44027')
  ring(5.344,5.921,.029,.029,'496278')
 beacon(17.438,-60.103,.96);beacon(-42.388,-60.122,.691)
 port.obj('港湾与灯塔');light.obj('航标')
 col('52 | 跨海桥与风帆')
 # A modest suspension bridge between the western capes. Both sets of
 # catenaries have real cross-section, and shift against each other in orbit.
 def road(t,y,s=0):return (t,sea+y,-74.81+.047*t+s)
 for x in [-82,-56,-26,-10,-6]:
  for s in [-.751,.751]:
   port.taper(road(x,-.31,s),road(x,3.541,s),.327,.216,'879caa',8)
   if x not in (-56,-26):continue
   port.taper(road(x,3.51,s),road(x,10.084,s),.186,.112,'f2eed8',8)
   light.taper(road(x,10.089,s),road(x,10.27,s),.108,.091,'ff6a53')
  if x in (-56,-26):
   for h in [7.214,9.17]:
    port.taper(road(x,h,-.752),road(x,h,.752),.117,.117,'efe4c3')
 for x0,x1,h0,h1,sag in [(-82,-56,3.51,9.851,1.541),(-56,-26,9.851,9.851,4.81),(-26,-6,9.851,3.51,1.114)]:
  def cable(f):return h0+(h1-h0)*f-4*f*(1-f)*sag
  for j in range(26):
   p,q=j/26,(j+1)/26
   x=x0+(x1-x0)*p;X=x0+(x1-x0)*q
   port.block((x+X)/2,sea+3.218,road((x+X)/2,0)[2],X-x+.044,.264,1.42,'5a7d92',-.047)
   for s in [-.68,.68]:
    port.taper(road(x,cable(p),s),road(X,cable(q),s),.049,.048,'e6ccb0',5)
    if j%2==0:
     port.taper(road(x,3.45,s),road(x,cable(p),s),.021,.022,'cdd5d4',4)
     light.taper(road(x,3.484,s),road(x,3.6,s),.063,.064,'ffe0ab',5)
 # Abutments: cut stone ramp and shrine above the sea wall.
 for x in (-78.,-6.):
  port.block(x,sea-.39,road(x,0)[2],3.83,3.882,2.09,'88898a')
  port.block(x,sea+3.35,road(x,0)[2],4.81,.174,2.461,'c9c2a1')
  for i in range(9):
   port.block(x-2.1+.48*i,sea+3.5,road(x,0)[2]+1.078,.066,.27,.062,'565875')
  port.block(x,sea+3.77,road(x,0)[2]+1.078,4.08,.047,.081,'746854')
 for x in (-4.809,-3.894):
  port.taper((x,sea+2.37,-73.47),(x,sea+5.408,-73.47),.078,.059,'c84129',7)
 port.block(-4.352,sea+5.31,-73.47,1.634,.113,.17,'d34c37')
 port.block(-4.352,sea+5.421,-73.47,1.74,.101,.197,'46454f')
 port.block(-4.352,sea+5.009,-73.47,1.408,.066,.085,'bd4926')
 port.obj('跨海桥');light.obj('桥灯')
 for i in range(29):
  x=u(-83,79);z=u(-90,-56);k=u(.47,1.177)
  if (abs(x+40)<32 and abs(z+77)<2) or (abs(x+6.)<8.7 and abs(z+75)<6.):continue
  def p(a,b,c):return x+k*a,sea+k*b,z+k*c
  port.taper(p(-1.12,.122,0),p(1.14,.124,0),.197,.137,'f9f0de')
  if i%4:
   port.taper(p(0,.02,0),p(0,1.945,0),.011,.015,'d7e3ed',5)
   for side in [-1,1]:
    port.add([p(0,.423,0),p(side*.89,.398,0),p(0,1.825 if side<0 else 1.414,0),p(side*.247,.852,.177)],[(0,1,3),(1,2,3),(2,0,3)],choose(['fff6d9','f2fdff','fa9a73']))
  else:
   port.block(x-.26*k,sea+.21*k,z,1.302*k,.526*k,.362*k,'fdf9dc')
   light.block(x,sea+.358*k,z+.189*k,.758*k,.122*k,.019*k,'ffffce')
   port.block(x-.516*k,sea+.736*k,z,.205*k,.296*k,.202*k,'ba5843')
 port.obj('渡轮与三角帆');light.obj('船窗')
 col('53 | 涟漪')
 # The surface normals follow two intersecting trains of waves.
 n=157;m=87
 for j in range(m+1):
  for i in range(n+1):
   x=(i/n-.5)*261;z=4.-j*1.621
   h=.063*sin(.33*x+.72*z)+.029*cos(.71*x-1.32*z)+.021*sin(1.47*z+.16*x)
   water.v.append((x,sea+h,z));water.c.append(rgb('37aac8'))
   if i<n and j<m:
    a=j*(n+1)+i;water.f.append((a,a+1,a+n+2,a+n+1))
 water.obj('内海 · 起伏水面',True)
 col('54 | 岬角与叠嶂')
 # Two toothed ridgelines plus lower wooded islands. Independent near and far
 # slopes rather than silhouettes on a vertical strip.
 for row,(R,amp,tone) in enumerate([(137,10.21,'98aed2'),(119,6.341,'6485b4'),(97,4.01,'4f779a')]):
  n=374
  for i in range(n+1):
   a=-2.14+4.28*i/n
   wave=.71+.162*cos(6.72*a+2*row)+.159*sin(14.31*a+row)+.064*sin(37*a-row)+u(-.028,.028)
   A=amp*wave
   if row==2:A=5.83*(.396+.421*sin(8.684*a)+.28*sin(11.8*a)+.08*sin(29.7*a)+.019*u(-1,1))
   for j in range(11):
    f=j/10
    D=R-9+f*15+1.911*sin(a*11.87+row)+.46*cos(53*a+f*4)
    h=sea-1.21+(A+1.21)*max(0,1-abs(f-.64)*1.645)**.924+u(-.361,.327)
    hills.v.append((D*sin(a),h,-D*cos(a)))
    hills.c.append(tint(rgb(tone),u(.91,1.042)*(.745+.31*f)))
    if i<n and j<10:
     k=i*11+j;hills.f.append((k,k+11,k+12,k+1))
  hills.obj('远岭 %d'%row,True)
 for x,z,w,h in [(-76,-79,16,7.363),(-6,-75,6.65,3.89),(64,-83,16,6.914),(77,-53,19,7.126)]:
  for j in range(7):
   hills.lump(x+w*u(-.81,.83),sea-.261,z+u(-2,2),w*u(.375,.701),h*u(.36,.94),w*.376,rgb('457598'),15,6,j)
 # Silhouettes of wind-stunted pines and strata of the rocky end of the cape.
 coast=random.Random(7421).uniform
 for i in range(126):
  x=coast(-12.64,.16)
  z=coast(-75.,-71.33)
  k=coast(.199,.918)
  A=max(0.,1.-((x+6.)/7.)**2)
  h=coast(.51,1.51)+A*1.97
  if i%3==0:
   hills.lump(x,sea+.073,-71.35+coast(-.81,1.118),k*1.32,k*1.07,k*.97,rgb('749294'),8,5,i)
  else:
   hills.lump(x,sea+h-k*1.5,z,k*1.31,k*2.1,k,rgb('285f62' if i%2 else '407968'),9,6,i)
   if x< -5.8 or x>-3.3:
    for a in [-.78,.06,.53]:trees.lump(x+a*k,sea+h+.47*k-.565*abs(a),z+.49,k*.676,.779*k,k*.671,rgb('457652' if i%2 else '337263'),7,4,i)
   if i%8==0 and x< -5.:
    port.taper((x,sea+h-.38,z),(x+.112,sea+h+.823,z),.074,.046,'474f54')
    trees.lump(x,sea+h+.861,z,k*1.13,.489,k,rgb('2f6958'),9,5,i)
 hills.obj('岛屿',True);port.obj('岛松');trees.obj('黒松',True)
 # Far-side fishing villages nestle under the folds of the headland.
 for i in range(11):
  a=-1.72+.314*i+u(-.05,.05)
  for j in range(8):
   q=a+j*.039
   D=u(87.,89.)
   hills.lump(D*sin(q),sea-.62,-D*cos(q),5.48,u(1.79,3.744),3.87,rgb('477893'),12,6,j)
  for j in range(27):
   rad=u(83.,86.)
   q=a+.0077*j
   x,z=rad*sin(q),-rad*cos(q)
   y=sea-.18
   h=u(.34,.883)
   if j%9==0:h+=u(.11,.822)
   hills.lump(x,sea-.51,z,1.64,.746,1.77,rgb('3f767d'),7,3,j)
   port.block(x,y,z,.736,h,.846,choose(wall),-q)
   port.block(x,y+h,z,.827,.093,.904,choose(roofs),-q)
   for k in [-1,1]:
    if u(0,1)>.19:
     X=x+cos(q)*.193*k;Z=z+sin(q)*.193*k
     light.block(X,y+h*.662,Z,.191,.128,1.041,choose(['ffd79d','f8cca1','e7f8ff','dd9979']),-q)
     if j%4==1:light.block(X,y+h+.081,Z,.119,.168,.179,'ff936a')
 hills.obj('港丘与礁石',True)
 port.obj('渔港 · 对岸');light.obj('渔火')
 cloudscape(u)

def cloudscape(u,inland=False):
 col('55 | 积云 · 风带')
 cloud=Batch('Cloud')
 # Nested volumes; different lobes have different translations, elevations
 # and scattering normals. Mesh colours hold self-occlusion only.
 for i in range(16 if inland else 27):
  a=-1.98+i*.155+u(-.062,.062)
  D=u(82.,119.);x=sin(a)*D;z=-cos(a)*D
  b=u(6.46,22.981)
  size=u(4.643,9.265)
  if .296<a<.502:b+=13.
  if inland:
   a=i*2*pi/16+u(-.07,.07)
   D=u(68.,96.);x=sin(a)*D;z=-cos(a)*D
   b=u(11.,29.);size=u(5.73,10.67)
  elif -.43<a<.59:
   # Break the centre bank above the entrance of the bay.
   if i==11:a,D,b,size=-.287,104.,9.3,7.3
   elif i==12:a,D,b,size=-.084,106.,9.01,9.21
   elif i==13:a,D,b,size=.022,112.,9.17,4.79
   elif i==14:a,D,b,size=.372,113.,14.47,6.53
   else:b+=15.
   x=sin(a)*D;z=-cos(a)*D
  for j in range(8):
   t=(j-3.5)*.213
   h=size*u(.279,1.043)*(.161+.866*cos(t*1.707))
   w=size*u(.336,.592)
   X=x+t*size*cos(a)*1.979;Z=z+t*size*sin(a)*1.979
   y=b+.82*h+u(-.293,.291)
   cloud.lump(X,y,Z,w,h,w*.794,(1.,.99,1.),14,8,i+j)
   if j%2==1:
    for k in range(3):
     dx=u(-.91,.761)*w
     cloud.lump(X+dx*cos(a),y+h*u(-.65,.563),Z+dx*sin(a)+w*.49,.364*w,h*u(.291,.608),.335*w,(1.,.99,1.),8,5,k)
  for k in range(13):
   t=u(-1.91,1.91)*size
   scale=u(.104,.511)*size
   cloud.lump(x+t*cos(a),b+scale*.59+u(-.633,.492),z+t*sin(a)+.616*size,scale,.74*scale,.786*scale,(1.,.99,1.),9,5,k)
   # A trailing edge of smaller tufts, merged into the lower cloud deck.
   for l in range(4):
    v=t+scale*(l-1.7)*.49
    w=scale*(.34+.21*cos(t+l))
    cloud.lump(x+v*cos(a),b+.249*scale+.48*w*sin(v),z+v*sin(a)+.718*size,w,.86*w,w,(1.,.99,1.),8,5,l)
  cloud.cloud_bank(i,size)


def city():
 global layer
 prev=layer
 # Locations are different terraces of the same hill, not the same camera.
 x,y,z,a={'room':(0,0,0,0),'rooftop':(-5.55,-1.93,1.5,.13),'classroom':(4.17,.19,-2.5,-.177),'canteen':(-7.6,.55,-3.3,-.061),'library':(4.02,-.75,-.17,.063)}[target]
 with part(x,y,z,a):bay()
 layer=prev
