"""Things people bring home from a walk. All the plates are made from
geometry: thin, curling card stock, small reliefs, pressed leaves and text.
Furniture retains the surveyed writing and sitting surfaces."""
def turnCard(start,x,y,angle):
 c,s=cos(angle),sin(angle)
 for j in range(start,len(P.v)):
  u,depth,v=P.v[j]
  P.v[j]=(x+c*(u-x)-s*(v-y),depth,y+c*(v-y)+s*(u-x))

def pressed(x,y,z,size,hue,bloom):
 # Individual leaflets, a gently crooked stem and a pressed flower head.
 def xy(u,v,d):return (x+size*u,y+size*v,z+size*d)
 def bud(u,v):
  for j in range(8):
   a=j*pi/4
   pts=[xy(u+.116*cos(a+s),v+.108*sin(a+s),.012+.013*k)
        for s,k in [(-.36,.1),(0,.43),(.36,0)]]
   P.geo([xy(u,v,.014),*pts],[(0,1,2),(0,2,3)],bloom)
  post(xy(u,v,.017),xy(u,v,.027),.031*size,'be8740',n=9)
 for j in range(10):
  t=j*.079
  u=.051*sin(4*t-.51);v=.051*sin(4*(t+.079)-.51)
  post(xy(u,t,.005),xy(v,t+.079,.005),size*.008,hue,n=4)
 for j in range(6):
  q=1 if j%2 else -1
  t=.112+j*.087;u=.051*sin(4*t-.51)
  w=(.218+.033*sin(j*4.05)-.015*j)*q
  pts=[xy(u,t,.007),xy(u+w*.59,t+.022,.009),xy(u+w,t+.134,.008),
   xy(u+w*.48,t+.123,.007),xy(u+w*.512,t+.055,.012)]
  P.geo(pts,[(0,1,4),(4,1,2),(3,0,4),(3,4,2)],hue if j%3 else '75814d',.81)
  post(pts[0],pts[2],size*.003,'abb065',n=4)
 bud(.051*sin(4*.79-.51),.795)

def townPrint(x,y,z,w,h,view,angle=0):
 # The green train, a torii, a river at night and a sprig of rudbeckia.
 start=len(P.v)
 paper='faf1db';r=min(w*.91,h*.784)
 def rect(a,b,d,width,height,c):
  box(x+r*a,y+r*b+.049*h,z+d*.002,r*width,r*height,.0019,c)
 def disc(a,b,d,radius,c):
  X=x+r*a;Y=y+r*b+.049*h
  post((X,Y,z+.002*d),(X,Y,z+.002*d+.0013),r*radius,c,n=18)
 box(x,y,z,w,h,.003,paper)
 if view==3:
  rect(0,0,1,1,1,'395e68')
  pressed(x,y-h*.265,z+.004,r*.913,'9fae70','e7ae51')
 else:
  rect(0,0,1,1,1,['90b6c7','df9e7d','3a617b'][view])
  disc(.229,.211,2,.136,['fdebbb','fada98','ffefc7'][view])
  for layer,hue in enumerate([['789a92','537777','355556'],['a46c5e','885451','513c49'],['365164','2e4758','293f51']][view]):
   for j in range(13):
    def flank(j):
     X=j/13-.5
     Y=.075+.078*sin(X*10+layer*1.53+view)+.061*sin(j*1.92+layer)-.102*layer
     return (x+r*X,y+r*Y+.049*h,z+.006+layer*.001)
    a,b=flank(j),flank(j+1)
    bottom=y+.049*h-r*.5
    P.geo([a,b,(b[0],bottom,b[2]),(a[0],bottom,a[2])],[(0,1,2,3)],hue,.79)
  if view==0:
   rect(0,-.231,5,1,.035,'233344')
   for j in range(5):rect(-.423+j*.212,-.373,5,.044,.25,'263c47')
   for j in range(2):
    X=-.214+j*.378
    rect(X,-.124,6,.36,.148,'f5e9c8')
    rect(X,-.166,7,.36,.045,'1d6159')
    for i in range(5):rect(X-.136+.067*i,-.099,7,.046,.061,'334b54')
  elif view==1:
   for s in [-1,1]:
    rect(.217*s,-.175,5,.076,.642,'ba4231')
    rect(.217*s,-.431,6,.093,.138,'3a3f4a')
   rect(0,.019,5,.684,.06,'bb382b')
   rect(0,.193,5,.771,.109,'c24732')
   rect(0,.26,6,.822,.047,'32333d')
   rect(0,.094,7,.079,.122,'edb85a')
  else:
   rect(0,-.36,5,1,.28,'4b7282')
   for k in range(16):
    rect(.24+.067*sin(k*3.621),-.226-k*.017,6,.077+.064*cos(k*4.),.009,'eed09b')
   for k in range(11):
    disc(-.463+.091*k,-.188+.032*sin(k*5.84),6,.014,'f4c290')
 for j in range(3):
  box(x-w*.286+j*w*.101,y-h*.427,z+.002,w*(.051+.019*(j%2)),h*.012,.001,'978273')
 turnCard(start,x,y,angle)

