"""Fresh food, convenience goods, cut flowers and a neighbourhood confectioner."""
with model('ribbonBouquet'):
 cyl(0,.006,0,.132,.308,'d2b292',.214)
 cyl(0,.18,0,.185,.041,red,.191)
 for a in [-1,1]:box(a*.064,.177,.18,.139,.061,.027,'bf5341',roll=a*.277)
 for i in range(21):
  a=i*2.398;r=U(.108,.271)
  o=Vector((r*cos(a),U(.378,.61),r*sin(a)))
  post((0,.171,0),o,.01,'528158',n=4)
  whorl(o-Vector((0,.041,0)),a,.119,shrubTones[0])
  florets(o,.071,petals[pick([0,0,2,3])])
with model('flower'):
 title,tone,w,d=storeShell('flower')
 marquee(title,w,tone)
 valance(0,2.841,.203,w+.264,'89a480')
 blade('花',3.58,3.344,.158,tone);attach('signOpen',-1.473,1.787,.141)
 for s in [-1,1]:
  X=s*2.586
  for j in range(3):
   # Graduated timber racks built to the side of a clear door.
   h=.573-.169*j;Z=.604+j*.554
   corner(X,h,Z,2.944,.069,.541,'8b5437')
   for q in [-1,1]:box(X+q*1.292,h/2,Z,.064,h,.334,'764935')
   for k in range(5):
    x=X+(k-2)*.541
    attach('pot'+str((k+j)%4) if j or k%2 else 'ribbonBouquet',x,h+.039,Z+.071*cos(k*2.39),j*.571)
  solid(X,1.107,2.944,1.718,0,1.36)
  for j in range(4):
   x=X+(j-1.5)*.747
   post((x,2.626,.684),(x,1.946+.138*cos(j*2.),.684),.008,iron)
   attach('pot'+str((j+1)%4),x,1.563+.138*cos(j*2.),.666)
  attach('climber',s*3.995,0,.173)
  attach('streetPlanter',s*3.763,0,2.681,s*.374)
  for j in range(3):
   Z=-1.216-j*1.863
   X=s*2.551
   table(X,Z,2.195,.898)
   for k in range(4):
    attach('ribbonBouquet' if k==2 else 'pot'+str(k),X+(k-1.5)*.513,.729,Z+.062*sin(k*2.399),k*.3)
  attach('watering',s*1.099,.009,1.281)
  attach('crate',s*1.494,.114,-6.387)
  attach('gardenLight',s*3.921,2.289,.33)
  for j in range(3):glow(s*2.576,2.684,-1.112-j*2.13,3.141,.788,1)
 oakCase(0,-5.861,2.044,.834,.714,'855232',.114)
 attach('till',.522,.983,-5.883)
 corner(0,1.575,-7.482,6.383,1.594,.16,'c3bea1')
 solid(0,-7.432,6.383,.257,.774,1.621)
 for j in range(4):poster(-2.346+j*1.491,1.691,-7.363,.746,.878,j)
 board('花束　お作りします',0,2.488,-7.359,2.846,.338,'4c735d')
with model('lantern'):
 v=[];f=[]
 for j in range(32):
  r=.159*(.64+.441*sin(pi*j/31))*(1 if j%2 else .941)
  for i in range(18):
   a=i*pi/9
   v.append((r*cos(a),-.463+j*.0149,r*sin(a)))
   if j<31:
    h=j*18+i;b=j*18+(i+1)%18
    f.append((h,h+18,b+18,b))
 P.geo(v,f,'ffe5af',.789)
 for h in [-.499,-.027]:cyl(0,h,0,.103,.052,walnut,n=12)
 word('茶',0,-.242,.181,.147,.146,'8d4032')
 cyl(0,0,0,.006,.299,iron,n=6)
 glow(0,-.261,0,1.062,.911)
