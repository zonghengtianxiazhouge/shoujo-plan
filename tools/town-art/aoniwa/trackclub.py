"""Afternoon track practice. Everything stays outside all eight lanes.
Course origin is the upper end of the grandstand straight. Lane 1 stays
clear for the principal characters. Units are metres.
"""
clubState=random.getstate();random.seed(22877)
def practice():
 length=200-pi*36.8
 track=plan['oval']={'x':177,'z':-128,'inside':36.5,'lane':1.22,'straight':length,'members':[]}
 # All six runners share the pedestrian skeleton. They have their own
 # athletic-cut uniforms, number panels and training shoes without bags.
 for j,(variant,skin,hair,iris,shirt,lower,ribbon,number,scale,lane,start) in enumerate([
    (4,'eabea7','473131','805131','f3ead4','314061','9a393c',17,.96,3,-29.42),
    (2,'d99e79','2a2224','653a26','334870','333d58','e6e2ce',24,1.035,6,-32.38),
    (1,'f3c4ae','352634','57436f','f7efdc','45556b','335870',21,.944,3,-40.89),
    (6,'e9b39d','693e30','925238','c35442','403949','f7e5ca',12,.98,6,101.221),
    (2,'cc906d','32292d','794030','eceadb','384f70','308077',22,1.027,3,207.853),
    (1,'f4c4a7','594638','6b5046','40645e','34505a','f4efe5',32,.973,6,203.51)]):
  name='sprinter'+str(j)
  with model(name):
   onFoot('field',variant,skin,hair,iris,shirt,lower,ribbon)
   with cutout(40):
    # Flexible pinned cotton number on the back, following the cross-
    # section of the jacket. The folds turn under each of its corners.
    for k in range(7):
     x0=(k-3.5)*.027;x1=x0+.027
     def bib(x,h):return (x,h,-.125+x*x*.85-(1.28-h)*.032)
     P.geo([bib(x0,1.27),bib(x1,1.27),bib(x1,1.113),bib(x0,1.113)],[(3,2,1,0)],'f4eee2')
    word('青 庭',0,1.244,-.129,.098,.024,'334055',pi)
    word(str(number),0,1.174,-.134,.101,.074,'324665',pi)
    for a in [-1,1]:
     for b in [1.122,1.26]:
      x,y,z=bib(.085*a,b)
      post((x,y,z+.001),(x,y,z-.004),.004,'716854',n=6)
   for hand,q in enumerate([-1,1]):
    with cutout(43+hand):
     for k in [-1,1]:
      for a,b in [((.226,1.291,.009),(.256,1.16,-.025)),((.256,1.16,-.025),(.275,1.064,-.04)),
          ((.275,1.064,-.04),(.296,.974,-.032)),((.296,.974,-.032),(.305,.824,.012))]:
       post((a[0]*q,a[1],a[2]+k*.009),(b[0]*q,b[1],b[2]+k*.009),.005,ribbon,n=5)
  track['members'].append([name,scale,lane,start,3.07 if lane==3 else 3.184])
 # Unlike a raised concrete curb the white edge here is flush with the
 # synthetic track. A slotted strip feeds rainwater to a perimeter drain.
 with model('roadOval'):
  L=length
  def profile(r,k):
   h=pi*r;D=2*(h+L);u=k%D
   if u<h:
    a=pi+u/r;return (r*cos(a),-L/2+r*sin(a))
   if u<h+L:return (r,-L/2+u-h)
   if u<2*h+L:
    a=(u-h-L)/r;return (r*cos(a),L/2+r*sin(a))
   return (-r,L/2-(u-2*h-L))
  def curb(r,offset,dt,wide,h,col):
   x,z=profile(r,offset-dt/2);a,b=profile(r,offset+dt/2)
   flat((x+a)/2,h,(z+b)/2,dt,wide,col,atan2(z-b,a-x))
  for j in range(446):
   D=(L+46.47*pi)*2/446
   curb(46.47,j*D,D-.009,.269,.026,'aba796' if j%3==2 else 'b6b2a4')
   if j%3==0:
    curb(46.47,j*D,.512,.191,.028,'474c50')
    for u in range(6):curb(46.47,j*D-.209+u*.081,.038,.187,.03,'858780')
  # Access at the southern school gate and behind the bleachers. Keep
  # the new service walk clear of students on the three school routes.
  for x,z,W,D in [(129.615,-61.493,3.718,49.094),(128.797,-112.389,3.219,53.421),
       (128.643,-156.863,2.82,37.688),(126.807,-120.436,5.809,1.612),
       (122.435,-120.4,3.938,1.561),(127.106,-51.92,9.269,2.574),
       (132.235,-61.224,8.041,2.831),(132.227,-51.194,4.982,16.625),
       (122.803,-125.12,1.965,91.832),(125.538,-161.362,4.894,2.448),
       (121.187,-100.817,5.367,2.773),(114.162,-100.894,10.434,2.827),
       (124.722,-88.369,7.817,3.285),(146.336,-42.313,23.442,2.071)]:
   flat(x-177,.019+U(0,.003),z+128,W,D,coat('b5ac97',paver))
  # Sand runway over the straight in the north crescent.
  for s in [-1,1]:
   flat(-3.821,.032,-61.442+s*.641,41.707,.052,white)
  flat(-3.821,.029,-61.442,41.716,1.226,coat('9a5a4e',asphalt))
  flat(15.042,.034,-61.442,.191,1.247,'ede6cf')
  flat(15.199,.036,-61.442,.092,1.247,'486065')
  flat(8.031,.037,-61.442,.073,1.263,white)
  for x in [-23.36,-21.181]:flat(x,.035,-61.442,.057,1.217,'e2d28c')
  flat(21.614,.035,-61.413,9.266,3.422,'908876')
  flat(21.614,.04,-61.413,9.033,3.174,coat('c5ad86',asphalt))
  for j in range(48):
   flat(21.592+U(-.19,.19),.042,-62.934+.064*j,U(6.274,8.341),U(.012,.03),pick(['bca57e','d2b892','b29e7e']),U(-.013,.013))
  for j in range(6):
   for s in [-1,1]:
    flat(18.8+j*1.35,.047,-61.413+s*1.658,.021,.114,white)
  # Tartan approach toward the high jump in the other crescent.
  for i in range(42):
   def fan(j):return (4.516+13.084*sin((j/42-.5)*pi),.031,67.267-13.084*cos((j/42-.5)*pi))
   P.geo([(4.516,.031,67.267),fan(i),fan(i+1)],[(0,2,1)],coat('a86153',asphalt),1)
  flat(4.516,.031,69.363,10.658,4.196,coat('a86153',asphalt))
  for s in [-1,1]:
   flat(4.516+2.214*s,.032,66.996,.053,5.443,white)
  for j in range(12):flat(4.516,.033,65.914-j*.748,.1,.038,'d7cda9')
 place('roadOval',177,0,-128)
 # Equipment leaves clear space between the infield and the track.
 with model('landingMat'):
  box(0,.097,0,6.118,.184,3.738,'344e69')
  for j in range(4):
   X=(j-1.5)*1.509
   corner(X,.411,0,1.497,.611,3.679,coat('3b688c',fabric),.074)
   for s in [-1,1]:
    box(X,.418,s*1.843,.353,.074,.024,'293b43')
    for u in [-1,1]:box(X+u*.193,.441,s*1.846,.036,.134,.026,'23394c')
  corner(0,.761,0,6.141,.155,3.701,coat('5b91aa',fabric),.044)
  for s in [-1,1]:
   box(0,.638,1.852*s,6.085,.028,.014,'e3d6bd')
   box(0,.169,1.869*s,6.119,.041,.029,'22334a')
  solid(0,0,6.138,3.752,.002,.844)
  word('AONIWA',0,.464,1.871,1.114,.109,white,0)
  for s in [-1,1]:
   X=s*2.072
   box(X,.082,2.103,.347,.127,.572,'728783')
   box(X,1.255,2.087,.077,2.433,.091,white)
   for j in range(17):box(X,.751+j*.101,2.14,.054,.016,.019,'385461')
   box(X,1.248,2.169,.116,.058,.089,'2a4454')
   solid(X,2.106,.347,.577,0,2.457)
  post((-2.184,1.308,2.182),(2.184,1.308,2.182),.018,'dba453',n=9)
  for X in [-2.06,-1.873,0,1.873,2.06]:post((X-.061,1.308,2.183),(X+.06,1.308,2.183),.022,'bd3634')
  solid(0,2.184,4.222,.048,1.246,.071)
 place('landingMat',181.516,.031,-58.539,pi)
 with model('distancePins'):
  for j in range(6):
   X=(j-2.5)*1.351
   box(X,.137,0,.363,.265,.068,'eeead4',True)
   word(str(j+3),X,.139,.044,.121,.174,'354453')
   for q in [-.137,.137]:post((X+q,.006,.038),(X+q,.254,-.054),.011,staff)
  # rake
  box(.12,.058,-.242,1.281,.057,.076,'756249')
  for j in range(12):box(-.464+j*.105,.037,-.182,.016,.067,.136,'918065')
  box(.121,.047,-1.472,.047,.042,2.493,'986047')
 place('distancePins',198.425,.027,-191.508)
