"""Outdoor 400 m track, two tennis courts and a five-lane 25 m pool."""
# Flat high-contrast lane numerals, laid along the track rather than facing the camera.
def marking(s,x,y,z,w,h,c,a=0):
 vs,fs=glyph(s)
 P.geo([(x+u*w*cos(a)-v*h*sin(a),y+r*.005,z-u*w*sin(a)-v*h*cos(a)) for u,v,r in vs],fs,c,1)
def nets(w,h,m,c,thick=.01):
 for j in range(1+round(w/m)):
  x=-w/2+w*j/round(w/m)
  P.geo([(x-thick,0,0),(x+thick,0,0),(x+thick,h,0),(x-thick,h,0)],[(0,1,2,3)],c)
 for j in range(1+round(h/m)):
  y=h*j/round(h/m)
  P.geo([(-w/2,y-thick,0),(w/2,y-thick,0),(w/2,y+thick,0),(-w/2,y+thick,0)],[(0,1,2,3)],c)
with model('yardNet'):
 nets(4,3.466,.231,'406c65',.006)
 box(-1.976,1.741,0,.058,3.481,.061,staff)
 for y in [.146,3.411]:box(0,y,0,4,.054,.047,staff)
 solid(0,0,4,.084,.033,3.447)
with model('shower'):
 for s in [-1,1]:
  cyl(s*1.472,0,0,.039,2.357,'879e9b')
  solid(s*1.471,0,.086,.091,0,2.36)
 post((-1.514,2.314,0),(1.514,2.314,0),.034,'798e8a')
 for x in [-.937,0,.937]:
  post((x,2.3,0),(x,2.3,.512),.023,'879e9b')
  cyl(x,2.171,.456,.112,.123,'e6e8d4',.029)
  cyl(x,2.174,.456,.116,.027,'abbbbb')
with model('swimDeck'):
 flat(0,.039,0,22.2,36.2,'b9b7a9')
 pad(0,0,22,36,.056)
 for j in range(23):flat(j-11,.044,0,.021,36,'949b97')
 for j in range(37):flat(0,.044,j-18,22,.019,'90958c')
 box(0,.055,0,13.391,.031,25.721,'5b9398')
 flat(0,.072,0,12.5,25,coat('479da7',pond))
 solid(0,0,12.547,25.012,-.239,.446)
 for j in range(5):
  x=-5+j*2.5
  flat(x,.076,0,.235,21.753,'246271')
  for s in [-1,1]:
   flat(x,.076,s*10.833,1.021,.218,'246271')
   corner(x,.374,s*12.909,.478,.652,.524,'6095a4',.041,True)
   corner(x,.733,s*12.892,.632,.089,.677,'f0f2df')
   box(x,.457,s*13.183,.312,.312,.03,'265260')
   word(str(j+1),x,.459,s*13.212,.151,.216,white,0 if s>0 else pi)
   marking(str(j+1),x,.06,s*13.711,.191,.292,'394b49',0 if s>0 else pi)
 for j in range(4):
  x=-3.75+j*2.5
  for t in range(125):
   z=-12.379+.2*t
   post((x,.095,z-.098),(x,.095,z+.098),.048,('ca4438' if abs(z)>7.42 else '287bb3') if t%4<2 else ivory,n=6)
 for s in [-1,1]:
  box(s*6.451,.103,0,.398,.109,25.716,'f3e6d2')
  box(0,.102,s*12.63,12.617,.106,.262,'ecdabb')
  for j in range(9):
   if j!=4 or s>0:attach('yardNet',s*11,.02,-16+4*j,pi/2)
  for j in range(5):attach('yardNet',-8+j*4,.02,s*17.973)
  for t in [-1,1]:
   box(10.495*t,1.744,17.962*s,1.031,3.492,.127,'70978e',True)
   z=9.053*t
   for r in [-1,1]:
    post((6.707*s,.111,z+r*.298),(6.707*s,.935,z+r*.298),.034,'9aaea9')
    for j in range(9):
     def grip(j):
      a=j*pi/9;return ((6.416+.291*cos(a))*s,.94+.235*sin(a),z+r*.298)
     post(grip(j),grip(j+1),.034,'96a9a2')
    post((6.125*s,.927,z+r*.298),(6.125*s,.112,z+r*.298),.035,'9aaea9')
   solid(6.414*s,z,.659,.69,0,1.219)
  for x in [-7.447,7.447]:cyl(x,.054,7.425*s,.047,2.612,staff)
  for j in range(32):
   x=-7.412+.467*j
   def drop(x):return 2.63-.261*(1-x*x/55)
   P.geo([(x,drop(x),7.419*s),(x+.441,drop(x+.441),7.42*s),(x+.216,drop(x+.219)-.431,7.512*s)],[(0,1,2)],'eea135' if j%2 else white)
 for j in range(4):attach('bench',9.134,.065,-7.116+j*4.719,-pi/2)
 attach('shower',-.006,.064,16.827,pi)
 box(-11.031,2.817,0,.092,.439,4.172,staff)
 word('プール入口',-11.112,2.817,0,1.817,.293,white,-pi/2)
