"""Three small storefronts along the way to school, the old post office
opposite the vegetable stand, a bakery and a barber with a spiral pole.
"""
def pullLamp(x,y,z):
 post((x,y,z),(x,y+.089,z+.588),.018,'31494b')
 cyl(x,y-.072,z+.57,.028,.183,'324b50',n=10)
 cyl(x,y-.12,z+.57,.164,.104,coat('315052',metal),.047,20)
 ball(x,y-.129,z+.57,.092,.046,.092,'ffefc5',12,5)
 glow(x,y-.297,z+.575,3.321,.879,3)
def wheat(x,y,z,h,c):
 for j in [-1,0,1]:
  a=j*.344
  def at(t):return Vector((x+h*t*sin(a),y+h*t*(1-abs(j)*.121),z))
  post(at(0),at(.963),.01,c,n=6)
  for k in range(6):
   u=-1 if k%2 else 1
   o=at(.433+.074*k)
   post(o,o+Vector(((sin(a)+u*.545)*h*.136,h*.129,0)),h*.048,c,.004,6)

with model('breadShelf'):
 for i in range(3):
  y=i*.428
  box(0,y,-.238,1.307,.053,.511,'77492b')
  box(0,y+.036,.004,1.29,.076,.041,'c38b51')
  for q in [-1,1]:
   box(q*.634,y+.081,-.247,.023,.131,.497,oak)
   box(q*.561,y-.012,-.441,.055,.074,.171,'583732')
  for j in range(5 if i==0 else 6):
   x=(j-(2 if i==0 else 2.5))*(.235 if i==0 else .193)
   if i==0:
    corner(x,y+.134,-.267,.218,.209,.309,'b77333',.039)
    for t in [-.101,0,.101]:
     ball(x,y+.221,-.268+t,.116,.075,.071,'d89246',9,5)
   elif i==1:
    for t in range(2):
     z=-.131-.211*t
     ball(x,y+.091,z,.092,.071,.091,'c57a39',10,6)
     for k in range(6):ball(x+.042*sin(k),y+.159,z+.04*cos(k),.017,.008,.014,'f3c685',4,3)
   else:
    h=U(.431,.506)
    post((x,y+.031,-.099),(x+.036,y+h,-.327),.088,'cd873e',.066,10)
    ball(x+.036,y+h,-.327,.066,.081,.067,'d69645',9,5)
    for k in range(3):
     t=.289+.213*k
     post((x-.021,y+h*t,-.017-.23*t),(x+.061,y+h*(t+.119),-.036-.23*t),.013,'f6c277',.006,n=6)
  box(.261,y+.07,.033,.244,.106,.021,'fff3cd')
  word(['食パン','あんぱん','バゲット'][i],.261,y+.071,.049,.188,.042,'593f2a')