practice()

def sportsTools():
 with model('trackMarker'):
  corner(0,.019,0,.321,.038,.333,'393f40',.014)
  cyl(0,.037,0,.137,.48,'d55531',.028,n=18)
  cyl(0,.181,0,.107,.061,'ebe4d0',.094,n=18)
  cyl(0,.317,0,.076,.069,'fff1da',.061,n=18)
  cyl(0,.514,0,.028,.005,'a53e2a')
  solid(0,0,.32,.328,0,.52)
 with model('hurdleCart'):
  for s in [-1,1]:
   for q in [-1,1]:
    X=.456*q;Z=.788*s
    post((X-.054,.114,Z),(X+.054,.114,Z),.098,'303838',n=13)
    post((X-.061,.114,Z),(X+.061,.114,Z),.051,'818b8d',n=11)
    box(X,.243,Z,.08,.211,.036,'445354')
    box(.612*q,.574,.934*s,.035,.742,.042,'41697c')
   box(0,.224,.939*s,1.29,.082,.053,'447384')
   box(.612*s,.224,0,.067,.062,1.962,'346176')
   box(.553*s,.252,0,.113,.029,1.932,'b68552')
  for j in range(10):
   Z=.837-.135*j
   for s in [-1,1]:
    X=.55*s
    box(X,.291,Z-.233,.039,.053,.568,'7d979c')
    box(X,.562,Z,.051,.541,.049,'3e6c7c')
    box(X,.993,Z,.035,.354,.035,'b1bfc1')
    box(X,.843,Z,.058,.079,.061,'dae0d8')
   corner(0,1.112,Z,1.204,.082,.036,'efead9',.007)
   for x in [-.368,0,.368]:
    box(x,1.116,Z,.193,.083,.038,'33445b')
  solid(0,0,1.31,1.988,.042,1.144)
 with model('clubBag'):
  for q in [-1,1]:
   side=q*.155
   corner(0,.189,side,.481,.272,.092,'263b52',.042)
   for s in [-1,1]:
    post((s*.178,.096,q*.207),(s*.062,.293,q*.206),.007,'83a3a6')
    post((s*.062,.287,q*.197),(s*.057,.41,q*.165),.016,'547477')
   post((-.061,.411,q*.165),(.065,.41,q*.165),.016,'30464e')
  corner(0,.184,0,.532,.351,.301,'364a5a',.054)
  box(0,.362,0,.461,.014,.031,'252c2d')
  word('陸上競技部',0,.168,.208,.222,.043,'f9f2d4')
  box(.219,.356,.014,.034,.008,.024,'a3a7a1')
 with model('clubSpikes'):
  for q in (-1,1):
   # A separate pair at the door. Depress the top and show the
   # padded rim, instead of the trouser leg in the worn version.
   shoe(q,True)
   cyl(q*.099,.131,-.003,.042,.009,'253952')
   cyl(q*.099,.139,-.004,.036,.004,'20242d')
   box(q*.099,.136,-.058,.016,.037,.018,'b84c39')
 with model('teaBucket'):
  solid(0,.026,.348,.376,0,.443)
  cyl(0,.003,0,.158,.392,'47728c',.136,23)
  for h in [.026,.375]:cyl(0,h,0,.162,.044,'d6ded9',n=23)
  cyl(0,.414,0,.159,.037,'567489',n=23)
  box(0,.169,.166,.071,.048,.112,'ebe6d3')
  box(0,.152,.21,.032,.096,.033,'e2dfd4')
  box(0,.212,.21,.031,.041,.035,'92332c')
  for s in [-1,1]:
   box(.157*s,.302,0,.073,.086,.157,'eae5d3')
  for j in range(9):cyl(-.289,.015+j*.008,.078,.063,.113,'ece8db',.074,n=14)
 with model('bibs'):
  for j in range(5):
   corner(.018*j,.037+.059*j,.002*j,.39,.072,.347,'e6a549' if j%2 else 'b44c37',.021)
   box(.014*j,.033+.059*j,.176,.254,.033,.008,'eee0cb')
 with model('relayStand'):
  for s in [-1,1]:
   for q in [-1,1]:cyl(.862*s,0,.316*q,.026,.794,'586868')
   box(.859*s,.159,0,.034,.038,.666,'a1a99f')
   post((.861*s,.181,-.224),(.159*s,.778,-.224),.018,'929fa0')
  corner(0,.814,0,1.93,.081,.769,'ba9668')
  solid(0,0,1.94,.861,0,.844)
  attach('teaBucket',-.421,.859,-.056)
  attach('bibs',.423,.859,.006)
  attach('clubBag',.339,.014,.021)
  for i in range(4):
   post((.168,.885,.323-i*.041),(.471,.885,.337-i*.041),.02,pick(['417698','ebad4d','60806c','a93440']),n=9)
 with model('lapBell'):
  # Hand-set lap display and brass bell beside the 100 m finish.
  for s in [-1,1]:
   corner(s*.591,.108,0,.268,.216,.672,'3b4346')
   cyl(s*.592,.214,0,.039,2.353,'a1aeaa')
   box(s*.585,2.47,0,.123,.137,.096,'556c68')
  corner(0,1.959,0,1.388,.92,.133,'2e514f')
  box(0,1.903,.071,1.243,.689,.034,'162e38')
  for q in [-1,1]:
   x=q*.296
   for j in [-1,1]:corner(x,1.886+.141*j,.098,.543,.275,.013,'efe7cf')
   word('0' if q<0 else '3',x,1.885,.108,.286,.431,'283637')
   box(x,1.887,.129,.538,.014,.012,'747672')
   for h in [1.606,2.164]:
    for s in [-1,1]:
     box(x+.161*s,h,.132,.024,.091,.035,'909289')
  box(0,2.526,0,1.309,.284,.14,'365751')
  word('の こ り',0,2.538,.091,.739,.183,'f6f3dd')
  box(0,1.299,0,1.261,.056,.078,'687a7e')
  cyl(.197,1.17,0,.023,.133,'6a624e')
  cyl(.197,.99,0,.136,.195,'c99346',.072,24)
  cyl(.197,.991,0,.152,.032,'deb566',.124,24)
  cyl(.197,.931,0,.026,.151,'967241')
  ball(.198,.926,0,.044,.039,.044,'b17e36')
  post((.207,.926,0),(.411,.712,.095),.008,'956347')
  solid(0,0,1.427,.676,0,2.571)
