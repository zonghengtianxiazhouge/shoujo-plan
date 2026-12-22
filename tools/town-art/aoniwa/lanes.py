"""Back lanes, service details, pocket gardens, way through to the second row."""
laneState=random.getstate();random.seed(514835)
with model('bunting'):
 # Festival lamps are paper globes on a catenary, with little brass top caps.
 def sag(k):
  t=k/32
  return ((t-.5)*4.97,-.431*sin(t*pi),0)
 for k in range(32):
  post(sag(k),sag(k+1),.009,'3a4545',n=4)
  if k%5==2:
   X,Y,Z=sag(k)
   c='b83c28' if k%2 else 'ebd8a1'
   box(X,Y-.078,0,.017,.176,.019,iron)
   ball(X,Y-.334,0,.139,.197,.134,coat(c,enamel),13,8)
   for j in range(8):
    t=j*.23-.813
    cyl(X,Y-.334+.187*t,0,.139*sqrt(1-t*t),.008,'973c25' if k%2 else 'ceb379',n=13)
   for h in [.523,.162]:cyl(X,Y-h,0,.084,.047,'38332c')
   glow(X,Y-.494,.04,1.661,.241)
with model('laneMat'):
 for j in range(22):
  for k in [-1,0,1]:
   x=k*1.489;z=(j-10.5)*.718
   flat(x,.013,z,1.484,.71,pick(['a99d88','b8b1a3','b6af9d','b2ab93']))
 for s in [-1,1]:
  flat(1.596*s,.015,0,.132,15.634,'746e60')
  for j in range(14):flat(1.596*s,.021,(j-6.5)*1.098,.103,1.078,'a79880')
 for k in [-4.471,3.523]:attach('grate',.871,.016,k)
with model('stallBins'):
 for s in [-1,1]:
  x=.298*s
  corner(x,.386,0,.548,.698,.513,'728678',.044,True)
  corner(x,.719,0,.558,.074,.549,'476256',.037)
  corner(x,.757,.039,.487,.062,.41,'5f8674',.037)
  box(x,.547,.264,.359,.146,.023,'beb8a3')
  word('びん' if s<0 else 'かん',x,.543,.281,.216,.069,staff)
  for t in [-1,1]:post((x+t*.217,.091,-.248),(x+t*.217,.091,-.168),.066,'343e43',n=8)
with model('summerSign'):
 box(.367,1.132,0,.079,2.247,.079,wood,True)
 post((.407,2.201,0),(-.309,2.201,0),.03,walnut)
 box(0,1.889,0,.457,.561,.024,coat('f9efdb',fabric))
 word('氷',0,1.943,.028,.324,.329,'ad382b')
 for j in range(4):box(0,1.621+j*.028,.028,.449,.014,.012,'3c7f9a')
 cyl(.369,0,0,.196,.177,'978270')
with model('rearPassage'):
 flat(-12, .006,58.683,43.775,4.686,'b6af9d')
 flat(-76,.007,58.684,67.22,4.687,'b4ad9f')
 flat(-73,.006,8.035,59.422,4.181,'a99d88')
 for j in range(12):
  flat(-30+3.383*j,.012,58.656,.037,4.489,'8a7763')
  flat(-30+3.383*j,.013,56.67,3.317,.139,'988974')
 for k in range(5):
  flat(-28.742+7.331*k,.016,58.618,1.479,.027,'a2a497')
place('rearPassage',0,0,0)
for x in [-17.147,-3.008]:
 place('laneMat',x,0,49.317)
 for j,z in enumerate([45.762,49.481,53.001]):
  place('bunting',x if x<-12 else -3.173,3.029,z,pi)
  for s in [-1,1]:
   place('pot'+str((j+1)%4),x+s*(1.413 if x<-12 else 1.279),.021,z+.225)
   if j%2==1:place('meadow1',x+s*1.624,.022,z+.948,pi/2)
 place('tree1',x+1.577,0,55.723,.713)
 place('climber',x-1.699,.028,46.653,pi/2)
 place('crate',x+1.645,.029,50.946,pi/2)
 place('crate',x+1.584,.309,50.939,pi/2)
