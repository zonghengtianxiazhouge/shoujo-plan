"""Hand-formed crown scaffolds, woody forks, leaf rosettes, florets and ground cover.
Never a billboard. The shading under a crown is darker and cooler than at the tips.
"""
forest=random.getstate();random.seed(48213)
# Middle-distance variants share their origins, attachment points and
# vertex palette with the close models. Keep whole sprays, never a random
# subset of triangles. No additional RNG draws in the town generator.
def atRange():
 n='mid_'+P.name
 assert n not in parts
 parts[n]=Part(n)
 return parts[n]
def twigMark():
 return len(P.v),len(P.f)
def retainTwigs(target,start):
 i,j=start
 off=len(target.v)-i
 target.v.extend(P.v[i:]);target.c.extend(P.c[i:]);target.tags.extend(P.tags[i:])
 target.f.extend(tuple(k+off for k in f) for f in P.f[j:])
def smallLobe(target,start):
 # The original 7 x 4 folded cluster at a branch tip. Keep its outer
 # ring and two polar vertices at the same positions for a broad view.
 i=start[0];off=len(target.v)
 for k in [0,28,14,15,16,17,18,19,20]:
  target.v.append(P.v[i+k]);target.c.append(P.c[i+k]);target.tags.append(P.tags[i+k])
 for k in range(7):
  u=off+2+k;v=off+2+(k+1)%7
  target.f.extend([(off,u,v),(off+1,v,u)])

# Tiny folded corollas at the ends of twigs, not cards or cutouts.
def dogwood(o,R,scale,target):
 for j in range(17):
  a=j*2.399+o.x
  s=(j+U(.05,.95))/17*1.97-.973
  n=Vector((cos(a)*sqrt(1-s*s),s*.797,sin(a)*sqrt(1-s*s)))
  t=o+n*R*U(.537,1.124)
  u=Vector((-sin(a),.28,cos(a))).normalized();v=n.cross(u).normalized()
  post(o+n*(R*.24),t,.0051,'8c6557',.0016,3)
  for k in range(6):
   start=twigMark()
   ang=2.398*k+a
   normal=(n*U(.018,.145)+(u*cos(ang)+v*sin(ang))*U(.04,.159)).normalized()
   p=t+normal*U(.024,.095)
   side=normal.orthogonal().normalized();up=normal.cross(side)
   radius=U(.034,.071)
   col=tint(color(pick(['f4c1cd','ffe8e4','fce1e2','ffeced','ffc8d2','f8ddd7','fef1eb'])),scale*U(.88,1.17))
   vs=[p];fs=[]
   for i in range(5):
    phi=pi*2*i/5+a
    direction=(side*cos(phi)+up*sin(phi))*radius
    wing=(side*sin(phi)-up*cos(phi))*radius*.43
    m=p+direction+normal*radius*.34
    vs.extend([m-wing,m+direction*.18+normal*radius*.14,m+wing])
    fs.append((0,3*i+1,3*i+2,3*i+3))
   P.geo(vs,fs,coat(col,blossom),.79)
   P.c[-16]=tint(color('d77577'),scale)
   if k==j%3 or k==4:retainTwigs(target,start)
def leaf(o,u,b,c,lift=.1):
 # A folded blade with its midrib lifted and a tapered tip.
 m=o+u*.449
 P.geo([o,m+b,m+Vector((0,lift*u.length,0)),m-b,o+u],[(0,1,2),(2,1,4),(0,2,3),(3,2,4)],c,.743)
def whorl(o,angle,size,pal,grade=1,side=1):
 for k in range(5):
  a=angle+(k-2)*.713+U(-.24,.17)
  w=size*U(.721,1.28)
  u=Vector((cos(a),U(-.513,.713)*side,sin(a)))*w
  b=Vector((-sin(a),U(-.53,.44),cos(a)))*w*U(.173,.319)
  c=coat(tint(color(pick(pal)),grade*U(.874,1.119)),foliage)
  P.geo([o,o+u*.463+b,o+u,o+u*.379-b],[(0,1,2),(2,3,0)],c,.624)
def clump(x,y,z,w,h,d,pal,n=10,m=5,grade=1):
 # A lobe made of contiguous irregular folded clusters. Vary the vertex brightness
 # with local sky exposure as well as height in the whole tree.
 v=[];f=[];col=color(pick(pal));t=U(-pi,pi)
 for j in range(m+1):
  b=j*pi/m-pi/2
  for i in range(n):
   a=2*pi*i/n+t+(j%2)*.219
   r=cos(b)*U(.78,1.223)
   v.append((x+w*r*cos(a),y+h*(sin(b)+cos(b)*U(-.26,.25)),z+d*r*sin(a)))
   if j<m:
    u=j*n+i;l=j*n+(i+1)%n
    f.extend([(u,u+n,l+n),(l+n,l,u)])
 P.geo(v,f,coat(col,foliage),.45)
 for k in range(len(v)):
  idx=len(P.c)-len(v)+k
  P.c[idx]=tint(P.c[idx],grade*U(.712,1.056))