place('swimDeck',104,0,-59.2)
with model('tennisCourt'):
 flat(0,.016,0,19.741,39.423,'628777')
 flat(0,.019,0,10.966,23.756,'5c8490')
 for s in [-1,1]:
  for x in [5.485,4.115]:flat(x*s,.023,0,.051,23.772,'fff1df')
  flat(0,.024,11.885*s,11.012,.083,white)
  flat(0,.024,6.401*s,8.23,.05,white)
  flat(0,.025,11.799*s,.052,.144,white)
  cyl(6.398*s,.018,0,.058,1.066,'d9e1d6')
  attach('bench',8.312*s,.016,2.041,-s*pi/2)
 flat(0,.025,0,.052,12.831,white)
 solid(0,0,12.891,.092,0,1.15)
 nets(12.78,.917,.083,'304b43',.004)
 for k in range(40):
  x=-6.402+.32*k
  def cable(x):return (x,.942+.129*(x/6.4)**2,0)
  post(cable(x),cable(x+.32),.028,white,n=6)
 for j in range(6):ball(6.75+U(-.5,.6),.059,1.713+U(-.79,.6),.036,.037,.036,'d9ec4f')
 # Trainer's high chair
 for s in [-1,1]:
  for t in [-1,1]:post((-7.796+.452*s,.02,.587*t),(-7.796+.246*s,1.848,.276*t),.027,white)
  box(-7.796+.249*s,2.046,0,.039,.061,.561,white)
 for j in range(6):box(-7.796,.227+j*.261,-.567+.044*j,.614,.049,.061,'b6cfc2')
 corner(-7.796,1.811,0,.528,.109,.639,'326860')
 corner(-8.05,2.029,0,.061,.493,.623,'326860')
 solid(-7.796,0,1.063,1.153,0,2.181)
place('tennisCourt',16.42,0,-142.42)
place('tennisCourt',36.42,0,-142.42)
for j in range(10):
 for s in [-1,1]:
  if j!=2:place('yardNet',8.42+4*j,0,-142.42+20*s)
  if j!=5:place('yardNet',26.42+20*s,0,-160.42+4*j,pi/2)
for j in range(4):
 place('bench',58+j*5,0,-119.78)
 place('tree1',58+j*5,0,-121.726,U(-2,2))
 place('cycle',58.141+j*5,0,-121.043,.041)
place('vending',49,0,-116.334)
place('waterStation',50.652,0,-116.338)
for k in range(10):
 place('hedge'+str(k%3),18.391+1.852*k,0,-117.819)
 if k%2==1:place('tree3',18.391+1.852*k,0,-116.017,U(-pi,pi))
