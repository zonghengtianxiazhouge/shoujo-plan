"""Three overlapping, wooded ridges. All terrain, trees and roofs are 3D.
Use an independent generator: moving a mountain never rearranges a yard."""
prng=random.getstate();random.seed(901629)
# Geometry at the ridgeline is a contiguous copse, not evenly spaced
# full-height firs on a comb. The root mass disappears inside the slope.
def copse(style):
 tone=pick(['446740','456841','3e6b50','547745','467547','637e42'])
 for branch in range(5):
  az=branch*2.4;size=U(1.35,2.363)*(1 if branch else 1.387)
  x=cos(az)*(1.682 if branch else 0);z=sin(az)*(1.591 if branch else 0)
  size*=.764
  high=U(2.161,3.277)+(.611 if branch==0 else 0)
  bright=1.11 if branch==0 else U(.81,1.197)
  n=8
  points=[(x,high,z),(x,-5.262,z)]
  triangles=[]
  for k in range(n):
   a=k*2*pi/n+.51*branch
   s=U(.654,1.161)
   dx=size*cos(a)*s;dz=size*sin(a)*s
   points.extend([(x+.616*dx,high*U(.622,1.036),z+.653*dz),
                  (x+dx,U(.06,2.241),z+dz)])
   i=k*2+2;b=(k+1)%n*2+2
   triangles.extend([(0,b,i),(i,b,b+1,i+1),(i+1,b+1,1)])
  P.geo(points,triangles,coat(tint(color(tone),bright),73),.375)
 if style%2:
  for j in range(4):
   x=U(-1.72,1.481);z=U(-1.401,1.477);h=U(3.582,4.72);v=[(x-.128,h,z+.071)]
   f=[]
   for k in range(7):
    a=2*pi*k/7
    r=U(.721,1.462)
    v.append((x+r*cos(a),U(.511,1.599),z+r*sin(a)))
    f.append((0,(k+1)%7+1,k+1))
   P.geo(v,f,coat(pick(['375840','486a40','3c6850']),73),.502)
for j in range(6):
 with model('hillTree'+str(j)):copse(j)