with model('mochiTray'):
 corner(0,.038,0,.742,.073,.447,'692e23')
 paper(0,.079,0,.692,.396,'eee1b8')
 for j in range(4):
  for k in range(2):
   X=-.249+.166*j;Z=-.093+.186*k
   ball(X,.125,Z,.068,.051,.071,pick(['e8dcb7','fdceb3','88a360','cab88e']),11,6)
   ball(X,.173,Z,.013,.009,.023,'7c4233',6,3)
with model('tea'):
 title,tone,w,d=storeShell('tea')
 portico(w,'674236')
 corner(0,3.269,.312,6.447,.896,.444,'693e2b')
 frame(0,3.299,.561,6.287,.737,.029,.017,brass)
 word(title,0,3.311,.561,3.789,.44,'ffdfa0')
 box(0,2.869,.779,w+.887,.138,1.699,'455666',tilt=.245)
 for j in range(37):box((j-18)*w/34,2.953,.732,.06,.084,1.709,'586d7b',tilt=.249)
 for s in [-1,1]:
  for j in range(14):box(s*(1.214+.211*j),1.529,.138,.039,2.298,.047,'875943')
  attach('lantern',s*3.662,2.212,1.14)
  attach('streetPlanter',s*3.496,0,.891)
  attach('pot3',s*1.21,0,.576)
  for j in range(2):
   X=s*2.796;Z=-1.536-j*2.332
   oakCase(X,Z,2.341,.717,1.076,wood,.114)
   for k in [-1,0,1]:
    for n in [-1,1]:attach('mochiTray',X+k*.748,.867,Z+n*.252)
   beadLamp(X,2.137,Z,'903f30')
  attach('patisserie',s*2.921,.114,-5.992)
  board('朝生菓子' if s<0 else '青庭饅頭',s*2.615,2.171,-7.689,1.732,.361,walnut)
 post((-2.118,2.347,.391),(2.118,2.347,.391),.029,'9f6f47')
 for j,ch in enumerate('甘味処'):
  x=(j-1)*.649
  box(x,2.072,.416,.622,.546,.027,coat('34475f',fabric))
  word(ch,x,2.114,.443,.221,.209,ivory)
  box(x,1.861,.442,.613,.016,.009,gold)
 oakCase(0,-6.092,2.521,.833,.721,'9c6347',.114)
 attach('till',-.711,.976,-6.071);attach('littleDaisies',1.046,.978,-6.191)
 attach('bench',2.613,0,2.719)
 box(2.613,.498,2.739,1.859,.062,.406,'974637')
 attach('mochiTray',2.091,.541,2.71)
 attach('cycle',-3.081,0,2.493,-.161)
def tin(x,y,z,c,k):
 r=.046 if k%2 else .054
 H=.176 if k%3 else .214
 cyl(x,y,z,r,H,c,n=8)
 cyl(x,y+H,z,r*.91,.021,'e1d8bd',.026,n=8)
 cyl(x,y+H+.018,z,.024,.027,pick([red,jade,ivory]),n=8)
 box(x,y+.092,z+r,.072,.057,.007,ivory)
 box(x,y+.056,z+r,.073,.012,.009,'4a5361')
