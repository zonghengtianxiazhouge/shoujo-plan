"""潮見釣具店. A small tackle shop and open boat racks on the east bank."""
riverbend=random.getstate();random.seed(21748)
def riverGear():
 with model('creel'):
  # Woven basket and a slotted lid.
  taper([(.009,.146,.091,0),(.047,.189,.141,0),(.211,.174,.124,0),(.248,.151,.103,0)],'916c46',20)
  for k in range(25):
   t=k*.251327
   for j in range(6):
    y=.039+j*.038
    rx=.191-j*.006;rz=.142-j*.006
    def line(u):return (rx*cos(u),y,rz*sin(u))
    post(line(t),line(t+.253),.009,'d5ad65' if j%2 else 'b48c52',n=5)
   post((.187*cos(t),.028,.139*sin(t)),(.154*cos(t),.248,.104*sin(t)),.009,'bb904f',n=5)
  corner(0,.248,0,.211,.037,.138,'ac8148')
  box(0,.269,0,.136,.014,.066,'543d28')
  for i in [-1,1]:
   for k in range(16):
    def bow(j):return (.144*cos(j*pi/16),.213+.15*sin(j*pi/16),i*.062)
    post(bow(k),bow(k+1),.009,'644733',n=6)
 with model('anglingRod'):
  post((0,0,0),(0,.461,.017),.028,'725139',.02)
  for i in range(16):cyl(0,.107+i*.017,.006+i*.00055,.029,.011,'b79164',n=8)
  post((0,.381,.017),(0,2.17,.107),.023,'344452',.006,7)
  for j in range(7):
   y=.513+j*.263;z=.02+.0134*j
   cyl(0,y,z,.026-.0021*j,.034,'b98544')
   ringAt(.024-.0013*j,y+.02,z+.023,.019,'495d57')
  for s in [-1,1]:post((0,.311,.007),(s*.054,.351,.066),.01,'b6b294')
  post((-.069,.37,.087),(.076,.37,.087),.043,'415355',n=14)
  post((-.044,.37,.087),(.044,.37,.087),.048,'be9955',n=12)
  post((.076,.369,.087),(.079,.451,.131),.009,'5a655f')
  post((.073,.45,.128),(.109,.45,.128),.012,'815033')
 with model('rodRack'):
  for s in [-1,1]:
   x=.653*s
   box(x,.426,0,.076,.852,.431,'79533b')
   box(x,.064,0,.121,.123,.491,'533c31')
  for y in [.139,.754]:
   box(0,y,-.091,1.369,.121,.098,'ae7755')
   box(0,y,.093,1.337,.063,.071,'8a6043')
   for j in range(8):box(-.584+.166*j,y,.011,.026,.093,.212,'c78e56')
  for j in range(7):
   if j==3:continue
   attach('anglingRod',-.499+.166*j,.063,.005,0 if j%2==0 else .124)
  box(0,.082,0,1.372,.045,.37,'826043')
  board('貸 し 竿',0,.754,.139,.518,.174,'2a5651')
  solid(0,0,1.402,.49,0,1.923)
 with model('landingNet'):
  post((0,.009,.032),(0,.97,.031),.024,'825737',.018)
  for k in range(18):
   def pt(i,t):
    a=2*pi*i/18
    return (.31*(1-.691*t)*cos(a),1.275+.316*(1-.824*t)*sin(a)-.081*t,.033-.279*t)
   post(pt(k,0),pt(k+1,0),.014,'5a777a',n=6)
   for b in range(6):
    post(pt(k,b/6),pt(k,(b+1)/6),.003,'839b8b',n=4)
    post(pt(k,(b+1)/6),pt(k+1,(b+1)/6),.003,'829f8c',n=4)
  for k in range(9):post(pt(k,1),pt(k+9,1),.003,'91aca9',n=4)
 with model('tackleBins'):
  box(0,1.084,-.184,2.474,2.168,.109,'91603f',True)
  for s in [-1,1]:
   box(s*1.212,1.121,0,.106,2.242,.532,'6c4d39')
  for k in range(5):
   h=.119+.396*k
   box(0,h,0,2.448,.061,.527,'af754d')
   box(0,h,.257,2.497,.091,.046,'7f5237')
   for j in range(6):
    x=-.974+.388*j
    if k<2:
     col=pick(['537d85','d69847','425556','9a4937','b19f76'])
     corner(x,h+.15,.061,.312,.229,.292,col,.028)
     box(x,h+.175,.214,.159,.058,.007,'ded3b6')
     for u in [-.095,.095]:box(x+u,h+.201,.217,.021,.082,.018,'d8ba77')
    elif k==2:
     for a in range(3):
      cyl(x,h+.04+.093*a,.083,.146,.092,pick(['83613b','4c706c','933931','c99644']),n=15)
      cyl(x,h+.111+.093*a,.083,.162,.026,'d7d2b6',n=16)
    else:
     X=x-.1
     box(x,h+.102,.076,.342,.149,.264,'365966')
     for a in range(4):
      U=X+.068*a
      cyl(U,h+.112,.132,.005,.241,'cbb68f',n=6)
      ball(U,h+.256,.136,.028,.058,.028,pick(['f28232','dcbaa1','dadc55','ed6136']),7,5)
      cyl(U,h+.278,.134,.012,.054,'f6f0dd',n=7)
  box(0,2.058,0,2.486,.071,.536,'b48350')
  for j in [-1,0,1]:attach('creel',.671*j,2.095,.022,j*.117)
  solid(0,0,2.516,.567,0,2.21)
 with model('reelBoard'):
  # A low sample case under pegboard. Fishing lures, hooks, and wound
  # spools hang separately: seen in profile from the front door too.
  box(0,1.323,-.186,2.311,1.764,.078,'b79368')
  frame(0,1.317,-.119,2.337,1.761,.074,.083,'693f2c')
  for s in [-1,1]:
   x=.825*s
   attach('landingNet',x,.372,.153)
   box(x,.328,.039,.346,.629,.346,'345364',True)
   box(x,.616,.039,.396,.048,.395,'e2c488')
  for j in range(7):
   x=(j-3)*.137
   for k in range(3):
    y=1.948-.327*k
    tone=pick(['fe744b','507772','849ea7','d09043','b95339'])
    post((x,y,-.183),(x,y,.014),.007,'594736')
    box(x,y-.109,-.021,.103,.25,.012,'eee2c7')
    box(x,y-.011,-.011,.101,.052,.019,tone)
    ball(x,y-.131,-.002,.021,.074,.023,tone,10,6)
    ball(x+.002,y-.093,.023,.005,.006,.004,'262532')
    post((x,y-.193,.003),(x,y-.221,.006),.002,'55565b')
    post((x,y-.221,.006),(x-.021,y-.208,.007),.003,'55565b')
   y=.976
   post((x,y,-.176),(x,y,.048),.021,'916447')
   post((x,y,-.073),(x,y,.031),.065,'304f58',n=16)
   post((x,y,.031),(x,y,.044),.068,'a37349',n=20)
  box(0,.417,0,.981,.795,.501,'845239',True)
  corner(0,.812,0,1.041,.075,.534,'e6b56e')
  for j in range(5):
   y=.127+j*.143
   box(0,y,.26,.905,.117,.029,'ac784c')
   for s in [-1,1]:box(.216*s,y,.291,.12,.032,.049,'c4985f')
  board('ル ア ー',0,2.097,-.084,.921,.208,'244953')
 with model('prizeTrout'):
  solid(0,-.115,2.481,.233,.482,1.776)
  # A hand carved trout above the price list, polished bronze plate.
  box(0,1.792,-.171,2.458,.872,.073,'334547')
  frame(0,1.799,-.117,2.481,.892,.066,.062,'875a3f')
  ball(-.152,1.804,-.012,.723,.194,.146,'a4ada3',36,18)
  ball(-.154,1.886,-.003,.641,.122,.132,'446466',32,14)
  ball(-.218,1.762,.024,.623,.071,.135,'c39676',25,12)
  ball(-.737,1.842,.092,.033,.033,.021,'ffe2a3',14,8)
  ball(-.744,1.849,.11,.02,.02,.012,'253142',14,9)
  for s in [-1,1]:
   P.geo([(.41,1.808+.116*s,.058),(.479,1.806,.045),(.907,1.815+.209*s,.034),
    (.821,1.807,.087)],[(0,1,2),(1,2,3)],'69766d')
   P.geo([(-.152,1.834+.111*s,.051),(.147,1.802+.324*s,.026),(.093,1.829+.137*s,.013)],
          [(0,1,2)],'5a736a')
  for j in range(18):
   x=-.532+.049*j
   ball(x,1.888+.017*cos(j*1.581),.108-.204*(x+.139)**2,.01,.013,.01,'374843')
  board('青 庭 川   62 cm',.662,1.517,.021,.829,.15,'d6b771','523827')
  box(0,.85,-.155,2.019,.626,.097,'264d4b')
  frame(0,.85,-.078,2.039,.665,.044,.064,'ad784e')
  word('日釣券    1,000 円',-.021,.98,-.069,1.237,.123,'e9dda6')
  word('年    券    6,000 円',-.021,.716,-.069,1.256,.121,'f1e9d5')
