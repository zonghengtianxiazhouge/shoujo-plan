"""Continuous surfaces, river cut, clamped rail joints and timber decks."""
# One material, sliced spatially. Flat mesh strips have no co-planar backs.
def up(seq):
 p,q,r=seq[:3]
 if (q[0]-p[0])*(r[2]-p[2])>(r[0]-p[0])*(q[2]-p[2]):seq.reverse()
 return tuple(range(len(seq)))
def polygon(points,y,c):
 v=[(x,y,z) for x,z in points]
 P.geo(v,[up(v)],c,1)
def course(seq,r,y,c):
 verts=[]
 for i,(x,z) in enumerate(seq):
  l,h=seq[max(0,i-1)],seq[min(i+1,len(seq)-1)]
  t=atan2(h[0]-l[0],h[1]-l[1])
  for q in [-r,r]:verts.append((x+q*cos(t),y,z-q*sin(t)))
 P.geo(verts,[(i,i+2,i+3,i+1) for i in range(0,len(verts)-2,2)],c,1)
for name in ['riverWater','ground']:parts.pop(name)
appearance={
 'ground':(-.018,coat('98a875',grass)),'riverWater':(-2.48,coat('5994a1',pond)),
 'millPond':(-.46,coat('538c8c',pond)),'lake':(-.51,coat('639999',pond)),
 'stoneYard':(-.012,coat('b0a89a',48)),'sandYard':(-.012,coat('c2b194',31)),
 'mossYard':(-.012,coat('8c9964',grass)),
 'apron':(-.009,coat('c5bba7',paver)),'foot':(.002,coat('c1ae90',paver)),
 'earth':(.0035,coat('c2a98a',31)),
 'lane':(.012,coat('a09d92',asphalt)),'street':(.023,coat('868780',asphalt)),
 'main':(.033,coat('747876',asphalt)),
 'riceBed0':(.072,coat('587e77',standing)),'riceBed1':(.072,coat('729182',standing)),
 'dryBed0':(.072,coat('99814a',grass)),'dryBed1':(.072,coat('a18d4c',grass)),
}
for n,triangles in survey['surface'].items():
 h,c=appearance[n]
 key=n if n in ('riverWater','ground') else 'roadSheet_'+n
 with model(key):
  for tri in triangles:polygon(tri,h,c)
 place(key,0,0,0)
# Spikes share the same wind and distance tiers as the neighbouring wet crop.
with model('wheatRows'):
 mid=atRange()
 for j in range(11):
  for k in range(8):
   x=(j-5)*.362+U(-.052,.052);z=(k-3.5)*.405+U(-.081,.081)
   for shootIndex in range(5):
    start=twigMark()
    a=shootIndex*2.41+j*.362;dx,dz=cos(a)*.098,sin(a)*.098;h=U(.444,.704)
    u,v=x+dx,z+dz
    P.geo([(x+.018,0,z),(x-.018,0,z),(u,h,v),(u-dz,h*.66,v+dx)],
          [(0,2,1),(0,3,1)],coat(pick(['8c953a','a09e48','c8b455']),shoot),.44)
    P.geo([(u-.021,h-.09,v),(u+.021,h-.09,v),(u+dx*.5,h+.079,v+dz*.5)],
          [(0,2,1)],coat(pick(['cf9f38','eebd55','f5d572']),shoot))
    if shootIndex%2==0:retainTwigs(mid,start)
