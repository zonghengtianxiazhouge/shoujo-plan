"""The little station square, morning fruit stalls, bakery, bike sheds and taxis.
The tiled concourse on the south side is kept clear, on an axis with the gates.
"""
squareRandom=random.getstate();random.seed(13206)
# Concrete joints, trunk grilles, posts, drains, taxi queue and stall pitches.
with model('forecourt'):
 flat(-9.067,.006,17.715,47.056,22.391,'c7b496')
 flat(32.247,.006,16.231,36.592,25.395,'b3ada2')
 for x in [-16.538,6.547,17.09]:
  for j in range(18):
   z=10.828+j*1.032
   flat(x,.009,z,.271,1.011,'9a937d')
   flat(x-.21,.01,z,.084,1.028,'8c816c')
 for j in range(8):
  x=-23.291+j*4.773
  flat(x,.01,21.669,.026,11.973,'998573')
  flat(x,.01,19.677,4.748,.031,'9a8571')
  flat(x,.01,24.761,4.748,.031,'9a8571')
  if abs(x+5)>4:
   cyl(x,.013,28.169,.069,.711,'4b6562')
   cyl(x,.589,28.169,.087,.086,'cda45e')
   ball(x,.723,28.169,.071,.032,.071,'4b6562')
   solid(x,28.169,.152,.152,.017,.751)
 for s in [-1,1]:
  for j in range(13):
   X=-5+.816*s;Z=15.833+j*.963
   flat(X,.018,Z,.391,.957,'d3a753')
   for q in [-1,0,1]:flat(X+.108*q,.025,Z,.027,.953,'dfb654')
  flat(-5+s*1.551,.012,21.75,.116,12.475,'8c816d')
 for j in range(2):flat(-5,.024,27.914+.08*j,3.109,.05,'8f806b')
 # Kept off the forecourt: painted taxi queue and end-on parking bays.
 flat(33.67,.011,17.38,25.421,18.174,'737775')
 flat(42.514,.012,27.176,5.026,7.421,'737775')
 for k in range(9):
  x=22.907+2.792*k
  flat(x,.023,11.367,.103,5.206,ivory)
  if k<8:
   for s in [-1,1]:corner(x+1.371+s*.577,.061,9.652,.623,.123,.183,'b3b6a6')
   flat(x+1.375,.024,13.964,2.744,.098,'e1e0cc')
 for z in [19.167,21.666]:flat(29.997,.023,z,14.998,.088,'e3dece')
 for j in range(4):flat(22.538+4.985*j,.024,20.421,.09,2.447,'e1e1cf')
 for j in range(3):marking('TAXI',24.965+4.987*j,.028,21.207,1.201,.412,white)
 flat(42.512,.022,27.121,.069,3.884,ivory)
 marking('出',41.368,.028,26.057,.751,.831,white)
 marking('入',43.775,.028,26.057,.751,.831,white,pi)
 for k in range(12):flat(26.731+.654*k,.022,17.027,.314,2.93,'e7e6da')
 # Outside the shops: a stamped brick apron and rain channels.
 for x,w in [(-67.847,46.934),(-53.103,13.55),(-12.652,36.217)]:
  z=25.704 if x<-60 else 41.992
  flat(x,.006,z,w,6.364,'cdbdaa')
  for j in range(round(w/.616)):
   flat(x-w*.5+.314+j*.616,.007,z+.221,.606,1.301,pick(['bd9a80','be9c81','b78e78','cbab83']))
  for q in [-1,1]:flat(x,.008,z+.221+.73*q,w,.063,'916f58')
place('forecourt',0,0,0)
with model('island'):
 cyl(0,.017,0,2.031,.146,'9c8a77',n=38)
 cyl(0,.153,0,1.806,.053,'615640',n=38)
 for i in range(22):
  a=i*pi/11;X=1.922*sin(a);Z=1.922*cos(a)
  box(X,.214,Z,.536,.192,.287,pick(['bcab8d','b6a186','c2b599']),a=a)
  if i%11<8:
   for j in range(3):
    R=1.896+.145*j
    box(sin(a)*R,.446,cos(a)*R,.523+.041*j,.062,.139,wood,a=a)
   box(X,.337,Z,.198,.172,.31,staff,a=a)
   solid(sin(a)*2.036,cos(a)*2.036,.62,.615,.146,.356)
  if i%2==1:attach('meadow2',X*.693,.205,Z*.696,a)
 for i in range(13):
  a=i*2.39
  clump(cos(a)*1.108,.535,sin(a)*1.108,.479,.401,.432,shrubTones[3],8,4,.671)
  attach('hydrangea'+str(1+i%3),cos(a)*1.247,.894,sin(a)*1.247,a)
 for i in range(6):
  a=i*pi/3
  solid(sin(a)*1.36,cos(a)*1.36,1.312,1.341,.017,.913)
 solid(0,0,2.369,2.317,0,.947)
 attach('tree3',0,.194,0)
