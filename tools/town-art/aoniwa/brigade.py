"""小川分団. The yellow warning lantern and the hose tower belong to a
volunteer fire garage opposite the old lumber yard, not a new game site.
"""
brigadeSeed=random.getstate();random.seed(11802)
def fireEngine():
 scarlet='b9322a';ironC='414447';charcoal='2b2d30';chrome=coat('b7b7ad',metal)
 with model('engine93'):
  # The kei's pressed front still matches the size of the town's other
  # light trucks. Beyond the cab there is an open equipment deck.
  coachwork(scarlet,1.016,1.581,.222,1.338,.284,1.641,.29,4,True)
  for q in [-1,1]:
   for t in [-1,1]:carwheel(q,1.112*t,'adb3b7',.29)
   corner(0,.379,q*1.62,1.438,.218,.172,ironC,.044)
   box(0,.49,1.732*q,.332,.171,.027,'d2ceb3')
   word('09-32',0,.49,1.754*q,.268,.063,'244537',0 if q>0 else pi)
   corner(.521*q,.713,1.664,.334,.183,.107,'ece3c7')
   frame(.517*q,.714,1.722,.35,.183,.021,.038,'4e4e50')
   box(.604*q,.708,1.751,.084,.055,.017,'e19745')
   box(.521*q,.714,-1.715,.297,.163,.059,coat('972121',enamel))
   box(.601*q,.721,-1.748,.083,.06,.013,amberRed)
   corner(.533*q,1.742,.921,.256,.063,.463,'5f6264')
   word('青庭町消防団',q*.788,.817,.866,.695,.104,'ffe3a7',q*pi/2)
   box(q*.783,.644,.811,.018,.043,1.212,'eccc7f')
  corner(0,.749,1.676,.671,.238,.094,ironC)
  for k in range(7):box(0,.674+.026*k,1.729,.6,.015,.026,chrome)
  post((0,.775,1.721),(0,.775,1.764),.086,brass,n=7)
  post((0,.775,1.753),(0,.775,1.772),.043,ironC,n=9)
  corner(0,1.812,.861,1.316,.099,.318,'444747')
  corner(0,1.889,.861,1.276,.087,.31,'969691')
  corner(0,1.972,.861,1.211,.128,.303,coat('be3024',enamel),.047)
  corner(0,1.968,.872,.571,.132,.312,'dadad5')
  for k in range(4):box(0,1.926+k*.025,1.033,.421,.012,.007,'646b68')
  # Pump and two open shelves. Two independent rollers at each side.
  box(0,.594,-.738,1.486,.189,1.967,'b33330')
  corner(0,.943,-.392,1.472,.638,1.21,coat(scarlet,enamel),.061)
  for q in [-1,1]:
   x=.746*q
   for k in range(11):box(x,.74+k*.046,-.392,.041,.041,.978,'b9b8b1')
   box(x*1.038,.813,-.412,.041,.044,.279,'555b54')
   for z in [.109,-.961,-1.643]:
    cyl(x,.633,z,.026,1.077,'b33f32')
   box(x,.692,-.762,.051,.075,1.951,chrome)
   box(x,1.517,-.741,.043,.038,1.809,chrome)
   for k in range(3):
    z=.071-(k+.5)*.528
    post((.392*q,1.441,z),(.688*q,1.441,z),.186,'b0aa8a',n=26)
    for j in range(7):
     u=.689+.002*j
     post((u*q,1.441,z),((u+.0021)*q,1.441,z),.176-.023*j,'d4c6a5' if j%2 else '85816e',n=26)
    box(.713*q,1.438,z,.008,.353,.059,'aa2921')
   for z in [-1.52,-.057]:
    post((x,.637,z),(x,1.805,z),.029,chrome,n=8)
    box(x*.5,1.773,z,.758,.047,.064,chrome)
   box(.732*q,1.718,-.733,.071,.061,1.983,scarlet)
  corner(0,.848,-1.365,1.236,.476,.673,'494e50')
  box(0,1.126,-1.374,.714,.167,.571,'763131')
  for x in [-.423,0,.423]:
   post((x,.881,-1.696),(x,.881,-1.85),.122,chrome,n=18)
   post((x,.881,-1.833),(x,.881,-1.861),.079,ironC,n=17)
   post((x,1.139,-1.55),(x,1.139,-1.719),.069,'ddd6b1',n=18)
   box(x,1.152,-1.723,.011,.062,.009,ironC,roll=x*3)
  for j in range(2):
   y=1.836+j*.117
   for s in [-1,1]:box(.334*s,y,-.584,.067,.059,2.641,chrome)
   for i in range(9):box(0,y,-1.793+.289*i,.654,.042,.042,'aab2ac')
  solid(0,-.084,1.818,3.687,0,2.041)
