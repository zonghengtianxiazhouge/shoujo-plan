"""Ground-level life. Leaning tufts, sedges and small daisies grow against
the drain and outside garden walls. Low detail is still three-dimensional.
"""
growSeed=random.getstate();random.seed(66707)
blade=32
for seed in range(5):
 with model('verge'+str(seed)):
  shades=[['547140','798934','8f9d41','95ad54','9db165'],['3f6e43','739049','7c9b55','94b765'],['718348','86a460','798935','a5ad4b'],['426643','528254','72935a','aec06c'],['839643','988642','639342','91a665']][seed]
  for j in range(31):
   x=U(-.704,.701);z=U(-.147,.161)
   r=U(.063,.257)*(.733+.154*cos(x*6+j))
   for k in range(7):
    a=k*2.399+x*23;h=r*U(.562,1.146)
    base=Vector((x,-.009,z))
    wide=Vector((-sin(a),0,cos(a)))*U(.006,.022)
    mid=Vector((cos(a)*h*.244,h*.683,sin(a)*h*.244))
    tip=Vector((cos(a)*r*.636,h,sin(a)*r*.636))
    P.geo([base-wide*.57,base+wide*.57,base+mid+wide,base+mid-wide,base+tip],[(0,1,2,3),(3,2,4)],coat(pick(shades),blade),.321)
   if j%6==0:
    for k in range(4):
     whorl(Vector((x,.038,z)),k*1.413,.126,shrubTones[seed%4],1.176)
  for j in range(7+seed):
   x=U(-.686,.686);z=U(-.109,.113);y=U(.144,.323)
   o=Vector((x,y,z));post((x+.041,.011,z-.032),o,.0026,'74854e',n=3)
   if seed in [0,3]:
    post(o,o+Vector((.014,.052,.006)),.009,'cca96d',.001,n=5)
    continue
   tone=pick([ivory,'fcf5dc','e6dc99','f7e8cc']) if seed!=4 else 'd88955'
   for k in range(6):
    a=k*pi/3+j
    u=Vector((cos(a),.19,sin(a)))*.034;b=Vector((-sin(a),0,cos(a)))*.013
    P.geo([o,o+u*.54+b,o+u,o+u*.523-b],[(0,1,2,3)],tone)
   ball(x,y+.006,z,.011,.009,.011,'d9ab52',5,3)
# Small annuals in densely walked areas. Keep the public strip itself open.
# Test each clump, not just its seed, against *all* adjoining paths.
# Using the measured segments also accounts for bends and the three T junctions.
clearways=[(x,z,a-x,b-z,5.19) for x,z,a,b in plan['streets']]
for _,width,points in plan['alleys']:
 for (x,z),(a,b) in zip(points,points[1:]):
  clearways.append((x,z,a-x,b-z,width*.5+.133))
def plantEdge(x,z,angle,kind,y=.005):
 for t in (-.711,0,.711):
  u=x+t*cos(angle);v=z-t*sin(angle)
  for a,b,dx,dz,r in clearways:
   q=max(0,min(1,((u-a)*dx+(v-b)*dz)/(dx*dx+dz*dz)))
   if (u-a-q*dx)**2+(v-b-q*dz)**2<r**2:return
 place(kind,x,y,z,angle)
for label,W,nodes in plan['alleys']:
 for (x,z),(a,b) in zip(nodes,nodes[1:]):
  dx=a-x;dz=b-z;l=math.hypot(dx,dz);angle=atan2(-dz,dx)
  count=round(l/1.126)
  for side in (-1,1):
   for j in range(count):
    if random.random()<.179:continue
    t=(j+.5)/count;off=side*(W*.5+U(.241,.463))
    X=x+dx*t+off*(-dz)/l;Z=z+dz*t+off*dx/l
    plantEdge(X,Z,angle+U(-.073,.073),'verge'+str(random.randrange(5)))
# Gravel, rather than a perfectly sharp line of grass, around a tree pit.
with model('rootBed'):
 v=[];f=[]
 for j in range(17):
  a=j*2*pi/17;R=U(.436,.717)
  v.extend([(.279*cos(a),.02,.271*sin(a)),(R*cos(a),.008,R*sin(a))])
  q=j*2;s=(j+1)%17*2;f.append((q,s,s+1,q+1))
 P.geo(v,f,coat('76684e',plaster))
 for j in range(15):
  a=2.399*j;r=U(.389,.643)
  o=Vector((r*cos(a),.027,r*sin(a)))
  whorl(o,a,.191,shrubTones[2])
  if j%3==0:ball(*o,.091,.054,.076,'9c8f76',6,3,.16)
for k,x,y,z,a in plan['items'][:]:
 if k in ['tree0','tree1','tree2','tree3'] and abs(y)<.076:
  place('rootBed',x,y,z,a)
 elif k.startswith('house') and k[5:].isdigit():
  w,d=lots[int(k[5:])][:2]
  s=1 if abs(a)<1.57 else -1
  for q in [-1,1]:
   for v in [.179,.531,.839]:
    if random.random()>.401:
     plantEdge(x+(w*.5+.269)*q,z-s*v*d,pi/2,'verge'+str(random.randrange(5)),0)
   if random.random()>.4:plantEdge(x+w*.241*q,z-s*(d+.214),0,'verge1',0)
random.setstate(growSeed)