place('cycle',-18.856,.018,51.211,pi/2-.073)
place('streetPlanter',-17.18,.01,42.867,pi)
place('summerSign',-4.106,.016,44.122,pi)
for x,z,a in [(-31.663,44.183,.184),(-60.166,24.513,-.73),(-58.576,44.017,1.671),(-70.919,25.112,.341),(9.245,44.087,.081),(-92.411,24.471,-1.72)]:
 place('tree'+str(pick([0,1,3])),x,0,z,a)
 # The bookshop already has a pot against its case.
 if x==-58.576:place('pot1',x+.731,0,z-.246)
 else:place('pot1',x+1.109,0,z+.166)
 place('meadow2',x-.728,.024,z+.426)
 place('meadow0',x+.436,.022,z-.235)
for x,z,a in [(-31.646,43.027,pi),(-60.444,25.693,0),(-32.776,49.973,-pi/2),(-69.711,25.985,0),(8.968,42.143,pi)]:
 place('bench',x,.029,z,a)
 place('lamp',x+1.666*cos(a),.019,z-1.666*sin(a))
for x,z,a in [(-61.816,14.018,-.041),(-44.716,18.201,1.527),(-89.747,7.169,pi),(-26.794,55.329,-1.704),(-9.012,55.441,.022),(2.579,54.141,.729),(-51.376,55.203,.571),(101.115,158.019,1.63)]:
 place('stallBins',x,.01,z,a)
 place('crate',x+.937,.027,z-.084,a)
for k in range(6):
 x=-32.341+k*6.813
 place('tree0',x,0,61.438,U(-pi,pi))
 place('hedge1',x,0,60.716)
for k in range(7):
 x=-54.125-5.668*k
 place('tree'+str(pick([0,1,3])),x,.021,60.048,U(-pi,pi))
 place('hedge3',x-.921,0,60.947)
# The west end of the shopping street links to the supermarket's small car court.
with model('marketParking'):
 flat(0,.008,0,16.877,17.011,'727174')
 for j in range(6):
  x=(j-2.5)*2.82
  flat(x,.024,-4.121,.088,5.326,white)
  if j<5:
   flat(x+1.407,.024,-1.454,2.768,.083,ivory)
   for s in [-1,1]:box(x+1.417+.587*s,.069,-5.74,.677,.106,.173,'9b9990')
 for i in range(7):flat(4.144,.024,1.391+.667*i,4.898,.277,'e8d9bc')
 post((-6.384,.014,5.624),(-6.384,3.331,5.624),.077,'686864')
 solid(-6.384,5.624,.217,.223,0,3.331)
 board('Ｐ　店 舗 専 用',-6.384,3.111,5.624,2.811,.736,'3d696d')
place('marketParking',-100.467,0,17.614)
for j in [0,2,3]:parked([1,0,2,3][j],-106.109+2.82*j,13.433,.023)
place('shoppingCart',-93.474,.012,17.615)
place('shoppingCart',-93.486,.014,18.374)
for j in range(8):
 x=-107.08+1.972*j
 place('hedge1',x,0,8.212)
 if j%3==1:place('tree1',x,0,7.111,j*.67)
# Exterior details on previously open garden edges, well off the pavement.
for k,(name,x,z,w,d) in enumerate(plan['blocks']):
 if name not in ('room','chinatsu-home','rina-home','shiori-home'):continue
 place('grate',x+2.246,0,z+d*.5+5.588)
 for s in [-1,1]:
  place('pot3',x+(4.038 if s>0 else 2.682)*s,0,z+d*.5+1.327)
  place('meadow1',x+3.083*s,0,z+d*.5+2.191)
 place('climber',x+w*.5+.21,.015,z-d*.318,pi/2)
for x,z in [(-148,-94),(-103,-47.151),(-84,-50),(-28,-93),(-15.78,-92.86),(-129,62),(-67,109)]:
 place('tree3',x,0,z,U(-1.5,1.5))
 place('meadow1',x+.519,0,z)
random.setstate(laneState)
