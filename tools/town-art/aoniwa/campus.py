"""Aoniwa High: front court, rear cloister, sports hall, grounds and orchard.
All parts are part of the same survey, including the north exit under the stairs.
"""
site('school',56,-35);site('classroom',48,-89,3.6);site('library',28,-89,3.6);site('canteen',28,-89)
site('rooftop',60,-90,7.2);site('field',133,-130)
visit('gymnasium',81,-133);visit('pool',95,-59);visit('tennis',19,-134)
visit('art',76,-89);visit('photoClub',76,-89,3.6)
visit('greenhouse',30.103,-179)
read('gymnasium')
with model('stoneFence'):
 box(0,.262,0,3.991,.523,.292,'b1a994')
 for j in range(3):box(0,.107+j*.171,0,3.994,.014,.305,'8e8c7d')
 box(0,.567,0,4,.117,.374,'c6c0ac')
 for k in range(24):box(-1.922+k*.166,1.103,0,.025,1.085,.027,staff)
 for h in [.729,1.494]:box(0,h,0,4,.054,.056,staff)
 box(-1.951,.876,0,.181,1.752,.38,'bdb7ab')
 box(-1.951,1.759,0,.255,.071,.43,'788781')
 solid(0,0,4,.278,0,1.704)
with model('gate'):
 for s in [-1,1]:
  X=s*4.738
  corner(X,1.276,0,1.379,2.552,1.323,'bdad93',.073,True)
  corner(X,2.53,0,1.433,.14,1.394,'918879',.052)
  corner(X,2.688,0,1.514,.168,1.449,'5e7473',.033)
  for j in range(12):
   box(X,.19+.196*j,.666,1.341,.017,.014,'958470')
   for t in [-1,1]:box(X+.685*t,.19+.196*j,0,.015,.017,1.298,'978772')
  corner(X,.217,0,1.442,.418,1.372,'786e61')
  corner(X,1.552,.709,.593,1.869,.084,'504339',.026)
  frame(X,1.553,.756,.551,1.812,.023,.023,'b29352')
  for j,ch in enumerate('青庭高等学校'):word(ch,X,2.237-.275*j,.782,.251,.222,'ecc985')
  for j in range(4):
   box(X+s*(1.128+j*1.056),.88,-.176,1.046,1.76,.484,'b6a891')
   for t in range(8):box(X+s*(1.128+j*1.056),.161+t*.218,.077,1.048,.018,.025,'918271')
  box(X+s*2.654,1.817,-.177,4.343,.153,.642,'5e7473')
  # Gate panels slide behind the brick returns. The clear opening is eight metres.
  for i in range(25):box(s*(4.101+i*.163),1.032,-.794,.044,1.761,.062,staff)
  for h in [.224,.6,1.806]:box(s*6.072,h,-.791,4.076,.086,.086,staff)
  solid(s*6.96,-.52,4.494,.745,0,1.931)
  attach('gardenLight',X+s*4.237,1.162,.145)
  attach('hedge1',X+s*2.081,.03,.714)
  attach('pot2',X+s*3.642,.021,.716)
  flat(0,.027,s*.166,8.061,.041,'6e756e')
  for j in range(14):flat((j-6.5)*.57,.018,.013,.547,.593,'c0b8a0')
  for t in range(3):box(s*(3.784+.051*t),.481,-.179,.021,.862,.094,staff)
 x=3.477
 cyl(x,.017,-.462,.071,.994,iron)
 corner(x,1.086,-.459,.294,.343,.234,staff)
 box(x,1.135,-.338,.221,.122,.022,'738985')
 post((x,1.032,-.374),(x,1.032,-.29),.042,gold)
 solid(x,-.444,.31,.257,0,1.325)
