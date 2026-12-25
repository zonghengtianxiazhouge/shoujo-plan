"""West pocket playground and east picnic lawn."""
with model('sandlot'):
 # Rounded curbs and a simple half-buried tyre trail.
 cyl(0,.007,0,11.982,.021,'c2ae93',n=62)
 stoneBand(11.883,.047,91,.221,.096,['bfa682','ba9d75'])
 cyl(-3.418,.031,2.116,2.742,.069,'d2bf94',n=41)
 ring(-3.418,.01,2.116,2.767,.198,.143,'aa8962')
 for k in range(5):
  x=-3.618+U(-1.477,1.251);z=2.168+U(-1.56,1.513)
  cyl(x,.097,z,.143,.229,pick(['cc6048','416f7b','e4b74d']),.116,13)
  cyl(x,.33,z,.134,.028,'e0b56a')
  solid(x,z,.284,.284,.102,.267)
 for j in range(7):
  x=(j-3)*1.074
  for k in range(14):
   def circleP(k):return (x+.381*cos(k*pi/14),.074+.381*sin(k*pi/14),7.512)
   post(circleP(k),circleP(k+1),.094,['9f5044','c19a45','507a75','5b8e96'][j%4])
  solid(x,7.518,.991,.247,0,.529)
with model('swings'):
 for s in [-1,1]:
  for q in [-1,1]:
   post((s*2.741,.006,q*1.381),(s*2.492,2.828,0),.063,'498389')
   solid(s*2.662,q*1.171,.182,.621,0,2.61)
  post((s*2.657,1.071,.871),(s*2.657,1.077,-.871),.039,'62958e')
  solid(s*2.598,0,.177,2.267,.01,2.721)
 post((-2.912,2.746,0),(2.912,2.746,0),.083,'477276')
 for j in [-1,0,1]:
  x=j*1.514
  for s in [-1,1]:
   post((x+s*.312,.472,0),(x+s*.356,2.677,0),.018,'5e6a68')
   for i in range(10):box(x+(i*.004+.317)*s,.532+i*.211,0,.046,.057,.036,'849998')
   cyl(x+s*.357,2.674,0,.052,.162,'d8ac49')
  corner(x,.447,0,.663,.087,.363,red if j else 'd7af4c',.051,True)
  solid(x,0,.671,.256,.047,1.921)
with model('slide'):
 for s in [-1,1]:
  for q in [-1,1]:
   x=.546*s;z=.564*q
   cyl(x,.017,z,.053,2.43,'d3a348')
   ball(x,2.423,z,.074,.083,.071,red)
  post((x,1.873,-.589),(x,1.874,.631),.039,red)
  post((x,2.264,-.574),(x,2.272,.623),.041,red)
  post((x,.054,-1.134),(x,1.499,-.38),.045,'588f89')
  for j in range(8):
   y=.156+.194*j
   post((-.518,y,-1.197+.521*y),(.518,y,-1.197+.521*y),.03,'477678')
  def slope(a,v):
   return (.461*s,.342+1.193*(1-a)*(1-a*.42)+v,.552+2.981*a)
  for k in range(10):
   post(slope(k*.1,.126),slope((k+1)*.1,.126),.068,'c86c42')
   x,y,z=slope(k*.1,0);X,Y,Z=slope((k+1)*.1,0)
   if s>0:P.geo([(x,y,z),(-x,y,z),(-X,Y,Z),(X,Y,Z)],[(0,1,2,3)],'719aa4')
 box(0,1.511,0,1.178,.113,1.2,'548c8a')
 solid(0,1.142,1.253,4.84,0,1.939)
with model('ropeCube'):
 for i in range(5):
  x=i*.636-1.272
  for j in range(4):
   y=.038+j*.634
   post((x,y,-1.273),(x,y,1.273),.026,'ca6940' if i%2 else 'dbb754',n=6)
   post((-1.273,y,x),(1.273,y,x),.026,'4b8a87',n=6)
  for k in range(5):cyl(x,.028,-1.272+k*.636,.029,1.932,'718d9a',n=7)
 solid(0,0,2.571,2.561,0,1.893)