def sticks(p,q,w,c,n=6):
 p=Vector(p);q=Vector(q)
 d=q-p
 m=p+d*.42+Vector((U(-.135,.185),U(-.115,.164),U(-.146,.121)))*min(d.length,1)
 post(p,m,w,c,w*.736,n);post(m,q,w*.769,c,w*.468,n)
 return m
def florets(o,r,pal,target=None):
 start=twigMark()
 # hydrangeas: an inflorescence made of many different little flowers
 ball(*o,r*.86,r*.719,r*.865,coat(pick(pal),foliage),7,4,.23)
 if target:retainTwigs(target,start)
 v=[];f=[]
 for k in range(28):
  start=twigMark()
  a=k*2.397;t=math.acos(1-1.41*k/28)
  normal=Vector((cos(a)*sin(t),cos(t),sin(a)*sin(t)))
  b=normal.orthogonal().normalized()
  u=normal.cross(b)
  center=o+normal*r*.915
  v=[];f=[]
  for j in range(4):
   a=j*pi/2+.32*k
   off=(u*cos(a)+b*sin(a))*r*.292
   bone=(u*sin(a)-b*cos(a))*r*.141
   p=center+off*.611+normal*.003
   v.extend([center,p-bone,center+off+normal*.004,p+bone]);i=j*4
   f.append((i,i+1,i+2,i+3))
  P.geo(v,f,coat(pick(pal),foliage),.823)
  if target and k%6==2:retainTwigs(target,start)
def shrub(pal,width,height,density):
 mid=atRange()
 for j in range(9):
  x=((j+U(.02,.951))/9-.5)*width*.819;y=height*U(.51,.68)
  z=U(-.15,.15)
  start=twigMark()
  clump(x,y,z,.211,.239,.191,pal,9,5,.583)
  retainTwigs(mid,start)
  for k in range(density):
   a=U(-pi,pi);t=U(-1.172,1.439);r=U(.196,.343)*cos(t)
   o=Vector((x+cos(a)*r,y+.313*sin(t),z+sin(a)*r))
   start=twigMark()
   whorl(o,a,.127,pal,.794+.236*sin(t))
   if k%4==0:retainTwigs(mid,start)
shrubTones=[['365d48','50724a','597a42','7a9a4c','60823b'],['35624d','39654a','659657','456f42','5c8946'],['30524b','41685a','53835c','58774c','6b8957'],['526c3e','618049','64884a','719442','89a34b']]
petals=[['ffdfb1','f8c353','f1a05e'],['acb8ed','9f9bda','adb7f2','919ada','cdd4fd','d5d0ff'],['f4d2dd','ebc8d1','dba2bc','df93b2','f8e2ec'],['e6f1d6','f6fcea','edfff0']]
for i,pal in enumerate(shrubTones):
 with model('hedge'+str(i)):
  shrub(pal,1.896,.84,73)
  solid(0,0,1.842,.656,0,.774)
  for j in range(10 if i in (1,2) else 3):
   a=j*2.399;t=(j+U(.011,.964))*.182-.91
   p=(t,U(.786,.998),.263*cos(a))
   attach('hydrangea'+str(i),*p,a)
 with model('hydrangea'+str(i)):
  mid=atRange()
  for j in [-1,0,1]:
   o=Vector((j*.088,U(-.072,.029),U(-.063,.058)))
   post((0,-.274,0),o,.008,'377046',n=4)
   whorl(o-Vector((0,.083,0)),j*3,.142,pal)
   florets(o,U(.063,.098),petals[i],mid)
 with model('pot'+str(i)):
  R=.194 if i==2 else .227
  tone=['b77050','90735c','98a697','57787f'][i]
  cyl(0,0,0,R*.712,.029,walnut,n=16);cyl(0,.024,0,R*.677,.261,tone,R,n=16)
  cyl(0,.247,0,R+.014,.058,tone,n=16);cyl(0,.302,0,R*.895,.006,'463c2f',n=16)
  cyl(0,.283,0,R+.015,.008,ivory,n=16)
  for j in range(32):
   a=j*2.399;r=U(.049,R)
   o=Vector((r*cos(a),U(.312,.486),r*sin(a)))
   post((r*.48*cos(a),.304,r*.48*sin(a)),o,.006,'486537',n=4)
   whorl(o,a,.128,pal)
  for j in range(4):
   a=j*2.4
   attach('hydrangea'+str(i),cos(a)*.153,U(.47,.629),sin(a)*.153,a)
  solid(0,0,.421,.421,0,.528)
