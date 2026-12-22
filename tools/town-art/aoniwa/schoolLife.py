"""Spaces off the corridor. All furniture is relative to the storey slab."""
with model('readingDesk'):
 corner(0,.724,0,2.859,.077,1.189,cedar,.034)
 for s in [-1,1]:
  for q in [-1,1]:
   box(s*1.329, .359,q*.519,.077,.73,.079,pine)
   box(s*1.329,-.0045,q*.519,.08,.011,.083,'554941')
   for u in [-1,1]:
    for v in [-1,1]:cyl(s*.663+u*.202,-.009,q*.789+v*.18,.024,.017,iron,n=8)
   attach('chairA',s*.663,.006,q*.789,0 if q>0 else pi)
  box(s*1.337,.47,0,.056,.057,1.044,pine)
  if s<0:attach('notebook',s*.665,.765,s*.341,pi)
  attach('dailyBooks',s*1.08,.765,-.107*s)
  attach('smallLamp',s*.561,.764,0)
  glow(s*.552,1.055,0,1.326,.676)
 solid(0,0,2.886,1.201,0,.763)
with model('returnCart'):
 for s in [-1,1]:
  box(.489*s,.499,0,.047,.999,.488,'597472')
  for t in [-1,1]:post((s*.427,.092,t*.161),(s*.486,.092,t*.161),.071,iron)
 for j in range(3):
  box(0,.176+.382*j,0,.988,.047,.519,'829196')
  attach('dailyBooks',.173,.203+.382*j,.021)
  attach('dailyBooks',-.197,.204+.382*j,-.029)
 solid(0,0,1.046,.514,0,1.11)
with model('libraryRoom'):
 # Finish the bays below the strips of carpet. Shelves sit 20mm above
 # this unit's origin and the rubber feet under the chairs meet that level.
 box(0,.006,0,23.773,.028,10.261,'c6baa4')
 for j in range(9):
  box(-11.447+j*2.877,.014,0,1.002,.019,10.262,coat('94a29a',fabric))
 for s in [-1,1]:
  for j in range(3):box(s*(5.919+j*.108),.027,0,.063,.008,10.12,'a88460')
 for j in range(3):
  z=-3.29+2.628*j
  for k in range(3):
   X=-9.382+2.659*k
   attach('bookshelf'+str((j+k)%3),X,.02,z)
   attach('bookshelf'+str((j+k+1)%3),X,.02,z-.532,pi)
   if k==2:
    corner(X,2.328,z,1.182,.352,.087,staff)
    word(['文 学','歴 史','図 鑑'][j],X,2.341,z+.068,.694,.171,ivory)
    for s in [-1,1]:post((X+.48*s,2.482,z),(X+.48*s,3.288,z),.012,iron)
  for X in [3.66,8.262]:attach('readingDesk',X,.029,z+.032)
  attach('bookshelf'+str(j),11.512,.018,z,-pi/2)
 for j in range(4):
  X=-9.319+j*2.546
  attach('bookshelf'+str(j%3),X,.020,4.916,pi)
  attach('potBlue',X+.691,2.095,4.804)
 for k in range(7):
  for j in [-3.761,-.272,3.117]:
   X=-10.25+k*3.361
   attach('schoolLight',X,3.201,j)
 # Circulation area protected by a low return desk.
 oakCase(3.671,4.046,4.177,.887,1.003,'916344',.014)
 attach('dailyBooks',2.101,.944,4.139)
 attach('till',3.172,.942,4.061)
 attach('littleDaisies',5.164,.941,4.123)
 attach('returnCart',6.431,.024,3.711,-.122)
 attach('returnCart',-1.229,.026,-1.339,.247)
 board('貸出・返却',3.51,2.427,4.233,2.76,.489,staff)
 for s in [-1,1]:box(3.51+.963*s,2.949,4.223,.031,.673,.029,iron)
 attach('cubbies',9.762,.015,4.846,pi)
 attach('schoolAgenda',9.761,.041,5.071,pi)
 attach('streetPlanter',-.101,.039,-4.393)
 for j in range(6):
  X=-9.24+j*3.636
  glow(X,1.731,-4.764,4.774,.692,1)
