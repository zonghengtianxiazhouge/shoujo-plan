"""School joinery in metres. The homerooms occupy the second storey.
Static desks point east with daylight coming from the students' left.
"""
paint(timber,'d1ac7e','af7b4a','bc9566','d3a36f','c59764','c99b65','af845e','d5a775','ba8052','c49668','bd8960')
paint(grainY,'955d3b','936748','845838','9d673f')
paint(metal,'829196','7c8685','717877','889391','829691','536963')
paint(enamel,'2a5854','34605d','497775','4b7371','768d89','7d9691')
paint(paver,'c5bfaf','ccc6b2','c6c6b8','cdc5b3','d3ccba')
paint(fluorescent,'fffbe9','ffffee')
staff='365856';cedar='bc9566';pine='af7b4a';bookBlue='32485d';mint='81b5ac'
for suffix,r in [('Cal',.242),('Tower',1.285)]:
 for name,l,w,c in [('shortHand',.621,.086,staff),('longHand',.861,.052,staff),('sweepHand',.91,.021,red)]:
  with model(name+suffix):
   post((0,-r*.12,0),(0,r*l,0),r*w*.5,c,n=8)
with model('roundClock'):
 post((0,0,-.027),(0,0,.059),.282,'30424a',n=42)
 post((0,0,.057),(0,0,.077),.251,'efe8cf',n=42)
 for j in range(60):
  a=pi*j/30;major=j%5==0;r=.222 if major else .236
  box(r*sin(a),r*cos(a),.081,.014 if major else .006,.039 if major else .015,.006,iron,roll=-a)
 attach('shortHandCal',0,0,.09)
 attach('longHandCal',0,0,.099)
 attach('sweepHandCal',0,0,.107)
 post((0,0,.099),(0,0,.115),.023,brass,n=16)
with model('schoolLight'):
 corner(0,0,0,1.414,.077,.295,'b2b5ab')
 for q in [-1,1]:
  box(0,-.052,q*.104,1.211,.042,.027,'858c8c')
  post((-.661,-.061,q*.06),(.661,-.061,q*.06),.029,'ffffee',n=8)
  box(q*.67,-.049,0,.053,.063,.208,white)
 glow(0,-.173,0,4.988,.856,1,.251)
with model('notebook'):
 box(0,.013,0,.373,.026,.244,'c48d76')
 for side in [-1,1]:
  box(side*.089,.03,0,.171,.019,.232,white,roll=-side*.054)
  for j in range(10):
   z=-.071+j*.016
   box(side*.087,.043,z,.131,.002,.002,'a59584')
   if j in [1,4,7]:box(side*.097,.045,z-.006,.067,.002,.006,'53788a')
 post((-.162,.062,.077),(.108,.062,.112),.007,'45758f')
 post((.112,.062,.113),(.131,.062,.117),.007,'b79a65',.001)
with model('pencilCase'):
 corner(0,.027,0,.168,.056,.079,coat('6b999b',fabric),.022)
 box(0,.045,.041,.168,.009,.007,ivory)
 box(.061,.034,.046,.024,.012,.012,gold)
 for j in range(2):post((-.094,.011,.071+j*.019),(.089,.011,.058+j*.019),.006,[iron,red][j])
read('classwork')
with model('bottle'):
 cyl(0,.002,0,.041,.172,'71a198',n=16)
 cyl(0,.166,0,.041,.037,'92bfc2',.021,n=14)
 cyl(0,.199,0,.029,.021,ivory,n=12)
 cyl(0,.049,0,.042,.076,'eff2d4',n=32)
 for h in [.051,.123]:cyl(0,h,0,.0422,.002,'b6a052',n=32)
 for h in [.024,.037,.144,.159]:cyl(0,h,0,.0419,.003,'65a08c',n=16)
 # A curved tea label and two small leaves, not a shop sign stuck on a bottle.
 start=len(P.v)
 pressWord('お茶',0,.086,.0448,.063,.029,staff)
 for s in (-1,1):
  P.geo([(0,.108,.043),(.007*s,.115,.043),(.027*s,.116,.043),(.012*s,.107,.043)],[(0,1,2,3)],'83a055')
 for j in range(start,len(P.v)):
  x,d,y=P.v[j];a=x/.043
  P.v[j]=(-d*sin(a),d*cos(a),y)
 for i in range(14):
  a=i*pi/7
  cyl(.028*cos(a),.201,.028*sin(a),.0023,.017,'e9e5ce',n=5)