riverGear()

def anglerShop():
 pine='284f56';woodC='87563a';panel='d7c399'
 with model('fishingShop'):
  W=9.762;D=5.859
  # Hand-painted enamel fish assembled as two tapered, bent metal
  # panels. The gill, eye and fins stand off the backboard.
  gable(W,D,3.657,'435962')
  box(0,3.343,0,W,.736,.231,woodC)
  box(0,2.911,0,W,.268,.273,'5a4438')
  box(0,3.585,.144,6.545,.779,.146,'21434f')
  frame(0,3.59,.232,6.376,.696,.046,.049,'e1a967')
  word('潮 見 釣 具 店',-.031,3.585,.261,3.874,.429,'f7ecc8')
  for s in [-1,1]:
   x=2.573*s
   def vertex(u,v,z=.28):return (x+u*s,3.597+v,z)
   P.geo([vertex(u,v) for u,v in [(-.449,0),(-.271,.137),(.012,.112),(.277,.03),(.437,.172),(.392,0),
                   (.46,-.158),(.26,-.057),(.007,-.14),(-.289,-.098)]],[(0,1,9),(9,1,2,8),(8,2,3,7),(4,5,3),(3,5,7),(5,6,7)],'a6c8bd')
   P.geo([vertex(-.169,.106),vertex(.063,.227),vertex(.043,.103)],[(0,1,2)],'d69a5b')
   P.geo([vertex(-.099,.01,.291),vertex(.131,-.117,.295),vertex(.083,.006,.299)],[(0,1,2)],'52868a')
   post(vertex(-.276,.027,.289),vertex(-.276,.027,.314),.024,iron,n=12)
   X=s*W*.5
   box(X,1.802,-D/2,.169,3.604,D,panel,True)
   box(X,1.821,.006,.234,3.642,.356,woodC,True)
   for j in range(23):box(X+s*.089,.483,-.106-j*.251,.07,.931,.246,'735244')
   for y in [.134,.981,2.576,3.456]:box(X,y,-D/2,.277,.108,D,woodC)
   windowSide(X+s*.096,1.689,-3.744,2.719,1.184,pine)
   box(X,2.97,-2.957,.215,.108,6.188,pine)
   post((X+.141*s,.094,-5.156),(X+.141*s,3.635,-5.156),.064,'668285')
   box(s*2.987,.486,.039,3.733,.982,.213,'795232',True)
   for j in range(14):box(s*2.987+(j-6.5)*.257,.492,.166,.233,.887,.065,'956343')
   panes(2.958*s,1.826,.017,3.694,1.756,'63463a')
   for j in range(5):box(s*2.955+(j-2)*.698,1.813,.093,.039,1.71,.057,'714733')
   solid(2.957*s,.012,3.695,.139,.972,1.843)
   # Narrow pillars and the same moving door hardware as the station shops.
   box(s*1.136,1.379,0,.126,2.758,.243,woodC,True)
   box(s*1.144,.428,.066,.159,.863,.189,pine)
   post((s*4.698,.092,1.854),(s*4.698,2.762,1.854),.059,pine)
   solid(s*4.698,1.854,.129,.134,.019,2.752)
   box(s*4.704,2.829,.922,.106,.129,2.312,woodC,tilt=.131)
   post((s*4.692,2.043,1.856),(s*4.692,2.746,.738),.042,woodC)
   ringAt(s*4.701,1.751,1.939,.258,['d85831','eaddbb'])
   attach('schoolLight',s*2.218,3.332,-2.364)
   attach('rodRack',s*2.24,.026,.633)
   attach('landingNet',s*3.441,.018,.654)
   attach('landingNet',s*3.755,.018,.741)
   solid(s*3.633,.661,.966,.278,.049,1.519)
   attach('creel',s*3.874,.036,.917,.144*s)
   solid(3.874*s,.917,.391,.259,.032,.268)
   turn=0 if s>0 else pi
   door('shopSlider',s*.468,.035,.214,.921,turn)
   door(pane(.886,1.594),s*.468,1.367,.214,.921,turn)
   box(s*1.019,1.176,.217,.109,2.352,.116,pine)
   attach('pot1',s*4.568,.006,.819)
   attach('reelBoard' if s>0 else 'tackleBins',3.948*s,.044,-2.541,-pi*.5*s)
  for i in range(20):
   X=(i-9.5)*.517
   box(X,2.871,1.026,.521,.08,2.243,'425e68' if i%4<2 else '59757a',tilt=.189)
  for i in range(9):
   X=(i-4)*.49
   box(X,2.607,2.183,.061,.181,.038,'68473b')
  box(0,2.666,2.14,10.311,.162,.148,pine)
  box(0,3.446,-D/2,W,.127,D,'aa8058')
  for x in [-3.156,-1.471,.997,3.027]:
   box(x,3.336,-2.759,.13,.158,D+.23,'82563a')
  box(0,1.811,-D,W,3.622,.176,'b29671',True)
  for y in [.151,1.061,2.683,3.231]:box(0,y,-D+.096,W,.116,.146,'60402c')
  attach('prizeTrout',-3.118,.038,-5.33)
  attach('reelBoard',-.018,.038,-5.292)
  attach('tackleBins',3.315,.038,-5.179)
  box(-1.986,.508,-3.134,3.163,.986,.839,'8f6347',True)
  corner(-1.986,1.036,-3.132,3.346,.107,1.014,'bc8c5a')
  attach('till',-.963,1.091,-3.014)
  attach('creel',-2.966,1.098,-3.149)
  board('入 漁 券',-1.658,.777,-2.675,1.106,.344,'f2d171','224744')
  attach('roundClock',.014,2.885,-5.645)
  attach('tackleBins',1.328,.033,-2.712)
  attach('tackleBins',1.328,.033,-3.292,pi)
  for j in range(6):
   X=(j-2.5)*.329
   ball(X,2.682,.235,.029,.033,.022,'dfc495')
   if j%2:continue
   box(X,2.644,.189,.242,.077,.064,pine)
  for s in [-1,1]:attach('gardenLight',4.699*s,2.185,1.904)
  panes(0,2.483,.035,2.105,.449,'88644a',True)
  box(0,2.23,.184,2.125,.094,.146,pine)
  box(0,.052,.283,2.221,.032,.779,'928374')
  for j in range(5):box(0,.072,.159+.11*j,2.143,.013,.047,'c8b596')
  # Short noren, cut into four strips above eye height.
  post((-1.367,2.571,.427),(1.367,2.571,.427),.027,'634839')
  for s in [-1,1]:post((s*1.176,2.574,.024),(s*1.176,2.574,.443),.036,'344654')
  for j,ch in enumerate('つりえさ'):
   x=-.794+j*.529
   box(x,2.353,.432,.509,.449,.018,coat('264654',fabric))
   word(ch,x,2.343,.453,.223,.217,'f5dfb3')
   box(x,2.194,.45,.502,.017,.014,'e4ab51')
   for s in [-1,1]:box(x+s*.209,2.563,.424,.051,.113,.052,'526b73')
  attach('bench',-2.134,.023,1.827)
  attach('pot3',1.767,.015,1.664)
  attach('crate',3.561,.027,1.761)
  attach('crate',4.132,.026,1.738)
  attach('creel',3.621,.305,1.717)
  attach('watering',2.995,.019,1.851)
  for k in range(2):
   attach('wallAc',1.293+k*1.134,.019,-6.201,pi)
 place('fishingShop',236.481,.009,112.361,-pi/2)
 plan['blocks'].append(['fishingShop',239.411,112.361,5.976,9.899])
 plan['shelter'].append([238.361,112.361,8.021,9.812,0,3.432])
 with model('roadTackle'):
  flat(237.114,.019,112.336,13.941,11.341,coat('aaa797',asphalt))
  flat(235.051,.032,112.36,3.072,10.116,coat('b8ae96',paver))
  flat(239.54,.043,112.364,6.093,9.744,coat('a67a4d',timber))
  flat(236.217,.068,112.361,.784,2.216,'928374')
  flat(239.5,.012,100.152,8.514,12.432,coat('acaa96',asphalt))
  flat(231.818,.014,99.816,6.631,2.633,coat('aea795',asphalt))
  flat(232.046,.021,105.217,2.776,8.312,'b3ada2')
 place('roadTackle',0,0,0)
