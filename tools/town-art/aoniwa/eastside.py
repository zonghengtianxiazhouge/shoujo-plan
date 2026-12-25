"""The eastern end of the train line has open corridors and a boatyard,
in contrast to the deep eaves and clay walls of the rural northwest."""
def flats(kind,n,siding,doorsC,ironC):
 with model(kind):
  W,D=10.657,7.266
  H=n*2.936+.171
  shopfront(kind,W,D,H,siding,ironC,'flat' if n==3 else 'gable')
  for k in range(n):
   y=.146+k*2.936
   box(0,y-.082,.732,W+.083,.163,1.594,'b9b7a8')
   box(0,y-.069,1.519,W+.176,.171,.104,ironC)
   # At the rear each flat has its own drying balcony.
   for j in range(2):
    x=(j-.5)*5.268
    box(x,y+.034,-D-.431,4.541,.147,.989,'c3bca9')
    for q in [-1,1]:box(x+q*2.214,y+.516,-D-.465,.067,1.034,.834,'c6c0ab')
    rail(x,y+.049,-D-.891,4.479,.996,ironC)
    if k==0:solid(x,-D-.459,4.543,.935,0,1.211)
    if (k+j)%2==1:
     for q in [-1,1]:box(x+q*1.311,y+1.989,-D-.382,.047,.092,.911,iron)
     attach('towels',x,y+1.931,-D-.538,pi)
    else:attach('wallAc',x-.915,y+.123,-D-.435,pi)
    X=x-.99
    box(X,y+1.018,.077,.962,2.041,.116,doorsC)
    frame(X,y+1.023,.133,1.046,2.113,.049,.094,ironC)
    box(X,y+1.9,.156,.771,.082,.049,'838a8c')
    box(X,y+.914,.174,.331,.044,.063,'c1c2ae')
    post((X+.216,y+1.142,.168),(X+.373,y+1.142,.168),.018,'b8afa1')
    box(X+.594,y+1.431,.137,.173,.258,.144,'585d53')
    box(X+.592,y+1.728,.094,.307,.142,.093,'e9e7d5')
    word(str(k+1)+'0'+str(j+1),X+.59,y+1.731,.163,.223,.093,ironC)
    panes(x+1.027,y+1.564,.085,1.624,.961,'56696b',True)
    slats(x+1.027,y+1.534,.244,1.614,.987,11,'6b7974')
    box(X,y+2.654,.457,1.039,.066,.186,'f3ede0')
    if j==0:glow(X,y+2.436,.687,3.034,.958,3)
   if k:
    for q in [-1,1]:
     box(q*(W*.5-.079),y+.516,.738,.096,1.034,1.38,'b6b7ac')
    # Only the landing is open; the private access is gated at the street.
    if k==1:
     rail(-2.819,y+.017,1.462,4.892,.977,ironC)
     rail(2.9,y+.017,1.462,4.784,.977,ironC)
    else:rail(-.64,y+.017,1.462,9.135,.977,ironC)
    box(.073,y-.08,2.121,1.279,.163,1.192,'b8b7ab')
    box(4.532,y-.081,2.121,1.449,.163,1.192,'b8b7ab')
    for x in [-.527,5.24]:box(x,y+.49,2.115,.069,.982,1.153,ironC)
   for v in [-5.188,-.161,5.197]:
    box(v,y+1.401,1.401,.105,2.932,.112,ironC)
   if k<n-1:
    reverse=k%2==1
    z=2.108
    # Sixteen 183.5 mm risers and 271 mm treads along the gallery.
    def stairAt(t):return .082+4.336*(t if reverse else 1-t)
    for j in range(16):
     x=stairAt((j+.5)/16)
     box(x,y+.1835*(j+1)-.035,z,.298,.068,1.214,'94a8a3')
     box(x+(-.145 if reverse else .145),y+.1835*(j+1),z,.034,.026,1.188,'cad2b6')
     if not j%2:
      for t in [1.534,2.689]:box(x,y+.1835*(j+1)+.503,t,.039,1.017,.039,ironC)
    for t in [1.548,2.689]:
     for v,r in [(-.024,.078),(.493,.022),(1.097,.039)]:
      post((stairAt(0),y+v,t),(stairAt(1),y+v+2.936,t),r,ironC)
  box(0,H-.071,.777,W+.214,.154,1.813,siding)
  for q in [-1,1]:
   x=-2.811+2.148*q
   pipe=coat('687b77',metal)
   cyl(x,.131,1.512,.037,H-.123,pipe)
  # Mailboxes, gate, power meters, rainwater and the residents' bicycles.
  box(-3.914,.753,1.542,2.749,1.487,.238,'b1ad9e')
  for k in range(n):
   for j in range(2):
    x=-3.936+.467*(j-.5);y=1.326-k*.284
    corner(x,y,1.677,.45,.26,.15,'849795')
    box(x,y+.044,1.762,.343,.047,.014,'46505a')
    box(x-.077,y-.056,1.758,.186,.05,.022,'ede2cc')
    post((x+.151,y-.051,1.756),(x+.151,y-.051,1.777),.026,'384442')
  for j in range(4):
   x=-2.259+.42*j
   box(x,.689,1.431,.401,1.264,.076,ironC)
   for t in range(8):box(x,.289+.108*t,1.487,.351,.03,.061,'7c8e89')
  box(-.879,1.681,1.451,.271,3.247,.296,'b7aea1')
  board('若葉荘' if n==2 else 'あおばハイツ',-3.829,2.416,1.506,2.121,.454,ironC)
  solid(-2.949,.696,4.917,1.971,0,H)
  for j in range(14):
   box(-.614+.431*j,.62,2.772,.401,1.234,.093,'486167')
   box(-.609+.431*j,.629,2.821,.069,1.234,.024,'779996')
  solid(2.239,1.338,6.043,2.971,0,H)
  for q in [-1,1]:
   x=2.151+2.985*q
   for k in range(2 if n==3 else 1):box(x,1.48+2.936*k,2.694,.132,2.969,.143,ironC)
  attach('cycleSky',1.212,.026,3.388,.162)
  attach('cycleInk',3.447,.026,3.527,-.265)
  attach('hedge1',-4.006,.02,2.121)
  attach('pot1',-2.739,.021,1.919)
  attach('pot0',-.314,.021,3.164)