with model('taxiLamp'):
 corner(0,.071,0,.391,.143,.147,'f0d391',.038)
 word('タクシー',0,.074,.087,.311,.068,staff)
with model('taxiPost'):
 cyl(0,.018,0,.067,2.889,staff)
 box(0,2.467,0,1.156,.654,.098,'2f636b')
 frame(0,2.467,.057,1.081,.604,.022,.016,'fff4cb')
 word('TAXI',0,2.551,.071,.785,.176,ivory)
 word('タクシーのりば',0,2.319,.072,.823,.104,ivory)
 solid(0,0,.184,.189,.028,2.957)
with model('townGuide'):
 corner(0,1.553,0,2.218,1.284,.147,'5d5947',.035,True)
 box(0,1.552,.082,2.142,1.213,.023,'eee3b9')
 box(0,2.103,.105,2.169,.201,.019,'295e58')
 word('青 庭 町　周 辺 案 内',0,2.109,.128,1.663,.124,ivory)
 for s in [-1,1]:box(.9*s,1.105,0,.086,2.223,.164,wood,True)
 for k in range(6):
  x=-.831+.348*k
  box(x,1.485,.103,.057,.987,.021,'b0b399')
 for j in range(5):
  y=1.074+j*.202
  box(0,y,.12,2.019,.045,.017,'acb699')
 for j in range(12):box(j*.164-.947,1.475,.147,.11,.032,.016,'59614e')
 box(.617,1.214,.153,.882,.051,.017,'60a2bd')
 for x,y in [(-.071,1.519),(.406,1.743),(-.636,1.224),(.741,1.054)]:
  post((x,y,.137),(x,y,.183),.046,'bf5b31')
 box(0,2.244,0,2.436,.093,.543,'4e6962',tilt=.07)
place('island',-14.557,0,22.63)
place('island',3.694,0,20.372,pi*.38)
place('townGuide',-.587,0,22.089,-.746)
place('streetPlanter',-.189,.012,21.419,-.746)
place('vending',-16.327,.018,16.013)
place('recycle',-17.65,.019,16.006)
place('lamp',-16.713,0,23.411)
place('lamp',6.127,0,19.716)
place('cycle',1.918,.014,22.267,.284)
place('bench',11.973,.009,19.996,-1.539)
place('bench',11.973,.009,22.391,-1.539)
for j in range(3):
 place('tree1',13.82,0,18.089+j*3.871,U(-pi,pi))
 place('hedge1',12.814,0,18.346+1.863*j,pi/2)
place('taxiPost',21.214,.017,21.344)
for j in range(2):
 parked(3,25.04+5*j,20.359,-pi/2)
 place('taxiLamp',25.01+5*j,1.798,20.356,-pi/2)
for j in [0,1,3,5,6]:
 parked([1,0,3,5,2,4,6][j],24.286+2.792*j,11.51,.007*(1-j))
place('lamp',45.937,.021,16.643)
place('vending',17.62,.028,13.975)
place('recycle',18.826,.021,13.99)
for x in [9,18]:
 place('parkingBay',x,.014,11.441)
 place('planterWall',x,.012,9.422)
for k in range(6):
 x=17.173+5.306*k
 place('tree0' if k%2 else 'tree1',x,0,6.124,U(-pi,pi))
 for j in range(2):place('hedge3',x+(j-.5)*1.857,.008,7.248)
for j in range(3):
 place('tree1',48.136,0,10.517+j*5.477,U(-pi,pi))
 place('bench',47.541,.016,12.929+j*5.514,-pi/2)