amberRed='e59547'
fireEngine()

def firehall():
 redC='943331';pine='3b5351';plasterC='e4ddc7'
 with model('brigadeHouse'):
  # Bay open to the street. Walk in past the truck and the lockers.
  w=13.736;D=9.142
  box(0,2.446,-D,w,4.892,.217,'cfc9b5',True)
  for s in [-1,1]:
   X=w*.5*s
   box(X,2.43,-D*.5,.213,4.926,D,plasterC,True)
   for z in [-2.33,-6.612]:
    windowSide(X+.119*s,2.727,z,2.564,1.576,pine)
    for i in range(10):box(X+.164*s,2.709,z+(i-4.5)*.253,.047,1.588,.027,pine)
   for y in [.462,3.908,4.118]:
    box(X,y,-D*.5,.282,.171,D+.053,redC if y>.6 else '9b9585')
    box(0,y,-D-.11,w+.126,.164,.119,redC if y>.6 else '9b9585')
   post((X+.159*s,.042,-8.956),(X+.159*s,4.751,-8.956),.076,'8a8880',n=12)
   for k in range(5):cyl(X+.159*s,.387+k*.913,-8.956,.092,.064,'5c5b5a')
  for y in [4.592,4.899]:
   box(0,y,-D*.5,w+.176,.129,D+.281,'bbb5a1')
  box(0,4.77,-D*.5,w+.241,.212,D+.415,'8e4a3b')
  box(0,5.061,-D*.5,w+.789,.149,D+1.067,'596a65')
  box(0,5.179,.365,w+.772,.117,.391,pine)
  for j in range(45):
   box((j-22)*.317,5.158,-4.686,.043,.035,9.883,'677877')
  for j in range(4):
   X=(j-1.5)*4.486
   box(X,1.939,.038,.341,3.958,.508,plasterC,True)
   box(X,.413,.048,.376,.852,.521,'888b85')
   box(X,2.949,.382,.223,.283,.174,'515b58')
   ball(X,3.038,.517,.097,.128,.091,coat('b23828',enamel))
  box(0,4.234,-.071,w,1.565,.367,plasterC)
  for y in [3.692,3.833,4.887]:box(0,y,.129,w+.128,.059,.133,redC)
  for j in range(2):
   x=j*4.486
   H=.372 if j==1 else 3.397
   for k in range(int(H/.084)):
    y=3.428-k*.084
    box(x,y,.021,4.183,.084,.141,'98a29d')
    box(x,y+.037,.095,4.187,.012,.017,'63706c')
   corner(x,3.486,.174,4.311,.187,.282,pine)
   for k in range(5):
    box(x-.722+.361*k,3.493,.329,.164,.027,.018,'adb5ad')
   if j==0:
    for h in [.493,.589]:box(x,h,.113,4.167,.051,.036,redC)
    solid(x,0,4.22,.192,0,3.485)
    # Fire brigade rosette within four bands of the shutter.
    post((0,1.919,.133),(0,1.919,.164),.471,redC,n=30)
    for k in range(6):
     a=k*pi/3
     box(.259*cos(a),1.918+.259*sin(a),.196,.274,.144,.027,'f3d597',roll=a)
    post((0,1.918,.144),(0,1.918,.217),.166,'f1d4a1',n=16)
    word('消防',0,1.922,.236,.238,.114,redC)
   else:
    word('1',x,3.467,.344,.116,.129,'fefae2')
  # Rectangular domestic annex, a real partition to the heated room.
  box(-2.296,2.132,-4.576,8.862,4.291,8.91,'9e9c88',True)
  box(-4.492,1.922,.017,4.119,3.862,.143,plasterC,True)
  for X in [-3.628,-2.79]:
   box(X,1.186,.097,.832,2.32,.109,pine)
   panes(X,1.436,.141,.793,1.674,pine,True)
   for j in range(4):box(X-.299+.195*j,1.183,.209,.021,1.896,.028,iron)
  panes(-5.383,1.712,.124,2.393,1.697,pine,True)
  for h in [.872,1.007,1.143]:box(-5.373,h,.331,2.427,.039,.041,'535958')
  attach('wallAc',-5.822,.012,.406)
  box(-4.431,2.683,.452,4.346,.148,1.165,pine,tilt=.156)
  board('詰　所',-4.618,3.103,.127,1.028,.389,'35615b')
  for j in [-1,0,1]:glow(4.476*j,3.314,.434,3.875,1.244,1)
  for i in range(3):
   x=(i-1)*4.718
   post((x,4.903,.093),(x,5.179,.838),.034,pine)
   box(x,5.114,.883,.713,.142,.144,iron)
   box(x,5.034,.883,.589,.026,.097,'fff2c4')
   glow(x,4.98,.863,3.328,1.116,1)
  word('青庭町消防団　小川分団',0,4.39,.179,9.927,.577,redC)
  # Embossed lockers and a row of helmets at the rear.
  box(4.477,1.161,-8.772,4.066,2.282,.623,pine)
  for j in range(6):
   X=2.844+j*.65
   box(X,1.142,-8.437,.627,2.171,.094,'658781')
   for h in [.261,.331,1.917,2.001]:box(X,h,-8.383,.346,.023,.017,'304744')
   box(X+.199,1.104,-8.365,.074,.163,.068,'c7beb0')
   box(X,1.569,-8.371,.216,.084,.042,ivory)
   ball(X,2.427,-8.747,.167,.122,.193,'e8c374')
   cyl(X,2.372,-8.747,.201,.039,'eac779',n=14)
  solid(4.49,-8.676,4.056,.734,.012,2.485)
  for z in [-1.918,-4.648,-7.342]:
   box(4.406,4.379,z,2.441,.183,.376,'707573')
   for q in [-1,1]:box(4.402,4.248,z+.107*q,2.373,.081,.081,'fffcee')
   glow(4.427,3.993,z,5.113,2.774,1)
  for z in [-2.798,-3.882,-4.966]:
   for k in range(3):
    y=.519+.854*k
    post((6.717,y,z),(6.347,y,z),.397,'90765d',n=18)
    for j in range(7):
     x=6.367-.017*j
     post((x,y,z),(x-.019,y,z),.384-.048*j,'ddd2ad' if j%2 else 'c7b898',n=22)
    post((6.256,y,z),(6.164,y,z),.073,'a29673',n=12)
   box(6.515,.096,z,.511,.202,.921,'686963')
  solid(6.428,-3.884,.718,3.246,.051,2.63)
 place('brigadeHouse',-152.441,.027,45.784,pi)
 place('engine93',-156.823,.044,47.617,pi)
 plan['blocks'].append(['brigadeHouse',-152.441,50.355,13.949,9.352])
 # Only the open bay is a canopied, reachable interior.
 plan['shelter'].append([-156.927,50.332,4.382,9.031,0,4.511])