with model('goalNet'):
 for s in [-1,1]:
  x=3.654*s
  post((x,2.424,0),(x,2.147,-1.131),.032,white)
  post((x,2.151,-1.131),(x,.074,-1.873),.038,white)
  post((x,.068,-1.873),(x,.068,0),.038,white)
  solid(x,-.957,.073,1.881,0,2.349)
  for j in range(17):
   y=.096+j*.134
   post((x,y,-.018),(x,y,min(-.98,-1.87+.351*y)),.005,'e5e5d8',n=4)
 for j in range(56):
  x=-3.66+j*.1331
  post((x,2.443,-.013),(x,2.146,-1.129),.005,'ecebda',n=4)
  post((x,2.146,-1.129),(x,.078,-1.89),.005,'ecebda',n=4)
 for j in range(18):
  y=.079+j*.123
  post((-3.66,y,-1.89+.362*y),(3.66,y,-1.89+.362*y),.005,'e3e3da',n=4)
 solid(0,-1.461,7.293,.24,0,2.244)
with model('fieldStand'):
 for j in range(4):
  z=-j*.761
  box(0,.147+j*.153,z,7.811,.294+j*.306,.756,'bdbbb0',True)
  for t in range(13):corner(-3.557+t*.591,.338+j*.306,z+.068,.529,.1,.428,'699292' if j<2 else '4c7776')
 for s in [-1,1]:
  box(s*3.754,1.874,-2.767,.133,3.745,.164,staff,True)
  post((s*3.754,2.637,-2.767),(s*3.754,3.769,-.381),.053,staff)
  box(s*3.754,3.733,-.957,.105,.148,4.671,'739792',tilt=-.061)
 box(0,3.841,-.921,7.967,.087,4.729,'496f6f',tilt=-.061)
 for j in range(22):box(j*.372-3.911,3.924,-.926,.048,.081,4.733,'628888',tilt=-.061)
for j in range(7):
 place('fieldStand',126.78,0,-96.839-9.445*j,pi/2)
for j in range(19):
 z=-47-9.051*j
 place('tree'+str((j*2+1)%4),119.483,0,z,U(-pi,pi))
 if j<=4 or j>=14:place('bench',124.215,0,z,pi/2)
 if j%4==1:place('lamp',121.614,0,z-.516)
for j in range(18):
 place('tree0',229.514,0,-50-9.422*j,U(-pi,pi))
 if j%2:place('bench',227.239,0,-49-9.422*j,-pi/2)
with model('spotTower'):
 cyl(0,0,0,.293,15.92,'7b8788',.142)
 cyl(0,0,0,.613,.511,'9da49d')
 solid(0,0,.851,.851,0,16.373)
 for j in range(2):
  box(0,14.673+j*.73,0,3.662,.121,.185,iron)
  for k in range(5):
   x=(k-2)*.743;h=14.69+j*.749
   post((x,h,-.044),(x,h-.269,.372),.241,'919fa0',.349,n=14)
   post((x,h-.269,.372),(x,h-.283,.393),.311,'e7e7cd',n=14)
 for j in range(43):box(0,1.321+j*.301,0,.597,.032,.04,iron)
for x in [127,226]:
 for z in [-78,-182]:place('spotTower',x,0,z,atan2(177-x,-128-z))
with model('athletics'):
 # 400 m lane 1 measured 30 cm from the inner kerb.
 L=(400-2*pi*36.8)/2
 def ribbon(r0,r1,y,c):
  vs=[];fs=[]
  for s in [-1,1]:
   for j in range(73):
    a=pi*(j/72-.5)+pi/2*s
    for r in (r0,r1):vs.append((r*cos(a),y,s*L/2+r*sin(a)))
  for j in range(146):fs.append((2*j,2*j+1,(2*j+3)%292,(2*j+2)%292))
  P.geo(vs,fs,c,1)
 ribbon(.005,36.55,.021,'789962')
 box(0,.013,0,.19,.011,L,'789962')
 ribbon(36.5,46.33,.024,coat('b36b56',52))
 for j in range(9):ribbon(36.5+j*1.22,36.562+j*1.22,.035,coat(white,33))
 for j in range(18):box(0,.025,-48.79+j*5.74,62,.012,5.74,'809f6a' if j%2 else '789663')
 for z in [-51.6,0,51.6]:box(0,.041,z,62,.008,.097,white)
 for s in [-1,1]:
  box(s*31,.041,0,.099,.008,103.2,white)
  for a in [-1,1]:box(a*3.66,1.22,s*51.6,.104,2.44,.112,white,True)
  box(0,2.441,s*51.6,7.43,.117,.106,white)
  for a in [-1,1]:box(a*19.64,.041,s*43.52,.102,.009,16.16,white)
  box(0,.041,s*35.44,39.28,.009,.103,white)
  attach('goalNet',0,.028,s*51.603,0 if s<0 else pi)
  for a in [-1,1]:flat(a*9.152,.043,s*48.819,.094,5.561,white)
  flat(0,.043,s*46.052,18.304,.096,white)
  cyl(0,.033,s*40.612,.148,.017,white)
  for j in range(8):
   x=(37.11+j*1.22)*s
   flat(x,.048,s*39.221,1.22,.081,white)
   marking(str(j+1),x,.053,s*38.131,.51,1.047,white,0 if s<0 else pi)
   for z in [-38,-21,10,23]:
    flat(x,.048,z+.335*j,.602,.09,'e8b54b' if j%2 else white)
 for i in range(60):
  a=i*2*pi/60
  box(9.15*cos(a),.041,9.15*sin(a),.1,.012,.972,white,a=-a)
