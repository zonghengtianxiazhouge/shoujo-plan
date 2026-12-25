"""Two 19.2 m cars. Profiled roof, opening leaves, saloon, motor frames, cabs.
The south-side doors move in their own frame relative to the whole train.
"""
teal='146458';belt='268974';aluminium='adb6b3';seal='23383c';cream='f1ecd9'
paint(enamel,teal,belt,cream,'1b534f','e2dac0','e3d5b0')
paint(metal,'c3ccc7',aluminium,'42666a','849090','586567','3e4f56','b7bdb6')
plan['consist']=[]
def trainPart(name,x=0,y=0,z=0,a=0,travel=0):
 plan['consist'].append([name,x,y,z,a,travel])
def trainStripe(x,w,s):
 for h,H,d,c in [(1.483,.733,.11,teal),(1.869,.069,.107,'e4bf63'),(1.939,.076,.113,belt),(2.012,.064,.121,cream)]:
  box(x,h,1.34*s,w,H,d,c)
with model('saloonDoor'):
 # Door origin: lateral track at z=1.416 m. Its exterior faces along +z.
 box(0,1.531,0,.698,.819,.062,'97a7a1')
 box(0,1.529,.034,.661,.754,.024,teal)
 for x in [-.313,.313]:box(x,2.597,0,.073,1.338,.075,'a6b5b2')
 box(0,3.149,0,.691,.275,.074,'c3ccc7')
 box(0,3.047,.041,.627,.031,.022,cream)
 frame(0,2.487,.013,.608,1.148,.045,.073,seal)
 for h in [1.183,1.79]:box(0,h,.049,.601,.022,.009,'78a199')
 box(.212,2.111,.061,.068,.121,.016,'ebc655')
 box(0,1.868,.056,.653,.051,.013,'e1b964')
 box(0,1.216,-.052,.647,.127,.021,'73888a')
 for x in [-.237,.237]:post((x,1.371,.04),(x,1.371,.073),.015,aluminium)
with model('GlassDoorLight'):
 P.geo([(-.271,1.975,0),(.271,1.975,0),(.271,3.022,0),(-.271,3.022,0)],[(0,1,2,3)],'6a989e',1)
with model('GlassSaloon'):
 for c in [-9.6,9.6]:
  for s in [-1,1]:
   z=1.367*s
   for sign in [-1,1]:
    for j in range(3):
     x=c+sign*(1.614+1.477*j)
     P.geo([(x-.676,2.058,z),(x+.676,2.058,z),(x+.676,3.223,z),(x-.676,3.223,z)],[(0,1,2,3)],'759799')
    x=c+sign*7.558
    P.geo([(x-.451,2.058,z),(x+.451,2.058,z),(x+.451,3.223,z),(x-.451,3.223,z)],[(0,1,2,3)],'688c90')
trainPart('GlassSaloon')
with model('GlassCab'):
 # The front and side lights share one draw call; they do not mask the
 # driver, chair, brake handles or bulkhead behind them.
 for side in [-1,1]:
  for s in [-1,1]:
   x=19.052*side
   z=.824*s
   P.geo([(x,2.116,z-.409),(x,2.116,z+.409),(x,3.192,z+.409),(x,3.192,z-.409)],[(0,1,2,3)],'679092',1)
   x=18.294*side
   z=1.463*s
   P.geo([(x-.301,2.207,z),(x+.301,2.207,z),(x+.301,3.095,z),(x-.301,3.095,z)],[(0,1,2,3)],'709798',1)
