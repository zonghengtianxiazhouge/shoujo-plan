"""The inhabited edge of the town: 3.28 m raised shrine terrace with a
front approach from town and a second stair down towards the paddies.
"""
read('sacred')
hillState=random.getstate();random.seed(31218)
stoneC=coat('837d70',paver);stoneP=coat('aba293',paver)
# A sugi grove frames the precinct. Offset spires, ragged skirts and
# needle rays grow from the same branch, right down to the footpath.
for j in range(2):
 with model('sugi'+str(j)):
  high=12.92+j*3.004
  post((0,-.119,0),(0,high,0),.328,coat('654637',bark),.041,11)
  solid(0,0,.56,.572,0,high*.896)
  for i in range(56):
   a=i*2.396;u=i/56
   t=3.286+u*(high-3.15)
   r=(2.588-j*.231)*(1-.804*u)*U(.698,1.24)
   start=Vector((0,t,0));end=Vector((r*cos(a),t+.531-u*.329,r*sin(a)))
   middle=start.lerp(end,.53);middle.y-=.129
   post(start,middle,.062,coat('624737',bark),.039,5)
   post(middle,end,.041,coat('6e5942',bark),.016,4)
   side=Vector((sin(a),0,-cos(a)))
   for k in range(9):
    v=middle.lerp(end,(k-2)/6)
    v+=side*U(-.187,.189)
    c=coat(tint(color(pick(['335044','385e47','517343','3f6952','496334'])),.712+.466*u),foliage)
    R=.471*(1-.679*u)
    for s in (-1,1):
     axis=Vector((cos(a+.639*s),U(-.811,.13),sin(a+.639*s)))
     tip=v+axis*(.298+.843*R)
     h=v+Vector((0,R,0))
     P.geo([v+side*s*R*.521,h,tip,v-side*s*R*.872,v-axis*.239],[(0,1,2),(2,1,3),(3,1,4,0)],c,.691)
with model('wishRack'):
 for s in [-1,1]:box(s*1.656,1.132,0,.119,2.264,.142,sumi,True)
 box(0,1.316,0,3.284,1.364,.073,'755035')
 for s in [-1,1]:box(0,2.275,s*.208,3.881,.079,.568,bronze,tilt=.414*s)
 for j in range(5):
  y=.881+.224*j
  box(0,y+.103,.086,3.291,.041,.063,'be9359')
  for k in range(18):
   if U(0,1)<.232:continue
   x=(k-8.5)*.174;dy=U(-.013,.023);z=.166+.031*sin(9*x+y)
   box(x,y+dy,z,.164,.111,.021,pick(['cca168','dea669','c79362','e9b779']),roll=U(-.095,.093))
   P.geo([(x-.082,y+.05+dy,z),(x+.082,y+.05+dy,z),(x,y+.099+dy,z)],[(0,1,2)],oak)
   post((x,y+.056+dy,z),(x,y+.141,.079),.0038,red,n=4)
   for v in range(3):box(x+(v-1)*.037,y+.004+dy,z+.012,.014,U(.03,.081),.003,pick(['946543','a16b56','b86d47']))
 solid(0,0,3.508,.376,.51,1.979)
 board('絵 馬',0,2.139,0,.64,.239,'613827')
with model('temizu'):
 for x in (-1.479,1.479):
  for z in (-.826,.828):
   box(x,1.218,z,.132,2.436,.142,walnut,True)
   cyl(x,0,z,.168,.242,stoneC)
  for s in [-1,1]:post((x,1.705,.828*s),(x-.641*(1 if x>0 else -1),2.21,.828*s),.052,wood,n=6)
 for z in (-.826,.828):box(0,2.267,z,3.414,.176,.173,wood)
 hip(0,2.61,0,4.424,2.923,1.104)
 box(0,2.351,0,3.797,.111,2.332,mulberry)
 corner(0,.361,0,1.997,.722,1.035,'827b71',.077,True)
 for s in [-1,1]:
  box(.923*s,.767,0,.158,.16,1.023,stoneP)
  box(0,.767,.441*s,1.794,.16,.134,stoneP)
 flat(0,.802,0,1.794,.902,coat('66939a',porcelain))
 cyl(0,.604,-.388,.062,.661,'809048')
 post((0,1.223,-.394),(0,1.107,.009),.059,'a4934c')
 for x in (-.014,.01):post((0,1.082,0),(x,.803,0),.008,coat('b7e5e9',porcelain))
 for s in [-1,1]:
  post((.486*s,.889,-.539),(.486*s,.896,.558),.039,'998d4d')
  for j in (-1,1):
   z=.184*j
   post((.259*s,.945,z),(.963*s,.953,z),.017,'ceae60')
   cyl(.35*s,.959,z,.082,.086,oak,.069)