place('gate',56,0,-37)
# Notices can be read from the public side of the gate even after the
# classroom doors close. The music and gardening posters use real folded
# paper, pins and lettering just like the club board upstairs.
with model('gateDiary'):
 attach('schoolClubs',0,-.288,.098)
 box(0,1.568,.028,2.842,1.431,.091,'365954')
 frame(0,1.522,.137,2.764,1.3,.047,.058,'c28d59')
 for s in [-1,1]:
  box(s*1.401,1.209,.019,.102,2.292,.184,'45534e')
  box(s*1.401,.355,.029,.147,.472,.219,'908276')
  box(s*1.401,1.544,.099,.016,1.534,.048,'b3a37b')
  for j in range(3):
   X=s*1.308
   box(X,1.034+.483*j,.175,.108,.056,.021,'ae9165')
   for q in (-1,1):ball(X+.029*q,1.034+.483*j,.189,.006,.006,.006,iron,7,4)
 box(0,2.244,.132,2.79,.211,.073,'37524d')
 word('青 庭 高 校　 掲 示 板',0,2.244,.182,1.422,.128,'f4e6bc')
 for q in [-1,1]:
  for j,hue in enumerate(['dfbd73','f0d999','daaf67']):
   box((.899+j*.098)*q,2.246,.172,.075,.018,.008,hue)
 box(0,2.419,.124,3.064,.127,.692,'476461',tilt=.118)
 box(0,2.346,.474,3.059,.063,.056,'3a504e')
 for i in range(9):box(-1.456+i*.364,2.486,.126,.025,.037,.692,'648581',tilt=.118)
 box(0,2.355,.271,2.542,.028,.081,'faefd1')
 box(0,.863,.136,2.829,.088,.231,'517069')
 box(0,1.535,.165,.017,1.116,.019,'647a70')
 corner(.042,1.205,.207,.054,.081,.044,'bba777',.009)
 post((.044,1.208,.21),(.044,1.208,.234),.009,iron,n=7)
 for s in [-1,1]:
  for h in [1.008,1.652]:
   box(s*1.257,h,-.121,.077,.067,.316,'736756')
place('gateDiary',49.02,0,-36.871)
for x in list(range(9,46,4))+list(range(68,125,4))+list(range(137,232,4)):
 place('stoneFence',x,0,-37)
 if x%3==0:place('hedge'+str(x%4),x,0,-36.148)
for z in range(-41,-221,-4):
 for x in [6,233]:
  if x==6 and z in [-77,-117,-165]:continue
  place('stoneFence',x,0,z,pi/2)
for x in range(8,232,4):place('stoneFence',x,0,-219)
# Close the original partial masonry returns, retaining the four real side
# entrances. No shortcut through the seam behind a fence or gate pier.
with model('summerPier'):
 box(0,.811,0,.964,1.622,.573,'a49f90',True)
 box(0,1.668,0,1.068,.149,.741,'58746b')
 for i in range(7):box(0,.197+.214*i,0,.978,.013,.579,'7e7668')
for x in [46.83,65.56,6.491,231.429,232.389]:place('summerPier',x,0,-37)
place('summerPier',232.473,0,-219)
for x in [6,233]:
 for z in [-37.466,-38.453]:place('summerPier',x,0,z,pi/2)
with model('yardWicket'):
 for s in [-1,1]:
  corner(s*1.786,.971,0,.444,1.942,.462,'bfb297',.048,True)
  corner(s*1.786,1.976,0,.524,.118,.527,staff)
  for k in range(6):box(s*(1.777+.191*k),.901,-.354,.044,1.668,.049,staff)
  for h in [.178,1.073,1.651]:box(s*2.283,h,-.354,1.147,.058,.051,staff)
  solid(s*2.277,-.354,1.152,.066,0,1.7)
 flat(0,.016,.027,3.11,.961,'a69a8b')
 for j in range(6):flat((j-2.5)*.51,.018,.022,.492,.911,'beb49d')
 for s in [-1,1]:flat(0,.021,.039+s*.602,3.642,.074,'837869')
for z in [-77,-117,-165]:place('yardWicket',6,0,z,-pi/2)
with model('sportsGate'):
 attach('yardWicket',-2.43,0,0)
 for s in [-1,1]:attach('summerPier',s*4.004,0,0)
 attach('yardWicket',1.67,0,0)
 attach('gardenLight',3.411,1.417,.262)
 board('運 動 場',3.427,1.173,.256,1.386,.436,'345e55')
 solid(3.427,.256,1.382,.132,.955,.433)
