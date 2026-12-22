"""A steam-era sawmill on the western goods siding. A few old metres of
the works tramway still lead from the log yard into the timber store.
"""
millSeed=random.getstate();random.seed(90336)

def drying():
 wood=['cf9759','be8649','c99b68','ae7947','d7a769','cd8d4f']
 with model('sugiBoards'):
  for i in (-1,1):
   box(0,.054,i*1.331,1.237,.109,.103,walnut)
  for j in range(10):
   z=U(-.027,.023);y=.156+j*.098
   for k in range(6):
    X=(k-2.5)*.191
    C=pick(wood)
    box(X,y,z+U(-.033,.024),.188,.091,3.796,coat(C,timber))
   if j%5==0:
    for r in range(2):box((r-.5)*.699,y,1.972,.069,.029,.005,'8b4533')
  for s in [-1,1]:
   for x in [-.584,.584]:box(x,.596,1.315*s,.009,.963,.046,'37605b')
   box(0,1.087,1.315*s,1.167,.014,.046,'405f5b')
   box(0,.115,1.315*s,1.168,.01,.046,'32565b')
  box(-.339,.622,1.935,.075,.108,.082,'ae7947')
  box(-.339,.622,1.979,.217,.137,.005,'f5e6bb')
  word('杉一等',-.342,.628,1.988,.163,.044,'3c3835')
  solid(0,0,1.171,3.898,.006,1.086)
 for t in range(2):
  with model('rawSugi'+str(t)):
   for q in [-1,1]:
    box(0,.077,q*1.512,2.381,.153,.183,'905a36')
    for s in [-1,1]:
     box(q*1.103,.411,s*1.511,.091,.731,.091,'594e42')
     box(q*1.103,.774,s*1.511,.099,.066,.103,'ad5d35')
   for j in range(4+t):
    for k in range(6-j):
     x=(k-(5-j)*.5)*.346
     y=.316+j*.292;z=U(-.046,.048)
     rad=U(.154,.18)
     L=2.093+U(-.093,.107)
     post((x,y,z-L),(x,y,z+L),rad,coat(pick(['634435','885034','88573c','644635']),bark),rad*.977,12)
     for s in [-1,1]:
      Z=z+s*L
      # Carry a continuous radial distance from the off-centre pith to
      # the bark. Close views show uneven tree rings rather than a target.
      v=[(x-.012,y+.008,Z+s*.004)]
      for m in range(16):
       t=2*pi*m/16
       v.append((x+rad*.894*cos(t),y+rad*.895*sin(t),Z+s*.004))
      P.geo(v,[(0,1+m,1+(m+1)%16) if s>0 else (0,1+(m+1)%16,1+m) for m in range(16)],
            coat(pick(['d5a16b','d49c63','cf955e','d6a16b']),50.442),1)
      P.tags[-17]=50.014
      if k%2==0:post((x+.038,y+.059,Z+.008*s),(x+.127,y+.027,Z+.01*s),.008,'ad382e',n=6)
   solid(0,0,2.311,4.298,.008,1.337+t*.292)
 with model('railDolly'):
  for s in [-1,1]:
   # The flanges run on the inside of each rail.
   for q in [-1,1]:
    x=q*.788
    post((x,.124,s*.222),(x,.124,s*.367),.121,iron,n=16)
    post((x,.124,s*.221),(x,.124,s*.251),.139,'5c605a',n=18)
    post((x,.124,s*.364),(x,.124,s*.399),.059,'959383',n=9)
   box(0,.259,s*.409,2.281,.221,.091,'6d5135')
   box(0,.319,s*.461,2.312,.047,.031,'404749')
   for x in [-.792,.792]:
    box(x,.513,s*.505,.053,.437,.069,iron)
  for j in range(11):
   box((j-5)*.202,.409,0,.199,.089,1.064,coat(pick(wood),timber))
  for j in range(2):
   for k in range(6):
    box(.012,.51+j*.118,(k-2.5)*.139,2.346+U(-.086,.104),.112,.133,coat(pick(wood),timber))
  solid(0,0,2.441,1.077,.036,.741)
 with model('sugiRack'):
  for i in [-1,1]:
   box(i*.81,.046,0,.115,.091,1.712,iron)
   box(i*.81,1.431,-.137,.112,2.818,.112,'405655')
   for k in range(4):
    box(i*.81,.306+k*.692,0,.099,.096,1.613,'8c6e39')
  for k in range(4):
   for s in [-1,1]:
    for j in range(4-k%2):
     for l in range(3):
      box(U(-.14,.15),.398+k*.692+j*.103,s*.413+(l-1)*.146,3.862+U(-.07,.196),.096,.14,coat(pick(wood),timber))
  solid(0,0,4.173,1.653,.014,2.771)
 with model('sugiStool'):
  # The result of the work is for sale in front: slab bench, bevelled
  # trestles, four small crates and a sample of pale untreated hinoki.
  for s in [-1,1]:
   box(s*.627,.217,0,.143,.424,.388,coat('ab7848',grainY))
   box(s*.627,.044,0,.334,.076,.494,walnut)
   post((.32*s,.402,0),(.619*s,.132,0),.038,'a57745')
  corner(0,.453,0,1.863,.078,.469,coat('ce9962',timber),.02)
  for j in range(4):box(0,.494,(j-1.5)*.096,1.745,.003,.002,'a06d40')
  box(.44,.509,0,.286,.032,.211,'e9dcb4')
  solid(0,0,1.872,.496,.008,.536)