with model('lunchTray'):
 corner(0,.014,0,.501,.025,.373,'95583e',.029)
 corner(0,.028,0,.474,.013,.349,'a85b3c',.03)
 cyl(.061,.037,0,.114,.041,ivory,.141,n=20)
 cyl(.061,.077,0,.117,.013,'945129',n=17)
 ball(.102,.088,0,.069,.04,.09,'fbf7df',12,6)
 for i in range(7):
  a=i*2.39
  box(.057+.061*cos(a),.096,.07*sin(a),.027,.023,.029,pick(['c76f28','e8bd6c','623c28']),a=a)
 cyl(-.154,.038,-.078,.035,.106,'ece3c6',.046,n=12)
 post((-.165,.061,.129),(.101,.063,.144),.006,'77654f')
 post((-.167,.061,.109),(.101,.063,.121),.006,'b5885c')
with model('canteenTable'):
 corner(0,.708,0,2.391,.073,.947,'d1ac7e',.028)
 for s in [-1,1]:
  post((s*.913,.083,0),(s*.913,.704,0),.044,'778783')
  post((s*.913,.047,.426),(s*.913,.047,-.426),.031,iron)
  for k in range(3):
   attach('chairA',(k-1)*.736,.023,s*.794,0 if s==1 else pi)
   for q in (-1,1):
    for t in (-1,1):cyl((k-1)*.736+q*.202,.015,s*.794+t*.18,.027,.034,'463e38',n=8)
 attach('bottle',.321,.748,.098)
 box(-.241,.811,0,.167,.142,.119,walnut)
 for j in range(14):
  x=-.278+j*.006
  post((x,.796,0),(x+U(-.04,.045),1.016,U(-.022,.023)),.004,pick([ivory,wood]),n=5)
 solid(0,0,2.416,.976,0,.762)
with model('waterStation'):
 corner(0,.609,0,.879,1.217,.517,'c0bfb0',.044,True)
 box(0,.899,.261,.592,.431,.052,iron)
 for s in [-1,1]:
  box(s*.13,1.054,.304,.096,.096,.044,white)
  box(s*.13,1.056,.351,.073,.04,.021,red if s<0 else '578eb4')
  cyl(s*.13,.919,.332,.017,.112,'7d8985',n=8)
 corner(0,.681,.322,.728,.051,.24,'7a8985')
 for k in range(7):box(0,.186+.052*k,.258,.692,.027,.016,'495752')
 for k in range(8):cyl(-.264,1.211+.024*k,0,.067,.113,'e9ebe3',.08)
with model('mealTicket'):
 corner(0,.869,0,1.05,1.738,.621,'909f98',.061,True)
 box(0,1.116,.313,.936,1.124,.046,'253c43')
 for j in range(5):
  for i in range(4):
   x=-.311+.207*i;y=.798+.149*j
   corner(x,y,.361,.176,.127,.044,pick([white,'fee89a','dfc574']),.016)
   box(x,y+.017,.386,.114,.014,.012,staff)
   box(x,y-.017,.386,.077,.014,.012,iron)
 box(0,.441,.327,.778,.141,.057,iron)
 box(.259,.637,.369,.28,.087,.048,white)
 word('食 券',0,1.561,.358,.45,.122,white)
