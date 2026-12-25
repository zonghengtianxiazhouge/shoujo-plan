"""Strip fields, a former irrigation run and the no-attendant produce stall
at the end of the lane. Each seedling has a short, flexible fan of real leaves.
"""
fieldsSeed=random.getstate();random.seed(45192)
shoot=29;standing=30
with model('seedRows'):
 mid=atRange()
 for j in range(11):
  for k in range(8):
   X=(j-5)*.362+U(-.025,.025);Z=(k-3.5)*.405+U(-.033,.039)
   vigor=U(.761,1.17)
   for floret in range(8):
    a=floret*2.4+U(-.6,.6);h=U(.223,.348)*vigor
    ex=Vector((cos(a),0,sin(a)));normal=Vector((sin(a),0,-cos(a)))
    p=Vector((X,.003,Z))+ex*.024
    q=Vector((X,.152,Z))+ex*U(.029,.071)
    r=Vector((X,h,Z))+ex*U(.031,.127)
    c=coat(pick(['7ca443','9aba55','c0d46b','86b04c','9eb842']),shoot)
    start=twigMark()
    fall=.41+.4*cos(k*1.913+j*2.416+floret*1.39)
    u0=p.lerp(q,.664)-ex*.012
    u2=q.lerp(r,.598)+ex*.017
    tip=r+ex*(.073+.056*fall)-Vector((0,.113*(fall-.172),0))
    P.geo([p-normal*.008,p+normal*.008,u0-normal*.009,u0+normal*.009,
           u2-normal*.005,u2+normal*.005,tip],[(0,1,3,2),(2,3,5,4),(4,5,6)],c,.293)
    if floret%2==0:retainTwigs(mid,start)
with model('paddy'):
 # The water is at the same level as the specular plane of the streets.
 box(0,.043,0,20.858,.088,14.594,'594e37')
 flat(0,.115,0,20.914,14.633,coat('587e77',standing))
 solid(0,0,20.916,14.676,-.1,.578)
 for s in [-1,1]:
  box(0,.074,7.391*s,21.478,.151,.414,coat('7c8a42',grass))
  box(10.532*s,.08,0,.381,.14,14.837,coat('7c8d46',grass))
  for j in range(6):
   X=(j-2.5)*3.469
   box(X,.097,7.179*s,3.442,.173,.086,'8a806a')
 for i in range(5):
  for j in range(4):attach('seedRows',(i-2)*3.982,.102,(j-1.5)*3.267)
with model('grassTassels'):
 mid=atRange()
 for j in range(62):
  x=U(-1.252,1.252);z=U(-.148,.151)
  for k in range(4):
   X=x+U(-.046,.046);Z=z+U(-.044,.044);h=U(.122,.349)
   base=Vector((X,-.016,Z))
   a=4.783*j+2.399*k
   e=Vector((sin(a),0,cos(a)));l=Vector((-cos(a),.303*sin(a),sin(a)))
   forward=.161+.397*(.5+.5*cos(6.8*k+3.415*j))
   curve=.613+.531*sin(3.46*k+1.57*j)
   w=.0061+.0033*cos(j*2.1+k*3.17)
   colorG=pick(['698537','779944','c1b550','9eb359'])
   start=twigMark();vs=[];faces=[]
   for i in range(5):
    t=i*.25
    center=base+t*h*(1.151-curve*.412*t**3)*Vector((0,1,0))+t*(.1+t)*h*forward*e
    side=l*w*(1-t**2)
    if i==4:
     vs.append(center)
     faces.append((6,7,8))
    else:
     vs.extend([center-side,center+side])
     if i>0:faces.append((i*2-2,i*2-1,i*2+1,i*2))
   P.geo(vs,faces,coat(colorG,shoot),.231)
   if k%2==0:retainTwigs(mid,start)
   if k==1 and j%7==2:
    # Meadow grass. Small open panicles at the upper tip.
    shaft=base+Vector((.033,h*1.286+.061,.009))
    post(base,shaft,.00162,coat('888c42',shoot),n=3)
    for k2 in range(6):
     dim=shaft-Vector((0,.014*k2,0))
     away=.019*(.33+k2*.151)
     post(dim,dim+Vector((away*cos(k2*2.4),.024,away*sin(k2*2.4))),.0019,coat('e1c171',shoot),.00038,4)