drying()

def lift():
 with model('forklift'):
  ochre='d89431';hydro='374442';seat='3d3934'
  box(0,.355,.051,1.014,.38,1.917,hydro)
  corner(0,.591,-.142,1.064,.47,1.716,coat(ochre,enamel),.097)
  corner(0,.847,-.829,1.163,.561,.549,coat('dc9434',enamel),.084)
  corner(0,.529,-.891,1.098,.194,.466,'34443f',.062)
  box(0,.859,-1.111,.599,.256,.021,'364442')
  for i in range(5):box(0,.76+i*.047,-1.126,.563,.013,.016,'72837d')
  word('ＳＵＧＩ',0,1.061,-1.115,.421,.08,'382f2c',pi)
  for s in [-1,1]:
   for z,r in [(-.736,.225),(.651,.307)]:
    for u,d,v,col in [(.368,.194,r,'292e2e'),(.556,.039,r*.59,'c9b17f'),(.589,.012,r*.49,'5b635b'),(.598,.033,r*.252,'d1a65c')]:
     post((u*s,r,z),((u+d)*s,r,z),v,col,n=26 if u<.59 else 11)
    for j in range(5):
     y=r+.091*sin(2*pi*j/5);p=z+.091*cos(2*pi*j/5)
     post((s*.585,y,p),(s*.611,y,p),.014,'4c514d',n=6)
   for dz in [-.618,.617]:
    post((s*.459,.689,dz),(s*.483,1.924,dz*.804),.046,hydro,n=6)
   box(s*.48,1.914,-.037,.087,.081,1.208,hydro)
   corner(s*.427,1.414,-.659,.167,.082,.143,'a84431')
   corner(s*.435,1.84,.628,.141,.081,.111,'fff2c4')
   word('15',s*.547,.664,-.171,.238,.143,'292f32',s*pi/2)
   box(s*.391,1.181,.904,.094,2.248,.126,hydro)
   box(s*.329,1.211,.971,.047,2.176,.113,'778680')
   cyl(s*.228,.487,.916,.054,1.479,'b6bfbe')
   cyl(s*.228,.241,.916,.073,.713,'3c5a53')
   box(s*.341,.476,1.111,.079,.781,.069,hydro)
   box(s*.341,.126,1.667,.103,.068,1.167,'454e4e')
   for k in range(5):box(s*.389,1.184+k*.187,.979,.079,.082,.014,'dfaa3c')
  for j in range(7):box((j-3)*.144,1.945,-.068,.047,.048,1.129,hydro)
  box(0,2.274,.913,.816,.093,.161,hydro)
  box(0,1.861,.945,.532,.086,.074,hydro)
  box(0,.39,1.046,.963,.188,.098,'64716a')
  for y in [.315,.809,1.227]:box(0,y,1.067,1.091,.063,.054,'405248')
  for x in [-.502,-.18,.18,.502]:box(x,.791,1.064,.051,.89,.046,'36443c')
  cyl(-.347,1.967,-.438,.067,.123,'f0963f',.057,n=10)
  corner(0,.917,-.076,.548,.125,.569,seat,.044)
  corner(0,1.169,-.368,.611,.541,.128,seat,.047)
  post((0,.787,.58),(0,1.258,.359),.026,hydro,n=7)
  for j in range(14):
   def rim(i):return (.211*cos(pi*i/7),1.266+.051*sin(pi*i/7),.359+.198*sin(pi*i/7))
   post(rim(j),rim(j+1),.014,seat,n=5)
   if j%5==0:post((0,1.258,.359),rim(j),.012,hydro,n=5)
  for j in range(3):
   x=-.361+j*.073
   post((x,.716,.417),(x,1.093+.035*j,.179),.012,hydro)
   ball(x,1.093+.035*j,.179,.024,.037,.024,seat)
  solid(0,0,1.233,2.201,0,2.281)
  solid(0,1.667,.801,1.183,0,.227)