with model('kitchenBay'):
 # Steel serving hatch. The glass deflector stops above the tray, leaving
 # a hand-through and 370 mm between the cold surface and the lower rail.
 corner(0,.526,.053,4.782,1.029,1.021,'778783',.017,True)
 corner(0,1.051,.139,4.836,.081,1.186,'b0b2a9')
 for i in range(5):
  X=(i-2)*.926
  corner(X,.561,.58,.879,.753,.023,'b9bcb2')
  box(X,.791,.601,.243,.036,.039,iron)
  colour=pick(['dbaa59','6e9a50','c7763c','8d6943'])
  if i in (0,4):
   for j in range(6):
    h=1.093+j*.029
    cyl(X,h,.128,.092,.045,'e7e8d9',.146,20)
    cyl(X,h+.04,.128,.148,.009,'64928a',n=20)
   cyl(X,1.282,.128,.142,.008,ivory,n=20)
   for k in range(2):
    for j in range(4):cyl(X+.252*(k*2-1),1.094+.045*j,.329,.049,.091,'edf0da',.061,n=13)
  else:
   corner(X,1.121,.027,.844,.06,.737,'879693',.038)
   corner(X,1.154,.019,.776,.023,.687,'c3ccc6',.036)
   corner(X,1.167,.026,.723,.02,.626,colour,.035)
   for k in range(31):
    x=X+.309*sin(1.813*k);z=.034+.251*cos(2.421*k)
    ball(x,1.184,z,.037,.023,.036,['b47234','87a45d','e0a14e','f3d180'][k%4],7,5,.196)
   # A ladle rests on the back rim.
   post((X-.057,1.183,-.172),(X+.175,1.292,-.534),.013,'dce8e9',n=8)
   ball(X-.057,1.178,-.172,.081,.038,.082,'748588',11,6)
   post((X+.114,1.264,-.442),(X+.179,1.295,-.543),.022,'334954',n=8)
 for s in [-1,1]:box(2.376*s,1.534,.456,.077,2.997,.068,iron)
 box(0,1.812,.604,4.843,.062,.514,'dae4d9')
 box(0,1.771,.719,3.971,.034,.042,'ffffee')
 attach(pane(4.634,.337),0,1.627,.724)
 box(0,1.458,.724,4.741,.032,.035,'718583')
 for s in (-1,1):
  post((s*2.37,1.463,.46),(s*2.37,1.465,.751),.019,'778783')
 # Polished runners with an opening for tickets, and cutlery at the end.
 for q in range(3):
  post((-2.391,1.111,.509+.092*q),(2.391,1.111,.509+.092*q),.014,'cad4ce')
 for i in range(7):
  corner(-1.908,1.142+i*.021,.497,.442,.018,.337,'924c39',.019)
 corner(1.971,1.162,.541,.247,.131,.159,'477774',.016)
 box(1.969,1.229,.536,.16,.003,.021,'172d2d')
 pressWord('食券',1.972,1.164,.624,.124,.062,ivory)
 for j in range(2):
  x=(j-.5)*1.916
  corner(x,1.038,-1.669,1.847,.123,.794,'9ea89f')
  solid(x,-1.669,1.844,.793,.942,.567)
  cyl(x,1.084,-1.667,.286,.361,'b5b9b0',n=20)
  cyl(x,1.421,-1.664,.311,.073,'889391',.161,21)
  cyl(x,1.497,-1.667,.054,.039,iron)
  glow(x,1.699,.631,2.98,.511)
with model('messHall'):
 # Local z=+5.29 is on the corridor. Keep both the centre aisle and counter clear.
 box(0,.011,.008,23.805,.032,10.261,'d2c8b2')
 pad(0,.008,23.805,10.261,.049)
 for j in range(40):box(-11.69+.595*j,.027,.041,.006,.007,10.097,'989b8f')
 for j in range(18):box(0,.027,-4.942+.583*j,23.644,.007,.006,'989b8f')
 for j,title in enumerate(['日替定食   480','親子丼   430','うどん   340','カレー   390']):
  x=-7.501+j*4.991
  attach('kitchenBay',x,.008,-3.198)
  if j==3:attach('lunchTray',x,1.133,-2.637)
  board(title,x,2.463,-2.728,3.426,.681,[staff,'a45439','435774',staff][j])
  for s in [-1,1]:box(x+s*1.118,2.987,-2.75,.03,.771,.03,iron)
 for X in [-9.433,-5.813,-2.346,2.289,5.893,9.396]:
  for j in range(2):attach('canteenTable',X,.012,.334+j*2.789)
  for Z in [-3.9,-1.644,.974,3.572]:attach('schoolLight',X,3.217,Z)
 attach('waterStation',11.247,.014,-2.616)
 attach('mealTicket',-11.234,.015,-2.493)
 attach('mealTicket',-11.352,.018,3.486,pi/2)
 for x in [-7.137,7.145]:attach('schoolMeals' if x<0 else 'schoolClubs',x,0,5.008,pi)
 attach('roundClock',.018,2.554,-3.671)
 post((0,2.781,-3.699),(0,3.319,-3.699),.026,iron)