place('sportsGate',130.5,0,-37)
with model('campusClock'):
 # Double cornice, slatted reveal and big dial visible from the foot of the avenue.
 box(0,6.962,.822,4.136,6.711,.587,'d4d2c6')
 box(0,7.001,1.147,3.724,6.3,.124,'305952')
 for j in range(23):box((j-11)*.16,6.901,1.216,.058,6.29,.061,'688782')
 for s in [-1,1]:
  box(s*2.071,6.961,.698,.282,6.889,1.411,'dfdbc9')
  box(s*1.829,6.956,1.265,.063,6.467,.076,'c6b899')
 box(0,10.378,.766,4.763,.177,1.895,staff)
 box(0,10.542,.748,4.868,.154,1.942,'72918a')
 post((0,8.134,1.206),(0,8.134,1.398),1.485,staff,n=64)
 post((0,8.134,1.391),(0,8.134,1.45),1.403,'dbbf76',n=64)
 post((0,8.134,1.448),(0,8.134,1.498),1.369,'f8f3df',n=64)
 for k in range(60):
  a=k*pi/30;r=1.231 if k%5==0 else 1.292
  box(r*sin(a),8.134+r*cos(a),1.507,.093 if k%5==0 else .032,.199 if k%5==0 else .058,.021,staff,roll=-a)
 attach('shortHandTower',0,8.134,1.541)
 attach('longHandTower',0,8.134,1.594)
 attach('sweepHandTower',0,8.134,1.648)
 post((0,8.134,1.574),(0,8.134,1.682),.105,'c19f54',n=14)
 # A school crest of three copper leaves in relief.
 post((0,5.452,1.253),(0,5.452,1.331),.675,'315350',n=32)
 for j in range(5):
  a=pi*2*j/5
  X,Y=sin(a),cos(a)
  for s in [-1,1]:
   vs=[(.048*X,5.456+.048*Y,1.364)]
   for t,w in [(.201,.108),(.336,.138),(.452,.087),(.553,.001)]:
    vs.append((X*t+s*Y*w,5.456+Y*t-s*X*w,1.387))
   P.geo(vs,[(0,1,2,3,4)],'e0bc71' if s==1 else 'f0dd97',1)
 post((0,5.456,1.369),(0,5.456,1.41),.071,gold,n=12)
 word('A O N I W A',0,4.547,1.288,2.167,.228,'e4c789')
 # Service side of the clock tower seen from the science garden.
 box(0,8.768,.412,3.693,2.879,.114,'5d7872')
 for k in range(22):
  box((k-10.5)*.164,8.772,.302,.075,2.796,.116,'829a87')
 for s in [-1,1]:
  box(1.869*s,8.742,.311,.108,3.105,.166,'416965')
  box(0,8.772+1.41*s,.269,3.762,.095,.226,'53726c')
 corner(0,8.73,.181,1.693,1.181,.095,'ced6bd',.024)
 frame(0,8.73,.112,1.69,1.166,.047,.061,'465a53')
 for j in range(4):
  box((j-1.5)*.277,8.735,.096,.069,.508,.048,'977e52',roll=.266)
place('campusClock',56,0,-84)
with model('concreteFin'):
 box(0,3.631,.482,.19,7.211,.827,'e3decd')
 box(0,.539,.479,.244,1.079,.875,'a9b4a7')
 box(0,3.546,.611,.245,.321,.874,'b0b4a4')
 for j in range(4):box(0,7.168+.179*j,.617,.221,.099,.826,'718f89')
 solid(0,.521,.181,.885,0,7.62)
for j in range(11):
 x=16+8*j
 if x!=56:place('concreteFin',x,0,-84)
with model('portico'):
 for y in [3.479,7.089]:
  for s in [-1,1]:
   box(s*22.676,y,.629,35.176,.157,1.331,'d1d5c5')
   box(s*22.676,y+.028,1.278,35.191,.147,.082,'60857b')
 for j in range(19):
  x=(j-9)*4
  if abs(x)<=5:continue
  for k in range(3):box(x,6.966-k*.161,1.238,3.915,.047,.224,'638679',tilt=.157)