flats('houseWakaba',2,'e7d4b7','785144','805c47')
flats('houseAoba',3,'e5e5d9','355765','415e67')
for spot in [(-143,76),(-8,-62),(46,-15),(185,22),(141,129)]:plots[spot]='houseWakaba'
for spot in [(-88,129),(111,-15),(69,22),(199,153)]:plots[spot]='houseAoba'

def ringAt(x,y,z,r,rim):
 for j in range(32):
  c=rim if type(rim)==str else rim[j//4%2]
  def at(k):return x+r*cos(k*pi/16),y+r*sin(k*pi/16),z
  post(at(j),at(j+1),r*(.071 if type(rim)==str else .195),c,n=8)
with model('houseCycle'):
 w,d,H=8.192,7.419,4.116
 ironB='393f45';amber='eab353'
 shopfront(P.name,w,d,H,'e6d9bd',ironB,'gable',1.146)
 for q in [-1,1]:
  x=q*3.437
  box(x,1.551,-.212,1.021,2.975,.669,'63796f')
  for i in range(15):box(x,.156+.164*i,.14,.961,.032,.076,'455659')
  box(q*2.906,1.506,-.3,.154,3.023,.833,ironB)
 for j in range(7):box(.005,2.847-.101*j,-.031,5.709,.089,.091,'919d94')
 box(0,2.172,-.016,5.74,.121,.201,'c4c6ac')
 box(0,.143,-.016,5.788,.141,.201,'bbc3aa')
 for q in [-1,1]:
  frame(q*1.435,1.141,.038,2.862,1.965,.059,.128,ironB)
  attach(pane(2.791,1.902),q*1.435,1.146,.049)
  for i in range(2):
   x=q*(.699+1.339*i)
   ringAt(x,1.748,-.445,.331,'2e3436')
   ringAt(x,1.748,-.445,.301,'b1b3a7')
   for j in range(9):
    a=pi*j/9
    post((x-.298*sin(a),1.749-.298*cos(a),-.439),(x+.298*sin(a),1.749+.298*cos(a),-.437),.003,'929d94')
   post((x,2.007,-.451),(x,2.177,-.451),.014,'80684b')
  attach('cycleSky' if q==1 else 'cycle',q*1.423,.126,-.489)
  glow(q*1.33,2.044,-.383,2.596,1.03)
 box(0,3.648,.117,w+.092,.883,.218,amber)
 frame(0,3.648,.239,8.109,.798,.03,.049,'573c2c')
 word('つ ば め 自 転 車',.135,3.692,.252,3.742,.389,'243b47')
 word('TSUBAME  CYCLE  WORKS',.123,3.401,.254,2.694,.102,'324551')
 for q in [-1,1]:
  X=q*2.968
  ringAt(X,3.655,.264,.316,'403b30')
  for j in range(12):post((X,3.655,.271),(X+.291*cos(j*pi/6),3.655+.291*sin(j*pi/6),.263),.009,'654730')
  box(X,2.752,1.047,.071,.203,2.137,ironB,tilt=.171)
  post((X,2.103,.147),(X,2.634,1.614),.032,ironB)
  pullLamp(X,4.067,.137)
 box(0,2.898,1.02,8.238,.122,2.122,'405a5b',tilt=.166)
 for j in range(36):box((j-17.5)*.229,2.993,1.012,.029,.047,2.139,'6c8684',tilt=.166)
 box(0,2.673,2.044,8.252,.171,.133,'26444a')
 box(3.81,3.865,.592,.059,.089,1.193,iron)
 blade('自転車',3.81,3.174,1.144,amber,'27424a')
 attach('cycleInk',-2.817,.023,1.318,.296)
 attach('cycle',-1.81,.023,2.132,.559)
 attach('pot2',-3.361,.022,2.717)
 x=2.319
 corner(x,.316,1.317,1.289,.583,.647,'9d3728',.04,True)
 for j in range(4):
  box(x,.146+j*.137,1.646,1.217,.119,.035,'b84732')
  box(x,.161+j*.137,1.669,.953,.028,.023,'c0b49f')
 cyl(x-.227,.601,1.304,.089,.213,'57889c')
 for q in [-1,1]:post((x+.266,.638,1.257),(x+.367*q,.651,1.427),.024,'7c8982')
 x=1.321;z=1.471
 box(x,.047,z,.388,.069,.144,iron)
 cyl(x,.069,z,.051,.512,amber)
 cyl(x,.539,z,.019,.293,iron)
 post((x-.178,.814,z),(x+.178,.814,z),.031,iron)
 for j in range(16):
  def hose(t):return x+.128-.117*cos(.34*t),.389+.367*sin(.389*t+.16),z+.113
  post(hose(j),hose(j+1),.013,'2f343b')
 solid(x,z,.351,.301,0,.918)
 board('空気入れ',x,.977,1.161,.713,.217,amber,ironB)
 box(x,.449,1.123,.05,.986,.031,oak)
plots[-65,45]='houseCycle'

with model('houseBoats'):
 # Workshop opens to the back of the 195 m mooring. Make the street side
 # read as a boatbuilder even when the river itself is not in the frame.
 w,d,H=10.236,6.901,4.716
 hull='336771';lapis='334857';timberC='ad714e'
 shopfront(P.name,w,d,H,'dbc49c',lapis,'gable')
 for s in [-1,1]:
  Z=0 if s==1 else -d
  for k in range(43):
   X=(k-21)*.238
   box(X,1.941,Z+s*.064,.228,3.797,.107,coat('496d69' if s==1 else '667667',grainY))
   box(X+.107,1.944,Z+s*.148,.036,3.797,.053,'7f8980')
  box(0,3.717,Z+s*.274,10.829,.271,.833,'8e5f43')
  box(0,3.94,Z+s*.614,w+.679,.159,1.91,lapis,tilt=s*.203)
  for x in [-4.897,-2.256,2.256,4.897]:
   box(x,1.78,Z+s*.264,.161,3.561,.17,'975732')
   post((x,2.776,Z+s*.214),(x,3.741,Z+s*1.387),.034,wood)
  solid(0,Z+s*.173,w,.349,0,3.436)
  for j in [-1,1]:
   x=3.53*j
   box(x,2.129,Z+s*.22,2.263,1.277,.101,glass)
   frame(x,2.129,Z+s*.272,2.353,1.386,.08,.143,'805233')
   for k in range(5):box(x+(k-2)*.391,2.1,Z+s*.3,.029,1.273,.046,'976844')
   for y in [1.722,2.379]:box(x,y,Z+s*.293,2.357,.046,.063,'724a35')
   box(j*1.027,1.697,Z+s*.336,2.026,3.26,.164,'b2835e')
   for k in range(12):box(j*1.027+(k-5.5)*.163,1.694,Z+s*.426,.144,3.217,.041,'996747')
   for y in [.242,1.554,3.128]:box(j*1.027,y,Z+s*.464,2.041,.122,.059,'6c4833')
   for k in [-1,1]:
    box(j*1.031,1.612+.729*k,Z+s*.498,2.277,.103,.082,'70442d',roll=-k*j*.607)
   post((.18*j,1.161,Z+s*.561),(.18*j,1.541,Z+s*.561),.021,iron)
   ringAt(j*2.839,1.136,Z+s*.401,.384,[ivory,'cc4b2a'])
  solid(0,Z+s*.422,4.227,.328,0,3.401)
  x=4.143
  glow(x,3.136,Z+s*1.002,4.127,1.162,3)
  for x in (-2.19,2.19):
   box(x,4.274,Z+s*.864,.134,.141,1.505,'6c4e39')
   post((x,3.755,Z+s*1.418),(x,4.442,Z+s*.042),.044,iron)
  box(0,4.228,Z+s*1.543,6.26,.856,.209,'214859')
  frame(0,4.228,Z+s*1.648,6.103,.772,.027,.041,'cfa372')
  word('青 庭 川   舟 大 工',0,4.25,Z+s*1.687,4.868,.41,'efd7a2',0 if s==1 else pi)
  if s<0:
   word('船　着　場',.014,2.107,Z-.59,1.628,.248,'fdeacf',pi)
 # Upturned clinker-built rowing boat on a pair of sawhorses.
 def turn(t,h,s):
  taper=max(0,1-(2*t-1)**2)
  return (-4.818+4.757*t,.779+.466*sin(h*1.489)*(.367+.633*taper)-.021*(1-taper),2.277+s*(.031+.699*taper**.68)*cos(h*1.571))
 for s in [-1,1]:
  for i in range(24):
   for k in range(6):
    p=turn(i/24,k/6,s);q=turn((i+1)/24,k/6,s)
    P.geo([p,q,turn((i+1)/24,(k+1)/6,s),turn(i/24,(k+1)/6,s)],[(0,1,2,3)],coat(['d4b477','ad7546','cd8750','ad7041','c48242','b6723e'][k],timber))
    post(p,q,.018 if k else .034,'ede2bb' if k==0 else '794b29',n=6)
  for x in [-3.745,-1.124]:
   post((x,.018,2.281+s*.721),(x,.782,2.28+s*.311),.064,'82604a',n=5)
   box(x,.761,2.281,.141,.104,1.366,wood)
 solid(-2.424,2.337,4.867,1.567,.031,1.253)
 # Two oars and a coil of mooring rope.
 for j in range(2):
  x=3.992-j*.612
  post((x,.05,.473),(x+.388,2.537,.357),.026,oak)
  box(x+.352,2.294,.378,.161,.628,.054,'d6ad6b',roll=-.163)
 for j in range(4):
  for i in range(17):
   def rope(k):
    a=2*pi*k/17
    return 3.42+.361*cos(a),.047+j*.051,1.586+.351*sin(a)
   post(rope(i),rope(i+1),.027,'ae8352',n=6)
 solid(3.433,1.587,.791,.791,0,.257)
 attach('pot1',2.49,.012,.762)
 attach('cycleInk',3.829,.032,2.938,-.416)
 attach('airCabinet',4.893,.451,-d-.398,pi)
plots[199,45]='houseBoats'
