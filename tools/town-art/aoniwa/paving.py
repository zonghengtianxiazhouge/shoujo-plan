"""Town survey, street sections, impressed pavement, drainage and bus stops."""
paint(asphalt,'626969','777576','606266','727174','85827e','54585b')
paint(paver,'cdbdaa','b5aa97','a69883','a99d88','c7b496','c7b8a5','b5a99a')
paint(metal,'313f4a','73766c','4a5052','3e434b')
for z in [-26,34,141,-76,-119,-162,88]:
 a,b=(-169,248) if z in [-26,34,141] else (-169,0 if z<0 else 17)
 plan['streets'].append([a,z,b,z])
for x in crossings:
 a,b=(-188 if x<0 else -33,179)
 plan['streets'].append([x,a,x,b])
def flat(x,y,z,w,d,c,a=0):
 u=w*.5*cos(a);v=w*.5*sin(a);s=d*.5*cos(a);t=d*.5*sin(a)
 P.geo([(x-u+t,y,z+v+s),(x+u+t,y,z-v+s),(x+u-t,y,z-v-s),(x-u-t,y,z+v-s)],[(0,1,2,3)],c,1)
def pavement(x,z,w,d,c='cdbdaa',y=.006):flat(x,y,z,w,d,c)
with model('sewer'):
 cyl(0,.008,0,.382,.019,'464748',n=32)
 cyl(0,.026,0,.341,.007,'777675',n=32)
 cyl(0,.033,0,.327,.002,'404548',n=32)
 cyl(0,.034,0,.147,.003,'797b73',n=28)
 for i in range(21):
  a=2*pi*i/21
  flat(.23*sin(a),.036,.23*cos(a),.016,.161,'96958d',a)
  flat(.254*sin(a+.097),.036,.254*cos(a+.097),.035,.072,'73766c',a+.097)
 for i in range(5):
  a=i*pi/5;flat(0,.038,0,.024,.239,'4a5052',a)
with model('grate'):
 box(0,.019,0,.751,.016,.286,'3e434b')
 for i in range(16):flat(-.349+i*.0464,.031,0,.021,.278,'96968e')
 for v in [-.14,0,.14]:flat(0,.032,v,.747,.021,'878475')
with model('yellowBlock'):
 flat(0,.105,0,.348,.325,'e2b24a')
 for j in range(4):
  for k in range(4):cyl((j-1.5)*.082,.103,(k-1.5)*.078,.017,.007,'e7c24f',n=5)
# Road mirror, 680 mm clear aperture. The only surface on the spherical
# part is glass. Its origin is the centre of curvature, so reflected rays
# can use the true radial normal even where the glTF seams split vertices.
def junction():
 tilt=.182;R=1.36;r=.341
 c=cos(tilt);s=sin(tilt)
 def P0(u,v,h):return (u,c*v-s*h,s*v+c*h)
 with model('junctionLens'):
  vv=[P0(0,0,R)];ff=[]
  n=52
  for j in range(1,9):
   d=j*r/8;h=math.sqrt(R*R-d*d)
   for k in range(n):vv.append(P0(d*cos(k*2*pi/n),d*sin(k*2*pi/n),h))
   for k in range(n):
    a=1+n*(j-1)+k;b=1+n*(j-1)+(k+1)%n
    ff.append((0,a,b) if j==1 else (a-n,a,b,b-n))
  P.geo(vv,ff,'94b4bf',1)
 with model('poleMirror'):
  cyl(0,0,0,.052,2.916,'ca6a32',n=12)
  solid(0,0,.127,.127,0,2.98)
  for h in [.617,.927,1.237]:cyl(0,h,0,.055,.141,'fff6cf')
  def cap(d,u=0,v=0):
   a,b,e=P0(u,v,d)
   return (.432+a,2.626+b,.123+e)
  box(.204,2.617,-.046,.444,.052,.043,iron)
  for h in [2.562,2.671]:
   cyl(0,h,0,.064,.041,'858c8c')
   box(.135,h+.018,-.052,.272,.017,.021,'8d8e90')
  post(cap(-.197),cap(-.097),.112,iron,.319,36)
  post(cap(-.126),cap(-.054),.388,'df762d',.397,54)
  post(cap(-.056),cap(-.049),.398,'ef8134',n=54)
  post(cap(-.05),cap(-.044),.357,'374757',n=54)
  attach('junctionLens',*cap(-R))
  for j in range(10):
   a=2*pi*j/10
   u=.373*cos(a);v=.373*sin(a)
   post(cap(-.051,u,v),cap(-.042,u,v),.008,'89877c',n=6)
  # Thin rolled hood over the top half with a visible dark inside.
  for d,c0 in [(0,'df762d'),(-.009,'985236')]:
   vv=[];ff=[]
   for j in range(29):
    a=pi*j/28;D=.397+d
    for t in [-.096,.052+.058*sin(a)]:vv.append(cap(t,D*cos(a),D*sin(a)))
    if j<28:
     i=j*2
     ff.append((i,i+2,i+3,i+1) if d==0 else (i,i+1,i+3,i+2))
   P.geo(vv,ff,c0)
  board('注意',0,1.648,.05,.196,.14,'f4d96a',iron)