with model('medRoom'):
 for j in range(3):
  x=-3.623+j*2.767
  bedding(x,-2.628,'a2c6c0')
  box(x,.096,-2.574,1.423,.194,2.273,'b4bbb4')
  post((x-1.102,2.611,-3.986),(x-1.102,2.612,-.765),.021,'87908b')
  for k in range(19):box(x-1.102+.029*sin(k*2.131),1.393,-4.023+.069*k,.039,2.37,.076,coat('c9e1d3',fabric))
  solid(x-1.097,-3.391,.096,1.277,.15,2.364)
 for X in [-3.944,2.992]:
  desk(X,1.409);attach('dailyBooks',X+.262,.762,1.249)
  attach('schoolLight',X,3.255,1.346)
 for X in [-3.166,0,3.58]:attach('schoolLight',X,3.261,-2.911)
 attach('bulletin',0,0,-4.964);attach('waterStation',4.637,.022,3.996,-pi/2)
 attach('cubbies',.114,.017,-4.636)
with model('staffRoom'):
 for i in range(3):
  for j in range(3):
   x=(i-1)*3.11;z=-2.617+2.107*j
   desk(x,z);attach('schoolLight',x,3.243,z)
   corner(x-.391,1.013,z-.223,.474,.338,.078,iron)
   box(x-.392,1.016,z-.17,.418,.277,.021,glass)
   box(x-.39,.863,z-.241,.061,.264,.072,iron)
   attach('bottle',x+.509,.765,z-.193)
 for j in range(3):attach('bookshelf1',-3.224+j*3.258,0,-4.799)
 attach('bulletin',3.387,.07,4.998,pi)
 attach('returnCart',-2.691,.031,3.94,pi/2)
with model('photoClub'):
 box(0,.006,0,7.844,.028,10.261,'c0b491')
 for s in [-1,1]:
  attach('tripod',s*2.357,.025,-2.411,s*.181)
  attach('parasol',s*2.718,.041,-.666,s*.752)
  attach('schoolLight',s*2.137,3.193,-2.529)
  attach('schoolLight',s*2.137,3.193,1.779)
 attach('readingDesk',0,.029,1.308)
 for j in range(3):attach('twinLens',-.851+.713*j,.839,1.388,.32*j)
 for k in range(2):
  h=2.323-.789*k
  solid(.074,-4.553,6.64,.112,h-.196,.472)
  post((-3.496,h+.221,-4.582),(3.491,h+.221,-4.582),.017,walnut)
  for j in range(8):
   X=-2.97+.87*j
   localPrint(X,h,-4.538,.497,.39,(k+j)%4)
   box(X,h+.197,-4.482,.041,.108,.023,wood)
 attach('cubbies',0,.013,-4.249)
with model('broadcastRoom'):
 for x in [-2.011,2.011]:
  desk(x,0)
  for z in [-2.674,.894,3.214]:attach('schoolLight',x,3.289,z)
  corner(x,1.148,-.193,.037,.761,.038,iron)
  post((x,1.491,-.212),(x+.123,1.628,.107),.054,iron)
  attach('bookshelf0',x,.042,-4.714)
  corner(x+.531,1.033,-.149,.393,.513,.279,'23303b')
  post((x+.531,1.053,-.04),(x+.531,1.053,.021),.103,iron)
 attach('schoolClubs',-2,.029,5.129,pi)

# Sculpture study: angle the stands into a loose semicircle, leaving a clear aisle.
with model('brushes'):
 cyl(0,0,0,.069,.113,'8a9c98',n=16)
 cyl(0,.107,0,.072,.012,'ccd1ba',n=16)
 cyl(0,.119,0,.063,.002,iron)
 for i in range(12):
  a=i*2.4;u=cos(a);v=sin(a);h=U(.179,.273)
  b=(u*.016,.026,v*.016);p=(u*.086,h,v*.086)
  post(b,p,.006,pick([wood,staff,red,iron,cedar]),n=6)
  post(p,(u*.092,h+.023,v*.092),.007,'aab7b0',n=6)
  post((u*.092,h+.022,v*.092),(u*.102,h+.06,v*.102),.011,pick([walnut,oak,'475148']),.003,7)