with model('houseBaker'):
 w,d,H=8.633,7.33,4.196
 seaBlue='245358';breadC='805132'
 shopfront(P.name,w,d,H,'f1dcb0',seaBlue,'hip',1.243)
 browse(-1.621,1.439,4.442,1.761,seaBlue,breadC,3)
 for k in range(3):attach('breadShelf',-3.09+1.47*k,.776,-.156)
 box(-1.621,2.43,-.743,4.391,.089,.089,coat('fff4c9',bulb))
 for k in range(18):
  x=-3.712+k*.246
  box(x,.344,.132,.233,.394,.065,coat('336260',grainY))
 # These granite pavers run up to the display case, flush with the
 # footpath. The same little apron also grounds a single-shop view.
 for k in range(14):
  for j in range(9):
   box((k-6.5)*.618,.009,.267+j*.532,.615,.026,.529,coat(['c8baa5','c8baa5','c7b9a5','c5b9a5'][(k*7+j*9)%4],paver))
 # A real service opening in the recess, not a clerk inside a solid.
 # Keep the jambs, counter and rear oven bank impassable. The raised
 # timber floor under the baker is distinct from the sidewalk.
 assert P.collider[0][2]==w
 P.collider[0]=(0,-(d+1.236)*.5,w,d-1.236,0,H)
 for a,b in [(-w/2,.756),(3.798,w/2)]:
  solid((a+b)/2,-.62,b-a,1.293,0,H)
  box((a+b)/2 if a>0 else .715,1.563,-.179,b-a if a>0 else .204,2.879,.476,seaBlue)
 pad(2.262,-.677,3.02,1.064,.118)
 solid(2.268,.049,3.035,.701,0,.985)
 # Beadboard, maple worktop and a worn brass rail.
 box(2.263,.518,-.039,3.081,.868,.403,seaBlue)
 for j in range(19):
  x=.875+j*.154
  box(x,.533,.176,.146,.732,.038,coat('387674',grainY))
 box(2.265,.183,.229,3.076,.133,.092,'503424')
 corner(2.267,.916,.047,3.142,.107,.712,'a66a3b',.022)
 box(2.26,.914,.409,3.101,.013,.009,'dfb067')
 for u in (.756,3.79):
  box(u,1.526,.021,.154,2.859,.207,seaBlue)
  box(u,1.61,.135,.076,2.561,.042,breadC)
 # Closed bread oven, cooling shelf, dials and floured loaf tins.
 box(1.354,1.357,-1.101,1.103,2.438,.235,'413e36')
 for j in range(3):
  Y=.67+.546*j
  corner(1.355,Y,-.949,1.05,.519,.087,'968971',.024)
  corner(1.28,Y,-.888,.751,.298,.059,'3d3433',.021)
  box(1.279,Y,-.855,.679,.216,.011,'59362c')
  for k in range(3):
   x=1.054+k*.225
   ball(x,Y-.031,-.833,.103,.068,.035,'bf712b',10,6)
   box(x,Y-.079,-.799,.218,.036,.049,'8c4e2e')
  post((.965,Y+.157,-.797),(1.6,Y+.157,-.797),.016,'54352a')
  for k in range(2):post((1.776,Y-.075+.143*k,-.929),(1.776,Y-.075+.143*k,-.873),.039,'393736',n=13)
  ball(1.778,Y+.166,-.901,.016,.016,.015,coat('f2934a',bulb))
 for j in range(3):
  y=1.031+.43*j
  box(3.305,y,-1.024,.772,.041,.349,oak)
  for k in range(3):
   X=3.084+k*.221
   corner(X,y+.138,-1.057,.197,.259,.214,['e7c67c','d87942','f1db99'][(k+j)%3])
   box(X,y+.148,-.948,.117,.086,.009,'fff3ce')
   wheat(X,y+.118,-.937,.065,breadC)
 # Cooling board, cut loaf in a paper band, a shallow coin dish and till.
 box(1.633,.979,.081,.835,.036,.471,oak)
 for k in range(3):
  X=1.377+k*.253
  for j in range(4):
   corner(X,1.073,.035+j*.039,.167,.161,.036,'bc682d',.007)
   ball(X,1.149,.035+j*.039,.083,.04,.018,'d99448',11,6)
  box(X,1.055,.098,.184,.097,.211,'edcd91')
  box(X,1.072,.206,.138,.041,.006,'fff3da')
  box(X,1.073,.211,.048,.014,.006,seaBlue)
 corner(2.408,.987,.173,.241,.024,.152,'2c5653',.012)
 box(2.408,1,.172,.207,.003,.109,'466b65')
 corner(3.217,1.052,.024,.411,.177,.397,'ded5c2',.024)
 box(3.217,1.191,.016,.382,.214,.207,'f4e6d2',tilt=.177)
 box(3.217,1.214,.132,.304,.087,.026,'353b37')
 for q in (-1,1):
  box(3.224+.163*q,1.024,.222,.013,.061,.014,breadC)
 post((3,1.068,.09),(3,1.362,.09),.017,'69746b')
 box(3,1.417,.091,.207,.097,.056,'26444a')
 word('食パン',3,1.416,.124,.16,.043,'fce6b1')
 for j in range(10):box(3.576,.978+j*.009,.093,.191,.009,.21,'dbc394',a=.19*sin(j))
 # Lettering is all raised geometry, including the folding hours sign.
 box(2.255,2.702,-.183,3.008,.678,.616,seaBlue)
 box(2.27,2.642,.176,2.912,.463,.065,'ba7d49')
 frame(2.27,2.647,.217,2.863,.416,.019,.021,'f0cd8d')
 word('焼きたての食パン',2.274,2.65,.235,1.986,.202,'fff3d3')
 box(2.252,2.376,-.402,1.869,.052,.138,coat('ffe7a7',bulb))
 glow(2.296,2.243,-.137,3.662,1.315,0,.538)
 corner(1.659,.594,.243,1.289,.482,.033,'f5deb1',.012)
 word('食パン  四枚入',1.661,.685,.267,1.069,.118,breadC)
 word('7:00 — 18:00',1.689,.497,.266,.918,.083,seaBlue)
 wheat(3.073,.369,.225,.448,'f1c67a')
 for q in [-1,1]:
  box(q*3.981,1.646,.201,.164,2.96,.187,breadC)
  pot(q*3.781,.021,.756,.294)
  solid(q*3.781,.743,.608,.65,0,.787)
  pullLamp(q*2.522,4.119,.141)
 box(0,3.585,.107,8.375,1.066,.209,seaBlue)
 frame(0,3.595,.217,8.218,.971,.024,.027,'e2ba76')
 word('小 麦 の 家',-.02,3.673,.236,3.07,.504,'ffeecc')
 word('KOMUGI    BAKERY',0,3.309,.241,1.988,.123,'f3c177')
 for q in [-1,1]:
  wheat(q*1.974,3.241,.269,.681,'f1c674')
  box(q*3.069,3.58,.233,1.368,.017,.019,'c79a5b')
 # Ochre awning: ribs, fine cream piping and a scalloped hem.
 for j in range(27):
  x=(j-13)*.318;c='b8693f' if j%3 else 'e8c593'
  box(x,2.953,.727,.318,.041,1.562,c,tilt=.255)
  box(x,2.683,1.48,.318,.161,.043,c)
  post((x,2.603,1.458),(x,2.603,1.503),.159,c,n=14)
  box(x,2.577,1.51,.29,.018,.014,'f7dfb5')
 for x in [-4.131,-1.689,1.59,4.131]:
  post((x,2.091,.244),(x,2.714,1.454),.02,'564136')
 # Placard on the apron, a small bread illustration in the round.
 for q in [-1,1]:
  for t in (-1,1):box(1.071+.356*q,.588,1.801+t*.136,.056,1.167,.066,oak,tilt=-t*.24)
 board('焼きたて',1.071,.874,1.912,.681,.266,'345457')
 box(1.071,.547,1.99,.667,.415,.057,'345457',tilt=-.25)
 for i in [-1,0,1]:
  post((1.071+i*.092,.518,2.027),(1.071+i*.092,.518,2.064),.098,'ebc488',n=12)
 word('7:00',1.071,.676,2.034,.323,.072,white)
 solid(1.071,1.816,.766,.63,0,1.182)
 attach('cycle',-3.166,.023,2.312,.246)
 attach('bench',-1.442,.026,.93)
 glow(-1.522,2.377,.311,3.541,1.269,0,.473)