anglerShop()

def riverHouse():
 # The same cedar hulls as the two moored skiffs. On timber cradles,
 # with exposed keels rather than the water hiding their underside.
 for boat in (0,2):
  with model('launch'+str(boat)):
   old=parts['skiff'+str(boat)]
   P.v.extend(old.v);P.f.extend(old.f);P.tags.extend(old.tags);P.c.extend(old.c)
   for j in range(28):
    def floor(k,s):
     t=(k-14)/14
     return (2.66*t*.76,-.264+.222*t*t-.057*t,.799*(1-t*t*(.685+.316*t))*.76*s)
    P.geo([floor(j,-1),floor(j,1),floor(j+1,1),floor(j+1,-1)],[(0,1,2,3)],'605242')
    post(floor(j,0),floor(j+1,0),.042,'62493a',n=7)
   for s in [-1,1]:
    for t in [-1,1]:
     X=s*1.347
     box(X,-.413,t*.727,.171,.542,.171,'7a593b',True)
     post((X,-.553,t*.736),(X,-.173,t*.343),.05,'74583e')
    box(1.347*s,-.264,0,.197,.132,1.839,'8c6749')
   solid(.06,0,5.132,1.721,-.34,.826)
   solid(0,0,3.128,1.646,-.671,.35)
 with model('launchShed'):
  for s in [-1,1]:
   for j in [-1,0,1]:
    X=s*3.061;Z=j*2.751
    box(X,.223,Z,.293,.431,.268,'a59d92',True)
    box(X,1.614,Z,.15,3.125,.159,'805037',True)
    post((X,2.246,Z),(X-.815*s,3.051,Z),.05,'613b2c')
    if j!=1:post((X,2.335,Z),(X,2.984,Z+.769),.044,'916035')
    if j!=-1:post((X,2.335,Z),(X,2.984,Z-.769),.044,'916035')
   box(s*3.061,3.052,0,.173,.146,6.516,'6a4738')
   box(s*1.775,3.538,0,3.782,.117,6.771,'486871',roll=-s*.328)
   for j in range(21):
    box(s*1.771,3.629,-3.318+j*.33,3.783,.049,.051,'6d8e96',roll=-s*.328)
   X=3.631*s
   box(X,2.947,0,.142,.236,6.838,'37585b')
   for t in [-1,1]:
    box(s*1.779,3.479,3.454*t,3.837,.148,.104,'d7caaa',roll=-s*.328)
    if s>0:box(0,3.057,t*2.758,6.927,.164,.154,'8f6741')
   ringAt(3.065*s,1.873,2.917,.272,['d65e35','e9d3a7'])
   box(s*3.065,2.16,2.882,.064,.064,.314,'596568')
  for j in range(4):box(0,1.273+.294*j,-2.748,6.273,.155,.069,'905a41')
  solid(0,-2.748,6.196,.134,0,2.414)
  for X in [-2.619,-2.196,-1.78,-1.417]:
   box(X,1.728,-2.584,.069,2.398,.073,'b69357',roll=-.26)
   box(X+.257,.858,-2.584,.197,.761,.092,'cc975b',roll=.287)
  board('潮 見 舟 置 場',0,3.067,2.895,2.641,.384,'3d6366')
  for x in [-1.587,1.587]:attach('schoolLight',x,3.107,.067)
  box(0,4.179,0,.183,.173,6.946,'304d50')
  for x in [-1.981,1.988]:
   attach('crate',x,.027,-2.315)
   attach('crate',x+.613,.018,-2.32)
   attach('creel',x+.317,.297,-2.322)
  attach('launch0',0,.706,-1.208)
  attach('launch2',0,.706,1.231)
 place('launchShed',239.191,.001,99.607,-pi/2)
 plan['blocks'].append(['launchShed',239.191,99.607,5.622,6.279])
 plan['shelter'].append([239.191,99.607,6.781,7.141,0,3.241])
 for j in range(5):
  x=230.681+j*2.472
  place('verge'+str(j%4),x,.011,94.838)
  place('hedge'+str(j%3),x,.006,94.174)
 for x,z in [(231.536,96.899),(241.653,94.493),(230.233,104.613),(232.446,117.448)]:
  place('tree'+str(int(z)%4),x,.008,z,U(-1,1))
  place('meadow3',x-.128,.012,z+.606)
  place('rootBed',x,.004,z)
 for j in range(3):
  place('crate',236.576+j*.734,.044,103.246)
  place('creel',236.69+j*.685,.294,103.26)
 place('gardenPathLight',233.31,.007,99.147)
 place('gardenPathLight',231.256,.01,107.424)
 place('gardenPathLight',234.324,.014,116.351)
 place('cycleSky',233.996,.038,115.794,pi*.5)
 place('bench',233.746,.007,96.662,.171)
 place('pathScreen',238.292,.006,119.617,pi)
 place('verge3',238.321,.006,119.081,.14)
 place('pot2',240.386,.012,119.321)
 place('citrus',230.436,.005,118.663)
riverHouse()
random.setstate(riverbend)