with model('fieldVetch'):
 for n in range(11):
  x=U(-.569,.578);y=U(.148,.408);z=U(-.131,.127)
  post((x-.052,0,z),(x,y,z),.004,'62853e',n=4)
  for j in range(5):
   t=j*pi*.4
   u=cos(t)*.027;v=sin(t)*.026
   P.geo([(x,y,z),(x+u-1.07*v,y+.011,z+v+1.027*u),(x+1.719*u,y+.036,z+1.719*v),(x+u+.728*v,y+.026,z+v-.919*u)],[(0,1,2,3)],pick(['ffea86','fec44a','ffdb6c']))
  for j in range(4):
   u=.098*cos(j*2.4);v=.062*sin(j*2.4)
   P.geo([(x-.022,y*.511,z),(x-.018+u-v*.4,y*.663,z+v+u*.341),(x+u*1.39,y*.812,z+v*1.39),(x-.02+u+v*.32,y*.645,z+v-u*.312)],[(0,1,2,3)],coat('80a753',foliage))
with model('canalDitch'):
 for s in [-1,1]:box(0,.082,.339*s,4.283,.158,.127,'9c9589')
 flat(0,.115,0,4.286,.554,coat('5f8c89',standing))
 for j in range(3):
  x=-1.912+j*1.806
  box(x,.142,.019,.112,.069,.763,'948d83')
with model('scarecrow'):
 post((-.031,0,.031),(.035,1.994,-.036),.039,'876744')
 post((-.957,1.418,.013),(.95,1.511,0),.029,'816249')
 # Cotton coat. Field hat, patterned sleeves and a loose tie.
 for q in [-1,1]:
  post((0,1.351,0),(q*.782,1.419+.051*q,0),.129,coat('374e70',fabric),.103,n=9)
  for j in range(2):
   X=q*(.69+.047*j);Y=1.413+.041*q
   post((X,Y,0),(X+.027*q,Y+.003,0),.116,ivory,n=7)
 cyl(0,.792,0,.283,.672,coat('455f88',fabric),.177)
 for j in range(7):cyl(0,.843+.081*j,0,.279-.013*j,.01,coat('a7a9ac',fabric))
 box(0,1.146,.224,.051,.67,.085,coat('a65136',fabric),tilt=-.166)
 ball(0,1.608,0,.151,.177,.156,'d5bd93',14,7)
 for q in [-1,1]:
  ball(q*.055,1.613,.148,.013,.016,.012,'674335',7,5)
  box(q*.081,1.568,.131,.041,.011,.01,'ad5b47')
 cyl(0,1.713,0,.367,.188,coat('d3ae6c',fabric),.049,21)
 for j in range(7):cyl(0,1.713+.027*j,0,.379-.047*j,.009,'947139',n=21)
 solid(0,0,.358,.362,0,1.916)
with model('honesty'):
 # Corrugated canopy and split serving table overlooking the footway.
 for s in [-1,1]:
  for k in [-1,1]:
   box(1.611*s,1.113,.577*k,.088,2.216,.096,wood)
   post((1.608*s,1.693,.577*k),(1.147*s,2.184,.577*k),.034,walnut,n=5)
  box(0,2.151,.577*s,3.636,.151,.167,wood)
  box(0,.681,.52*s,3.377,.151,.14,walnut)
 for j in range(46):
  X=(j-22.5)*.089
  box(X,2.348+(j%2)*.014,0,.092,.052,2.377,coat(pick(['397570','406a64','38706d','49726a']),metal),tilt=.152)
 for j in range(8):
  box(0,.815,-.538+j*.151,3.424,.047,.142,oak)
  box(0,.47+j*.174,-.594,3.22,.172,.041,'966745')
 for j in range(3):
  x=(j-1)*.982-.116
  box(x,.876,-.062,.886,.079,.826,'8d673a')
  for s in [-1,1]:
   box(x+.419*s,.963,-.06,.045,.166,.83,'ca925a')
   box(x,.967,-.06+.394*s,.83,.163,.043,'ce9154')
  for k in range(22):
   u=x+U(-.329,.328);v=U(-.359,.246);h=U(.921,1.063)
   if j<2:
    ball(u,h,v,.066,.053,.063,'cd4533' if not j else 'df8631',8,5)
    ball(u,h+.052,v,.028,.009,.034,'487545',6,3)
   else:
    ball(u,h,v,.042,.058,.096,'493861',7,5)
    ball(u,h,v+.079,.033,.028,.026,'688b49',6,3)
  board(['トマト','みかん','な す'][j],x,.969,.394,.346,.164,'f8e7c5','4d3433')
 solid(0,.063,3.342,1.392,0,2.331)
 board('野 菜 直 売',-.364,1.967,.638,2.357,.421,'844532')
 board('一袋 １００円',1.037,1.61,.604,1.116,.334,'f8e7c5','763b2a')
 corner(1.44,1.149,.437,.297,.534,.321,'37565c',.031)
 box(1.441,1.309,.602,.186,.025,.007,'212728')
 word('料金箱',1.444,1.178,.604,.227,.069,ivory)
 attach('littleDaisies',-1.477,.839,.241)
 glow(0,1.487,.591,2.95,.814)