with model('ishiBlock'):
 # Slightly irregular basalt facing. Repeated as full relievable courses.
 for i in range(7):
  for k in range(3):
   x=(k-1);H=.396
   box(x,-.189-H*i,0,.991,H-.009,.277+U(-.051,.063),coat(pick(['7a7870','8b8771','747570','797263','6e6d61']),paver),roll=U(-.023,.023))
 box(0,.001,.001,3.01,.132,.463,stoneP)
 for i in range(13):
  x=U(-1.31,1.426)
  u=U(.036,.145);y=U(-.726,.015)
  clump(x,y,.186,u,.711*u,u*.552,['597338','638143','415f39'],6,3)
with model('inahoStair'):
 stairFlight(0,0,1.974,.4,.164,10)
 stairFlight(-5.6,1.64,1.974,.4,.164,10)
 # Each nosing spans .4 m and rises .164. Guide support pads use the
 # physical rise, not one big ramp; 1.6 m landing between the two flights.
 for j in range(20):
  z=-(.2+j*.4+1.6*(j>=10));y=(j+1)*.164
  for i in (-1,0,1):
   box(i*1.31,y/2,z,1.307,y,.401,coat(pick(['9a9587','aca595','989183','948c79']),paver))
   box(i*1.31,y-.017,z+.185,1.306,.031,.048,stoneP)
  pad(0,z,3.948,.401,y)
  for s in (-1,1):
   box(3.362*s,y/2-.084,z,2.452,y,.417,stoneC)
   box(2.121*s,y/2+.163,z,.314,y+.326,.416,stoneC)
   box(2.121*s,y+.326,z,.366,.048,.441,stoneP)
   if j in (0,4,9,10,15,19):cyl(1.818*s,y,z,.033,.821,coat('526968',metal))
 for s in (-1,1):
  x=1.818*s
  for a,b in [((.1,.882),(-4,2.544)),((-4,2.544),(-5.6,2.544)),((-5.6,2.544),(-9.61,4.19))]:
   post((x,a[1],a[0]),(x,b[1],b[0]),.032,coat('825333',timber),n=10)
  solid(x,-4.814,.066,9.767,0,4.216)
  solid(3.42*s,-4.81,2.782,9.503,0,3.39)
 box(0,.731,-4.8,9.15,1.462,1.609,stoneC)
 box(0,.82,-4.8,4.608,1.64,1.609,stoneC)
 pad(0,-4.8,3.948,1.606,1.64)
with model('inahoApron'):
 box(0,1.624,0,36.11,3.233,21.821,stoneC)
 box(0,3.25,0,36.15,.054,21.829,'b0a18a')
 pad(0,0,36.116,21.826,3.28)
 solid(0,0,36.092,21.788,0,3.113)
 # A split stone path crossing the courtyard.
 for j in range(14):
  for k in range(4):
   box((k-1.5)*.677,3.286,10.519-.736*j,.67,.023,.729,coat(pick(['acaa9f','9c998e','b9b09d']),paver))
 for j in range(21):
  for q in [-1,1]:box(-1.775-j*.771,3.285,4.997+q*.373,.767,.019,.738,stoneP)
 for s in [-1,1]:
  for j in range(5):attach('ishiBlock',s*(4.499+3.004*j),3.241,10.896)
  for j in range(7):
   if s==1 or j not in (4,5):attach('ishiBlock',18.021*s,3.249,-9.038+j*3.01,s*pi/2)
  for j in range(6):
   X=s*(3.321+2.64*j)
   box(X,3.789,10.536,.122,1.104,.119,azuki)
   box(X,4.378,10.536,.173,.084,.174,sumi)
  for h in (3.577,3.854,4.231):box(s*9.926,h,10.536,13.451,.089,.1,azuki)
  solid(10.551*s,10.536,14.816,.128,3.22,1.106)
 for x,z in [(-17.83,-3.92),(-17.83,9.078),(17.861,.061)]:
  d=21.49 if x>0 else (13.44 if z<0 else 3.28)
  box(x,3.579,z,.21,.617,d,stoneP)
  solid(x,z,.226,d,3.262,.697)
 # The north fence follows the limit of the terrace.
 solid(0,-10.29,36,.251,3.201,1.289)

 box(0,3.736,-10.29,36,.894,.149,coat('654430',timber))
 for k in range(18):box(-17.031+k*2,3.793,-10.236,.139,1.082,.234,walnut)
 box(0,4.227,-10.281,36.092,.127,.357,eaves)