read('woodland')
# Place path furniture only after the source has resolved the highway shoulders.
# The paper plan only knows about lots. The finished buildings also have
# air conditioners, fences and verandas. Test the trunk / lamp foot against
# their real oriented walls before adding the actor and its collider.
obstacles=defaultdict(list)
for x,z,w,d,lo,hi,t in plan['walls']:
 if hi<.12 or lo>2.6:continue
 h=.5*math.hypot(w,d)+.46
 for i in range(int((x-h)//8),int((x+h)//8)+1):
  for j in range(int((z-h)//8),int((z+h)//8)+1):
   obstacles[i,j].append((x,z,w*.5,d*.5,cos(t),sin(t)))
def occupied(x,z,r):
 for u,v,a,b,c,s in obstacles[int(x//8),int(z//8)]:
  if abs((x-u)*c-(z-v)*s)<a+r and abs((x-u)*s+(z-v)*c)<b+r:return True
 return False
for n,x,y,z,t in survey['elements']:
 if n.startswith(('tree','willow','citrus','lamp','gardenPathLight','hedge','poleMirror','crosswalkSign')) and occupied(x,z,.39):continue
 place(n,x,y,z,t)
# Cable spans are open triangular sections. Near-view thickness is in metres;
# the silhouette tapers off into the fog without a line overlay.
roadSlices=defaultdict(list)
for kind,w,line in survey['ribbons']:
 p=line[len(line)//2]
 roadSlices['wire' if kind=='wire' else 'roadPaint',int(p[0]//140),int(p[1]//140)].append((kind,w,line))
for x,z,t,w in survey['stripes']:
 roadSlices['roadPaint',int(x//140),int(z//140)].append(('zebra',w,[x,z,t]))
for i,((layer,_,__),pieces) in enumerate(roadSlices.items()):
 key=layer+'_'+str(i)
 with model(key):
  for kind,w,line in pieces:
   if kind=='zebra':
    x,z,t=line
    for j in range(8):
     u,v=delta(x,z,t,0,(j-3.5)*(w-.61)/8)
     box(u,.042,v,2.038,.008,(w-.85)/15,'ede8ce',a=t)
    # Tactile warning slabs at both ends of the pedestrian crossing. Keep
    # the raised dots small enough that a shoe stays planted on the ramp.
    for side in [-1,1]:
     for tile in range(-2,3):
      u,v=delta(x,z,t,tile*.302,(w/2+.539)*side)
      box(u,-.002,v,.299,.021,.311,'cea44f',a=t)
      for col in [-1,0,1]:
       for row in [-1,0,1]:
        X,Z=delta(u,v,t,.083*col,.087*row)
        cyl(X,.008,Z,.019,.004,'e6bc60',.014,5)
   elif kind in ['bund','riceFurrow','dryFurrow']:
    course(line,w/2,.105 if kind=='bund' else .084,coat({'bund':'81794f','riceFurrow':'97ac66','dryFurrow':'dfbe68'}[kind],grass))
   elif kind=='wire':
    (x,z),(u,v)=line
    d=math.hypot(u-x,v-z)
    for h,side in [(6.317,0),(8.55,-.92),(8.55,.92),(9.24,0),(6.478,.07)]:
     vv=[];ff=[]
     for j in range(9):
      f=j/8;X=x+(u-x)*f+(v-z)*side/d;Z=z+(v-z)*f-(u-x)*side/d;H=h-.00061*d*d*sin(f*pi)
      vv.extend([(X-.014,H,Z-.014),(X+.014,H,Z+.014),(X,H+.024,Z)])
      if j:
       for k in range(3):
        lo=j*3+k;hi=j*3+(k+1)%3
        ff.append((lo,hi,hi-3,lo-3))
     P.geo(vv,ff,iron)
   else:
    course(line,w/2,{'dash':.044,'edge':.047,'curb':.039}[kind],
           {'dash':'f0e5be','edge':'e9e7d4','curb':'bcb5a6'}[kind])
 place(key,0,0,0)
# The river and the park pond are recesses in the land, not colour on roads.
for i,(height,bank) in enumerate(survey['banks']):
 key='roadBank'+str(i)
 with model(key):
  for j,((x,z),(u,v)) in enumerate(zip(bank,bank[1:])):
   length=math.hypot(u-x,v-z)
   if length<.045:continue
   # Exposed stone retaining face with a darker wet course and slab coping.
   t=-atan2(v-z,u-x);X=(x+u)/2;Z=(z+v)/2
   box(X,(height-.19)/2,Z,length+.046,-height+.29,.368,pick(['7e8882','858979','86877f','7c8278']),a=t)
   box(X,.047,Z,length+.064,.149,.471,'b8b4a5',a=t)
   box(X,height+.161,Z,length+.069,.372,.402,'596c63',a=t)
   if height<-2:
    for y in [-.425,-1.03,-1.64]:box(X,y,Z,length+.06,.024,.39,'606d65',a=t)
    for k in range(max(1,int(length/1.54))):
     f=(k+.23)/max(1,int(length/1.54))
     box(x+(u-x)*f,-1.221,z+(v-z)*f,.044,2.42,.387,'676e65',a=t)
 place(key,0,0,0)
 # Segments are of unequal length. Fit the rail to the actual bank, leaving
 # openings at both ends of the bridge. A path light marks the near towpath.
 key='roadQuay'+str(i)
 if height<-2:
  with model(key):
   distance=0
   for j,((x,z),(u,v)) in enumerate(zip(bank,bank[1:])):
    length=math.hypot(u-x,v-z)
    if length<.045:continue
    t=-atan2(v-z,u-x)
    total=max(1,round(length/2.11));L=length/total
    for k in range(total):
     X,Z=delta(x,z,t,L*(k+.5),0)
     distance+=L
     if any(math.hypot(X-a,Z-b)<w/2+2.56 for kind,w,line in survey['bridges'] for a,b in line):continue
     # A narrow powder-coated parapet and a rounded timber grip.
     box(X,.221,Z,L+.037,.186,.19,'978d7f',a=t)
     box(X,1.086,Z,L+.061,.097,.103,'435f60',a=t)
     box(X,.663,Z,L+.044,.033,.043,'374e50',a=t)
     for r in [-.5,-.25,0,.25]:
      X1,Z1=delta(X,Z,t,L*r,0)
      width=.078 if r==-.5 else .027
      box(X1,.674,Z1,width,.91,width,'3b5758',a=t)
     if distance>=29:
      distance=0;attach('quayLight',X,.062,Z,t)
     cuboid(key,X,Z,L+.029,.235,t,1.114)
     if k==1 and j%3==1:attach('reed',X,height-.01,Z,t)
  place(key,0,0,0)
 else:
  for j,((x,z),(u,v)) in enumerate(zip(bank,bank[1:])):
   if j%2:place('reed',x,height-.02,z,-atan2(v-z,u-x))
# Continuous bridge profiles and actual railings. The highway runs through,
# while the west crossing carries pedestrians and bicycles only.
for i,(kind,w,line) in enumerate(survey['bridges']):
 key='roadDeck'+str(i)
 hot=kind=='vermillion';railBridge=kind=='rail';timberDeck=kind in ('wood','plank')
 color0='b0452e' if hot else '966041' if timberDeck else '385c70' if railBridge else '687982'
 length=sum(math.dist(p,q) for p,q in zip(line,line[1:]))
 def crossing(s):
  for p,q in zip(line,line[1:]):
   span=math.dist(p,q)
   if s<span+.000001:
    f=s/span;return p[0]+(q[0]-p[0])*f,p[1]+(q[1]-p[1])*f,-atan2(q[1]-p[1],q[0]-p[0])
   s-=span
  return *line[-1],-atan2(q[1]-p[1],q[0]-p[0])
 with model(key):
  total=max(1,round(length/2.1));L=length/total
  for j in range(total):
   x,z,t=crossing((j+.5)*L)
   box(x,-.338,z,L+.108,.632,w,'807e72',a=t)
   if not railBridge and not timberDeck:
    for side in [-1,1]:
     X,Z=delta(x,z,t,0,(w*.5-.853)*side)
     box(X,.017,Z,L+.062,.089,1.69,'beb39e',a=t)
   if timberDeck:
    for k in range(7):
     X,Z=delta(x,z,t,L*(k-3)/7,0)
     box(X,.014,Z,L/7-.009,.074,w,coat(pick(['997054','8e664f','996f57','ae8766']),timber),a=t)
   if kind=='plank' or (j<2 or j>=total-2) and not railBridge:continue
   for side in [-1,1]:
    X,Z=delta(x,z,t,0,(w*.5-.128)*side)
    box(X,.145,Z,L+.088,.211,.251,'69665c',a=t)
    box(X,.641,Z,.126,1.28,.159,color0,a=t)
    for h in [.43,.841,1.188]:
     box(X,h,Z,L+.071,.123 if h>1 else .062,.14,color0,a=t)
    if hot or timberDeck:
     for q in [-2,-1,1,2]:
      a1,b1=delta(X,Z,t,q*.411,0)
      box(a1,.818,b1,.068,.78,.074,color0,a=t)
     cyl(X,1.272,Z,.106,.1,'d0af69',n=6)
    if railBridge:
     box(X,4.72,Z,L+.071,.23,.24,color0,a=t)
     l,r=delta(X,Z,t,-L*.5,0),delta(X,Z,t,L*.5,0)
     post((l[0],4.72 if j%2 else .17,l[1]),(r[0],.17 if j%2 else 4.72,r[1]),.126,color0,n=5)
    if not railBridge and j in [2,total-3]:attach('bridgeLantern',X,.102,Z,t)
    cuboid(key,X,Z,L+.122,.269,t,1.29)
   if j%7==3:
    box(x,-1.821,z,1.21,3.03,w*.71,'6e7776',a=t)
    box(x,-.826,z,1.76,.623,w*.9,'a29b89',a=t)
 place(key,0,0,0)
# Around the margin, mounds rise behind the last working street. All contours
# and the tree line are geometry; no parallax card or painted skyline.
frame=survey['frame']
def field(x,z):
 u,v=frame['origin']
 return delta(*frame['anchor'],frame['angle'],x-u,z-v)
# Three independent watersheds. The first row follows the boundary of the
# buildable valley; each following row folds back into its own side gullies.
# Plant tree roots at actual vertices, not at estimated ellipsoid heights.
for j in range(3):
 key='hillValley'+str(j)
 N=[1296,972,648][j];M=[21,17,13][j]
 pts=[];faces=[];shades=[];groves=[]
 colors=[['47754a','4e7345','61824a','416948'],['3c6653','427454','3e6257'],['345b64','3d6260','3f6269']][j]
 for k in range(N):
  theta=2*pi*k/N
  ex,ez=cos(theta),sin(theta)
  limit=1/max(abs(ex)/645,abs(ez)/423)
  for row in range(M):
   v=row/(M-1)
   s=theta+.021*cos(21*theta+3.2*v+4*j)+.011*sin(43*theta+6*v)
   trough=(.5+.5*sin(69*s+1.51*j+3.73*v))**2
   shoulder=.6*sin(6*s-1.7*j)+.29*cos(16*s+j*3.64)+.225*cos(25*s+2*j)+.161*sin(47*s-2*j)+.079*sin(102*s+3*v)
   gates=1-.23*cos(3*s)
   d=limit+[39,138,264][j]+v*[193,273,335][j]+13*sin(theta*13-1.6*j)
   X,Z=585+ex*d,430+ez*d
   x,z=field(X,Z)
   w=v+.104*sin(15*theta-4*j)*sin(pi*v)
   height=[53,102,153][j]*(1+shoulder*.57)*gates
   split=1.4*cos(k*2+v*5)+2.26*sin(149*s-4.51*v)+1.08*cos(s*221-v*13)
   y=-5.7+sin(pi*w)**1.44*(height-trough*(6+2*j)+split+U(-1.47,1.36))
   pts.append((x,y,z))
   shades.append(tint(color(pick(colors)),.884+.107*shoulder-.128*trough+U(-.084,.103)))
   if row<M-1:
    i=k*M+row;h=((k+1)%N)*M+row
    faces.extend([(i,h,i+1),(i+1,h,h+1)])
   if y>0 and v<.65 and U(0,1)<[.468,.247,.064][j]+(.369 if .43<v<.553 else 0):
    groves.append((k*M+row,pick([0,1,2,3,4,5])))
 # Round off high-frequency rock noise on the two far silhouettes.
 if j:
  H=np.array(pts).reshape(N,M,3)[:,:,1]
  for _ in range(j*7):
   H=.42*H+.22*(np.roll(H,1,0)+np.roll(H,-1,0))+.07*(np.roll(H,2,0)+np.roll(H,-2,0))
  pts=[(x,float(H[k//M,k%M]),z) for k,(x,_,z) in enumerate(pts)]
 with model(key):
  P.geo(pts,faces,coat('577b64',70+j),1)
  P.c[-len(pts):]=shades
 place(key,0,0,0)
 for i,style in groves:
  x,h,z=pts[i]
  around=[pts[(i+a)%len(pts)] for a in [-1,1,M,-M,M-1,-M+1,M+1,-M-1]]
  slope=max((h-y)/max(.41,math.hypot(X-x,Z-z)) for X,y,Z in around)
  if slope<1.18:place('hillTree'+str(style),x,h-.663-max(.0,slope-.32)*2.16,z,U(-pi,pi))
for j in range(76):
 x,z=field(U(-99,1300),U(-98,976))
 place('cloud'+str(j%6),x,U(89,162),z,U(-.8,.81))