with model('fieldMotor'):
 # Two wheel cultivator, foam grips, exhaust, cooled head and soil knives.
 for s in (-1,1):
  x=.38*s
  post((.304*s,.278,0),(.472*s,.278,0),.269,'383736',n=21)
  post((.469*s,.278,0),(.492*s,.278,0),.184,'d3cbb5',n=18)
  post((.481*s,.278,0),(.519*s,.278,0),.083,iron,n=14)
  for j in range(12):
   a=j*pi/6
   box(x,.282+.274*cos(a),.274*sin(a),.174,.029,.068,'403e3e',tilt=a)
  post((.146*s,.359,-.076),(.291*s,1.031,1.277),.026,'cdc8a4')
  post((.28*s,1.015,1.256),(.284*s,1.043,1.493),.032,'343440')
  box(.273*s,.581,.014,.483,.077,.697,'b14029',tilt=-.247)
 corner(0,.496,-.324,.444,.467,.737,'bc4634',.064)
 corner(0,.718,-.508,.343,.146,.244,'f5eee2',.049)
 cyl(0,.744,-.301,.058,.038,iron)
 post((0,.351,.149),(0,.426,1.116),.057,iron)
 post((-.273,1.022,1.263),(.272,1.022,1.263),.024,iron)
 post((-.458,.113,.799),(.456,.113,.799),.069,'634c41')
 for i in range(7):
  x=(i-3)*.131
  post((x,.11,.798),(x+.027,.11,.798),.113,'7c6455',n=8)
 for i in range(6):
  box(0,.317+.042*i,-.696,.314,.028,.023,'53382c')
 corner(0,.306,.936,1.08,.157,.449,'aa4331',.063)
 solid(0,.274,1.12,1.991,0,.956)
with model('heron'):
 # The legs and beak share the same turned neck direction.
 for q in (-1,1):
  post((q*.042,0,.072*q),(q*.044,.227,.061*q),.009,'46483d',n=5)
  post((q*.044,.226,.061*q),(q*.047,.426,-.017),.009,'494336',.013,n=5)
 ball(0,.451,-.021,.093,.107,.217,'ecead9',11,6)
 post((0,.462,.107),(0,.691,.072),.061,'f8efe3',.038,9)
 post((0,.691,.072),(.014,.772,.196),.039,'fff3dd',.026,9)
 ball(.014,.771,.199,.045,.05,.078,'f8efe1',8,5)
 post((.014,.766,.248),(.014,.738,.432),.024,'d19935',.002,n=6)
 for s in [-1,1]:ball(.015+.038*s,.782,.229,.005,.007,.008,iron)