place('portico',56,0,-84)
with model('parkingBay'):
 for s in [-1,1]:
  box(s*2.431,1.189,-1.073,.089,2.378,.11,'62817c',True)
  box(s*2.431,2.329,0,.097,.112,2.981,staff,tilt=-.082)
  post((s*2.431,1.807,-1.055),(s*2.431,2.346,.584),.039,staff)
 box(0,2.447,0,4.914,.053,2.921,'80a4a4',tilt=-.082)
 for k in range(13):box(-2.427+.404*k,2.494,0,.044,.082,2.973,'6d8e91',tilt=-.082)
 for s in [-1,1]:box(0,2.447+s*.117,s*1.438,4.946,.144,.069,'436768')
 for j in range(7):
  x=-2.063+.7*j
  solid(x,-.489,.169,.543,0,.321)
  for s in [-1,1]:
   post((x+.071*s,.031,-.783),(x+.071*s,.318,-.588),.013,'7a8d88')
   post((x+.071*s,.32,-.588),(x+.071*s,.028,-.197),.013,'7a8d88')
  if j!=3:attach(['cycleSky','cycleInk','cycle'][j%3],x,.017,-.045,pi/2+U(-.086,.077))
with model('campusPaving'):
 # Walking surfaces just proud of the grass and drainage course.
 for x,z,w,d,c in [
 (56,-54.128,8.089,34.378,'cdbdaa'),(37,-53.744,29.821,4.724,'c2b49f'),(23,-61,24.028,32.281,'aaa596'),
 (56,-77.508,86.826,12.813,'c7b496'),(76.27,-61,29.712,4.901,'b5aa97'),
 (9.945,-99.88,4.317,107.137,'a99d88'),(50,-109.626,80.482,4.834,'b8b1a3'),
 (105.834,-91.413,4.977,19.677,'b4ad9f'),(109,-122,4.917,56.313,'b2ab93'),
 (86.09,-111.796,6.116,27.714,'b6a893'),(85.26,-122,12.234,7.25,'b6a893'),
 (109,-128.21,39.74,4.787,'b6a893'),(106,-172.755,4.531,55.012,'b8b1a3'),
 (51.734,-168.41,90.071,4.701,'b8b1a3'),(49.364,-139.726,3.551,54.293,'b8b1a3')]:
  flat(x,.009+U(0,.005),z,w,d,c)
 for j in range(34):
  for s in [-1,1]:
   z=-37.655-j
   flat(56+s*3.698,.02,z,.416,.938,'8a8378')
   flat(56+s*3.215,.02,z,.077,.941,'c3a85d')
 for k in range(8):
  for s in [-1,1]:
   X=56+s*4.126;Z=-38.347-4.171*k
   box(X,.075,Z,.141,.156,4.14,'a19786')
   for q in range(4):box(X,.146,Z-1.563+1.041*q,.147,.018,.029,'736a5c')
 for X in [18,34,43,69,79,84.246]:
  attach('tree1' if X%2 else 'tree3',X,.014,-75.683,U(0,pi))
  cyl(X,.014,-75.683,1.241,.062,'987753',n=28)
  for i in range(16):
   a=i*pi/8
   box(X+sin(a)*1.274,.124,-75.683+cos(a)*1.274,.485,.225,.195,'b0987d',a=a)
  solid(X,-75.683,2.143,2.137,.038,.236)
  attach('bench',X+.387,.012,-73.759)
  attach('hedge2',X-1.973,.008,-75.042,pi/2)
  attach('meadow2',X+.48,.061,-75.037)
 for X in [26,36,67,87]:
  attach('streetPlanter',X,.031,-82.014)
  attach('streetPlanter',X+2.137,.031,-82.014)
 for X in [39.287,72.981]:
  for z in [-102.091,-105.877]:
   attach('tree1',X,.011,z,.476)
   attach('bench',X+1.893,.012,z,pi/2)
  for j in range(14):attach('hedge1',X-17.386+1.928*j,.007,-100.096)
 for X in [61,66,71,76]:attach('cycleInk',X,0,-104,pi/2+.051)
place('campusPaving',0,0,0)
for j in range(4):
 for z in [-47.341,-65.413]:
  place('parkingBay',15.831+j*4.968,0,z)
for j in range(5):
 for k in range(3):place('hedge3',11.426+j*5.601+k*1.835,0,-41.447)
 place('tree3',11.827+j*5.682,0,-42.248,U(-2,2))
for s in [-1,1]:
 for j in range(5):
  Z=-41.714-j*6.655;X=56+s*6.184
  place('tree2' if j in (1,3) else 'tree1',X,.013,Z,U(-pi,pi))
  place('meadow'+str(j%3),X-s*.988,.012,Z)
  if j not in [1 if s<0 else 3]:
   for k in range(3):
    place('hedge'+str([1,1,2,3,1][j]),X-s*1.336,0,Z+1.829*(k-1),pi/2 if s<0 else -pi/2)
  if j%2==0:place('lamp',X-s*.698,0,Z-1.973)
 for j in range(3):
  place('tree0',56+s*(11.543+2.431*j),0,-42.381,U(-pi,pi))
  place('hedge2',56+s*(10.543+1.89*j),0,-40.669)