lift()


def sugimoto():
 postC='664737';cedar='805436';rust='884a39';slateC='46595c';green='325550'
 # Saw teeth are vertical on the north. Daylight enters through two
 # rows of high shed windows, visible from the stock below.
 with model('sawHall'):
  for row in range(2):
   z=(row-.5)*5.206
   pitch=.349
   L=5.781
   box(0,5.503,z,21.864,.137,L,'475957',tilt=pitch)
   for k in range(74):box((k-36.5)*.294,5.589,z,.052,.059,L,coat('607471',metal),tilt=pitch)
   panes(0,5.477,z-2.594,20.744,1.882,'475751',True)
   for s in [-1,1]:
    x=s*10.412
    P.geo([(x,4.504,z-2.661),(x,4.504,z+2.641),(x,6.409,z-2.661)],[(0,1,2)],'a9916c')
    box(x,5.491,z,.131,.224,L,'5d493c',tilt=pitch)
    for k in range(14):
     h=1.797-k*.128
     box(x+s*.016,4.493+h*.5,z-2.539+k*.366,.081,h,.048,cedar)
    box(x,5.34,z-2.614,.121,2.066,.159,slateC)
   for k in range(6):
    x=(k-2.5)*4.14
    box(x,5.432,z-2.587,.133,1.938,.148,postC)
    box(x,5.351,z-.021,.139,.152,5.478,postC,tilt=pitch)
    box(x,4.337,z,.183,.204,5.217,cedar)
    post((x,4.428,z+1.103),(x,5.854,z-1.907),.048,postC,n=5)
   box(0,6.449,z-2.614,21.863,.193,.109,'617572')
   box(0,4.476,z+2.62,21.47,.177,.163,slateC)
  for z in (-5.143,5.136):
   for k in range(6):
    x=(k-2.5)*4.14
    box(x,2.249,z,.229,4.511,.21,coat(postC,grainY),True)
    box(x,.281,z,.381,.584,.364,'827e73')
    for q in [-1,1]:
     if abs(x+q)<10.641:post((x,3.261,z),(x+q*1.176,4.349,z),.067,cedar,n=6)
   for h in [3.926,4.421]:box(0,h,z,21.036,.196,.181,postC)
  box(0,2.08,-5.211,20.823,4.186,.112,'a68355',True)
  for k in range(93):
   x=(k-46)*.223
   box(x,2.081,-5.212,.212,4.129,.177,coat(pick(['905c3a','95674a','79533b','845c41']),grainY))
  for h in [.244,1.379,3.106,3.887]:
   box(0,h,-5.185,20.831,.106,.214,postC)
  for s in [-1,1]:
   x=s*10.376
   box(x,2.208,0,.124,4.469,10.314,'a79c7d',True)
   for z in [-3.871,-1.277,1.277,3.871]:
    windowSide(x+.086*s,2.821,z,2.422,1.624,'694b39')
   for h in [.268,1.923]:box(x,h,0,.227,.149,10.517,postC)
   for j in range(42):
    box(x+.079*s,1.103,(j-20.5)*.241,.069,1.569,.227,coat(pick(['815e44','8a5c3d','6d4b3a']),grainY))
   solid(x,5.441,.153,.153,0,4.487)
   post((x,.083,5.441),(x,4.487,5.441),.071,'607169',n=9)
   for y in [.416,1.361,2.306,3.818]:cyl(x,y,5.441,.081,.052,'6c5641')
  for k in range(5):
   x=(k-2)*4.14
   # Roll-up shutters, the west two still locked.
   N=[39,39,9,6,10][k]
   for j in range(N):
    H=3.844-j*.098
    box(x,H,5.21,3.968,.099,.066,'717e76' if j%2 else '738279')
    box(x,H+.043,5.251,3.96,.007,.017,'556a63')
   box(x,3.824-N*.098,5.233,3.969,.086,.104,'576860')
   if k<2:
    solid(x,5.19,4.029,.117,0,3.89)
    for q in [-1,1]:box(x+q*.986,.637,5.261,.248,.053,.077,iron)
    word('第'+('一' if k==0 else '二')+'倉庫',x,2.089,5.274,2.043,.429,'f0e3c2')
    for y in [.792,.858]:box(x,y,5.261,3.986,.036,.02,'cbb992')
   else:
    glow(x,3.491,.498,4.827,1.683,1)
    box(x,3.893,.501,2.537,.116,.249,'8b938e')
    for q in [-1,1]:
     box(x,3.815,.501+q*.056,2.519,.048,.039,'fffcee')
     post((x+q*.935,3.897,.501),(x+q*.935,5.883,.501),.013,'625649')
  for k in range(6):
   x=(k-2.5)*4.146
   box(x,4.164,5.743,.133,.188,1.336,cedar,tilt=.12)
   post((x,3.541,5.193),(x,4.084,6.114),.041,'75553d',n=5)
  box(0,4.187,5.846,21.794,.083,1.374,green,tilt=.12)
  box(0,4.101,6.538,21.897,.12,.108,'515f55')
  # Old enamel sign with a stacked timber crest, balanced above the eave.
  for x in [-3.775,-1.246,1.246,3.775]:box(x,4.846,4.412,.101,1.742,.114,postC)
  box(0,5.483,4.521,8.46,1.377,.181,'77452e')
  corner(0,5.482,4.644,8.339,1.273,.11,'274b4a',.067)
  frame(0,5.481,4.705,8.247,1.181,.024,.021,'d1ae67')
  word('杉 本 製 材 所',.578,5.55,4.744,6.206,.664,'ede7ca')
  word('S U G I M O T O     L U M B E R   ・   A O N I W A',.578,5.061,4.744,5.816,.097,'ddbf91')
  for j in range(3):
   x=-3.244+.224*cos(pi/2+2*pi*j/3);h=5.491+.224*sin(pi/2+2*pi*j/3)
   post((x,h,4.719),(x,h,4.779),.189,'d8af68',n=18)
   post((x,h,4.779),(x,h,4.79),.112,'335951',n=18)
  for x in [-3.323,0,3.323]:
   post((x,5.966,4.647),(x,6.413,5.364),.032,'41514d')
   cyl(x,6.29,5.364,.172,.156,'375651',.072)
   cyl(x,6.273,5.364,.143,.022,'ffe5af')
   glow(x,6.13,5.381,2.671,1.426,1)
  # Blackened bands on the partition, painted safety board and a rack
  # of helmets at the loading entrance.
  for k in range(33):
   box(-2.023,1.944,-4.949+k*.309,.044,3.739,.292,coat(pick(['966e4f','987459','906749']),grainY))
  for j in range(3):box(-1.986,.267+j*1.624,0,.076,.112,10.314,'735037')
  board('安 全 第 一',-2.06,2.585,5.381,1.456,.462,'356051')
  frame(-2.06,1.786,5.317,1.107,1.028,.067,.084,wood)
  box(-2.06,1.788,5.317,1.034,.969,.069,'805336')
  for j in range(3):
   X=-2.403+j*.343
   cyl(X,1.762,5.541,.138,.026,'47453c',n=13)
   c=['e2a238','e1d7b8','f1b543'][j]
   ball(X,1.843,5.533,.139,.099,.128,c,12,5)
   cyl(X,1.793,5.552,.161,.019,c,n=17)
   box(X,1.911,5.565,.031,.079,.18,c)
   box(X,1.596,5.362,.206,.074,.008,'dfcfac')
  solid(-2.061,5.418,1.078,.484,1.429,.626)
  # A real divide: one stock room cannot be reached through a steel shutter.
  box(-2.098,1.923,.001,.132,3.827,10.227,'9c7151',True)
  for x in [.17,4.391,8.417]:
   attach('sugiRack',x,0,-3.951)
   attach('sugiRack',x,0,-1.007)
  for x in [1.33,7.151]:
   attach('sugiBoards',x,0,2.298)
   attach('sugiBoards',x,1.103,2.298)
 place('sawHall',-152.114,.019,10.313)
 plan['blocks'].append(['sawHall',-152.114,10.313,20.88,10.42])
 plan['shelter'].append([-152.114,10.313,20.88,10.42,0,4.394])
