# Track centre z=0. 1067 mm gauge. A two-car local train and moving interlocked arms.
crossings=[-116,-39,56,127,223];plan['tracks']=crossings
with model('rail'):
 box(0,-.026,0,12,.112,3.424,'897e78')
 for k in range(36):
  for s in [-1,1]:
   x=.327*k-5.91
   z=s*(1.464+.168*cos(5.817*k))
   post((x,.018,z),(x+.116,.061,z+.034),.078,'727476' if k%2==1 else 'a69c90',.031,5)
 for s in [-1,1]:
  box(0,.104,.5335*s,12,.126,.067,'727483')
  box(0,.169,.5335*s,12,.009,.068,'cdcbbe')
  box(0,5.18,.381*s,12,.029,.024,iron)
  box(0,.047,s*.533,12,.038,.117,'514d47')
  box(0,.061,s*1.812,12,.169,.153,'89877e')
  for k in range(19):box(-5.684+.631*k,.096,s*.533,.114,.069,.25,'3f4850')
  for j in range(6):
   x=j*2-5
   box(x,5.434,.381*s,.015,.515,.018,'454c44')
   box(x,5.692,.381*s,2,.014,.016,'454c44')
 for k in range(19):box(-5.684+k*.631,.045,0,.207,.099,2.286,'665750')
with model('pylon'):
 box(0,3.93,-2.359,.176,7.86,.18,iron,True)
 box(0,6.291,-1.017,.133,.133,3.108,iron)
 post((0,5.237,-2.359),(0,6.292,-.401),.061,iron)
 for s in [-.38,.38]:
  cyl(0,5.18,s,.048,1.11,iron)
  for j in range(5):cyl(0,5.771+.074*j,s,.103,.042,'d2d5ca')
 for j in range(17):box(0,1.093+j*.293,-2.369,.468,.033,.072,'7c8486')
 box(0,.386,-2.351,.397,.773,.427,'787e7b')
 box(0,3.673,-2.262,.362,.62,.053,'eee2bd')
 word('Ａ ３',0,3.674,-2.225,.287,.223,iron)
for i in range(-28,36):
 place('rail',12*i,0,0)
 if i%2==0 and -201<12*i<274 and min(abs(12*i-x) for x in crossings)>6.1:place('pylon',12*i,0,0)
for x in range(-182,274,2):
 if min(abs(x-X) for X in crossings)>6:
  for s in [-1,1]:
   if s==1 and -26<x<16:continue
   place('fence',x,0,3.18*s)
with model('signal'):
 box(0,.49,0,.381,.984,.44,'d39b27',True)
 cyl(0,0,0,.067,3.69,iron)
 for j in range(7):cyl(0,.981+j*.33,0,.071,.151,'ffbf2f')
 for s in [-1,1]:
  box(0,3.051,.117+.021*s,.161,1.438,.083,'f9bd29',roll=.797*s)
  for j in [-1,0,1]:
   box(-s*.287*j,3.051+.279*j,.209+.013*s,.131,.201,.047,'3d3935',roll=.797*s)
  post((s*.196,2.39,0),(s*.196,2.39,.23),.161,iron,n=14)
  post((s*.196,2.39,.224),(s*.196,2.39,.255),.129,'881e23',n=14)
 board('踏 切',0,1.673,.087,.526,.21,'f4cb5e',iron)
 box(0,2.219,.131,.746,.083,.142,'423f35')
 box(0,2.601,.163,.796,.051,.339,'323a40',tilt=.061)
 corner(0,.912,.148,.486,.386,.253,'4b5859')
 box(0,.504,.235,.284,.346,.032,'e4a331')
 post((0,.771,0),(0,.775,.328),.123,'434d49')
 for t in [.17,.614]:box(0,t,.228,.388,.108,.034,'413d30')
with model('blinker'):
 post((0,0,0),(0,0,.036),.114,'ff321a',n=16)
with model('barrier'):
 for j in range(21):box(.142+.25*j,0,0,.25,.082,.091,'f6ba29' if j%2==0 else iron)
 for j in range(4):
  box(.531+j*1.232,-.164,0,.037,.333,.022,iron)
  box(.607+j*1.232,-.24,.017,.163,.168,.018,'d04229')
with model('railwalk'):
 box(0,.056,0,10.133,.195,4.818,'99968e')
 for s in [-1,1]:
  box(0,.167,1.384*s,10.17,.021,.044,white)
  box(0,.124,2.261*s,10.24,.091,.318,'b9ab96')
  box(0,.166,1.371*s,10.24,.021,1.489,'8e8980')
  box(0,.169,.57*s,10.24,.013,.153,'554437')
  box(0,.177,.533*s,10.24,.019,.058,'b1b7b5')
  for j in range(9):box(-4.558+j*1.135,.181,1.441*s,.021,.006,1.642,'6c685b')
  for q in [-1,1]:
   for j in range(4):box(3.474*s,.183,(.269+.549*j)*q,.089,.009,.396,'e8be56')
 box(0,.166,0,10.23,.013,.88,'858079')
for x in crossings:
 place('railwalk',x,0,0)
 for s in [-1,1]:
  for q in [-1,1]:place('signal',x+5.306*q,0,3.756*s,0 if s==1 else pi)
read('rollingStock')
read('commuters')
read('motor')
# All routes are closed loops on the road network. Metres east/south, left-hand lanes.
# Export a chord-and-bend survey for the game, not per-frame baked motion.
plan['loops']=[]
def patrol(i,L,T,R,B,clockwise,edge,offset):
 bias=1.462;rounding=5.17;radius=rounding+clockwise*bias
 # Quarter bends share a centre across approaching and departing lanes.
 points=[]
 for x,z,a in [(R-rounding,T+rounding,-pi/2),(R-rounding,B-rounding,0),(L+rounding,B-rounding,pi/2),(L+rounding,T+rounding,pi)]:
  for k in range(15):
   b=a+k*pi/28
   points.append([x+radius*cos(b),z+radius*sin(b)])
 if clockwise<0:points.reverse()
 paths=[]
 for j,(x,z) in enumerate(points):
  u,v=points[(j+1)%len(points)]
  length=math.hypot(u-x,v-z)
  paths.append([x,z,length,atan2(u-x,v-z)])
 start=next(j for j,p in enumerate(paths) if j//15==edge and p[2]>2)
 X,Z,l,a=paths[start];s=l*offset
 plan['loops'].append([paths,sum(t[2] for t in paths[:start])+s])
 plan['traffic'].append(['car'+str(i%7),X+sin(a)*s,Z+cos(a)*s,a,clockwise])
for i,loop in enumerate([
 (-116,-119,-39,-26,1,1,.461),
 (-116,-76,-39,-26,-1,0,.34),
 (-39,-26,56,34,1,3,.721),
 (-39,-26,56,34,-1,1,.83),
 (56,-26,127,141,1,2,.321),
 (56,-26,127,34,-1,3,.347),
 (-116,34,-39,141,1,1,.628),
 (-116,-26,-39,141,-1,3,.217),
 (-39,34,56,141,-1,2,.219),
 (127,34,223,141,1,3,.364),
 (127,34,223,141,-1,1,.62),
 (127,-26,223,34,1,2,.353),
 ]):patrol(i,*loop)