read('retail')
with model('cooler'):
 corner(0,1.123,0,2.141,2.252,.548,'dedccc',.051,True)
 corner(0,1.181,.242,2.044,1.761,.286,'394357')
 for k in range(5):
  Y=.312+.327*k
  box(0,Y,.452,1.986,.04,.301,white)
  for j in range(14):
   x=-.868+j*.133
   hue=[['3d7063','59678c','8c452c','578776'],['bd3c32','344461','e58735','ac3f48'],['5e8751','6d963d','c59a35','55928d'],['eae6d4','a1b48d','ad5058','cc7c41'],['439c91','68a0ac','457d9e','4d6879']][k][j*4//14]
   if k==1:
    carton(x,Y+.021,.461,hue,.228,j)
   else:
    tin(x,Y+.022,.461,hue,1+(k+j//4)%3)
    box(x,Y+.127,.521,.046,.016,.006,'465866')
    box(x,Y+.104,.521,.027,.008,.006,hue)
   box(x,Y+.001,.607,.091,.026,.013,'ebd790')
 for j in range(3):box(-.957+.957*j,1.184,.646,.037,1.719,.053,iron)
 for j in range(5):
  for i in range(4):
   x=(i-1.5)*.448;Y=.318+j*.327
   box(x,Y,.622,.202,.037,.008,'fbedd6')
   for n in range(3):box(x-.027+n*.027,Y,.629,.011,.024-.009*(n%2),.007,'6f523d')
   box(x-.068,Y,.628,.043,.034,.004,'c04133')
 for j in [-1,1]:post((.084*j,.852,.697),(.084*j,1.453,.697),.018,iron)
 box(0,2.083,.388,2.043,.143,.123,'fffef0')
 attach(pane(1.941,1.742),0,1.181,.627)
 glow(0,1.971,.811,2.357,.581,1)
 solid(0,.279,2.129,.774,0,2.221)
for i,category in enumerate(['お菓子','飲 料','お弁当','日用品','食  品']):
 with model('gondola'+str(i)):
  department(i,category)
with model('checkOut'):
 oakCase(0,0,2.378,.831,.822,'a59d87',.114)
 box(0,.862,.42,2.376,.087,.037,'187d80')
 attach('till',.489,.976,.031)
 attach('cashWrap',.705,.976,.274)
 corner(-.559,1.21,0,.631,.453,.418,'343f48')
 for j in range(3):
  Y=1.078+j*.124
  box(-.559,Y,.214,.536,.093,.046,'84533b')
  box(-.559,Y-.041,.262,.546,.011,.112,'ded6bd')
  for k in range(4):
   X=-.746+k*.124
   ball(X,Y+.003,.259,.056,.037,.049,['c88743','a4512c','d49b53'][j],10,6,.129)
   for q in range(3):box(X-.026+q*.028,Y+.001,.303,.005,.033,.008,'8d4b2d',roll=-.431)
  box(-.56,Y-.044,.313,.572,.019,.013,'bb7939')
 attach(pane(.578,.383),-.558,1.204,.328)
 word('ホットスナック',-.564,1.461,.249,.423,.039,ivory)
 corner(-.567,1.463,0,.663,.072,.452,'ab5e44')
with model('recycle'):
 for i in range(3):
  x=(i-1)*.517
  corner(x,.477,0,.501,.954,.473,'d4d8c7',.045,True)
  corner(x,.93,0,.512,.124,.478,'9ba59d')
  post((x,.777,.224),(x,.777,.263),.108,iron,n=15)
  box(x,.516,.241,.28,.131,.03,[jade,'475785','ba5645'][i])
  word(['缶','びん','紙'][i],x,.519,.267,.094,.082,white)
with model('shoppingCart'):
 for s in [-1,1]:
  for q in [-1,1]:post((s*.194,.097,q*.283),(s*.243,.097,q*.283),.074,iron,n=8)
  box(s*.219,.21,0,.035,.057,.731,'858c8c')
  post((s*.221,.189,-.257),(s*.221,1.03,.392),.019,iron)
 for i in range(6):
  X=.207+.009*i;Z=.283+.011*i;Y=.529+.067*i
  for s in [-1,1]:
   box(s*X,Y,0,.014,.014,2*Z,'778484')
   box(0,Y,Z*s,2*X,.014,.014,'778484')
 for i in range(8):
  for s in [-1,1]:
   v=(i-3.5)/3.5;post((.207*s,.529,v*.283),(.252*s,.864,v*.338),.006,'878a87',n=4)
   post((.207*v,.529,s*.283),(.252*v,.864,s*.338),.006,'878a87',n=4)
 box(0,1.041,.392,.545,.053,.059,red)
 solid(0,0,.543,.81,0,1.046)
def luminousShop(w,d):
 for i in range(4):
  for j in range(3):
   X=(j-1)*w*.319;Z=-d*(i+.5)/4
   corner(X,3.296,Z,w*.231,.107,.34,'949996')
   box(X,3.221,Z,w*.224,.041,.276,'fffef0')
   glow(X,2.963,Z,4.191,.914,1)
 for s in [-1,1]:
  box(s*(w*.5-.211),2.219,-d*.5,.106,.081,d-.063,'5a9086')
  box(s*(w*.5-.211),2.352,-d*.5,.102,.029,d-.063,'eb733b')
with model('convenience'):
 title,tone,w,d=storeShell('convenience')
 luminousShop(w,d)
 for h,b,c in [(3.281,.709,'fff4cc'),(3.749,.208,tone),(3.082,.066,'e79543'),(2.849,.169,tone)]:
  box(0,h,.893,w+.596,b,1.623,c)
  for s in [-1,1]:box(s*(w*.5+.114),h,-d*.5,.412,b,d+.244,c)
 # A canopy band, not an infinitely deep slab under the ceiling.
 corner(0,3.343,1.726,4.807,.731,.112,'fffae9')
 word(title,0,3.36,1.836,3.641,.402,tone)
 for s in [-1,1]:
  X=s*3.157
  for j in range(3):
   box(X+(j-1)*1.476,2.737,.948,.88,.035,.163,'fffef0')
   glow(X+(j-1)*1.466,2.621,.787,2.677,.494,1)
  for j in range(2):box(X,.76+.144*j,.119,4.068,.082,.017,tone if not j else 'e79543')
  box(X,1.887,.122,1.057,.449,.019,'f2eacf')
  word('年中無休' if s<0 else 'お弁当',X,1.878,.166,.878,.197,red)
  attach('checkOut',s*3.231,.016,-1.87)
  for j in range(2):attach('gondola'+str(([0,2] if s<0 else [1,3])[j]),s*2.192,.114,-3.711-1.742*j)
 for i in range(4):attach('cooler',-3.314+i*2.204,.114,-8.436)
 attach('halfCurtain',-2.192,2.451,-5.372)
 for x in [-2.982,-1.402]:post((x,2.431,-5.372),(x,3.378,-5.372),.006,iron,n=6)
 for i in range(4):
  board(['お茶・水','牛 乳','果 汁','炭 酸'][i],-3.314+i*2.204,2.517,-8.013,1.873,.269,tone)
 # Eat-in ledge by the east wall, not a seat in the service aisle.
 corner(5.02,.815,-6.827,.526,.053,2.064,'c09669',.017,True)
 for j in [-1,1]:
  x=4.389;z=-6.276+j*.405
  attach('teaSeat',x,.115,z,-pi/2)
  box(5.091,.417,-6.827+j*.854,.396,.804,.051,'677f79')
 attach('potBlue',5.037,.844,-7.647)
 corner(5.102,.913,-6.251,.157,.141,.237,'5f6c70')
 for i in range(18):box(5.096+.024*sin(i*2.7),.998,-6.343+i*.011,.083+.006*sin(i),.114+.016*cos(i*1.76),.004,'f3e9d5')
 for i in range(2):attach('localWall'+str(i),-5.314,.06,-2.159-3.689*i,pi/2)
 # The window side of a small local paper rack and parcel pickup.
 for i in range(3):
  for j in range(2):
   x=-4.094+i*.464
   localPrint(x,1.438+j*.582,-.182,.414,.527,i+j+1)
   box(x,1.437+j*.582,-.239,.419,.537,.037,'f5ecd4')
 attach('recycle',-3.722,0,.971)
 attach('banner',-2.171,.004,.977)
 attach('vending',4.399,.004,.639)
 attach('cycle',2.434,0,1.669,1.386)
 attach('cycle',3.067,0,1.678,1.393)
 attach('streetPlanter',-3.794,.009,3.757)
 corner(0,3.996,-d/2,10.849,.438,8.776,'a7b1aa')
 attach('wallAc',3.611,4.216,-4.111)
 attach('wallAc',2.533,4.216,-4.111)
for j,category in enumerate(['りんご','みかん','レタス','桃']):
 with model('produce'+str(j)):
  table(0,0,2.021,1.174,.727)
  for s in [-1,1]:
   box(0,.812,s*.579,2.07,.178,.043,'a17346')
   box(s*1.013,.821,0,.045,.189,1.121,'986047')
  for k in range(3):
   for l in range(4):
    for q in range(3):
     X=(k-1)*.643+(q-1)*.197+U(-.033,.036);Z=(l-1.5)*.253+U(-.024,.026)
     ball(X,.849+U(-.033,.064),Z,.114,.112,.116,coat(pick([['bc4234','963b38'],['edac3a','f88732'],['8eae41','9bc55b'],['f6ae9e','ec9c69']][j]),foliage),9,5,.037)
     if j==2:
      for m in range(5):
       t=1.257*m
       leaf(Vector((X,.912,Z)),Vector((.107*sin(t),.061,.091*cos(t))),Vector((.056*cos(t),-.044,-.051*sin(t))),coat('93b75c',foliage),.342)
     else:
      cyl(X,.937,Z,.008,.056,walnut,n=5)
      leaf(Vector((X,.981,Z)),Vector((.089,.022,.047)),Vector((.001,.026,.024)),coat('608646',foliage))
   box((k-1)*.643,.812,.619,.609,.172,.021,ivory)
   word(category+['  ¥128','  ¥98','  ¥160','  ¥248'][j],(k-1)*.643,.816,.648,.531,.082,iron)
  box(0,.426,0,1.973,.613,.946,'926647')
with model('supermarket'):
 title,tone,w,d=storeShell('supermarket')
 luminousShop(w,d)
 gable(w,d,3.729,'995444')
 box(0,3.286,.644,18.636,.849,2.863,'e3dbb6')
 for j in range(3):box(0,2.972+.099*j,2.089,18.622,.071,.031,tone if j!=1 else 'eeb64f')
 corner(0,3.949,1.687,7.441,1.357,.941,tone,.124)
 word(title,0,3.984,2.197,5.742,.759,ivory)
 for s in [-1,1]:
  box(s*8.762,1.442,1.866,.26,2.919,.248,ivory,True)
  for k in range(5):box(s*8.763,.071+k*.084,1.866,.272,.081,.271,tone)
  box(s*5.07,.826,.134,7.763,.209,.039,tone)
  box(s*5.07,1.041,.135,7.763,.046,.042,'e0b34e')
  attach('checkOut',s*2.371,.01,-1.482)
  for j in range(4):
   attach('gondola'+str(4 if j==1 else j),s*2.74,.114,-3.431-j*2.184)
   attach('gondola'+str(3-j),s*2.74,.114,-3.898-j*2.184,pi)
   attach('cooler',(1.162+2.155*j)*s,.114,-13.209)
 for j in range(4):
  attach('produce'+str(j),-6.869,.061,-2.334-j*2.344)
  attach('gondola'+str([0,1,3,4][j]),6.399,.114,-3.142-j*2.214)
  attach('crate',-6.429+j*.673,0,1.334)
  attach('crate',-6.433+j*.673,.321,1.342)
  attach('shoppingCart',3.746+j*.698,0,1.264,.101*j)
  attach('shoppingCart',3.746+j*.698,0,2.314,.114*j)
 for j in range(3):
  for s in [-1,1]:attach('localWall'+str((j+s+1)%2),s*8.784,.074,-2.866-3.593*j,-s*pi/2)
 for x in [-7.814,2.474,7.424]:attach('banner',x,.01,2.518)
 for j in range(4):
  X=-6.21+4.141*j
  board(['青 果','日用品','飲 料','生 鮮'][j],X,2.612,-5.115,2.265,.492,['558645',tone,'376d80','3c6656'][j])
  for s in [-1,1]:post((X+s*.871,2.821,-5.115),(X+s*.871,3.353,-5.115),.013,iron)