sugimoto()


def office():
 woodC='6c4834';jadeC='306461'
 with model('lumberOffice'):
  w=7.611;D=7.443
  box(0,1.697,-D*.5,w,3.447,D,'d1c7a3',True)
  box(0,.183,-D*.5,w+.123,.412,D+.226,'877f6f')
  gable(w,D,3.461,'485459')
  for x in [-3.798,1.449,3.707]:
   box(x,1.734,.047,.136,3.469,.131,woodC)
  for q in [-1,1]:
   X=q*3.853
   for j in range(27):
    box(X,.783,-.129-.276*j,.071,.843,.264,coat(pick(['926647','835437','7a5238']),grainY))
   for z in [-1.979,-5.581]:windowSide(X,1.945,z,2.582,1.486,woodC)
   for y in [1.188,2.772]:box(X,y,-D*.5,.176,.113,D+.067,woodC)
   for j in range(3):box(X,1.497,-.049-j*3.626,.152,2.946,.112,woodC)
  for j in range(31):box(-3.655+j*.163,.69,.142,.157,.592,.087,coat(pick(['916743','885936','8b5f3c']),grainY))
  for k in range(2):
   x=-2.373+k*2.425
   panes(x,1.687,.204,2.312,1.362,woodC,True)
   for t in range(6):box(x-.946+t*.378,1.704,.312,.042,1.387,.062,'97653d')
   for t in range(2):box(x,1.511+t*.211,.312,2.406,.077,.071,'8b5635')
   box(x,1.009,.363,2.391,.081,.328,woodC)
   solid(x,.284,2.398,.476,.972,1.441)
  for j in range(2):
   X=2.088+j*.847
   box(X,1.181,.098,.814,2.227,.127,'7f4a32')
   panes(X,1.42,.168,.789,1.519,woodC,True)
   for q in range(6):box(X-.311+q*.124,1.436,.219,.026,1.536,.025,'744a2e')
   for q in range(4):box(X,.217+q*.104,.182,.637,.023,.026,'bc8c5b')
   box(X+.343-.694*j,1.092,.266,.046,.221,.062,'cfaf7a')
  corner(2.469,.036,.434,1.884,.063,.611,'857967')
  solid(2.476,.147,1.779,.279,.07,2.244)
  box(.021,2.441,.681,w+.357,.123,1.566,jadeC,tilt=.159)
  for j in range(38):
   box((j-18.5)*.208,2.519,.686,.038,.047,1.568,'557770',tilt=.159)
  box(0,2.331,1.459,w+.456,.14,.121,'47625c')
  board('杉 本 木 材',-.811,3.026,.191,4.077,.651,'734735','f7e8bf')
  board('事 務 所',2.572,3.024,.173,1.926,.628,jadeC)
  for x in [-3.787,-.084,3.76]:
   box(x,1.175,1.33,.138,2.369,.144,woodC,True)
   corner(x,.141,1.331,.221,.311,.235,'736c5a')
   post((x,1.801,1.347),(x,2.441,.548),.044,'925d36')
  for x in [-2.141,2.441]:
   box(x,2.29,.963,.91,.061,.117,'fff2c4')
   glow(x,2.214,.957,2.879,.939,1)
  box(1.157,1.537,.189,.476,1.569,.081,'74513e')
  for k,ch in enumerate('営業中'):word(ch,1.157,1.97-.417*k,.252,.297,.353,white)
  attach('sugiStool',-2.038,0,.811)
  attach('pot1',.461,.004,.803)
  attach('airCabinet',3.944,.431,-2.031,pi/2)
  attach('wallAc',-3.442,.011,-7.828,pi)
  # Firewatch pail with wire handle and a manually painted front.
  cyl(3.528,.041,.441,.122,.267,'a33d32',.163,n=15)
  cyl(3.528,.304,.441,.177,.019,'af3f31',n=16)
  cyl(3.528,.319,.441,.145,.006,'503d32')
  word('消火',3.528,.191,.607,.178,.079,ivory)
  for k in range(12):
   def handle(j):return (3.528+.159*cos(j*pi/12),.283+.146*sin(j*pi/12),.449)
   post(handle(k),handle(k+1),.005,'333f44',n=5)
  solid(3.528,.441,.358,.374,0,.387)
 place('lumberOffice',-127.917,.017,13.716)
 plan['blocks'].append(['lumberOffice',-127.917,9.995,7.611,7.443])