junction()
with model('busStop'):
 cyl(0,0,0,.318,.139,'89877c',.248,n=18)
 cyl(0,.11,0,.047,2.373,iron)
 post((0,2.138,-.051),(0,2.138,.021),.343,red,n=32)
 post((0,2.138,.019),(0,2.138,.037),.307,ivory,n=32)
 word('青庭バス',0,2.14,.048,.47,.111,jade)
 box(0,1.28,0,.522,.834,.103,jade)
 box(0,1.256,.054,.459,.703,.025,'f4f3d9')
 for j in range(11):
  box(0,1.539-.057*j,.069,.398,.006,.01,iron)
  for k in range(4):box(-.176+.102*k,1.519-.057*j,.069,.048,.018,.011,iron if k else red)
 solid(0,0,.51,.51,0,2.42)
with model('busRoof'):
 for s in [-1,1]:
  box(s*2.49,1.408,-.706,.139,2.818,.136,jade,True)
  post((s*2.49,1.776,-.706),(s*2.49,2.58,.566),.055,jade)
  box(s*2.49,2.594,-.05,.141,.078,2.266,jade)
 box(0,2.722,0,5.992,.081,2.294,'8da6a7',tilt=.023)
 for j in range(13):box(-2.876+j*.478,2.78,0,.041,.049,2.293,iron,tilt=.024)
 for v in [-1,1]:box(0,2.679,v*1.118,5.979,.147,.125,ivory)
 for s in [-1,1]:attach('bench',s*1.013,0,-.25)
 board('青 庭 町',0,2.407,1.132,2.123,.435,jade)
def road(k,a,b,c,e):
 along=a!=c
 L=(c-a)+(e-b);x=(a+c)/2;z=(b+e)/2
 def uv(u,v):return (x+u,z+v) if along else (x+v,z+u)
 def strip(u,v,w,h,y,t):flat(*((u,y,v) if along else (v,y,u)),w if along else h,h if along else w,t)
 def walkout(t):
  # The cinema and the public park face each other across this road.
  return abs(x+t-91) if along and z==141 else 10000
 def driveway(t,s):
  return abs(x+t+156.75) if along and z==34 and s>0 else 10000
 def bevel(u,s,height,finish,D):
  # The back falls to the shop entrances. At an intersection both
  # approaches are flush with the crossing; keep the tactile tiles
  # on the level landing behind the ramp, not suspended over it.
  def v(i,d,y):return (i,y,s*d) if along else (s*d,y,i)
  def profile(i):
   end=min(abs(i-a) for a in other)
   back=.029+(height-.029)*min(1,max(0,end-3.04))
   lip=back if D>9.01 else .033+(height-.033)*min(1,max(0,end-8))
   apron=min(L/2-abs(i),walkout(i)-1.5,driveway(i,s)-2.5)
   back=min(back,.026+(height-.026)*min(1,max(0,L/2-abs(i))))
   lip=min(lip,.033+(height-.033)*min(1,max(0,apron)))
   return [v(i,5.131,.023),v(i,4.256,back),v(i,3.828,back),v(i,3.173,lip)]
  A=profile(u-.5015);B=profile(u+.5015)
  for j in range(3):
   P.geo([A[j],B[j],B[j+1],A[j+1]],[(0,1,2,3) if (s>0)==along else (3,2,1,0)],finish,1)
 def block(u,v,w,h,y,H,t):box(*((u,y,v) if along else (v,y,u)),w if along else h,H,h if along else w,t)
 other=[(X-x if along else Z-z) for X,Z,X1,Z1 in plan['streets'] if (X==X1)==along and (a-16<=X<=c+16 and Z-3<=b<=Z1+3 if along else b-16<=Z<=e+16 and X-3<=a<=X1+3)]
 with model('road'+str(k)):
  strip(0,0,L,6.319,.012 if along else .014,'626969' if k<3 or not along else '727174')
  for i in range(round(L)):
   t=i+.5-L*.5
   D=min(abs(v-t) for v in other)
   if D<3.25:continue
   if not along and abs(t+z)<2.5:continue
   if not along and 57<z+t<83 and x>17:continue
   if D>10 and walkout(t)>4 and i%7<3 and not (not along and abs(t+z)<6.4):strip(t,0,1.001,.092,.026,coat(ivory,33))
   mid=walkout(t)
   if 5.2<D<8.36 or mid<1.48:
    for j in range(8):strip(t,(j-3.5)*.732,1,.418,.027,coat(white,33))
   if 2.156<mid<2.936:strip(t,1.398*(1 if x+t>91 else -1),.317,2.831,.028,coat(white,33))
   if 9<D<10:
    v=min(other,key=lambda V:abs(t-V));sign=1 if t>v else -1
    strip(t,1.398*sign*(1 if along else -1),.317,2.831,.028,coat(white,33))
   for s in [-1,1]:
    # The crossing has a dropped kerb in line with the tactile band.
    drop=.028 if D<8.87 or mid<1.48 or driveway(t,s)<2.49 or L/2-abs(t)<1 else .101
    stone=pick(['b4ad9f','b8b1a3','b3ada2']);top=.094 if along else .097
    bevel(t,s,top,stone,D)
    block(t,s*5.157,.997,.079,.008,.031,'b5aa97')
    block(t,s*3.139,.995,.17,.012+drop*.49,drop,'c9c4b9')
    strip(t,s*2.632,1.001,.096,.024,coat('eee9d7',33))
    strip(t,s*2.869,1.001,.349,.019,'85827e')
    strip(t,s*2.727,.995,.024,.026,'54585b')
    if i%9==0 and D>9:
     X,Z=uv(t,s*2.882);place('grate',X,0,Z,0 if along else pi/2)
    if 5<D<8.3 or mid<1.48:
     for j in [-1,0,1]:
      X,Z=uv(t+j*.326,s*4.026);place('yellowBlock',X,top-.103,Z,0 if along else pi/2)
     if 6<D<7 or mid<.48:
      for j in range(4):
       A=4.264+.184*j;B=A+.166
       def p(i,v):
        h=top+.002-(v-4.256)*(top-.023)/.875
        return (i,h,v*s) if along else (v*s,h,i)
       P.geo([p(t-.175,B),p(t+.175,B),p(t+.175,A),p(t-.175,A)],
             [(0,1,2,3) if (s>0)==along else (3,2,1,0)],'dab151',1)
   if i%21==4 and D>12:
    X,Z=uv(t,-.846);place('sewer',X,0,Z)
 place('road'+str(k),x,0,z)