trainPart('GlassCab')
with model('train'):
 for side in [-1,1]:
  Cx=9.6*side
  corner(Cx,1.012,0,18.762,.224,2.761,'384d51',.075)
  box(Cx,1.102,0,18.671,.055,2.702,'918778')
  # Rolled, seamed metal roof with downturn and drainage lip.
  for i in range(22):
   def profile(k):
    a=pi*(k/22-.5)
    return 3.622+.376*cos(a),sin(a)*1.419
   h,z=profile(i);H,Z=profile(i+1)
   P.geo([(Cx-9.356,h,z),(Cx+9.356,h,z),(Cx+9.356,H,Z),(Cx-9.356,H,Z)],[(0,1,2,3)],'9ca8a3' if abs(z)<1.308 else teal)
   if 2<i<20:box(Cx,h+.014,z,18.623,.017,.022,'c2cac4')
  for s in [-1,1]:
   Z=1.349*s
   box(Cx,3.458,Z,18.718,.397,.119,cream)
   box(Cx,3.602,s*1.403,18.683,.103,.067,belt)
   box(Cx,3.687,s*1.417,18.798,.065,.049,teal)
   box(Cx,1.079,s*1.358,18.737,.074,.104,'c3ccc7')
   for q in [-1,1]:
    trainStripe(Cx+q*3.062,4.686,s)
    trainStripe(Cx+q*8.092,2.457,s)
    # Interior bench seats face the aisle; rails and loop straps hang over each bay.
    X=Cx+3.063*q
    corner(X,1.339,s*1.046,4.291,.36,.498,'80918b',.051)
    corner(X,1.513,s*1.046,4.263,.154,.568,coat('42776f',fabric),.072)
    corner(X,1.894,s*1.226,4.255,.681,.144,coat('487f77',fabric),.063)
    for j in range(8):
     x=X-1.896+j*.543
     corner(x,1.592,s*1.026,.508,.038,.517,coat('639587' if j%2 else '527f77',fabric))
     box(x,1.899,s*1.142,.027,.588,.024,'9ab7a4')
    for t in [-1,1]:
     x=X+t*2.171
     box(x,1.726,s*1.013,.048,.877,.553,'d9d8c7')
     cyl(x,1.113,s*.741,.024,2.341,'c2c6b7')
     post((x,2.17,s*.74),(x,2.387,s*1.171),.021,aluminium)
    post((X-2.201,3.203,s*.678),(X+2.197,3.203,s*.678),.025,'b0bbb9')
    for j in range(11):
     x=X-2.065+j*.413
     box(x,3.092,s*.678,.03,.222,.022,'cfc5a8')
     for k in range(10):
      def gripPoint(k):return (x,2.912+.071*cos(k*pi/5),s*.678+.063*sin(k*pi/5))
      post(gripPoint(k),gripPoint(k+1),.011,'f5efcf',n=4)
    for j in range(3):
     x=Cx+q*(1.614+1.477*j)
     frame(x,2.644,Z,1.48,1.281,.059,.123,cream)
     frame(x,2.635,Z+.038*s,1.377,1.212,.033,.052,seal)
     box(x,2.932,Z+.061*s,1.365,.034,.071,'9fadaa')
     box(x+q*.413,2.914,s*1.469,.171,.031,.014,'dedabb')
     for t in [-1,1]:box(x+.708*t,2.632,Z,.07,1.216,.119,cream)
    x=Cx+q*7.558
    frame(x,2.642,Z,1.019,1.267,.064,.121,cream)
    frame(x,2.641,Z+.038*s,.972,1.192,.03,.059,seal)
    box(x,2.935,Z+.039*s,.94,.033,.06,'9caca6')
    x=Cx+q*8.694
    if q==side:
     for t in [-1,1]:
      box(x+t*.498,2.648,Z,.35,1.274,.121,cream)
      box(x+t*.359,2.65,s*1.414,.103,.998,.056,'d9dccf')
     box(x,1.869,s*1.419,.817,.643,.047,'d9dccf')
     box(x,3.218,s*1.419,.817,.239,.047,'d9dccf')
     frame(x,2.651,s*1.441,.692,.978,.05,.037,'2b4447')
     box(x,3.128,s*1.453,.694,.025,.043,'bacaca')
     box(x,2.17,s*1.464,.711,.014,.058,'9fafa9')
    else:
     box(x,2.648,Z,1.346,1.274,.121,cream)
     for t in [-1,1]:box(x+t*.567,2.638,s*1.424,.025,1.97,.041,aluminium)
    box(x+.267*q,2.005,s*1.463,.046,.246,.038,'587574')
    if q==side:word('乗務員室',x,3.266,s*1.481,.631,.108,'224b45',0 if s>0 else pi)
    for t in [-1,1]:
     box(Cx+q*(5.374+.05*t),2.627,Z,.122,1.267,.126,cream)
     box(Cx+q*(6.921+.043*t),2.63,Z,.149,1.268,.123,cream)
   for d in [-6.13,0,6.13]:
    X=Cx+d
    box(X,1.135,s*1.349,1.533,.08,.186,'bac6c6')
    for t in [-1,1]:
     box(X+t*.724,2.178,s*1.358,.058,2.171,.134,'8a938c')
     box(X+t*.759,2.644,s*1.358,.092,1.227,.115,cream)
     for n in ['saloonDoor','GlassDoorLight']:
      trainPart(n,X+t*.349,0,s*1.443,0 if s>0 else pi,t*.7 if s>0 else 0)
    box(X,3.297,s*1.428,1.581,.089,.126,'678379')
    box(X,3.435,s*1.428,.126,.052,.065,'d67442')
   word('青 庭 電 鉄',Cx-2.876*s,1.569,1.402*s,1.526,.185,ivory,0 if s>0 else pi)
   word('モハ 21'+('2' if side>0 else '1'),Cx+3.054*s,1.566,1.405*s,.897,.159,cream,0 if s>0 else pi)
   box(Cx+4.503*s,3.443,s*1.416,1.251,.216,.051,'1c3036')
   word('普 通　青 庭',Cx+4.503*s,3.443,s*1.455,1.074,.145,'ffe7aa',0 if s>0 else pi)
   box(Cx,3.582,s*.577,17.297,.027,.088,coat('fffbe9',fluorescent))
  box(Cx,3.621,0,18.741,.064,2.678,coat('e8ead7',railSeat))
  # Bulkheads and vestibule connection.
  for s in [-1,1]:
   box(Cx+s*8.041,2.368,0,.083,2.486,2.759,coat('adb8ac',railSeat))
   box(Cx+s*8.097,2.241,0,.073,2.194,.689,'647c76')
   box(Cx+s*8.144,2.631,0,.062,.918,.594,coat('345362',vehicleGlass))
   x=Cx+s*9.364
   for j in range(10):
    a=(j/10-.5)*pi;b=((j+1)/10-.5)*pi
    P.geo([(x,3.612,0),(x,3.625+.379*cos(a),1.421*sin(a)),(x,3.625+.379*cos(b),1.421*sin(b))],[(0,1,2)],teal)
  box(Cx-9.341*side,2.348,0,.087,2.537,2.671,'899b95')
  # Curved skirt and cab windscreen surrounds, five separate lamp lenses.
  X=Cx+9.355*side
  corner(X-.037*side,1.412,0,.213,1.074,2.824,teal,.087)
  corner(X-.056*side,3.399,0,.207,.437,2.765,'1b393d',.043)
  corner(X-.056*side,2.017,0,.207,.219,2.765,'1b393d',.036)
  box(X-.056*side,2.65,0,.202,1.114,.847,'1b393d')
  for q in [-1,1]:
   box(X-.056*side,2.65,q*1.304,.207,1.183,.168,'1b393d')
   # Fold out the arms and backs of the observation mirrors.
   post((X-.207*side,3.358,1.369*q),(X-.313*side,3.368,1.572*q),.024,'526460')
   post((X-.313*side,3.368,1.572*q),(X-.248*side,3.105,1.582*q),.022,'526460')
   corner(X-.248*side,3.06,1.579*q,.087,.212,.123,'394744',.024)
   box(X-.29*side,3.059,1.582*q,.012,.164,.103,coat('759b99',vehicleGlass))
  box(X-.668*side,3.561,0,.709,.049,.123,coat('fff8d2',fluorescent))
  box(X+.031*side,1.881,0,.065,.094,2.749,'e5bb59')
  box(X+.068*side,1.979,0,.034,.069,2.774,cream)
  box(X+.071*side,2.317,0,.043,2.379,.709,'38655d')
  box(X+.119*side,2.558,0,.041,1.073,.516,coat('456775',vehicleGlass))
  for s in [-1,1]:
   z=.824*s
   for t in [-1,1]:
    box(X+.062*side,2.653,z+t*.423,.07,1.149,.046,'455e63')
    box(X+.062*side,2.653+t*.552,z,.07,.044,.811,'455e63')
   box(X+.072*side,2.092,z,.065,.027,.815,'3b4e53')
   box(X+.113*side,3.017,z,.019,.189,.798,coat('628795',vehicleGlass))
   box(X+.142*side,2.374,s*.342,.037,2.216,.039,'b0bbb6')
   box(X+.131*side,1.519,s*.899,.048,.261,.641,'345157')
   for k in range(2):
    Z=s*(.754+.284*k)
    post((X+.164*side,1.522,Z),(X+.199*side,1.522,Z),.104,'bfc6b6',n=16)
    post((X+.187*side,1.522,Z),(X+.209*side,1.522,Z),.079,coat('fff2c4' if k else 'ffd092',headLamp) if side>0 else coat('cf4038',tailLamp),n=15)
   post((X+.138*side,2.097,z+.275*s),(X+.138*side,2.476,z-.014*s),.016,seal,n=5)
   post((X+.154*side,2.374,z-.349*s),(X+.154*side,2.557,z+.264*s),.022,seal,n=6)
   box(X+.163*side,3.413,z,.047,.228,.741,coat('f0e1b7',fluorescent))
   word('普通' if s*side<0 else '青 庭',X+.198*side,3.411,z,.584,.159,'234342',side*pi/2)
   post((X+.126*side,1.165,z),(X+.163*side,1.165,z),.047,'a2aaa4')
  word('青庭',X+.149*side,1.802,0,.432,.141,ivory,side*pi/2)
  box(X-.139*side,.714,0,.393,.412,2.14,'778683')
  box(X+.068*side,.681,0,.431,.296,.463,'384047')
  # Bogie side frames, axle boxes and springs. Wheel tread runs on both rails.
  for q in [-1,1]:
   x=Cx+q*6.239
   box(x,.661,0,3.471,.469,2.08,'495451')
   for k in [-1,1]:
    for t in [-1,1]:
     Xw=x+k*1.011
     post((Xw,.558,t*.498),(Xw,.558,t*.647),.384,'2b3537',n=24)
     post((Xw,.558,t*1.103),(Xw,.558,t*1.253),.202,'343e42',n=16)
     post((Xw,.558,t*1.194),(Xw,.558,t*1.276),.108,'70827c',n=12)
     for n in range(3):cyl(x+k*.486,.518+n*.067,t*1.118,.123,.044,'424c4b')
    box(x,.774,k*1.106,3.317,.149,.179,'3b4749')
   # Roof cooling unit
   X=Cx+q*4.591
   corner(X,4.073,0,3.628,.369,1.872,'919e99',.141)
   for k in range(17):
    for s in [-1,1]:box(X-1.212+k*.151,4.093,.929*s,.056,.24,.031,'566568')
   for s in [-1,1]:
    cyl(X+s*.778,4.221,0,.542,.049,'596668',n=24)
    for t in range(11):box(X+.779*s,4.283,(t-5)*.082,.771,.017,.026,'92a29e')
  for k in range(5):
   x=Cx+(k-2)*1.412
   corner(x,.724,0,1.328,.528,2.165,'4f5b59',.037)
   for s in [-1,1]:
    for j in range(4):box(x,.569+j*.107,s*1.078,1.079,.043,.081,'313f42')
  # Pantograph and overhead line, with a single shoe at 5.18 m.
  for s in [-1,1]:
   z=.391*s
   post((Cx-.462,4.021,z),(Cx+.517,4.563,z),.034,'424f51')
   post((Cx+.517,4.563,z),(Cx-.273,5.104,z),.033,'354547')
   post((Cx+.323,4.042,z),(Cx-.531,4.594,z),.027,'56636a')
   post((Cx-.531,4.594,z),(Cx+.337,5.102,z),.026,'506367')
  box(Cx,5.12,0,.648,.077,1.72,'626963')
 box(0,2.194,0,.528,2.658,1.431,'333f41')
 for j in range(7):box(-.206+.0673*j,2.162,0,.029,2.671,1.541,'515958')
plan['traffic'].append(['train',-79,0,0,1])