with model('cloister'):
 # A covered route to the sports hall. Off-centre at the last bay to meet its doors.
 for j in range(8):
  z=-(1.6+3.506*j)
  for s in [-1,1]:
   box(1.867*s,1.596,z,.134,3.192,.173,'56756f',True)
   box(1.867*s,.253,z,.242,.511,.269,'beb7a9')
   post((1.867*s,2.606,z),(1.024*s,3.163,z),.033,'638572')
  box(0,3.148,z,4.233,.113,.151,'537976')
  if j%2:attach('schoolLight',0,3.052,z)
 for j in range(14):
  box(0,3.249,-.991-1.971*j,4.49,.058,1.941,'aac3be',tilt=0,roll=.031)
  box(0,3.303,-.021-j*1.971,4.51,.05,.043,'6d9690',roll=.031)
 for s in [-1,1]:
  box(s*2.279,3.286+.057*s,-13.771,.067,.185,27.64,staff)
  flat(1.816*s,.026,-13.768,.082,27.396,'746752')
 box(-3.593,3.252,-24.698,2.745,.071,5.717,'668e85')
 box(-4.767,1.581,-22.001,.162,3.162,.147,staff,True)
place('cloister',86.048,0,-98)
with model('schoolNotice'):
 for s in [-1,1]:
  box(s*1.338,1.244,0,.132,2.488,.148,staff,True)
  box(s*1.338,2.422,0,.108,.112,1.042,'476e67')
  box(0,2.501,s*.253,3.211,.088,.581,'527367',tilt=s*.219)
 attach('bulletin',0,.084,.059)
 box(0,1.356,.009,2.812,1.658,.128,wood)
 solid(0,0,2.812,.171,.519,1.695)
 board('お 知 ら せ',0,2.207,.125,1.964,.299,staff)
place('schoolNotice',65.581,0,-43.574,-.376)
place('schoolNotice',47.187,0,-72.602,.115)
place('pot1',46.021,0,-71.927)
place('vending',38.102,.011,-44.014)
place('vending',39.392,.011,-44.014)
place('mail',49.686,0,-80.712)
# Courtyard garden and flag. The 3D pleats bow away from the pole.
with model('colors'):
 cyl(0,0,0,.393,.192,'b0a797',n=22)
 cyl(0,.172,0,.132,.641,'718782',n=18)
 cyl(0,.812,0,.073,8.57,'8a9a9c',.048)
 ball(0,9.45,0,.104,.107,.104,'c79552')
 solid(0,0,.371,.367,0,9.321)
 post((.05,1.106,0),(.087,9.271,.072),.009,'857459',n=5)
 vs=[];fs=[]
 for j in range(31):
  for k in range(19):
   u=j/30;v=k/18
   vs.append((.058+2.209*u,9.245-1.489*v-.344*u+.127*u*sin(9.27*u+2.2*v),u*(.339*sin(13.86*u+v*2.094)+.297)))
   if k*j:
    i=19*j+k
    x=(u-.5167)*1.48;y=v-.526
    P.geo([vs[i-20],vs[i-1],vs[i],vs[i-19]],[(0,1,2,3)],coat('b8353c' if x*x+y*y<.077 else 'fff5e2',flyingCloth))
place('colors',75,0,-68.423)
for x,z in [(66,-48),(76,-47),(85,-43.7),(88,-56.2),(86,-70),(70,-66),(37,-66),(40,-59),(44,-63)]:
 place('tree'+str(pick([0,1,3])),x,0,z,U(-2,2))
 place('meadow1',x-.628,.02,z+.626)
for x,z,a in [(67,-55,0),(75,-55,0),(84,-54,.15),(40,-58,.4),(47,-64,pi/2),(76,-66,pi),(85,-65,pi)]:
 place('bench',x,.01,z,a);place('hedge1',x-sin(a)*.908,.015,z-cos(a)*.908,a)
place('watering',67.861,.012,-55.468)
read('schoolSports')