with model('classDesk'):
 # Top 650 x 450, height 730, a steel shelf, feet with rubber end caps.
 corner(0,.721,0,.673,.048,.471,'d3a36f',.027)
 corner(0,.697,0,.672,.017,.469,'b07b50',.016)
 corner(0,.568,-.011,.568,.026,.381,'8e8b7f')
 box(0,.628,-.194,.562,.124,.036,'90968a')
 for s in [-1,1]:
  box(s*.268,.628,-.011,.023,.124,.374,'7c8685')
  post((s*.286,.066,.074),(s*.286,.692,-.087),.021,'7c8685')
  post((s*.282,.307,.001),(s*.282,.682,.164),.014,'717877')
  post((s*.286,.039,-.207),(s*.286,.039,.221),.021,'7c8685')
  for j in [-1,1]:post((s*.286,.029,j*.178),(s*.286,.029,j*.218),.031,iron)
 for j in range(3):
  box(-.03+.017*j,.592+j*.028,.011,.289,.027,.293,pick([bookBlue,white,wood]))
  box(-.03+.017*j,.593+j*.028,.162,.274,.016,.015,ivory)
 for j in range(2):
  X=.237-.046*j
  post((X,.589,.135),(X,.589,-.114),.012,'5f6e78')
 solid(0,0,.679,.489,.014,.748)
with model('classChair'):
 corner(0,.435,.043,.423,.038,.391,'bc9566',.022)
 corner(0,.762,.208,.428,.178,.032,'d1ac7e',.021)
 for s in [-1,1]:
  for t in [-1,1]:
   post((s*.199,.024,.192*t),(s*.159,.43,.155*t),.017,'717877')
   post((s*.199,.004,.192*t),(s*.197,.047,.188*t),.023,iron)
  post((s*.163,.408,.159),(s*.163,.826,.194),.016,'7c8685')
  post((s*.179,.339,-.161),(s*.177,.339,.163),.012,'7c8685')
  for H in [.722,.799]:post((s*.163,H,.214),(s*.163,H,.232),.009,'7c8685',n=6)
 solid(0,0,.433,.439,.014,.861)
with model('satchel'):
 corner(0,.198,0,.138,.378,.318,coat('253953',fabric),.033)
 corner(.064,.147,.024,.043,.193,.201,coat('304b68',fabric),.02)
 corner(0,.323,0,.139,.093,.311,coat('384c66',fabric),.024)
 for s in [-1,1]:
  post((0,.337,s*.086),(-.03,.542,0),.012,bookBlue)
  box(.064,.259,s*.101,.013,.103,.027,'8d6047')
  box(.091,.286,s*.102,.031,.019,.035,brass)
 box(.091,.138,.01,.009,.051,.089,'e6c596')
with model('pleat'):
 # Alternating folds, a shaped hem and a narrow tie-back, not flat cards.
 v=[];f=[]
 for j in range(21):
  t=j/20;g=1-.436*math.exp(-((t-.649)/.187)**2)
  for k in range(39):
   u=k/38;v.append((u*.547*g,2.778-2.026*t+.024*cos(u*23+.192*t),.047*sin(u*32.579+.8*t)*g+.081*t))
   if k and j:
    p=j*39+k;f.append((p-40,p-39,p,p-1))
 P.geo(v,f,coat('b0cec9',37),.787)
 box(.159,1.471,.053,.321,.097,.123,'648d89')
 for j in range(5):cyl(.059+j*.107,2.761,0,.013,.083,'7c8685',n=7)
with model('chalkFront'):
 corner(0,1.699,0,6.181,1.703,.184,coat('234640',35))
 frame(0,1.702,.099,6.296,1.792,.074,.098,'7c5943')
 for s in [-1,1]:
  box(s*2.608,1.702,.105,.021,1.667,.014,'b8c9ab')
  box(s*2.861,1.728,.107,.409,.014,.013,'e0e1bb')
 corner(0,.796,.154,6.366,.068,.306,'865533')
 box(0,.851,.304,6.357,.058,.031,'aba18b')
 for j in range(9):
  X=(j-4)*.419
  if j%4:post((X,.86,.195),(X+.097,.86,.223),.013,pick([white,'f9d196','e9a4ae']))
  else:
   corner(X,.861,.15,.171,.05,.096,'32485d')
   box(X,.891,.15,.15,.026,.088,'969585')
 attach('roundClock',0,2.932,.068)
 for s in [-1,1]:
  for j in [1,2]:
   X=s*j*1.461
   box(X,2.783,.266,1.201,.059,.25,'858c8c')
   box(X,2.741,.266,1.08,.028,.111,'fffef0')
   glow(X,2.66,.449,2.336,.683,1)
  corner(s*3.919,2.656,.078,.444,.536,.189,'c2bca6')
  post((s*3.919,2.681,.158),(s*3.919,2.681,.239),.143,'3e4745',n=20)
  for i in range(7):box(s*3.919,2.563+i*.038,.241,.244,.011,.011,'9d9b87')
 solid(0,0,6.38,.302,.754,1.899)
with model('bulletin'):
 corner(0,1.811,0,2.646,1.184,.082,'396965')
 frame(0,1.811,.049,2.667,1.209,.056,.05,pine)
 for j in range(6):
  x=-1.053+.421*j;t=U(-.067,.066)
  for k in range(2):
   y=1.541+.519*k+U(-.036,.025)
   col=pick([white,'e3ce96','c9d8a5','dfbfb6','c5e1d4'])
   box(x,y,.071,.325,.419,.018,col,roll=t)
   box(x,y+.114,.089,.241,.021,.012,staff)
   for i in range(6):box(x,y+.063-.031*i,.087,U(.113,.257),.006,.009,'627c7a')
   post((x,y+.176,.091),(x,y+.176,.111),.022,pick([red,gold,jade]))