sportsTools()

def clubhouse():
 # Broad overhang; the double door to the equipment side is open.
 with model('clubAnnex'):
  W=13.7;D=6.4
  O='e1d4b9';U0='41625f';tin='6e8a87';oak='895c40'
  for s in [-1,1]:
   X=s*W*.5
   box(X,1.52,-D*.5,.184,3.037,D,O,True)
   box(X,.278,-D*.5,.247,.506,D,'aaa496')
   windowSide(X+s*.11,1.821,-3.496,3.481,1.151,U0)
   for j in range(4):box(X+s*.147,1.42+.166*j,-3.506,.035,.029,3.738,'657574')
   for z in [-5.858,-.826]:
    post((X+.174*s,.127,z),(X+.174*s,3.041,z),.065,'536768')
    for y in [.416,1.457,2.446]:box(X+.166*s,y,z,.181,.052,.158,tin)
  # An opaque back storeroom and an actual neighbouring equipment bay.
  box(0,1.554,-D+.062,W,3.112,.156,'ccc3ad',True)
  box(-2.184,1.5,-D*.5,9.057,2.964,D-.35,'d7ceb5',True)
  solid(-2.51,.016,8.439,.391,.974,1.527)
  for j in range(4):
   x=-5.638+j*2.092
   panes(x,1.769,.008,1.965,1.196,U0,True)
   box(x,1.119,.109,2.149,.065,.213,'938b76')
   for h in [1.364,1.462]:box(x,h,.147,2.116,.021,.038,U0)
  box(-2.18,.519,-.016,9.126,1.048,.273,'bcb497')
  box(-2.18,2.672,.017,9.176,.521,.281,O)
  for q in range(3):
   X=[-6.674,2.327,6.709][q]
   box(X,1.559,.012,.253,3.123,.427,U0,True)
   box(X,.293,.034,.32,.519,.481,'a59c88')
  box(4.533,2.814,0,4.372,.356,.342,'768a85')
  for j in range(4):box(4.536,2.522+.061*j,.091,4.132,.069,.094,'99aca6')
  for s in [-1,1]:
   box(0,3.07,-3.176+s*1.948,14.666,.146,4.219,tin,tilt=s*.123)
   for k in range(32):
    box(-7.201+k*.459,3.162,-3.176+s*1.943,.051,.056,4.196,'4d6f6a',tilt=s*.123)
  box(0,3.376,-3.167,14.712,.14,.194,'416262')
  box(0,2.837,.824,14.752,.163,.156,U0)
  box(0,2.848,-7.148,14.715,.174,.175,U0)
  for X in [-6.547,-4.32,.057,2.953,6.279]:
   post((X,2.49,-.119),(X,2.857,.897),.034,'596c68')
  board('陸 上 競 技 部',-2.127,2.63,.151,3.211,.419,'355853')
  box(-2.096,2.927,.643,1.739,.168,.265,'304749')
  box(-2.096,2.808,.651,1.724,.044,.217,'fbefc3')
  glow(-2.096,2.718,.53,4.876,1.748,1)
  attach('roundClock',1.731,2.062,.124)
  for j in range(2):
   attach('schoolLight',4.574,2.744,-4.753+j*3.572)
   attach('hurdleCart',3.416+j*1.833,.032,-4.815)
  attach('hurdleCart',5.396,.019,-1.871)
  # Long poles, extra cones and bags hanging from pegs along the inside.
  for x in [2.684,4.578,6.386]:
   for z in [-6.002]:
    box(x,1.842,z,.047,1.784,.029,'435555')
    box(x,1.782,z+.177,.047,.048,.381,'7d9999')
  for j in range(7):
   post((2.578,1.851+j*.042,-5.961+.052*(j%3)),(6.398,1.851+j*.042,-5.961+.052*(j%3)),.027,pick(['e4ad4d','efe9d4','7c9ea7']))
  for j in range(6):attach('trackMarker',2.723,.029,-.423-j*.467)
  attach('bench',-4.447,.009,.411)
  attach('bibs',-4.119,.447,.404)
  attach('clubBag',-4.988,.439,.411)
  attach('clubSpikes',-4.271,.016,.824)
  attach('clubSpikes',-.42,.016,1.101,-.228)
  attach('waterStation',-6.024,.024,.547)
  attach('relayStand',-.822,.022,.701)
  solid(2.337,-3.198,.164,6.241,.019,2.832)
  attach('pot1',-6.853,.01,.648)
  attach('pot3',1.047,.019,.532)
  for x in (-6.029,-3.024,.579):attach('wallAc',x,.019,-6.924,pi)
 place('clubAnnex',132.491,.007,-50.287,-pi/2)
 plan['blocks'].append(['clubAnnex',135.691,-50.287,6.431,13.891])
 plan['shelter'].append([135.602,-45.8,6.508,4.031,0,2.885])
 with model('roadTraining'):
  flat(135.792,.018,-50.239,10.873,15.197,coat('aaa390',asphalt))
  flat(132.492,.024,-50.44,2.669,14.254,coat('bbae98',paver))
  flat(135.831,.028,-50.29,6.612,14.436,coat('b1ac9d',asphalt))
  for j in range(14):flat(143.842,.024,-46.721+.293*j,5.262,.031,'887d6b')
  flat(143.842,.013,-46.721+.293*6.5,5.394,3.938,coat('a4947c',asphalt))
 place('roadTraining',0,0,0)
 place('parkingBay',143.821,.005,-44.973)
 place('hurdleCart',134.158,.028,-60.837,pi/2)
 place('relayStand',127.882,.019,-110.945,pi/2)
 place('waterStation',126.691,.019,-120.449,pi/2)
 place('lapBell',129.437,.017,-167.248,pi/2+.369)
 place('lapBell',224.763,.021,-88.963,-pi/2+.341)
 for j in range(5):
  place('trackMarker',129.998,.026,-165.541+2.743*j)
  place('trackMarker',224.27,.024,-89.816-2.765*j)
  place('trackMarker',204.761-j*1.92,.03,-187.204)
 for j in range(4):
  z=-95.229-j*18.89
  place('clubBag',126.808,.379,z,pi/2+.111*j)
  place('bibs',126.812,.386,z-.601,pi/2)
 for z in [-101.32,-134.618,-144.062]:
  place('teaBucket',127.52,.024,z,pi/2)
 place('hurdleCart',128.651,.022,-156.484,pi/2)
 place('watering',143.42,.019,-48.537)