firehall()

def tower():
 rust='a84537';whiteC='d4d3c1';rail='574e42';cap='315551'
 with model('fireWatch'):
  # The top of the tower holds the old alarm bell. The central bars are
  # for drying folded hose, with a ladder and a guard around the gallery.
  for s in [-1,1]:
   for t in [-1,1]:
    x=s*1.071;z=t*1.071
    corner(x,.293,z,.658,.602,.661,'827e70',.044,True)
    box(x,.621,z,.492,.093,.461,rail)
    for i in [-1,1]:
     for j in [-1,1]:cyl(x+.17*i,.654,z+.166*j,.028,.089,brass,n=6)
    for j in range(6):
     lo,hi=1.067-.082*j,.985-.082*j
     h=.651+j*1.694
     C=rust if j%2==0 else whiteC
     post((lo*s,h,lo*t),(hi*s,h+1.695,hi*t),.094,C,.091,6)
     if s==1:post((lo*s,h,lo*t),(-lo*s,h,lo*t),.061,C,n=6)
     if t==1:post((lo*s,h,t*lo),(s*lo,h,-t*lo),.061,C,n=6)
     if s==1:
      post((lo*s,h,t*lo),(-hi*s,h+1.697,t*hi),.024,C,n=5)
      post((t*lo,h,s*lo),(t*hi,h+1.691,-s*hi),.024,C,n=5)
     if t<0:
      post((lo*s,h,t*lo),(-hi*s,h+1.697,t*hi),.023,C,n=5)
  solid(0,0,2.267,2.268,0,10.867)
  for j in range(26):
   box(0,.799+j*.376,1.253-.014*j,.444,.038,.056,'783f35')
  for q in [-1,1]:
   post((q*.223,.741,1.254),(q*.223,10.74,.878),.034,rail)
   for k in range(5):post((q*.221,.916+k*2.001,1.246-k*.0756),(q*.221,.917+k*2.001,.594),.028,rail)
  for i in range(4):
   x=(i-1.5)*.251;h=U(1.079,2.116)
   for s in [-1,1]:
    box(x,(9.93+h)*.5,.116*s,.122,9.93-h,.047,coat('b09765' if i%2==0 else 'ede1bc',fabric))
    cyl(x,h,.117*s,.081,.197,'747165',.067)
    box(x,(9.93+h)*.5,.146*s,.013,9.93-h,.006,'995c44')
  box(0,10.809,0,2.167,.176,2.166,rust)
  for s in [-1,1]:
   for i in range(7):
    x=(i-3)*.334
    box(x,11.387,s,.036,1.049,.037,whiteC)
    box(s,11.387,x,.037,1.049,.037,whiteC)
   for h in [11.277,11.883]:
    box(0,h,s,2.097,.05,.048,whiteC)
    box(s,h,0,.05,.048,2.097,whiteC)
   for q in [-1,1]:box(q*.792,11.892,s*.792,.096,2.09,.097,rust)
  # The original flared brass bell, a striker, and shallow copper cap.
  cyl(0,12.093,0,.392,.117,'85643e',.318,24)
  cyl(0,12.199,0,.33,.438,'917344',.208,28)
  cyl(0,12.637,0,.208,.209,'66553f',.047,26)
  ball(0,12.098,0,.116,.148,.116,'4e4032',12,6)
  box(0,12.841,0,2.284,.108,2.333,cap)
  for q in [-1,1]:box(.603*q,13.103,0,1.346,.136,2.582,cap,roll=-q*.32)
  post((0,13.311,-1.331),(0,13.311,1.331),.073,iron)
  box(0,7.344,1.097,.842,3.821,.131,rust)
  frame(0,7.345,1.175,.753,3.736,.027,.029,'dbc191')
  for j,c in enumerate('火の用心'):word(c,0,8.575-j*.816,1.217,.541,.612,'ffeecc')
 place('fireWatch',-161.949,.022,49.438,pi)
 plan['blocks'].append(['fireWatch',-161.949,49.438,2.282,2.282])