with model('inahoFlag'):
 cyl(0,-.015,0,.041,3.496,'6d5b43')
 post((-.074,3.398,0),(.777,3.398,0),.028,walnut)
 box(.38,2.171,0,.582,2.365,.016,coat('a33726',fabric))
 for u in range(5):box(.046,3.201-u*.511,.001,.119,.07,.022,ivory)
 mon(.379,3.011,0,.188)
 for j,c in enumerate('稲穂神社'):word(c,.375,2.546-.376*j,.019,.264,.308,paper)
 solid(0,0,.139,.137,0,2.882)
with model('inahoSign'):
 corner(0,.19,0,.995,.381,.885,'706f66',.058)
 corner(0,1.591,0,.641,2.529,.483,'9d9a90',.027,True)
 for j,c in enumerate('稲穂神社'):word(c,0,2.364-j*.478,.257,.339,.379,'333635')
with model('stoneFace'):
 box(0,.146,0,1.106,.608,.838,stoneC)
 for j in range(4):
  x=U(-.623,.624);z=U(-.434,.427);w=U(.466,.87)
  ball(x,.39*w,z,w,w*.686,w*.632,'727264',9,5,.21)
  clump(x,.819*w,z,.953*w,.281*w,.511*w,['527235','69854c','486b3e'],8,5)
 solid(0,0,1.577,.882,0,.763)
place('inahoApron',-39,0,-212.5)
place('inahoStair',-39,0,-192)
place('inahoStair',-66.63,0,-207.5,-pi/2)
place('inahoGate',-39,.008,-191.134)
place('inahoGate',-39,3.297,-202.632)
place('inahoSign',-42.852,0,-188.962,.272)
place('haiden',-39,3.274,-216.641)
plan['blocks'].append(['inaho',-39,-216.641,9.42,6.706])
visit('inaho',-39,-206.632,3.28,-.042)
for s in [-1,1]:
 place('fox',-39+s*2.316,3.286,-210.252,-.587*s)
 place('stoneLight',-39+s*3.35,.021,-191.362)
 for z in (-203.741,-207.943,-211.893):
  place('stoneLight',-39+s*3.109,3.274,z)
 for j in range(4):
  place('inahoFlag',-39+s*(3.867+j*.131),3.284,-203.479-j*2.575,.28-s*.468)
 for j in range(6):
  z=-192.802-j*1.541
  y=(j+.2)*.492
  x=-39+s*3.13
  place('stoneFace',x,y,z)
  if j%2==0:place('stoneLight',x,.471+y,z)
  else:place('meadow1',x+.13,y+.41,z)
 for j in range(6):
  x=-39+s*(5.303+.416*cos(j*4.612))
  z=-191.325-j*1.937
  place('sugi'+str(j%2),x,0,z)
  place('stoneFace',x,0,z)
 for j in range(7):
  x=-39+s*(7.346+9.198*(j/7))
  place('sugi'+str(j%2),x,3.28,-220.656+.312*cos(j*6.329))
  place('stoneFace',x,3.276,-219.12)
  if j%2==0:place('tree1',x,3.285,-203.367,.45*j)
 for k in range(4):
  x=-39+s*(9.249+2.772*k);z=-198.308+sin(k)*2.8
  place('tree'+str(pick([0,1,2])),x,0,z)
  place('stoneFace',x,0,z)
  place('meadow1',x+.746,0,z+.662)
# The approach from the fields has its own stone lanterns.
for s in [-1,1]:
 for j in range(6):
  x=-65.976+j*1.668
  place('stoneFace',x,j*.493,-207.5+3.243*s)
  if j%3==1:place('stoneLight',x,.483+j*.493,-207.5+3.212*s)
  if not j%2:place('sugi0',x,0,-207.5+s*4.973)
place('temizu',-32.477,3.28,-209.411,-.882)
place('wishRack',-45.14,3.277,-212.302,.244)
for k in range(5):
 z=-218.695+k*3.2
 place('sugi'+str(k%2),-23.148,3.271,z)
 place('stoneFace',-24.017,3.274,z)
 place('meadow2',-24.597,3.281,z-.567)
for x in [-55.53,-51.388]:
 place('tree2',x,3.274,-213.381)
 place('bench',x+.126,3.286,-211.626)
for j in range(7):
 x=-17.985+2.892*j
 place('tree'+str(j%3),x,0,-194.93+U(-3,3))
 place('hedge3',x,0,-193.236+U(-2,2))
 place('sugi1',x,0,-201.658+U(-1,3))
 place('sugi0',x-.81,0,-212.577+U(-3,1))
for x in [-60,-36,-12]:
 for j in range(7):place('sugi1',x+j*3.441,.142,-225.419+U(-1.924,.891))
random.setstate(hillState)
