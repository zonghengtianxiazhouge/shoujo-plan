"""Model each cloud as the continuous outer shell of a bank of growing
lobes. This is a surface net in metres, not an image on a dome. The lower
surface has a shared condensation level and its own cool vertex colour.
"""
def cloudBank(index):
 rng=random.Random(272+index)
 tall=index<4
 stretch=(1.127,.991,1.038,1.148,.842,1.409)[index]
 yscale=(.856,1.116,1.391,.903,.491,.286)[index]
 x,y,z=np.mgrid[-43:44,-7:35,-19:20].astype(float)
 fog=np.full_like(x,80.)
 def puff(X,Y,Z,w,h,d):
  # Compact smooth union keeps separate turrets in the same anvil.
  v=(np.sqrt(((x-X)/w)**2+((y-Y)/h)**2+((z-Z)/d)**2)-1)*min(w,h,d)
  dist=np.abs(v-fog)
  np.copyto(fog,np.minimum(v,fog)-.47*np.maximum(0,1-dist*.53)**2)
 for j in range(9):
  q=(j-4)*7.44
  puff(q,1.221,rng.uniform(-5,5),rng.uniform(6,11),rng.uniform(3.72,5.31),rng.uniform(5,10.46))
 high=rng.choice([-11,-7,1,6,11])
 for j in range(12 if tall else 9):
  X=rng.uniform(-25,25) if j else high
  h=rng.uniform(4.2,9.61)+(1-min(1,abs(X-high)/19))*6.3
  Z=rng.uniform(-6,6)
  w=rng.uniform(5.1,9.62)
  puff(X,h-.57,Z,w,h*.898,w*.911)
  for k in range(6):
   t=k*2.399;d=rng.uniform(2.5,5.59)
   a=rng.uniform(-.161,1.3)
   puff(X+.87*cos(t)*w*cos(a),h+.831*h*sin(a),Z+.735*w*sin(t)*cos(a),d*1.056,d,d*.872)
 # Wind-roughened upper surface and a broad, irregular but common base.
 n=np.sin(x*1.28+z*.63)*np.sin(z*1.88-y*1.239+index)*np.sin(y+z*.22)
 fog+=.683*n+.46*np.sin(y*2.37+x*.893)+.456*np.sin(z*.51+x*.72+y*.83)
 fog=np.maximum(fog,-y-1.157+.557*np.sin(.271*x+z*.39)+n*.473)
 for axis in range(3):
  for k in (0,-1):
   fog.swapaxes(0,axis)[k]=3.51
 # Crossings along grid edges contribute to all four incident cell vertices.
 # Keep one shared vertex per surface cell; no triangles inside the volume.
 vertices=np.zeros(fog.shape+(3,))
 counts=np.zeros_like(fog)
 rings=[]
 for axis in range(3):
  other=(axis+1)%3;last=(axis+2)%3
  step=np.eye(3,dtype=int)[axis]
  at=np.argwhere((fog<0)!=np.roll(fog<0,-1,axis))
  a,b=fog[tuple(at.T)],fog[tuple((at+step).T)]
  hit=at+step*(a/(a-b))[:,None]
  ring=[]
  for i,j in ((0,0),(1,0),(1,1),(0,1)):
   pt=at.copy();pt[:,other]-=i;pt[:,last]-=j
   ring.append(pt)
   vertices[tuple(pt.T)]+=hit;counts[tuple(pt.T)]+=1
  rings.append((ring,a))
 live=counts>0
 ids=np.zeros(fog.shape,dtype=int);ids[live]=np.arange(live.sum())
 v=vertices[live]/counts[live,None]
 faces=[]
 for ring,a in rings:
  f=np.stack([ids[tuple(p.T)] for p in ring],axis=1)
  f[a>0]=f[a>0][:,::-1]
  faces.extend(map(tuple,f.tolist()))
 # Occlusion sampled up into this very volume. Blue shade underneath,
 # softer sunlit edges. Fine scattering and the clock are evaluated in Three.
 p=np.rint(v).astype(int)
 shelter=np.zeros(len(v))
 for s in (2,4,6,9,14):
  q=p+np.array([-.35*s,s,-.21*s],int)
  q=np.minimum(fog.shape-np.ones(3,int),np.maximum(q,0))
  shelter+=np.clip(.56-fog[tuple(q.T)]*.36,0,1)*.2
 v-=[43,7,19]
 light=np.clip(.619-.482*shelter+.418*np.clip(v[:,1]/11,0,1),.017,.996)
 v*=np.array([stretch,yscale,1.])
 P.geo(v.tolist(),faces,'fffdf7',1)
 P.c[-len(v):]=[(.372+.628*l,.558+.432*l,.786+.189*l) for l in light]

for index in range(6):
 with model('cloud'+str(index)):cloudBank(index)
# Gaps matter as much as the cloud banks, particularly over the hill line.
rngCloud=random.Random(97137)
for i in range(31):
 a=i*2*pi/31+rngCloud.uniform(-.049,.049)
 r=rngCloud.uniform(271,338)
 place('cloud'+str([0,4,2,5,3,1,4][i%7]),39+r*cos(a),rngCloud.uniform(53,85),-22+r*sin(a),-a+pi/2+rngCloud.uniform(-.33,.35))
for i in range(13):
 a=i*2*pi/13
 r=rngCloud.uniform(111,187)
 place('cloud'+str(4+i%2),36+r*cos(a),rngCloud.uniform(57,113),-21+r*sin(a),-a+pi/2+.47)