for v in range(3):
 with model('painting'+str(v)):
  for s in [-1,1]:
   post((s*.341,.007,.236),(s*.056,1.831,-.177),.03,cedar,n=6)
   box(0,.688,.137,.811,.046,.116,wood)
  post((0,.01,-.473),(0,1.379,-.032),.029,wood)
  box(0,.402,-.012,.518,.058,.064,cedar)
  box(0,1.125,.084,.752,.832,.049,'d8cca5')
  box(0,1.125,.116,.722,.803,.024,'ecdfc9')
  box(0,1.558,.126,.224,.046,.094,pine)
  box(0,.723,.161,.882,.043,.143,pine)
  if v<2:
   # Study of the jug and fruit below: broken brush dabs, not an image plane.
   for j in range(110):
    x=U(-.302,.292);z=1.135+U(-.326,.302)
    c=pick(['597f85','94bcb4','669a93']) if z>1.023 else pick(['cda472','c2b798','ccb88e'])
    if v or x<.134:box(x,z,.138+j*.00006,.091,.063,.009,c,roll=U(-.517,.314))
   post((-.097,1.179,.151),(-.097,1.179,.161),.107,'dfbe91',n=23)
   box(-.096,1.296,.164,.109,.154,.013,'dfbe91',roll=.016)
   box(-.096,1.371,.174,.144,.023,.012,'997949')
   for j in range(4):
    post((.073+j*.043,1.014+.034*(j%2),.151+j*.007),(.073+j*.043,1.014+.034*(j%2),.161+j*.007),.064,pick(['b73b2b','c77142','ad432d']),n=15)
  for j,c in enumerate([red,staff,ivory,bookBlue,gold]):cyl(-.17+j*.066,.746,.185,.024,.061,c,n=8)
  solid(0,-.087,.801,.727,.043,1.787)
with model('artRoom'):
 for j,(x,z,a) in enumerate([(-2.112,-1.493,.657),(1.954,-1.387,-.66),(-1.208,.477,.341),(1.083,.659,-.3),(-1.983,2.604,.461),(1.986,2.555,-.38)]):
  attach('painting'+str(j%3),x,.02,z,a)
  attach('classChair',x+.828*sin(a),.017,z+.828*cos(a),a+.15)
 for x in [-2.373,0,2.373]:
  for z in [-3.491,-.239,3.728]:attach('schoolLight',x,3.227,z)
 corner(0,.442,-3.424,1.336,.848,1.036,coat('cbaf85',grainY),.038,True)
 corner(0,.871,-3.424,1.481,.083,1.194,wood)
 box(.01,.926,-3.42,1.29,.03,1.06,coat('9cbaa9',fabric),a=.084)
 box(.523,.644,-3.42,.044,.61,1.079,coat('a1b0a3',fabric),tilt=.093)
 cyl(-.258,.944,-3.514,.135,.057,oak,.163)
 ball(-.258,1.187,-3.514,.239,.249,.236,'d3b78f',19,12)
 cyl(-.258,1.331,-3.514,.118,.232,'dfbf8f',.092,24)
 cyl(-.258,1.535,-3.514,.132,.027,'b6834a',n=24)
 cyl(-.258,1.563,-3.514,.09,.003,walnut)
 for j in range(5):
  a=j*2.395;x=.251+.141*cos(a);z=-3.314+.151*sin(a)
  ball(x,1.041,z,.103,.104,.099,pick([red,'ea8042','c94530']),11,8,.04)
  post((x,1.118,z),(x+.012,1.155,z+.014),.006,walnut)
 for s in [-1,1]:
  corner(s*3.62,.443,.274,.521,.819,7.987,'8b7357',.02,True)
  box(s*3.62,.877,.274,.597,.083,8.101,cedar)
  for j in range(6):
   z=-3.072+1.325*j
   if j%2:attach('brushes',s*3.617,.919,z)
   else:attach('dailyBooks',s*3.614,.927,z,pi/2)
  attach('pot0',s*3.592,.919,4.036)
  attach('schoolPrints' if s==1 else 'schoolClubs',s*2.272,.205,4.983,pi)