def paperCard(x,y,z,w,h,c):
 # A curled lower edge; the drawing stays flat where the pin holds it.
 for j in range(4):
  def edge(k):
   v=k/4
   return y+h*(.5-v),z+.009*max(0,6*v-5)**2
  u,a=edge(j);v,b=edge(j+1)
  P.geo([(x-w*.5,u,a),(x+w*.5,u,a),(x+w*.5,v,b),(x-w*.5,v,b)],[(0,1,2,3)],c,.979)
def pinCard(x,y,z,w,h,angle,title,hue,kind):
 start=len(P.v);paperCard(x,y,z,w,h,hue)
 ink='5e4c42' if kind!=3 else '395754'
 if title:
  inkOnPaper(title,x,y+h*.305,z+.002,min(w*.804,len(title)*.02),.018,ink)
 if kind==0:
  pressed(x-.003,y-h*.381,z+.002,h*.663,'63724b','a778b7')
  box(x-.003,y-h*.21,z+.006,.086,.017,.002,'e2b675',roll=.075)
 elif kind==1:
  # A grid with a few marked periods, and a line tucked under a spring clip.
  for j in range(5):box(x,y+.023-.019*j,z+.002,w*.857,.0014,.001,'91745f')
  for j in range(6):box(x+w*.857*(j/5-.5),y-.015,z+.002,.0014,.077,.001,'91745f')
  for a,b in [(1,2),(3,0),(0,1),(4,3)]:box(x+(a-2)*w*.1714,y+.0135-b*.019,z+.002,w*.149,.014,.001,'b8867c')
 elif kind==2:
  # A punched ticket, with a burgundy stripe and a station seal.
  box(x,y-h*.284,z+.002,w*.94,.018,.001,'b76944')
  inkOnPaper('AONIWA  07',x,y-.003,z+.004,w*.766,.012,'70573f')
  post((x-w*.477,y,z+.002),(x-w*.477,y,z+.006),.006,ink)
 else:
  for j in range(3):
   w1=(.622+.176*sin(j*4.521))*w
   box(x-w*.369+w1*.5,y+.005-j*.023,z+.003,w1,.0025,.002,ink)
   box(x-.415*w,y+.005-j*.023,z+.003,.006,.006,.001,'bc6957')
 post((x,y+h*.424,z),(x,y+h*.424,z+.013),.0045,iron,n=6)
 ball(x,y+h*.424,z+.013,.0076,.0076,.0056,'b74937' if kind<2 else gold,10,6)
 turnCard(start,x,y,angle)