plots[-58,-15]='houseBaker'

with model('bakeryShutter'):
 # A fitted sliding grille hangs behind the sill when the shop is shut.
 for j in range(19):
  box(0,.039+.073*j,0,2.917,.071,.038,coat('59817a',metal),tilt=.093)
  box(0,.02+.073*j,.019,2.909,.009,.006,'7d9d8c')
 box(0,.727,.057,.863,.388,.074,'f4e1b9')
 frame(0,.727,.102,.819,.329,.012,.012,'b98554')
 word('準備中',0,.738,.133,.567,.162,'654a34')


with model('housePost'):
 w,d,H=9.971,7.237,4.372
 vermilion='b4402e'
 shopfront(P.name,w,d,H,'e5dbca','546b74','flat',.928)
 for j in range(23):
  x=(j-11)*.415
  box(x,2.7,.088,.408,.68,.186,'eae2d2')
 box(0,3.276,.209,w+.199,.246,.534,vermilion)
 box(0,3.129,.511,w+.156,.051,1.074,'ece8d7')
 word('青 庭 郵 便 局',.041,3.921,.123,3.162,.476,'465c64')
 for x in [-2.243,2.249]:
  box(x,3.922,.074,.931,.733,.148,vermilion)
  word('〒',x,3.92,.169,.518,.504,ivory)
 for t in [-1,1]:
  browse(t*3.002,1.472,3.173,1.891,'bdc1b5','53727a',3)
  shopDoor(t*.63,1.142,'918c80',iron,'7e8585')
  for i in range(7):box(t*3.002,2.341-i*.069,-.149,3.123,.052,.063,'dfd1bc',tilt=.21)
  for j in range(2):
   x=t*3+(j-.5)*1.023
   bg=['a7d1d3','cbe0b1','ebcca8','e6a590'][j+int(t>0)*2]
   box(x,1.357,-.171,.637,.778,.047,bg)
   word(['手紙','小包','切手','貯金'][j+int(t>0)*2],x,1.559,-.134,.439,.148,'49443d')
   box(x,1.302,-.14,.343,.202,.016,ivory)
   for q in [-1,1]:
    box(x+.08*q,1.336,-.126,.19,.019,.021,'b07558',roll=.495*q)
   for q in range(3):box(x,1.132-.036*q,-.139,.394-.054*q,.011,.017,iron)
 box(0,2.764,.067,2.841,.49,.223,'f3ecda')
 box(0,2.552,.68,3.268,.131,1.516,'9a9d92')
 box(0,2.601,.741,3.295,.068,1.546,vermilion)
 word('ゆ う び ん',0,2.836,.199,1.429,.209,'af3e2c')
 for x in [-1.488,1.488]:
  cyl(x,.007,1.291,.049,2.476,'697578',n=12)
  solid(x,1.291,.126,.122,0,2.476)
  glow(x,2.401,.876,3.73,1.282,3)
 cyl(-4.052,.013,2.024,.069,4.844,'8f9694')
 box(-4.052,4.24,2.024,1.044,1.186,.251,vermilion)
 word('〒',-4.052,4.23,2.173,.748,.79,'fff3d7')
 word('〒',-4.052,4.23,1.871,.748,.79,'fff3d7',pi)
 solid(-4.052,2.024,.203,.208,0,4.91)
 attach('mail',2.398,.015,1.417,-.087)
 attach('pot1',3.546,.017,.489)
 attach('hedge3',-2.807,.02,.77)
 attach('cycleSky',-2.716,.019,1.912,.164)