with model('levee'):
 flat(0,.018,1.939,101.118,40.74,coat('b8a185',31))
 for j in range(40):
  x=(j-19.5)*2.384
  if abs(x)<3.7:continue
  for s in [-1,1]:
   z=s*U(1.543,2.088)
   if j%5!=1:attach('grassTassels',x,.031,z-.287)
   if j%3==1:attach('fieldVetch',x,.003,z+.428*s)
 for k in range(10):
  t=-46.589+k*10.281
  box(t,.15,1.963,.157,.298,.164,stoneC)
 for j in range(23):attach('canalDitch',-47.37+4.28*j,0,1.904)
 for j in range(43):
  x=(j-21)*2.2
  if abs(x)<2.926:
   box(x,.128,1.914,2.19,.131,.957,stoneC)
   # Rise over the irrigation channel on a pair of compacted earth
   # aprons. Build the actual grade, not a jump in the navigation plane.
   pad(x,1.912,2.205,.995,.174)
   for s in [-1,1]:
    for j in range(3):
     A=1.914+s*(.476+.383*j);B=A+s*.383
     h=.1935-.05764*j
     P.geo([(x-1.101,h,A),(x+1.101,h,A),(x+1.101,h-.05764,B),(x-1.101,h-.05764,B)],
           [(0,1,2,3) if s<0 else (3,2,1,0)],coat('b19c82',31),1)
  else:
   solid(x,1.904,2.211,.698,-.1,.49)
   attach('grassTassels',x,.017,1.461)
  attach('grassTassels',x,.02,-2.339,.074*sin(j*2.981))
place('levee',-116,0,-207.384)
for x in [-152.643,-130.024,-102.268,-79.241]:
 for z in [-196.822,-217.869]:
  place('paddy',x,0,z)
  for j in range(8):
   place('grassTassels',x+(j-3.5)*2.68,.159,z+7.368,.035)
  for j in [-1,1]:
   for k in range(5):place('grassTassels',x+j*10.631,.127,z+2.893*(k-2),pi/2)
  place('heron',x+U(-6.4,5.3),.042,z+U(-5.33,4.335),U(-1.8,.933))
for j in range(16):
 z=-223.986+j*2.111
 if abs(z+207)<3.32:continue
 for s in [-1,1]:
  x=-116+U(1.81,2.675)*s
  place('grassTassels',x,.014,z,pi/2)
  if (j+s)%3==0:place('fieldVetch',x-.271*s,.017,z,pi/2)
place('honesty',-110.118,.019,-185.671,pi)
place('fieldMotor',-118.197,.023,-194.187,-.332)
parked(6,-106.174,-186.042,-pi/2)
place('scarecrow',-119.969,.08,-198.93,.584)
place('scarecrow',-88.937,.09,-211.291,2.847)
place('scarecrow',-70.931,.059,-195.433,1.842)
for i in range(11):
 x=-164.14+i*9.13
 place('tree'+str(i%2),x,U(-.15,.571),-226.861+U(-1.611,1.13))
 if abs(x+116)>5:place('meadow1',x,0,-186.362)
for i in range(4):place('sugi'+str(i%2),-165.631,.018,-211.377-3.64*i)
visit('paddies',-115.39,-207.619,0,1.621)
for j in range(12):
 place('meadow0',-159.713+U(-1.61,.537)+j*8.161,.022,-187.992)
# Thin screens, alternating thickets, decoupling the far ridge from the
# river plain. Smooth between contour samples, not an image or a backdrop.
with model('northBrow'):
 v=[];f=[]
 for j in range(16):
  for i in range(67):
   X=-194+i*3.442;Z=-224.911-3.286*j
   h=U(.416,.694)*j+sin(i*.17)*j*.213+sin(i*.62+j*.43)*j*.148
   v.append((X+89,h-.41+min(j,3)*1.11,Z+239+U(-.84,.844)))
   t=len(v)-1
   if i and j:f.append((t-68,t-67,t,t-1))
 P.geo(v,f,coat('678348',grass))
place('northBrow',-89,0,-239)
for i in range(47):
 x=-181.292+3.275*i
 place('sugi'+str(int(i%5<3)),x,U(1.73,4.107),U(-239.66,-231.96))
 if i%3!=0:
  place('hedge'+str(i%4),x+.449,.142,-224.367+U(-.81,.253))
  place('stoneFace',x+.412,-.053,-224.306)
for i in range(4):
 x=-147.428+i*19.211
 place('tree2',x,0,-226.364)
random.setstate(fieldsSeed)