def specimenBoard(i):
 x=-.171;Y=1.595;Z=-.317
 corner(x,Y,-.357,.727,.564,.044,'795237',.018)
 box(x,Y,-.329,.691,.532,.018,'ba9270')
 frame(x,Y,-.315,.709,.548,.014,.022,'a27756')
 # Stray pinholes and two plain brass pins on the bare cork.
 rng=random.Random(820+i)
 for j in range(43):
  X=x+rng.uniform(-.326,.321);y=Y+rng.uniform(-.257,.252)
  post((X,y,Z-.004),(X,y,Z-.002),.00175,rng.choice(['9a7158','947053','d7b083']),n=5)
 for dx in [-.32,.32]:
  post((x+dx,Y-.229,Z-.003),(x+dx,Y-.229,Z+.007),.0048,'a85e3f')
  ball(x+dx,Y-.229,Z+.011,.008,.008,.005,gold,8,4)
 sets=[('水辺の植物','青庭川','紫陽花'),('台所の手帖','献立','材料'),('色の研究','配色','絵具'),('読書記録','文庫','新刊')]
 topic,head,title=sets[i]
 pinCard(-.374,1.697,-.3,.216,.265,.061,head,'f3e6c9',0 if i!=3 else 3)
 pinCard(-.364,1.475,-.285,.207,.123,-.102,'青庭駅','efd5a8',2)
 pinCard(-.118,1.723,-.301,.241,.181,-.043,'時間割','efc3b2' if i%2==0 else 'bfd4ce',1)
 townPrint(.086,1.724,-.288,.141,.181,(i+1)%4,-.14)
 box(.082,1.804,-.274,.074,.023,.002,'b89a75',roll=.207)
 townPrint(-.119,1.506,-.299,.174,.189,i, .097)
 box(-.093,1.594,-.283,.067,.022,.002,'d6af72',roll=.283)
 pinCard(.078,1.49,-.302,.157,.166,-.049,title,'b8cbc6' if i<2 else 'ded8a8',3)
 # Narrow wooden standing rails anchor the back of the desk, even at a window.
 for u in [-.474,.151,.302,.806]:
  box(u,1.139,-.374,.031,.909,.035,coat('916143',grainY))
  post((u,.748,-.374),(u,.661,-.276),.014,iron,n=6)
 # Title and annotated plate displayed on the monitor.
 inkOnPaper(topic,-.091,1.146,-.188,.169,.021,'40565a')
 for j in range(11):
  w=.1+.038*cos(2.366*j)
  box(-.182+w*.5,1.108-j*.011,-.187,w,.00182,.0007,'65553f')
 pressed(.014,.994,-.186,.127,'53715a',['9075a5','d8a24b','ca725c','779db4'][i])
 for k in range(2):box(.019,1.076-.019*k,-.184,.035,.001,.001,'a48554')
 box(-.068,.968,-.185,.204,.001,.001,'807768')
 inkOnPaper('青庭',-.055,.954,-.184,.031,.012,'586864')
def fieldCamera():
 brass=coat('c9a960',copper)
 # Travelling rangefinder. Front of lens is +Z.
 corner(0,.056,0,.142,.091,.063,coat('253c40',fabric),.012)
 for y in [.019,.091]:corner(0,y,0,.145,.021,.065,coat('b3b7a9',metal),.006)
 box(.041,.076,.033,.035,.017,.014,'243743')
 box(.042,.077,.042,.024,.011,.005,'608282')
 cyl(-.048,.102,-.006,.014,.009,'344851',n=13)
 cyl(.049,.102,-.006,.009,.007,brass,n=13)
 for z,r,c in [(.043,.038,'1c3439'),(.051,.036,'b8b9a3'),(.064,.034,'23343c'),(.071,.032,'96998f'),(.08,.029,'193034'),(.083,.023,'254659')]:
  post((-.008,.051,z-.016),(-.008,.051,z),r,c,n=28)
 post((-.017,.06,.084),(-.017,.06,.085),.007,'61869b',n=12)
 for k in range(20):
  a=k*pi/10
  box(-.008+.034*cos(a),.051+.034*sin(a),.057,.002,.003,.013,'485452',roll=a)
 # Leather lanyard spilling over the lip of the upper shelf.
 for q in (-1,1):
  ball(q*.073,.072,.011,.005,.005,.005,brass,8,4)
  def strap(j):
   f=j/16
   return (.073*q+.013*q*sin(pi*f)+.015*f,.072*(1.-f)**4+.004,.011+.116*f)
  for j in range(16):post(strap(j),strap(j+1),.0034,'5f4938',n=6)
 for k in range(19):
  def fall(j):return (.015+.073*cos(j*pi/19),.004-.121*sin(j*pi/19),.127+.005*sin(j*pi/19))
  post(fall(k),fall(k+1),.0036,'604837',n=6)