place('athletics',177,0,-128)

# Behind the hall: the gardening club's practice plots and paved greenhouse path.
with model('plantTunnel'):
 for x in [-2.18,2.18]:
  box(x,.221,0,.135,.441,11.981,'c6b49f',True)
 for k in range(11):
  z=-5.925+k*1.185
  for s in [-1,1]:
   post((s*2.188,.038,z),(s*2.186,1.897,z),.037,'708882')
   post((s*2.189,1.896,z),(0,2.962,z),.041,'849790')
 for s in [-1,1]:
  attach(pane(11.828,1.62),s*2.199,1.088,0,pi/2)
  P.geo([(s*2.188,1.915,-5.941),(0,2.964,-5.941),(0,2.964,5.941),(s*2.188,1.915,5.941)],[(0,1,2,3)],'9bb6ab')
  box(s*2.189,1.88,0,.073,.087,12,'708379')
  solid(s*2.187,0,.095,12,0,1.958)
  for j in range(6):
   attach('hedge'+str((j+1)%4),1.522*s,.131,-4.85+1.938*j,pi/2)
   box(1.533*s,.105,-4.83+1.942*j,.986,.21,1.921,'936748')
  solid(1.55*s,0,1.079,11.9,0,1.24)
 box(0,2.962,0,.111,.093,12,'57766f')
 board('園 芸 部',0,2.211,5.992,1.488,.409,staff)
with model('allotment'):
 for s in [-1,1]:
  box(s*.721,.074,0,.051,.165,8.131,'84674d')
  box(0,.079,4.037*s,1.487,.164,.043,'9e774e')
 box(0,.051,0,1.416,.102,8.099,'6a513b')
 solid(0,0,1.486,8.155,0,.226)
 for j in range(10):
  for t in [-1,1]:
   x=.316*t;z=-3.731+j*.805
   for i in range(8):
    a=2.397*i
    o=Vector((x,.119,z));u=Vector((cos(a)*.317,U(.117,.434),sin(a)*.312))
    leaf(o,u,Vector((-sin(a)*.119,.054,cos(a)*.118)),coat(pick(shrubTones[1]),foliage),.283)
   if j%2:attach('hydrangea0',x,.388,z)
for j in range(4):
 place('plantTunnel',23.885+6.218*j,0,-182.162)
 for k in [0,1]:
  place('allotment',57.671+2.461*(j*2+k),0,-179.769)
  place('allotment',57.671+2.461*(j*2+k),0,-191.287)
place('watering',56.417,0,-186.142)
place('waterStation',45.742,0,-181)
for j in range(18):
 for z in [-214,-206.3,-198.6]:
  x=11.383+j*6.265+U(-.926,.947)
  place('tree'+str(pick([0,1,3])),x,0,z+U(-.874,.935),U(-3,3))
  place('meadow2',x+U(-1.046,1.14),0,z+.62)
for x in [11.471,86.579,97.326]:
 for j in range(7 if x<20 else 5):place('tree'+str(j%4),x,0,-188.021+j*6.372-(1.386 if x<20 and j==4 else 0),U(-pi,pi))