tower()

def oldGreen():
 pine='355751'
 # Whitewashed noticeboard under a cedar eave, traditional print schedule.
 with model('noticeCorner'):
  for s in [-1,1]:
   box(s*1.464,1.186,0,.123,2.339,.142,'7c563e')
   box(s*1.471,.125,0,.252,.263,.269,'928f7b')
   post((s*1.464,1.873,.048),(s*1.486,2.331,.384),.041,walnut)
  box(0,1.487,0,2.826,1.437,.133,pine)
  frame(0,1.477,.061,2.868,1.484,.082,.106,'784e34')
  box(0,2.396,0,3.407,.157,.919,'37534e',tilt=.142)
  board('青庭町　回覧板',0,2.069,.151,2.179,.344,'665042')
  for j,title in enumerate(['夕涼み会','資源の日','朝 市','町内清掃','盆踊り']):
   x=(j-2)*.503
   h=[.472,.608,.721,.584,.702][j];col=['f3dda5','e3ead1','e6b7aa','b5dade','e8cb9e'][j]
   box(x,1.711-h*.5,.089,.426,h,.013,col)
   word(title,x,1.629,.109,.344,.067,'443932')
   for k in range(4):
    box(x-.037*(k%2),1.528-k*.046,.107,.327-.074*(k%2),.013,.005,pine)
   if j in [1,2,4]:post((x,1.843-h,.102),(x,1.843-h,.109),.071,'b54733',n=13)
   for s in [-1,1]:post((x+.194*s,1.697,.116),(x+.196*s,1.695,.126),.011,'794a36',n=6)
  box(0,2.27,.257,1.823,.057,.071,'fff2c4')
  glow(0,2.147,.329,2.421,1.297,1)
  solid(0,0,3.066,.281,.004,2.329)
 with model('fireBox'):
  corner(0,.669,0,.721,1.346,.419,'9b382e',.034,True)
  frame(0,.704,.209,.683,1.19,.019,.016,'7e2f2b')
  word('消火器',0,.998,.23,.476,.171,'f6e6bd')
  for j in range(6):box(0,.676-.052*j,.223,.481,.017,.019,'622f2b')
  box(.261,.766,.232,.052,.116,.039,'ecc371')
  corner(0,1.364,0,.798,.071,.487,'9e3c35',.033)
 with model('roadBrigade'):
  flat(-152.981,.019,47.014,22.81,15.724,coat('aaa69b',asphalt))
  flat(-152.391,.033,50.26,13.907,9.357,'85827e')
  flat(-156.805,.034,46.333,4.089,14.956,'8b8e87')
  flat(-149.254,.041,45.212,7.131,.966,'bdb7ac')
  for i in range(16):
   x=-158.839+.861*i
   flat(x,.026,40.994,.197,2.962,coat('e0a949',33),.831)
  for z in [39.917,42.031]:flat(-152.456,.027,z,13.756,.094,coat('e4bd5a',33))
  for i in range(4):flat(-158.94+4.392*i,.039,43.748,.069,2.771,coat(white,33))
  flat(-139.257,.012,46.454,4.507,14.517,'b3ada2')
  # The narrow walk curves around a tiny public grove, with a bench
  # facing the town noticeboard. Its extent doesn't occupy the rear lane.
  for k in range(48):
   a=2*pi*k/48;b=a+2*pi/48
   def pt(t,r):return (-133.676+cos(t)*r,.017,49.421+sin(t)*r*.787)
   P.geo([pt(a,4.757),pt(a,6.644),pt(b,6.644),pt(b,4.757)],[(3,2,1,0)],'b8b1a3',1)
   r=4.712
   X,Y,Z=pt(a,r);A,B,C=pt(b,r)
   box((X+A)*.5,.039,(Z+C)*.5,math.hypot(X-A,Z-C)-.009,.079,.127,coat('918f86',paver),a=atan2(Z-C,A-X))
  flat(-125.377,.009,49.586,8.426,2.191,'b3ada2')
  flat(-133.661,.014,42.318,2.208,6.757,'b4ad9f')
  flat(-133.381,.012,56.581,2.116,6.239,'b4ad9f')
 place('roadBrigade',0,0,0)
 place('fireBox',-144.697,.023,45.031,pi)
 place('noticeCorner',-141.893,.019,47.281,pi*.5)
 place('tree3',-124.461,.003,46.579)
 place('hedge1',-124.426,.008,47.732,-pi*.5)
 place('tree1',-133.628,.003,49.142)
 place('rootBed',-133.628,.006,49.142)
 for x,z,a in [(-136.031,43.135,.292),(-131.31,43.187,-.211),(-130.754,55.396,pi-.354),(-136.219,55.436,pi+.331)]:
  place('hedge0',x,.006,z,a)
  place('verge3',x+.168,.004,z+.457*cos(a),a)
 place('bench',-133.487,.007,46.427,pi)
 place('bench',-130.091,.011,49.138,pi*.5)
 place('bench',-136.832,.017,50.472,-pi*.52)
 place('gardenPathLight',-131.449,.011,46.907)
 place('gardenPathLight',-135.434,.013,52.081)
 place('gardenPathLight',-126.481,.013,47.838)
 place('cycleSky',-142.761,.018,49.391,pi)
 place('cycleInk',-143.633,.019,49.971,pi-.241)
 for i in range(6):
  a=i*2.34
  place('meadow'+str(i%4),-133.437+cos(a)*2.41,.011,49.178+sin(a)*1.694)
 for x,z in [(-164.348,43.129),(-164.475,54.816),(-159.125,58.331),(-147.477,58.731),
             (-141.434,55.827),(-137.791,42.143),(-126.914,54.443)]:
  place('tree'+str(int(z)%4),x,.017,z)
  place('rootBed',x,.018,z)
  place('meadow3',x+.764,.002,z-.461)
  place('verge2',x-.54,.004,z+.482)
 for x,z,a in [(-162.385,41.657,.244),(-143.487,42.68,-pi*.5),(-124.812,52.469,pi*.5),(-129.624,56.942,0)]:
  place('cedarFence',x,0,z,a)
  place('hedge3',x+.644*sin(a),.006,z+.644*cos(a),a)
 for x,z in [(-159.696,44.486),(-143.654,46.637),(-152.386,56.196)]:
  place('streetPlanter',x,.022,z,pi)
oldGreen()
random.setstate(brigadeSeed)