def quietPlant(scale,hue,seed,leafHue):
 # A glazed foot and dark soil. Each leaf has a bent midrib and two
 # curved faces. The leaf groups point towards the opening, not a sphere.
 rng=random.Random(8712+seed)
 start=len(P.v)
 def ring(y,r,d,a,c):cyl(0,y,0,r,d,c,a,24)
 ring(0,.071,.012,.088,coat(hue,porcelain))
 ring(.012,.087,.019,.087,coat(hue,porcelain))
 ring(.03,.061,.108,.091,coat(hue,porcelain))
 ring(.134,.094,.011,.093,'eddfc6')
 ring(.145,.093,.006,.091,coat(hue,enamel))
 ring(.151,.083,.002,.083,'60402e')
 for i in range(21):
  a=i*2.401+seed*.312
  top=i/20
  L=rng.uniform(.115,.196)*(1-.314*top)
  phi=.119+.799*top+rng.uniform(-.285,.171)
  reach=(.036+.081*(1.-top))
  stem=(reach*cos(a),.224+.227*top,reach*sin(a))
  target=Vector((.026*cos(a),.148,.026*sin(a)))
  limb=Vector(stem)
  post(target,limb,.00387,'546e45',.0018,6)
  rows=[];faces=[]
  for j in range(10):
   t=j/9
   length=L*t
   span=.037*max(0.,sin(pi*t))**.68*(1.166-.451*t)
   for q in [-1,0,1]:
    wing=q*span
    u=cos(a)*length*cos(phi)-wing*sin(a)
    v=sin(a)*length*cos(phi)+wing*cos(a)
    y=length*sin(phi)+sin(t*pi)*.03-.046*t**3+abs(wing)*.321
    rows.append(tuple(limb+Vector((u,y,v))))
    if j and q!=-1:
     k=len(rows)-1
     faces.append((k-4,k-3,k,k-1))
  P.geo(rows,faces,coat(tint(color(leafHue[i%len(leafHue)]),rng.uniform(.91,1.135)),foliage),.72)
  if i%2:
   for k in range(3):post(rows[1+k*6],rows[7+k*6],.00087,'99a568',n=4)
 for i in range(start,len(P.v)):P.v[i]=tuple(v*scale for v in P.v[i])

def potLeaves():
 with model('broadleaf'):
  quietPlant(.713,'b26c4a',5,['456749','2b6858','58814e','47744d','698650'])
 with model('broadleafSill'):
  quietPlant(.803,'d7d6b3',4,['446c51','387363','578656','7e9451'])
 with model('broadleafHerbs'):
  quietPlant(.482,'488382',2,['589155','739651','3a7545','82a04d'])
 with model('camera35'):
  fieldCamera()
 for i in range(4):
  with model('deskFile'+str(i)):
   specimenBoard(i)
   if i==0:
    attach('broadleaf',.743,.721,-.166)
    attach('camera35',.341,1.723,-.23,-.059)
   else:attach('potBlue',.744,.72,-.191)
   satchel(.654 if i==0 else .443,1.721,-.247,.344 if i==0 else .371,.21,['839386','be855a','aa8183','8294a1'][i])
   if i:
    for j in range(i+1):
     x=.753+.006*sin(j*8)
     f=1.722+.038*j
     corner(x,f+.018,-.235,.139,.036,.179,['60575f','b36e5a','597871','baa164'][j])
     box(x,f+.018,-.144,.121,.021,.004,'f2d8b2')
     box(x,f+.019,-.139,.071,.007,.002,'b59a79')
potLeaves()

def pulledPrints(i):
 def pt(k):
  f=k/24
  return (2.44*f-1.22,-.193*sin(f*pi),.003)
 for j in range(24):
  post(pt(j),pt(j+1),.0029,'64473a',n=5)
  if j%2==1:
   x,y,z=pt(j)
   post((x,y,z),(x,y-.056,z),.0029,iron,n=5)
   cyl(x,y-.069,0,.011,.019,'9d7f50',n=7)
   ball(x,y-.095,0,.016,.023,.016,coat('ffe8b1',bulb),10,6)
 for s in [-1,1]:
  post((s*1.22,0,.003),(s*1.412,.304,-.188),.0034,'75574c',n=5)
  cyl(s*1.413,.283,-.188,.009,.055,gold,n=8)
 for view,k in enumerate([3.84,6.598,15.973,19.318]):
  x,y,z=pt(k)
  r=pick([.81,1.,.951,1.071])
  w=[.184,.17,.193,.158][view]*r
  h=[.193,.206,.189,.198][view]*r
  c=pick(['c88850','e2b472','bf9865'])
  tilt=pick([.11,-.134,.066])
  stamp=pick(['bb7e57','b45533','4d7967'])
  lip=pick(['e1bc81','cc9659','b58657'])
  townPrint(x+.053*tilt,y-.121,.026,w,h,(view+i)%4,tilt)
  box(x,y-.021,.035,.019,.065,.018,c,roll=tilt*.501)
  box(x,y-.027,.014,.013,.051,.014,lip,roll=tilt*.501)
  post((x-.011,y-.006,.041),(x+.011,y-.006,.041),.004,'686055')
  post((x,y-.036,.041),(x,y-.036,.048),.005,stamp,n=7)