place('sandlot',32,0,107)
place('swings',27,.039,102.861,-.16)
place('slide',35,.041,103.697,.08)
place('ropeCube',39,.039,109,-.14)
place('watering',29.535,.071,108.831)
for j in [0,1,2,4,5,6,7,8,10,11,12,14]:
 a=j*2*pi/15;r=13.322
 x=32+r*sin(a);z=107+r*cos(a)
 place('tree'+str([0,3,1,0][j%4]),x,0,z,U(-pi,pi))
 place('hedge'+str(j%4),x+.856,0,z+.113,a)
 if j%2==0:place('bench',32+10.891*sin(a),.039,107+10.891*cos(a),a+pi)
with model('picnic'):
 for j in range(6):corner(0,.72,(j-2.5)*.151,1.994,.063,.145,'9b6846')
 for s in [-1,1]:
  x=s*.639
  box(x,.516,0,.097,.116,1.149,wood)
  box(x,.319,0,.124,.084,1.761,wood)
  for t in [-1,1]:
   post((x,.029,t*.685),(x,.684,-t*.341),.067,'704430',n=6)
  for k in [-1,1]:box(0,.399,s*.753+.073*k,2.041,.08,.138,'a97851')
  solid(0,s*.737,1.945,.375,.011,.453)
 solid(0,0,1.961,.912,.012,.772)
 box(.486,.774,0,.733,.019,.756,coat('b07e53',fabric),a=.237)
 for j in range(7):box(.486+(j-3)*.107,.788,-.031-.026*(j-3),.032,.006,.752,coat('fff0d4',fabric),a=.237)
 attach('bottle',.55,.793,-.138)
 attach('backpack',-.719,.442,-.709,-.137)
 cup(-.324,.75,.251)
with model('lawnTrail'):
 flat(33,.013,88.671,35.464,3.018,'c4b896')
 flat(19.062,.011,107.574,2.793,41.169,'c4b896')
 flat(33.78,.016,127.31,35.506,3.841,'c4b896')
 flat(46.723,.013,107.81,2.761,41.379,'c4b896')
 flat(45.538,.021,107.562,10.473,3.813,'c4b896')
 flat(31.694,.023,123.314,3.739,10.323,'c4b896')
 flat(31.694,.022,92.221,3.739,8.814,'c4b896')
 for j in range(9):flat(18.78+3.781*j,.028,88.477,.039,2.641,'927c5b')
 flat(178.357,.008,91.64,79.416,3.043,'cbb799')
 flat(176.788,.009,112.124,83.384,3.116,'cbb799')
 for x in [138.41,174.379,212.122]:
  flat(x,.013,99.83,3.156,27.673,'cbb799')
 flat(134.897,.014,112.079,7.441,3.814,'cbb799')
 flat(215.448,.014,112.072,7.661,3.801,'cbb799')
 # The riverside plantings are kept out of the vehicle lanes.
 for j in range(12):
  Z=87.684+j*2.694
  for x in [134.354,215.261]:
   if 107.461<Z<114.586:continue
   attach('meadow1',x,.006,Z-.168)
   if j%2==0:attach('tree3',x,.014,Z,U(-pi,pi))
place('lawnTrail',0,0,0)
for i in range(14):
 x=142.481+4.998*i
 if abs(x-174.38)<3:continue
 place('tree'+str(pick([0,1,2,3])),x,0,95.74+U(-.724,.531),U(-pi,pi))
 if i%3!=1:place('hedge2',x,0,93.872,.273)
 if i%2:place('bench',x-.411,.017,97.159,-.091)
for x,z,a in [(143,102,.191),(153,101,-.331),(157,106,.372),(181,105,.372),(185,98,.1),(198,101,-.07),(206,104,.41)]:
 place('picnic',x,0,z,a)
 place('tree0',x-.554,0,z+2.783,U(-3,3))
 place('meadow1',x-.327,.013,z+2.049)
for i in range(17):
 x=143+i*4.032
 place('hedge3',x,0,115.617,U(-.117,.1))
 if i%3==2:place('tree1',x,0,115.567,U(-pi,pi))
for i in range(9):
 x=21.372+i*3.233
 if abs(x-31.694)>2:place('hedge1',x,.006,123.267,U(-.147,.128))
for x in [21.327,43.62,139.464,173.398,210.691]:
 place('lamp',x,.012,89.873)
 place('lamp',x,.014,114.163 if x>80 else 125.773)
place('drinkSink',37.298,.016,126.311,pi)
place('cycle',34.97,.013,125.643,-.122)
place('vending',142.681,0,113.786,pi)
place('recycle',144.031,0,113.746,pi)
place('cycle',145.51,.018,113.45,.091)