clubhouse()

def groundsman():
 # A second hand lettered board faces the returning runners across
 # the trees. It is an equipment list, not an invented match result.
 with model('trackBoard'):
  for s in [-1,1]:
   box(1.623*s,.22,0,.411,.447,.616,'afa79a')
   box(1.623*s,1.643,0,.141,3.056,.167,'365858')
   box(s*1.661,2.991,.143,.143,.097,1.219,'416463')
   post((1.633*s,2.26,.044),(s*1.633,2.996,.732),.039,'846446')
  box(0,3.133,.16,3.996,.111,1.317,'36635f',tilt=.14)
  for j in range(14):box(-1.876+.287*j,3.212,.156,.029,.043,1.325,'3c6b67',tilt=.14)
  box(0,1.876,-.018,3.228,2.113,.119,'344f4d')
  frame(0,1.866,.048,3.137,2.046,.097,.076,'936647')
  word('運動場 使用案内',0,2.663,.073,2.176,.228,'f3e6b5')
  box(0,2.442,.084,2.957,.022,.021,'a8b9a7')
  for k,(title,info) in enumerate([('朝練','基礎走　ストレッチ'),('放課後','走高跳　ハードル'),('片付け','器具は倉庫へ')]):
   y=2.161-.428*k
   word(title,-1.04,y,.083,.48,.171,'ddbd75')
   word(info,.376,y,.092,1.788,.158,'f1eddc')
   box(0,y-.213,.088,2.849,.012,.022,'71847b')
  corner(0,.951,.128,2.474,.065,.214,'906043')
  corner(-.667,1.02,.134,.249,.097,.14,'ca8748')
  solid(0,0,3.376,.31,.339,2.763)
  solid(0,0,3.532,.62,0,.315)
 place('trackBoard',131.371,.009,-65.553,-pi/2+.18)
 # Round-ended shelters at the
 # infield coaching areas. Each bench has a continuous path to the pitch.
 with model('dugout'):
  for x in [-3.426,0,3.426]:
   post((x,.039,-.673),(x,1.177,-.673),.043,'698980')
   for j in range(13):
    def arch(j):
     a=j*.121
     return (x,1.163+.916*sin(a),.236-.91*cos(a))
    post(arch(j),arch(j+1),.045,'597373')
    if x==0:
     a,b=arch(j),arch(j+1)
     P.geo([(s*3.456,u[1],u[2]) for s in [-1,1] for u in [a,b]],[(0,1,3,2)],coat('70989a' if j<8 else 'b9cbbd',metal))
   post((x,2.078,.243),(x,2.073,.897),.037,'52716f')
  box(0,2.081,.612,6.983,.036,.665,'b4c5bd')
  box(0,2.061,.912,7.061,.153,.076,'386263')
  for s in [-1,1]:
   box(s*1.724,.624,-.689,3.422,1.219,.047,'789693')
   solid(s*3.384,.107,.18,1.554,0,2.09)
  for j in range(8):
   x=-2.751+j*.791
   corner(x,.451,.117,.694,.116,.57,'395c68',.057)
   corner(x,.711,-.164,.656,.516,.084,'46747c',.041)
   for z in [-.068,.296]:cyl(x,0,z,.051,.431,'4e6667')
  solid(0,-.13,6.892,1.119,0,1.128)
 place('dugout',142.294,.038,-119.531,pi/2)
 place('dugout',142.294,.038,-136.361,pi/2)
 place('clubBag',142.421,.538,-117.564,pi/2)
 place('bibs',142.421,.543,-135.176,pi/2)
 for x,z in [(144.26,-123.648),(144.009,-132.279),(144.129,-113.391)]:place('trackMarker',x,.027,z)
 # Utility building against the far corner. Angle the small porch
 # toward the arc. Sports-day pennants are individually stitched strips.
 with model('rakeCabin'):
  spot='486e6b'
  box(0,1.644,0,13.304,3.288,7.387,'b0b4a1',True)
  box(0,.235,0,13.541,.472,7.569,'a29b89')
  for s in [-1,1]:
   x=3.187*s
   for i in range(28):
    y=.129+i*.088
    box(x,y,3.724,5.762,.085,.122,'9dac9f')
    box(x,y-.043,3.771,5.757,.016,.051,'748682')
   for h in [.323,1.082]:box(x,h,3.812,5.634,.039,.044,spot)
   corner(x,.59,3.832,.336,.116,.046,'465459')
   box(x,2.611,3.883,6.126,.273,.517,spot)
   board('器具庫' if s<0 else '用具室',x,2.63,4.162,1.139,.258,spot,'e5dcc4')
   panes(x,3.02,3.739,5.518,.445,'536a66',True)
   X=6.719*s
   windowSide(X,2.105,.064,4.562,1.344,spot)
   for h in [1.647,1.829]:box(X+.063*s,h,0,.057,.043,5.292,'314850')
   for z in [-3.301,3.261]:cyl(X,0,z,.073,3.387,'54706b')
   box(X,3.391,.791,.061,.168,10.211,'3e6264',tilt=.02)
   box(X,1.507,5.639,.116,3.221,.121,'3d5454',True)
   post((X,2.336,5.656),(X,3.31,4.219),.053,'39504c')
  box(0,3.327,.784,13.916,.147,9.998,'547878',tilt=.022)
  for k in range(30):box(k*.477-6.941,3.437,.853,.05,.058,10.113,'759590',tilt=.022)
  for z in [5.862,-4.14]:box(0,3.376-.022*z,z,14.18,.148,.108,'304c50')
  for j in range(12):
   X=-6.282+j*1.139
   h=2.919-.183*sin(j*pi/11)
   post((X-.571,h+.069,5.64),(X+.57,2.988-.183*sin((j+1)*pi/11),5.64),.013,'646054',n=4)
   P.geo([(X-.241,h+.068,5.641),(X+.251,h+.07,5.642),(X+.114,h-.443,5.745)],[(0,1,2)],
         coat(['e6b350','438c9c','efead6','bf5446'][j%4],flyingCloth))
  for s in [-1,1]:
   attach('trackMarker',6.744*s,.029,5.275)
   attach('cycleInk' if s>0 else 'cycleSky',7.536*s,.012,2.453,pi*.5+.033*s)
   attach('wallAc',5.42*s,.021,-4.116,pi)
   attach('schoolLight',3.116*s,3.121,4.942)
  attach('schoolNotice',8.688,0,6.999,-.523)
  attach('hurdleCart',-4.116,.027,5.446,pi/2)
  attach('bench',1.851,.018,4.426,0)
 place('rakeCabin',217.391,0,-212.164)
 plan['blocks'].append(['rakeCabin',217.391,-212.164,13.453,7.491])
 with model('roadEquipment'):
  flat(217.491,.012,-210.126,16.237,13.313,coat('a19e93',asphalt))
  for h in [-205.643,-204.225]:
   for i in range(12):flat(211.913+i*1.036,.022,h,.817,.075,coat('efcb64',33))
  flat(224.135,.013,-202.629,5.963,4.093,'b2ac9e')
  flat(225.469,.015,-183.783,2.418,35.866,'b2ac9e')
  flat(225.238,.016,-154.071,2.416,24.384,'afad9e')
  flat(224.83,.015,-120.173,2.461,43.836,'b1ac9d')
  flat(225.168,.016,-82.334,2.239,32.96,'b2ac9e')
  flat(225.283,.017,-56.998,2.331,18.417,'b2ac9e')
  flat(219.529,.013,-49.458,13.486,2.357,'b2ac9e')
  for i in range(5):flat(216.715+i*1.323,.027,-55.206,.056,8.961,white)
  flat(219.192,.019,-55.317,7.368,9.044,coat('9f9380',asphalt))
 place('roadEquipment',0,0,0)
 # Empty metal goals that pupils wheel out for club practice.
 with model('smallGoal'):
  for s in [-1,1]:
   x=s*1.504
   post((x,.049,0),(x,1.949,0),.046,white,n=12)
   post((x,.053,-1.751),(x,1.946,-.083),.045,'d8d6c1',n=11)
   post((x,.078,-1.746),(x,.059,-.03),.043,'bcbaa9',n=10)
   solid(x,-.816,.105,1.756,0,1.984)
   post((x-.044,.114,-1.564),(x+.074,.114,-1.564),.084,'404b4b',n=12)
   for k in range(10):
    y=.168+k*.162
    post((x,y,-.031),(x,y,-1.691+y*.81),.009,'dbd7bc',n=4)
  post((-1.501,1.961,0),(1.501,1.961,0),.046,'eee8d8',n=12)
  post((-1.501,.106,-1.711),(1.501,.106,-1.711),.045,'d4d3bf',n=10)
  solid(0,-.941,3.114,1.697,.084,1.884)
  for i in range(22):
   x=-1.496+i*.142
   post((x,.105,-1.696),(x,1.93,-.046),.006,'d4d4bd',n=4)
  for i in range(16):
   y=.105+i*.116
   post((-1.483,y,-1.696+(y-.105)*.903),(1.486,y,-1.696+(y-.105)*.903),.007,'ebe3c6',n=4)
 for i in range(3):place('smallGoal',217.979,.017,-58.514+i*3.428,.018*i+pi/2)
 for z in [-51.868,-56.271]:place('hurdleCart',221.119,.021,z,-.027*z)
 # Windbreaks. Avoid reducing the clearance around the outside straight
 # to squeeze in an access road or a billboard.
 for j,(x,z) in enumerate([(121.586,-211.71),(129.281,-214.13),(140.237,-212.476),(142.344,-207.835),
                           (152.834,-214.013),(125.899,-42.143),(142.554,-48.221),(147.488,-44.735),
                           (213.021,-44.312),(224.881,-44.158),(208.026,-49.48),(212.381,-53.792),
                           (217.97,-63.158),(221.459,-64.284),(227.281,-215.823),(204.392,-213.283)]):
  place('tree'+str([0,1,3,2][j%4]),x,.007,z,j*1.307)
  place('rootBed',x,.009,z)
  place('meadow2',x-.541,.007,z-.327)
 for x,z,a,count in [(129.744,-212.014,0,7),(155.22,-40.151,pi,7),(205.658,-41.344,pi,12),
                    (219.178,-61.381,0,5),(196.112,-215.274,.18,5)]:
  for j in range(count):
   X=x+.831*j*cos(a);Z=z-.831*j*sin(a)
   place('verge'+str(j%4),X,.012,Z,a)
   if j%2:place('hedge'+str(j%4),X,0,Z-.571*cos(a),a)
groundsman()
random.setstate(clubState)