plots[-25,-15]='housePost'

with model('spiral'):
 # Four interleaved helical ribbons on an actual cylinder. The whole glass
 # drum rotates about its spindle while the end caps stay fixed.
 for j in range(4):
  c=['b53d2e','f9f4e6','35679e','faf2dc'][j]
  v=[];f=[]
  for k in range(33):
   u=k/32
   for i in range(8):
    a=pi*.5*(j+i/7)+u*7.021
    v.append((.154*cos(a),.842*u,.154*sin(a)))
    if k and i:
     at=k*8+i;f.append((at-9,at-8,at,at-1))
  P.geo(v,f,coat(c,enamel),1)
with model('houseBarber'):
 w,d,H=7.061,6.816,6.329
 tintA='38565c'
 shopfront(P.name,w,d,H,'bbd9d5',tintA,'flat',1.138)
 for x in [-1.613,1.613]:
  sash(x,4.729,0,2.014,1.681,'dfecdf',4)
  for q in [-1,1]:box(x+q*1.229,4.733,.121,.364,1.827,.074,tintA)
 for j in range(12):
  box(-.001,3.883+.204*j,.033,w-.043,.029,.056,'95baaf')
 # Projecting sign and a recessed window, a vintage barber chair at the glass.
 box(0,3.158,.193,7.106,.841,.357,tintA)
 frame(0,3.158,.371,6.959,.736,.024,.047,'deb672')
 word('BARBER   MINT',-.268,3.172,.394,3.941,.436,'faecce')
 for j in range(3):
  box(-2.801+j*.129,3.167,.397,.119,.437,.033,[red,ivory,'416696'][j],roll=-.41)
 box(2.399,3.159,.392,.738,.574,.022,'efe6cd')
 word('理容',2.399,3.159,.427,.639,.244,'344f55')
 for x in [-2.53,2.56]:pullLamp(x,3.513,.346)
 browse(-.816,1.405,4.469,1.953,tintA,'efe9ce',4)
 shopDoor(2.18,1.221,'a49b86',tintA,'345456')
 for x in [-3.126,1.479,2.983]:
  box(x,1.453,-.534,.376,2.846,1.185,'ace0d7')
 for x in [-1.688,.177]:
  box(x,1.283,-1.06,1.394,1.863,.072,'7cbbb6')
  frame(x,1.283,-1.007,1.387,1.866,.058,.119,'98724a')
  for z in [-.447,-.891]:
   corner(x,.949,z,.669,.364,.202,coat('924033',fabric),.098)
  corner(x,1.248,-.681,.621,.729,.261,coat('8e3c31',fabric),.113)
  corner(x,1.671,-.632,.387,.178,.156,'a04737',.064)
  for q in [-1,1]:
   corner(x+.37*q,1.139,-.493,.124,.121,.467,'c5ac85',.069)
   cyl(x+.341*q,.76,-.377,.029,.328,iron)
  cyl(x,.581,-.549,.126,.373,'b8b8a2')
  for q in [-1,1]:ball(x+.584*q,1.986,-.894,.051,.051,.05,'ffeebd',9,5)
 word('CUT   2,000円',-.881,1.416,.103,1.225,.159,white)
 word('ミ ン ト',2.166,1.487,.044,.471,.104,'e8ddbd')
 for j in range(4):box(-.821,.092+j*.089,.128,4.549,.079,.043,'699792')
 awning(0,2.638,.081,6.798,'538782')
 x=2.974;z=1.631
 cyl(x,.02,z,.233,.075,'726b60',n=24)
 cyl(x,.04,z,.071,1.811,iron,n=16)
 for y,r,h,c in [(.791,.162,.098,iron),(.864,.195,.072,'b4b8ae'),(1.761,.191,.08,'b4b8ae'),(1.834,.166,.089,iron)]:cyl(x,y,z,r,h,c,n=20)
 ball(x,1.996,z,.139,.137,.139,'fff2c4',18,9)
 attach('spiral',x,.926,z)
 solid(x,z,.44,.44,0,2.14)
 glow(x,2.117,z,2.794,.593,3)
 for j in range(3):attach('pot'+str(j),-2.199+.619*j,.017,.716)
 attach('bench',.417,.026,.879)
plots[-11,-15]='houseBarber'