for j,r in enumerate(plan['streets']):road(j,*r)
with model('ground'):
 # The water occupies a real cut in the terrain.
 box(-121,-.109,-58,282,.208,442,'99a574')
 box(175,-.11,-111,310,.206,336,'93a470')
 box(175,-.111,123,310,.202,80,'98ac74')
 box(34,-.112,237,592,.207,92,'95a171')
 for z in [-26,34,141]:flat(36,.001,z,421,20.81,'bfbaa5')
 for x in [-116,-39]:flat(x,.002,-14.25,19.44,354.5,'b2ab93')
 for x,z,w,d,c in [(55.51,-61,10.45,53,'c2b49f'),(81,-63,61,6.293,'beae95'),(110,-84,6.05,46,'b6af9d'),(51.589,-87,84.58,7.3,'b5ad9e'),(-5,17,39,21,'bdb7ac')]:
  flat(x,.003,z,w,d,c)
place('ground',0,0,0)
# Poles are deliberately outside junctions, with individually catenaried
# spans between them. The bus bays are recessed, not standing in the road.
def wireSpan(left,right,z):
 length=right-left
 key='utility'+str(length)
 if key not in parts:
  with model(key):
   for h,d in [(6.52,0),(8.55,.92),(8.55,-.92),(9.24,0),(9.24,-.92),(9.24,.92),(6.173,.131),(6.073,.082)]:
    def wpt(i):return (i*length/13,h-.000696*length**2*sin(pi*i/13),d)
    for j in range(13):post(wpt(j),wpt(j+1),.014 if h>6.2 else .023,iron,n=4)
 place(key,left,0,z)
for z in [-26,34,141,-76,-119,88]:
 xs=[-158,-132,-107,-84,-62,-46,-23,-2]
 if z in [-26,34,141]:xs.extend([19,43,67,102 if z==141 else 92,113,136,161,185,207,234])
 for i,x in enumerate(xs):
  place('wirepole',x,0,z-4.794)
  if i<len(xs)-1:wireSpan(x,xs[i+1],z-4.794)
  if min(abs(X-x-6) for X in crossings)>6:
   off=2.34 if z==-26 and x==-62 else 0
   if z==34 and x==-158:
    # Keep the yellow fire lane clear all the way to the kerb.
    place('lamp',-144.771,0,38.842)
    place('tree1',-143.19,0,39.959)
    continue
   place('lamp',x+6+off,0,z+4.842)
   if not (z==34 and -92<x<23):place('tree1',x+5+off,0,z+5.959)
for x in crossings:
 for z in [-17,7,25,44,122,152]:
  place('lamp',x-4.766,0,z)
  if z in [-17,44]:place('tree1',x-5.892,0,z)
 for z in [-26,34,141]:
  place('poleMirror',x+4.986,0,z+5.327,-pi*.75)
for x,z,a in [(30,-32.141,0),(9.728,27.386,0),(-135,-19.212,pi),(116,148.681,pi)]:
 place('busRoof',x,0,z,a)
 place('busStop',x+3.454,0,z+.794,a)