office()

def timberYard():
 # Shallow, buried steel rails held at 600 mm gauge. They stop against
 # a separate buffer on either end, not a spur onto the passenger line.
 with model('roadSawYard'):
  flat(-143.11,.015,14.584,40.242,18.898,coat('b1a28b',48))
  flat(-151.976,.019,11.401,21.011,12.492,coat('9a9a90',asphalt))
  flat(-127.791,.017,11.214,8.191,10.156,'bcb49e')
  for j in range(16):flat(-143.91+j*1.311,.021,16.694,1.281,.772,'a2998b')
  for x in [-141.037,-128.127]:
   flat(x,.019,23.947,4.868,9.857,'85827e')
  flat(-148.114,.021,19.272,29.473,1.32,'726c60')
  for j in range(52):box(-162.576+j*.567,.032,19.272,.12,.029,1.114,'7c583a')
  for t in [-1,1]:
   box(-148.116,.054,19.272+t*.326,29.287,.041,.052,'3e4742')
   box(-148.116,.075,19.272+t*.326,29.314,.012,.061,'969996')
  for j in range(26):
   for q in [-1,1]:cyl(-162.557+j*1.134,.045,19.272+.413*q,.031,.018,'514d43',n=6)
  for x in [-162.519,-133.705]:
   for s in [-1,1]:box(x,.215,19.272+.317*s,.1,.371,.089,'4c4c45')
   box(x,.401,19.272,.102,.153,.906,'71533c')
   solid(x,19.272,.146,.954,0,.496)
  line=[[-165.836,26.481],[-157.442,26.514],[-153.117,26.131],[-146.56,25.914],[-139.78,26.429],[-132.31,26.25],[-126.671,26.227],[-121.152,26.365]]
  weave(1.937,line,.024)
  plan['alleys'].append(['木材行小路',1.937,line])
 place('roadSawYard',0,0,0)
 place('railDolly',-144.427,.079,19.272)
 for x,z,a in [(-160.302,21.924,.034),(-157.842,21.934,-.008),(-155.17,21.922,.017),(-133.486,10.261,0)]:
  place('rawSugi0' if x< -160 or x> -141 else 'rawSugi1',x,.014,z,a)
 place('sugiRack',-137.118,.014,6.069)
 for x in [-139.074,-137.649,-136.193]:
  place('sugiBoards',x,.017,11.802)
  if x< -137:place('sugiBoards',x,1.111,11.802)
 for x in [-161.024,-156.44]:
  place('sugiBoards',x,.014,17.047,pi/2)
 place('forklift',-149.611,.018,21.546,1.282)
 place('car7',-128.086,.018,19.991,-.114)
 plan['walls'].append([-128.086,19.991,1.921,3.662,.014,1.76])
 for x,z in [(-126.143,15.934),(-125.472,15.71)]:
  place('cycleInk',x,.019,z,pi/2+.032)
 place('sugiStool',-130.34,.014,17.358)
 for x in [-164.196,-153.081,-149.878,-135.882,-124.084]:
  if x in [-164.196,-124.084]:place('tree0',x,.002,23.768,2.05)
  else:place('gardenPathLight',x,.009,23.888)
  place('meadow1',x,.017,23.84)
 for j in range(7):
  x=-163.536+j*3.46
  place('southPicket',x,.012,24.316)
  if j%3==0:place('hydrangea3',x-.542,.02,24.693)
 for x in [-136.584,-133.111,-123.744]:
  place('southPicket',x,.014,24.309)
  place('hedge2',x,.014,24.722)
 for z in [7.126,10.872,15.243,18.875,22.94]:
  place('southPicket',-164.783,.013,z,pi/2)
  place('hedge1',-165.047,.019,z,pi/2)
  place('verge2',-164.486,.009,z)
 for z in [6.121,9.915,14.561,19.567,22.396]:
  place('hedge2',-122.881,.008,z,pi*.5)
  place('meadow3',-122.442,.011,z,pi*.5)
 # A fenced verge and low citrus trees behind the office soften the track side.
 for x in [-139.468,-134.351,-127.265,-123.061]:
  place('citrus',x,.006,4.574)
  place('verge1',x+.681,.007,4.649)
 # A stack of home planters and cut scraps give scale from the verge.
 for x in [-165.213,-160.843,-148.896,-136.782,-124.135]:
  place('verge1',x,.013,24.794)
 for x in [-142.883,-133.886]:
  place('streetPlanter',x,.02,23.771)
 for x in [-162.628,-155.846,-149.704,-136.271,-124.058]:
  place('meadow2',x-.538,.006,27.915)
  place('verge2',x+.387,.007,27.822)
 visit('lumber',-143.518,26.118,0,-.574)
timberYard()
random.setstate(millSeed)