def distantFoliage(x,y,z,w,h,d,c,angle):
 # A broken silhouette in the middle and background. Each branch ends
 # in several thinner overlapping fans; the outer leaves are the palest.
 col=color(c)
 for j in range(6):
  t=angle+j*2.399
  u=1.08 if j==5 else .67+.142*sin(t*9)
  center=Vector((x+.677*w*cos(t)*(j!=5),y+h*(.29*sin(t*1.21)+.281*(j==5)),z+.64*d*sin(t)*(j!=5)))
  vs=[];fs=[]
  for i in range(7):
   a=t+i*2*pi/7
   span=.88+.236*sin(a*9+t)
   ray=Vector((w*u*cos(a),0,d*u*sin(a)))*span
   delta=h*(.162*sin(a*2.17)+.122*cos(a*5.89))
   v=Vector((0,h,0))
   vs.extend([center+ray*.794+v*.459+Vector((0,delta,0)),center+ray+Vector((0,delta,0)),center+ray*.801-v*.511+Vector((0,delta,0))])
   q=i*3;k=((i+1)%7)*3
   fs.extend([(q,k,21),(q,q+1,k+1,k),(q+1,q+2,k+2,k+1),(q+2,22,k+2)])
  vs.extend([center+Vector((0,h*.708,0)),center-Vector((0,h*.697,0))])
  P.geo(vs,fs,coat(tint(col,.861+.189*sin(t*3.464)),foliage),.45)
  for i in range(0,7,2):
   a=t+i*2*pi/7
   tip=vs[i*3]
   ray=Vector((w*cos(a),h*(.171+.188*cos(4.18*a)),d*sin(a)))
   side=Vector((-w*sin(a),h*.069,d*cos(a)))*.253
   P.geo([tip,tip+ray*.215+side,tip+ray*.514,tip+ray*.318-side],[(0,1,2),(2,3,0)],coat(tint(col,1.106),foliage),.563)