for j in range(9):place('hedge1',19.837+j*1.951,.017,25.742)
for j in range(3):place('tree3',21.299+j*6.238,.004,24.024,U(-pi,pi))
# The two small businesses beneath the station trees are walk-up counters.
with model('fruitRoof'):
 for s in [-1,1]:
  for t in [-1,1]:box(2.657*s,1.437,1.069*t,.089,2.856,.095,'784326',True)
  box(0,2.907,s*1.324,5.781,.087,.12,wood)
  box(0,3.119,1.012*s,5.724,.074,2.119,'9b4736',tilt=.264*s)
  for j in range(19):
   c='e4c998' if j%2==0 else 'ad4730'
   box((j-9)*.312,3.207,1.021*s,.313,.061,2.25,coat(c,fabric),tilt=.281*s)
   box((j-9)*.312,2.76,2.085*s,.305,.294,.077,coat(c,fabric))
  box(s*2.645,2.673,0,.08,.127,4.166,wood)
 box(0,3.486,0,6.096,.097,.127,wood)
 board('朝 市　青 果',0,2.772,2.147,2.569,.507,'40654b')
 for j in [-1,1]:attach('lantern',j*1.973,2.521,1.604)
 attach('produce0',-1.272,.015,.913)
 attach('produce1',1.263,.015,.902)
 attach('produce2',-1.283,.014,-.844,pi)
 attach('produce3',1.261,.015,-.837,pi)
 for s in [-1,1]:
  for k in range(3):attach('crate',2.875*s,.018,.039+k*.311,.012*s)
place('fruitRoof',-21.928,.01,20.991)
place('banner',-25.083,.01,22.851,.181)
place('boardFlags',-21.817,2.614,22.576)
place('cycle',-20.228,.018,23.919,-.167)
with model('breadKiosk'):
 # Four-metre baked-goods kiosk, ochre standing seams and scalloped awning.
 box(0,.456,0,5.384,.912,3.535,'754636',True)
 for x in [-2.592,2.592]:
  box(x,1.633,0,.187,3.234,3.42,'b98251',True)
  for j in range(12):box(x,2.086,-1.477+j*.266,.201,1.866,.035,'885b3f')
 box(0,1.537,-1.663,5.307,3.089,.186,'875a3a')
 for j in range(21):box((j-10)*.253,.478,1.786,.224,.828,.047,'926249' if j%2 else '8b5738')
 corner(0,.937,1.737,5.735,.109,.517,'a36c40',.027)
 for j in range(3):
  h=1.226+.421*j
  corner(0,h,-1.294,4.877,.056,.596,cedar)
  for k in range(10):
   x=(k-4.5)*.456
   ball(x,h+.139,-1.178,.191,.126,.162,pick(['b6753a','d19855','c27947']))
   for s in [-1,1]:box(x+.071*s,h+.249,-1.157,.022,.017,.132,'ffe3a8',a=.323)
 box(0,2.986,0,5.786,.122,3.863,'83442d')
 for s in [-1,1]:
  box(0,3.337,s*.978,5.896,.128,2.183,'904128',tilt=.314*s)
  for j in range(16):box((j-7.5)*.384,3.423,.979*s,.077,.065,2.174,'c17747',tilt=.314*s)
  attach('gardenLight',s*2.581,2.149,1.793)
  attach('pot2',s*2.41,.03,2.326)
 valance(0,2.612,1.714,5.487,'a75534')
 board('駅 前 パ ン 店',0,3.169,2.172,3.772,.633,'694735')
 attach('signOpen',-1.706,1.786,1.774)
 attach('till',1.343,.994,1.608)
 attach('sponge',.927,.992,1.873)
 attach('patisserie',-1.114,.979,1.606)
 for x in [-1.517,1.517]:beadLamp(x,2.979,.931,walnut)
 board('焼きたて  07:00',.109,.523,1.828,2.254,.393,staff)
place('breadKiosk',-27.913,.012,14.168)
place('chalkboard',-31.214,.018,16.723,.27)
place('tree3',-29.811,.012,20.656,.741)
place('bench',-29.078,.012,21.799)
place('hedge1',-29.184,.012,21.246)
place('parkingBay',-23.443,.014,9.687)
place('parkingBay',-18.163,.014,9.69)
place('lamp',-26.431,.017,18.74)
place('cycle',-28.311,.012,24.119,-.18)
for x in [-29.51,-21.16,-17.931]:
 place('tree1',x,0,7.861,U(-1,1))
 place('meadow2',x+.763,.02,7.731)
random.setstate(squareRandom)