with model('cubbies'):
 for x in [-1.219,1.219]:box(x,.517,0,.058,1.038,.464,cedar)
 box(0,.517,-.21,2.493,1.034,.036,wood)
 for j in range(4):box(0,.04+.331*j,0,2.493,.041,.486,cedar)
 for k in range(7):
  X=-1.187+.394*k;box(X,.534,0,.036,.991,.461,cedar)
  if k==6:continue
  for j in range(3):
   y=.092+j*.332
   box(X+.195,y-.042,.243,.133,.039,.019,white)
   if (j+k)%3==1:
    for q in range(2):box(X+.194,y+.038+.097*q,.012,.317,.091,.324,coat(['47667d','7b7d76'][q],fabric))
   else:
    for m in range(5):box(X+.042+m*.038,y+.104,-.031,.034,U(.176,.246),.272,pick([bookBlue,ivory,wood,jade]))
 solid(0,0,2.487,.487,.008,1.039)
pupilsAt=[(0,1,2,3,5),(0,4,5),(0,1,4,5),(1,4),(0,1,2,3,4,5)]
with model('homeroom'):
 # South door is on the left edge of the plan when it is viewed in the editor.
 for j in range(41):
  z=-5.032+j*.251
  X=U(-2.1,2.1)
  for a,b in [(-5.176,X),(X,5.176)]:
   box((a+b)/2,.015,z,b-a-.004,.014,.248,pick(['d1ac7e','c49668','c59764','c99b65','d5a775']))
 attach('chalkFront',0,.023,-5.153)
 corner(0,.059,-4.431,6.913,.074,1.48,cedar)
 oakCase(0,-4.052,1.444,.833,.633,'af7b4a',.094)
 attach('notebook',.031,.971,-4.041,.136)
 attach('bottle',-.518,.971,-4.178)
 for X in [-3.848,3.836]:attach('pot1',X,.024,-4.511)
 for r in range(5):
  z=-1.987+r*1.287
  for k in range(6):
   x=(k-2.5)*1.368
   attach('classDesk',x,.022,z)
   # Keep the shared study cluster aligned with the writing and sharing poses.
   chairX,chairZ,turn=x+U(-.049,.047),z+U(.453,.63),U(-.086,.097)
   paired=k in (2,3) and r in (1,2,3)
   occupied=k in pupilsAt[r]
   if paired or occupied:chairX,chairZ,turn=x,z+.513,0
   attach('classChair',chairX,.022,chairZ,turn)
   if paired:continue
   if (k+2*r)%4==1:
    angle=U(-.192,.168)
    if not occupied:
     attach('notebook',x-.021,.768,z+.034,angle)
     attach('pencilCase',x+.081,.771,z-.149,-.049)
   if (2*k+r)%5==0:attach('satchel',x+.361,.161,z+.055)
   if (k+3*r)%7==2:attach('bottle',x-.241,.769,z-.116)
   if (r+k*2)%5==3:
    angle=U(-.181,.062)
    if not occupied:attach('dailyBooks',x+.117,.769,z-.028,angle)
 for X,boardType in zip([-3.525,-.742,2.049],['schoolPrints','schoolClubs','schoolAgenda']):
  attach('cubbies',X,.022,4.928,pi)
  attach(boardType,X,0,5.119,pi)
 for x in [-4.198,-1.587,1.564]:
  attach('potBlue',x,1.084,4.793)
 for j in range(3):
  box(-5.11,.575,-2.715+j*2.935,.198,.791,2.582,'dbcfb3')
  for k in range(11):box(-5.006,.267+.061*k,-2.715+j*2.935,.016,.019,2.261,'9b967d')
 for x in [-3.601,-.021,3.451]:
  for z in [-3.367,-.291,2.619]:attach('schoolLight',x,3.237,z)
 # Two ceiling fans: metal rim, motor housing, three timber blades.
 for x in [-2.037,2.037]:
  cyl(x,2.919,.391,.023,.493,'658388')
  cyl(x,2.871,.39,.161,.142,'a4afaa',.086)
  attach('classFan',x,2.919,.391)
with model('classFan'):
 for j in range(3):
  a=j*pi*2/3+.462
  box(.399*cos(a),0,-.399*sin(a),.558,.028,.14,'8a6446',a=a,tilt=-.129)
  for i in (0,1):cyl((.172+.029*i)*cos(a),-.02,-(.172+.029*i)*sin(a),.009,.039,brass,n=7)
 cyl(0,-.051,0,.169,.046,'cad2c3',.158,n=21)
 cyl(0,-.066,0,.054,.024,'717877',n=14)