# Distinct species: camphor, keyaki, spring flowering dogwood and old shade tree.
crownTones=[
 ['40664b','436c46','577b37','699348','708840','4c7848','84a149'],
 ['618546','729449','688f46','87a848','88a23c','9db856','759742'],
 ['dd99a6','ed98aa','f897ab','fec9c5','ffc4ca','f9bcb6','ffe6d7'],
 ['35594a','396651','43735a','447447','528460','456c48','638354'],
]
for typ,pal in enumerate(crownTones):
 h=[5.994,6.69,5.396,7.67][typ];radius=[2.31,2.716,2.072,3.124][typ]
 woodtones=['6a5145','705544','544640','5d5344']
 tips=[];trunk=coat(woodtones[typ],bark)
 with model('tree'+str(typ)):
  mid=atRange();startTree=twigMark()
  f0=Vector((0,-.066,0));f1=Vector((.11,h*.241,.081));f2=Vector((-.021,h*.513,-.146))
  post(f0,(0,.314,0),.263,trunk,.164,11)
  post((0,.275,0),f1,.171,trunk,.143,11);post(f1,f2,.15,trunk,.103,9)
  # roots break the hard edge where the trunk meets the ground
  for j in range(8):
   a=j*2.398
   sticks((.126*cos(a),.237,.126*sin(a)),(.536*cos(a),-.044,.536*sin(a)),.085,trunk)
  retainTwigs(mid,startTree)
  for j in range(11):
   startTree=twigMark()
   a=2.399*j+.713*typ;u=(j+U(-.26,.32))/11
   root=f1.lerp(f2,min(1,.284+u))
   r=radius*(.877-.336*u)*U(.847,1.196)
   end=Vector((r*cos(a),h*(.538+.352*u)+U(-.307,.233),r*sin(a)))
   if j==10:end=Vector((.21,h,-.2))
   end.y=max(3.198,end.y)
   elb=sticks(root,end,.079+(1-u)*.035,trunk,8)
   retainTwigs(mid,startTree)
   for k in range(6):
    startTree=twigMark()
    t=(k-2.5)*.467
    A=a+t+U(-.57,.38);R=U(.533,1.187)
    start=elb.lerp(end,U(.079,.902))
    p=end+Vector((R*cos(A),U(-.47,.729),R*sin(A)))
    if j==10:p=end+Vector((R*cos(k*2.4),U(-.205,.337),R*sin(k*2.4)))
    p.y=max(2.956,p.y)
    m=sticks(start,p,.032,trunk,6)
    ext=p-m
    node=m+Vector((ext.z*.71,.18,-ext.x*.71))
    node.y=max(2.856,node.y)
    post(m,node,.016,trunk,.008,5)
    retainTwigs(mid,startTree)
    sz=U(.536,.853)
    tips.append((p,sz));tips.append((node,sz*.722))
    grade=.591+.492*(p.y/h)
    # Broken, tapering ends. No smooth colour spheres behind the flowers.
    for center,R in [(p,sz),(node,sz*.706)]:
     for j2 in range(3):
      t=a+j2*2.396
      off=Vector((cos(t)*.227,U(-.183,.184),sin(t)*.261))
      if typ==2:
       # Forked sprays have open space all the way to the trunk. The mid
       # detail is a set of folded rosé bracts, not low-poly pink spheres.
       branch=center+off*R
       for j3 in range(4):
        b=t+1.531*j3
        startTree=twigMark()
        whorl(branch,b,.227,pal,grade*U(.83,1.146))
        if j3==j2:retainTwigs(mid,startTree)
      else:
       w2=R*.359
       startTree=twigMark()
       clump(*(center+off*R),w2,w2*.837,w2*.873,pal,7,4,grade*U(.64,.871))
       smallLobe(mid,startTree)
    for i in range(4):
     b=U(-pi,pi);dx=p.x+.594*sz*cos(b);dz=p.z+.569*sz*sin(b)
     whorl(Vector((dx,p.y+U(-.36,.36),dz)),b,.146 if typ==2 else .263,pal,grade)
  solid(0,0,.447,.447,0,h)
  attach('leafCrown'+str(typ),0,0,0)
  if typ==2:attach('dogwoodSprays',0,0,0)
 with model('distantTree'+str(typ)):
  post((0,0,0),(.1,h*.61,.095),.203,'5e4c41',.109,n=6)
  for j,(o,r) in enumerate(tips[::14]):
   post((.078,h*.402,.17),o,.091,trunk,.019,n=5)
   distantFoliage(*o,r*1.141,r*1.099,r*1.1,pick(pal),2.396*j)
 with model('leafCrown'+str(typ)):
  mid=atRange()
  for o,R in tips:
   for j in range(28):
    a=j*2.399+o.y;t=U(-1.244,1.19);r=R*U(.715,1.022)
    startTree=twigMark()
    pos=o+r*Vector((cos(t)*cos(a),sin(t)*.786,cos(t)*sin(a)))
    if typ==2:
     whorl(pos,a,U(.093,.152),pal,.753+.49*pos.y/h+.123*sin(t))
    else:
     whorl(pos,a,U(.141,.266),pal,.656+.418*pos.y/h+.141*sin(t))
    if j%3==0:retainTwigs(mid,startTree)
   for j in range(8):
    a=j*2.384+o.x;r=R*U(.45,.982)
    p=o+r*Vector((cos(a),U(-.612,.245),sin(a)))
    post(o,p,.0088,trunk,.0021,4)
 if typ==2:
  with model('dogwoodSprays'):
   mid=atRange()
   for o,R in tips:dogwood(o,R,.746+.243*o.y/h,mid)
for i in range(4):
 with model('meadow'+str(i)):
  for j in range(29):
   x,z=U(-.58,.58),U(-.271,.284)
   r=U(.048,.203)
   for k in range(7):
    a=k*2.39;u=r*U(.668,1.179);l=.017
    m=Vector((cos(a)*u*.264,u*.647,sin(a)*u*.264));b=Vector((sin(a)*l,0,-cos(a)*l))
    n=Vector((x,.002,z))
    P.geo([n-b*.521,n+b*.521,n+m,n+m-b,n+m*2-Vector((0,u*.387,0))],[(0,1,2,3),(3,2,4)],coat(pick(['739450','97a147','72883d','758d49','537142','a5ad62']),foliage),.466)
  if i in (1,2):
   for j in range(12):
    x=U(-.49,.49);z=U(-.21,.21);h=U(.122,.349)
    post((x-.036,0,z),(x,h,z),.0037,'768143',n=3)
    for k in range(6):
     a=k*pi/3
     o=Vector((x,h,z));m=Vector((cos(a)*.025,.007,sin(a)*.025));b=Vector((sin(a)*.012,0,-cos(a)*.012))
     P.geo([o,o+m*.6+b,o+m,o+m*.6-b],[(0,1,2,3)],ivory if i==1 else 'f1ce69')
    ball(x,h+.009,z,.008,.006,.008,gold,5,3)
random.setstate(forest)