def ridge(j):
 N=[792,704,613][j];M=24
 points=[];polys=[];tints=[];groves=[]
 for k in range(N):
  a=2*pi*k/N
  mass=sin(6*a+j*4.21)+.5*sin(16*a-1.61*j)+.38*cos(23*a+j*2.33)+.17*cos(61*a-j*.21)+.087*sin(99*a+j*.266)
  limit=215.2/max(abs(cos(a)),abs(sin(a)))
  # Follow the valleys down from the watershed. Folds, rocky spurs and
  # side ridges all turn in plan as well as rising on the horizon.
  curl=.071*sin(a*13+j*1.84)+.037*sin(a*21-j*2.85)
  for n in range(M):
   t=n/(M-1)
   u=t+curl*sin(t*pi)
   d=limit+[31,98,172][j]+t*[118,147,169][j]
   x=38+cos(a)*d;z=-19+sin(a)*d
   turn=a+.069*sin(6*a+u*3.62-j)*(.21+.72*u)+.017*sin(31*a+2.72*u-j*.16)
   shoulder=.5-.5*cos(turn*42+u*4.1+j*2.84)
   gully=(.5+.5*cos(89*turn+3.14*u+.31*j))**3
   crest=abs(sin(pi*u))**1.23
   lift=([23.7,52.6,87.61][j]+[7.24,13.9,19.2][j]*mass)
   split=2.191*cos(a*136.1+u*11.1)+1.62*cos(turn*112-u*.64)+.67*sin(a*247-17*u)
   f=lift+shoulder*8.94-(2.81+2.64*j)*gully+split
   h=-5.31+crest*(f+U(-1.28,1.36))
   if x>255 and j==0:
    h-=min(1,max(0,(37-abs(z-70))/17))*min(1,max(0,1-(x-335)/17))*18
   # Earth belongs ABOVE the barrel vault. Raise the foot of each
   # hillside here so no triangle can drop through the railway alignment.
   if j==0 and abs(z)<18:
    depth=max(x-274.66,-201.133-x)
    if 0<depth<62:
     h=max(h,-4.151+min(1,(18-abs(z))/9,(62-depth)/13)*(12.611+.791*cos(z*.347)))
   points.append((x,h,z))
   v=.732+.34*shoulder-.104*gully+.137*crest+U(-.086,.068)
   tone=[['467344','517a46','648040','416e4c'],['356558','41674d','355d5a','356650'],['3b585f','3d625d','395a68','3e5964']][j]
   tints.append(tint(color(pick(tone)),v))
   # Plant on the sampled slope, with an irregular tree line that holds
   # up at the top of the stairs. No vertical foliage cards.
   density=.78 if j==0 else .415 if j==1 else .2
   density*=.841+.148*sin(27*turn-4*u)+.088*sin(55*turn)
   if .47<u<.566:density+=.46
   if h>.34 and u<.647 and abs(z)>4.1 and U(0,1)<density:
    style=pick([0,1,2,3] if u>.31 else [1,2,3,4,5])
    groves.append((k*M+n,style,U(-pi,pi)))
   if n<M-1:
    i=k*M+n;v0=((k+1)%N)*M+n
    polys.extend([(i,v0,i+1),(i+1,v0,v0+1)])
 # The distant watershed has round shoulders, not a row of cones.
 # Smooth along the contour rather than across the valley. The first
 # ridge and the load bearing ground above the rail tunnels stay intact.
 if j:
  H=np.array(points).reshape(N,M,3)[:,:,1]
  smoothH=H.copy()
  for _ in range(4 if j==1 else 9):
   smoothH=.38*smoothH+.235*(np.roll(smoothH,-1,0)+np.roll(smoothH,1,0))+.075*(np.roll(smoothH,-2,0)+np.roll(smoothH,2,0))
  rim=H-smoothH
  crest=(smoothH+rim*(.134 if j==1 else .059))*(.956 if j==1 else .872)
  points=[(p[0],float(crest[k//M,k%M]),p[2]) for k,p in enumerate(points)]
 P.geo(points,polys,coat('5a7976',70+j),1)
 P.c[-len(points):]=tints
 if j==0:plan['relayAt']=max([list(p) for p in points if 61<p[0]<117 and p[2]<-238],key=lambda p:p[1])
 cover=[]
 for i,style,face in groves:
  x,h,z=points[i]
  # Do not let crowns grow out horizontally from a sheer face.
  around=[points[(i+off)%len(points)] for off in [-1,1,M,-M,M-1,-M+1,M+1,-M-1]]
  steep=max((h-H)/max(.41,math.hypot(X-x,Z-z)) for X,H,Z in around)
  if steep>1.17:continue
  if abs(z)<8.2 and 0<max(x-274.66,-201.133-x)<48:continue
  cover.append(('hillTree'+str(style),x,h-1.226-max(.0,steep-.318)*2.437,z,face))
 return cover
for j in range(3):
 with model('hillRidge'+str(j)):forest=ridge(j)
 place('hillRidge'+str(j),0,0,0)
 for tree in forest:place(*tree)
# Houses just outside the playing area retain sills, entrances and
# balustrades. Lots turn their doors towards the last stretch of road.
for i in range(8):
 w,d,levels,tone,frameC,roof,shape=lots[i]
 H=.315+levels*2.839
 with model('edgeHome'+str(i)):
  box(0,H*.5,-d*.5,w,H,d,tone)
  box(0,.183,-d*.5,w+.104,.36,d+.131,'93938b')
  if shape=='gable':
   r=w*.5+.521
   for s in (-1,1):
    box(s*r*.5,H+.16*r,-d*.5,r*1.05,.18,d+.94,roof,roll=-s*.31)
    v=[(w/2,H,-d*.5+s*d*.5),(-w/2,H,-d*.5+s*d*.5),(0,H+r*.31,-d*.5+s*d*.5)]
    P.geo(v,[(0,1,2)],tone)
  elif shape=='hip':hip(w,d,H,roof)
  else:box(0,H+.165,-d*.5,w+.379,.347,d+.468,roof)
  for q in [-1,1]:
   box(q*(w*.5-.112),H*.5,.047,.113,H,.114,frameC)
   for r in [-1,1]:
    box(q*w*.5,H*.5,-d*.5+r*(d*.5-.089),.156,H,.146,frameC)
   for j in range(levels):
    y=1.624+2.839*j
    x=q*w*.279
    box(x,y,.093,w*.31+.13,1.451,.118,frameC)
    box(x,y,.174,w*.31,1.289,.045,glass)
    box(x,y,.197,.067,1.331,.046,frameC)
    box(x,y+.816,.18,w*.31+.321,.109,.451,roof)
    if i%3!=0:
     box(x,y-.263,.617,w*.352,.065,.081,frameC)
     box(x,y-.697,.371,w*.353,.136,.736,'a89a88')
     for t in range(8):box(x+(t-3.5)*w*.048,y-.492,.623,.054,.501,.037,frameC)
    box(q*w*.5,y,-d*.59,.118,1.409,d*.411,frameC)
    for sign in (-1,1):
     # Sills, casements and narrow service balconies also read at the
     # side of the last inhabited property, especially across a field.
     X=q*(w*.5+.053)
     box(X,y,-d*.59+sign*d*.102,.071,1.276,d*.187,glass)
     for ledge in [-1,1]:
      box(X,y+.678*ledge,-d*.59+sign*d*.102,.178,.062,d*.214,frameC)
     box(X+.088*q,y,-d*.59+sign*d*.102,.051,.023,d*.187,frameC)
    box(q*(w*.5+.137),y+.76,-d*.59,.421,.089,d*.438,roof)
    if (i+j)%3:
     box(q*(w*.5+.178),y-.623,-d*.59,.463,.122,d*.417,frameC)
     box(q*(w*.5+.386),y-.267,-d*.59,.052,.047,d*.418,frameC)
     for k in range(9):box(q*(w*.5+.384),y-.473,-d*(.395+.049*k),.052,.387,.034,frameC)
   for k in [-1,1]:
    x=q*(.5*w+.093);z=-.5*d+k*(d*.5-.254)
    post((x,.097,z),(x,H-.016,z),.062,'707976',n=6)
    for j in range(levels):box(x,2.408+2.84*j,z,.182,.047,.132,'525863')
   box(q*(w*.5+.171),H-.048,-d*.5,.233,.116,d+.693,roof)
   box(q*(w*.5+.046),.393,-d*.5,.154,.106,d+.137,'817568')
   if (q+i)%2:
    box(q*(w*.5+.323),.471,-d*.215,.488,.701,.968,'cccebe')
    post((q*(w*.5+.542),.467,-d*.224),(q*(w*.5+.588),.467,-d*.224),.268,'596968',n=10)
  box(0,1.301,.144,1.459,2.122,.224,frameC)
  box(0,1.323,.281,1.296,2.033,.061,'714d3a')
  box(-.194,1.626,.316,.463,1.274,.046,glass)
  box(.521,1.249,.356,.037,.611,.087,'dbac72')
  box(0,.154,.637,1.904,.296,1.271,'97958c')
  box(0,2.551,.684,2.49,.176,1.422,roof)
  if levels>1:
   box(0,3.009,-d*.5,w+.084,.163,d+.181,frameC)
   box(0,4.322,.11,1.056,.961,.177,frameC)
   box(0,4.323,.215,.907,.812,.066,glass)
  if i%2:
   post((.59,H,-d*.367),(.59,H+3.934,-d*.367),.041,staff)
   box(.59,H+3.601,-d*.367,1.646,.049,.049,iron)
   for j in range(6):box(.028+j*.241,H+3.601,-d*.367,.026,.026,.627-.038*j,iron)
# Roads continue beyond the map. They bend between hedges before the
# underlying terrain rises to meet them; they are not navigation targets.
outerGreen=[]
for sign in [-1,1]:
 with model('outRoad'+str(1 if sign>0 else 0)):
  def edge(t,u,y):
   offset=.022*max(0,t-9)**2
   return (sign*offset+u,y+.0021*max(0,t-7)**2,t)
  def lane(a,b,p,q,y,c):
   P.geo([edge(a,p,y),edge(a,q,y),edge(b,q,y),edge(b,p,y)],[(0,1,2,3)],c)
  for q in (-1,1):solid(q*3.343,1.491,.117,3.031,.068,.732)
  for j in range(39):
   lane(j,j+1,-3.166,3.166,.015,'626969')
   if j%7<3:lane(j,j+1,-.05,.05,.029,coat(ivory,33))
   for q in [-1,1]:
    lane(j,j+1,q*2.744,q*2.834,.023,coat(white,33))
    lane(j,j+1,q*3.084,q*5.119,.094,'b8b1a3')
    p=edge(j,q*3.13,.086);r=edge(j+1,q*3.13,.086)
    post(p,r,.084,'b0ac9c',n=5)
    post(edge(j,q*3.343,.683),edge(j+1,q*3.343,.683),.056,'d1d5c7',n=5)
    if j%3==0:
     post(edge(j,q*3.343,.042),edge(j,q*3.343,.762),.053,'dce0d4',n=6)
     post(edge(j,q*3.343,.71),edge(j,q*3.343,.788),.061,'cf862c',n=7)
  # A planted bank supports the rising asphalt and the guard rails.
  for j in range(39):
   for q in [-1,1]:
    u=5.12*q;w=q*(6.453+max(0,j-7)*.173)
    P.geo([edge(j,u,.054),edge(j+1,u,.054),(edge(j+1,w,0)[0],-.023,j+1),
     (edge(j,w,0)[0],-.023,j)],[(0,1,2,3)],'93a470')
def turnOff(k,x,z,a):
 place('outRoad'+str(k),x,0,z,a)
 for side in (-1,1):
  for j in (4.7,11.82,17.26,21.878,26.379,31.241):
   u=(1 if k else -1)*.022*max(0,j-9)**2+side*(5.973+j*.074)
   X=x+cos(a)*u+sin(a)*j;Z=z+cos(a)*j-sin(a)*u
   if j<18.7:
    place('tree'+str(pick([0,1,3])),X,0,Z,U(-pi,pi))
    for m in [-1,1]:
     place('meadow'+str(pick([0,1,3])),X+m*cos(a)*.39,0,Z+m*sin(a)*.342,a)
   else:outerGreen.append(('sugi'+str(pick([0,1])),X,-.02,Z,U(-pi,pi)))
  for j in range(5):
   u=5.651*side;t=4.786+1.819*j
   X=x+cos(a)*u+sin(a)*t;Z=z+cos(a)*t-sin(a)*u
   place('hedge'+str(j%4),X,0,Z,a+pi/2)
def vergeHomes(horizontal,side,starts,ends,doors,omit):
 # For each façade local +Z points back into town.
 a=(pi if side>0 else 0) if horizontal else -side*pi/2
 base=(194 if side>0 else -241) if horizontal else (258 if side>0 else -179)
 for i,v in enumerate(range(starts,ends,15)):
  if any(abs(v-t)<12.16 for t in doors) or any(lo<=v<=hi for lo,hi in omit):continue
  far=base+side*U(-1.578,2.139)
  x,z=(v,far) if horizontal else (far,v)
  place('edgeHome'+str((i*7+side+(3 if horizontal else 0))%8),x,0,z,a)
  for k in [-1,1]:
   def step(u,d):return (x+cos(a)*u+sin(a)*d,z+cos(a)*d-sin(a)*u)
   u,v0=step(k*5.809,U(.359,2.973))
   place('tree'+str(pick([0,1,3])),u,0,v0,U(-pi,pi))
   for j in range(3):
    u,v0=step(k*(2.247+1.909*j),3.618)
    place('hedge'+str((i+j)%3),u,0,v0,a)
roots=[-26,34,141]
west=roots+[-76,-119,-162,88]
south=[-116,-39,56,127,223]
vergeHomes(True,-1,15,246,[],[])
vergeHomes(True,1,-157,243,south,[])
vergeHomes(False,-1,-210,175,west,[(-12,12)])
vergeHomes(False,1,-212,175,roots,[(-13,14),(49,91)])
for j,Z in enumerate(west):turnOff(j%2,-168.911,Z,-pi/2)
for j,Z in enumerate(roots):turnOff(1-j%2,247.963,Z,pi/2)
for j,X in enumerate(south):turnOff(1-j%2,X,178.961,0)
# Wooded breaks between the last inhabited blocks and the hills.
for j in range(332):
 a=j*2*pi/332+U(-.003,.003);r=U(226,241)/max(abs(cos(a)),abs(sin(a)))
 x=38+cos(a)*r;z=-19+sin(a)*r
 if x>242 or x< -166:
  if abs(z)<8 or (x>240 and 52<z<88):continue
  if min(abs(t-z) for t in (roots if x>240 else west))<8:continue
 if z>181 and min(abs(t-x) for t in south)<8:continue
 if z< -223 and x<0:continue
 if j%2==0:outerGreen.append(('sugi'+str(pick([0,1])),x,0,z,U(0,pi)))
 else:place('tree'+str(pick([0,3])),x,0,z,U(0,pi))
for Z in roots:
 for X in [-167,245]:
  for j in range(4):place('tree'+str(j%2),X,0,Z+5.98+5.176*j)
read('tunnels')
read('cumulus')
random.setstate(prng)
