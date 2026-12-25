"""An island of wood and blue-green tile on the shopping street.
All platform coordinates are in the same world as the crossing rails. The six
steps really raise the traveller to the 1.12 m platform. No boarding trigger.
"""
stationState=random.getstate();random.seed(495)
stain='76513d';ridgeTile='436368';milk='eee4cd';counter='36655b';letter='f3ddad'
paint(grainY,stain,'926249','865a42')
paint(timber,'694734','6f4630','8b5738','bb7d51')
paint(enamel,counter,'345d52','a54037','5b9484')
paint(slate,ridgeTile,'48686a','3d595c','385559')
def railStop(x,y,z):
 # A station name board, inlaid line and enamel number.
 corner(x,y,z,3.386,1.024,.113,'f5efdb',.054)
 frame(x,y,z+.062,3.374,1.02,.043,.043,staff)
 word('青　庭',x,y+.225,z+.096,1.114,.289,'333e3a')
 word('あ お に わ',x,y-.021,z+.098,.83,.121,'4e5b57')
 post((x-1.238,y+.123,z+.075),(x-1.238,y+.123,z+.101),.218,teal,n=26)
 word('07',x-1.238,y+.123,z+.121,.297,.146,white)
 box(x,y-.214,z+.074,3.284,.078,.027,belt)
 box(x,y-.211,z+.089,.217,.128,.031,teal)
 word('AONIWA',x,y-.362,z+.096,.822,.103,iron)
 for s in [-1,1]:
  word('←' if s<0 else '→',x+s*1.414,y-.36,z+.104,.263,.107,staff)
  box(x+s*1.212,y+.827,z-.012,.043,.878,.051,'596c6d')
with model('platformRail'):
 railStop(0,0,0)
with model('platformBench'):
 for j in range(4):
  x=(j-1.5)*.618
  tone='c8a052' if j<2 else '48857c'
  corner(x,.443,.018,.601,.093,.467,tone,.048)
  corner(x,.658,-.191,.591,.453,.071,tone,.061)
  box(x,.723,-.149,.516,.051,.012,'baa889' if j<2 else '68978e')
  post((x,.32,.083),(x,.404,-.139),.046,staff)
 for q in [-1,1]:
  box(q*.866,.183,.044,.107,.367,.08,'7e8e90')
  box(q*.866,.031,.044,.155,.052,.441,'737f80')
 box(0,.301,0,2.401,.093,.116,iron)
 solid(0,0,2.46,.559,.02,.849)
read('railnews')
with model('icTicket'):
 corner(0,.639,0,.767,1.261,.573,'70908e',.042,True)
 corner(0,1.623,-.053,.787,.813,.502,'b6c7b9',.041)
 box(0,1.539,.211,.636,.461,.069,'344b4e')
 box(0,1.543,.249,.551,.362,.02,'497776')
 word('きっぷ',0,1.584,.268,.368,.086,ivory)
 for j in range(3):
  box((j-1)*.167,1.452,.271,.143,.054,.014,'d5bb78' if j%2 else mint)
 corner(0,1.202,.178,.782,.133,.327,'355449')
 box(-.136,1.183,.338,.359,.039,.026,'243637')
 for k in range(2):box(.189,.957+k*.094,.305,.186,.034,.05,seal)
 box(0,.593,.287,.613,.27,.049,'597573')
 box(0,.596,.329,.533,.146,.054,'24444b')
 box(0,.368,.294,.608,.023,.036,aluminium)
 board('乗 車 券',0,1.939,.238,.693,.214,jade)
with model('reader'):
 corner(0,.534,0,.288,1.065,1.011,'7a9c94',.041,True)
 corner(0,1.074,0,.311,.082,1.044,staff,.061)
 corner(0,.613,.519,.231,.814,.047,'365f55',.026)
 word('↑',0,.768,.559,.139,.249,'c6e996')
 for z in [-.341,.341]:
  cyl(0,1.116,z,.098,.023,'365056',n=20)
  cyl(0,1.135,z,.072,.012,'639d98',n=20)
  flat(0,1.146,z,.071,.033,'ccebb7')
 corner(0,1.164,0,.246,.143,.126,seal)
 box(0,1.181,.066,.181,.043,.017,mint)
for j,title in enumerate(['沿線散歩','夕日と海','山の電車']):
 with model('stationPoster'+str(j)):
  poster(0,1.678,0,.738,1.057,j)
  board(title,0,1.061,.02,.731,.184,['285254','974c39','334a53'][j])
with model('platform'):
 # Long narrow platform, track-facing lip and continuous yellow tactile line.
 box(0,.534,3.864,39.541,1.068,4.512,'746f66')
 box(0,1.085,3.89,39.649,.086,4.619,'b3afa3')
 pad(0,3.886,39.637,4.618,1.113)
 box(0,.998,1.649,39.645,.172,.172,'e0e0ce')
 for h in [.351,.657,.781]:box(0,h,1.589,39.556,.054,.053,'5c5650')
 for j in range(40):
  x=j-19.5
  flat(x*.988,1.131,1.813,.976,.359,pick(['e4e2d3','d6d4c9','dad7ca']))
  flat(x*.988,1.131,2.514,.978,.39,'d5a539')
  for k in range(4):flat(x*.988,1.136,2.381+.087*k,.961,.029,'edc158')
  flat(x*.988,1.131,4.052,.019,4.011,'877e75')
  for h in [.31,.65]:box(x*.988,h,1.534,.039,.511,.064,'908576')
 for z in [2.022,3.092,5.172]:flat(0,1.133,z,39.427,.052,'dbcdae')
 for s in [-1,1]:
  # Railing at the last boarding marker. A view through the pickets
  # lets the line run beyond the platform rather than into a solid wall.
  for k in range(41):
   z=1.673+.1093*k
   box(s*19.613,1.671,z,.062 if k%10==0 else .019,1.072,.061 if k%10==0 else .019,staff)
   if k%10==0:
    box(s*19.613,1.159,z,.157,.072,.167,'425b59')
    box(s*19.613,2.217,z,.091,.061,.089,'809387')
  for h in [1.273,1.937,2.186]:box(s*19.613,h,3.859,.059,.038,4.431,staff)
  box(s*19.576,1.806,3.252,.043,.387,.884,'f2e5cc')
  box(s*19.555,1.825,3.252,.021,.238,.823,'ad352a')
  word('立入禁止',s*19.537,1.829,3.252,.673,.143,'fff5df',-s*pi/2)
  solid(s*19.616,3.84,.081,4.637,0,2.207)
  for k in range(5):attach('fence',s*(10.53+1.986*k),1.129,5.998)
  solid(s*11.187,6.041,17.381,.2,0,2.244)
  for d in [3.473,9.594,15.737]:
   x=d*s
   flat(x,1.134,3.334,1.36,.258,'477977')
   marking('１',x,1.141,3.35,.124,.156,white)
  for j in range(3):attach('platformBench',s*(6.898+j*5.119),1.135,5.429,pi)
  attach('platformRail',s*11.435,3.297,5.602,pi)
  attach('platformRail',s*11.435,3.297,5.745)
  attach('vending',s*4.141,1.137,5.376,pi)
  attach('stationGuide',s*7.477,2.872,5.779,pi)
  for off in [-.642,.642]:box(s*7.477+off,3.512,5.869,.044,2.017,.068,staff)
  attach('pot1',s*18.317,1.134,4.534)
 for k in range(10):
  x=-17.154+k*3.812
  box(x,2.73,4.641,.162,3.231,.173,'628379',True)
  box(x,1.423,4.639,.202,.643,.216,'4d675f')
  for s in [-1,1]:
   post((x,3.71,4.641),(x,4.304,4.234+s*1.166),.047,'668577')
  box(x,4.334,4.241,.153,.118,4.531,'4b776b')
  box(x,2.408,4.524,.157,.974,.067,ivory)
  for j,ch in enumerate('あおにわ'):word(ch,x,2.664-.164*j,4.464,.113,.119,staff,pi)
  if k<9:attach('schoolLight',x+1.903,4.368,3.128)
 for s in [-1,1]:
  box(0,4.626,4.112+s*1.287,37.666,.091,2.716,'748c86',tilt=s*.147)
  box(0,4.434,4.112+s*2.578,37.71,.212,.147,staff)
  for k in range(51):box((k-25)*.743,4.696,4.112+s*1.287,.045,.057,2.677,'9ca59b',tilt=s*.147)
 box(0,4.839,4.112,37.891,.168,.211,'879b91')
 for j in range(5):
  x=(j-2)*5.178
  box(x,4.089,3.933,.024,.511,.039,'5e6f67')
  box(x,3.712,3.933,1.408,.431,.129,'304953')
  word('１　のりば',x,3.715,4.017,1.198,.166,ivory)
  word('１　のりば',x,3.715,3.849,1.198,.166,ivory,pi)
 for s in [-1,1]:attach('stationDisplay',s*7.66,3.646,3.007,pi/2)
# South of the platform. Stair treads line up with the floor and raised landing.
with model('station'):
 box(0,.011,10.584,19.469,.059,9.339,'b8b1a3')
 pad(0,11.843,19.421,7.278,.052)
 for j in range(20):flat((j-9.5)*.978,.042,10.557,.017,8.685,'9c9082')
 for j in range(10):flat(0,.043,6.461+j*.917,19.123,.018,'9d967e')
 for s in [-1,1]:
  box(9.512*s,2.147,10.724,.246,4.294,9.291,'e7d7b5',True)
  box(6.017*s,2.213,6.138,7.241,4.426,.182,'e1d4b3',True)
  box(6.017*s,2.835,6.043,6.937,.992,.036,'b0bdaa')
  for j in range(6):box(s*(3.82+j*.927),2.811,6.017,.034,1.107,.051,staff)
  box(6.017*s,.49,14.968,7.331,.977,.207,stain)
  box(6.017*s,3.382,14.967,7.331,1.474,.229,'e4d6b5')
  for j in range(28):
   box(s*(2.523+j*.261),.537,15.091,.226,.852,.048,coat(pick(['6f4630','865a42','926249']),grainY))
   box(s*(2.523+j*.261),3.377,15.091,.041,1.226,.051,'805a42')
  solid(6.017*s,14.968,7.313,.224,.039,4.012)
  panes(6.017*s,1.832,14.965,7.109,1.69,'694734')
  for j in range(4):
   X=s*(2.396+2.39*j)
   box(X,2.091,15.148,.168,4.172,.222,stain,True)
   for H,c in [(.242,'6f716a'),(2.941,'906047'),(3.845,wood)]:box(X,H,15.153,.208,.196,.268,c)
   post((X,3.165,15.173),(X,3.934,16.176),.068,'694734')
   box(X,3.932,15.722,.148,.157,1.371,stain)
   if j<3:
    attach('gardenLight',X+.343*s,2.717,15.233)
    attach('streetPlanter',X+1.211*s,.012,15.639)
  if s==1:
   box(2.346,2.053,10.781,.211,4.106,9.729,'a88156',True)
   for k in range(4):
    box(2.219,2.072,6.397+2.142*k,.086,4.096,.143,stain)
   for k in range(16):box(2.231,.187+k*.25,10.691,.023,.029,9.379,'82533a')
   box(2.199,2.229,8.411,.095,1.341,2.871,stain)
   box(2.137,2.229,8.411,.062,1.226,2.726,'f6ebd5')
   for j in range(3):
    attach('stationPoster'+str(j),2.089,.636,7.538+.847*j,-pi/2)
   box(2.189,2.774,13.159,.113,.432,2.126,staff)
   word('きっぷうりば',2.109,2.774,13.159,1.687,.224,white,-pi/2)
  # Waiting room at left. The lower partition has a 2.9 m opening.
  if s<0:
   for z,d in [(8.28,4.358),(14.351,1.427)]:
    box(-2.375,1.953,z,.176,3.888,d,'7a5644',True)
   box(-2.363,3.428,12.018,.196,1.343,3.472,'947255')
   box(-2.408,2.982,12.689,.114,.447,1.544,staff)
   word('待 合 室',-2.33,2.979,12.689,1.127,.207,ivory,pi/2)
  if s==1:box(0,4.137,10.612,19.638,.149,9.167,'c9b894')
  # Columns, braces and rails flanking the approach.
  corner(s*2.228,.834,8.254,.127,1.597,4.357,'946e48',.042,True)
  solid(s*2.206,10.554,.124,.487,.701,.47)
  post((s*2.206,1.984,7.707),(s*2.206,.912,10.753),.046,'668589')
  for j in range(5):box(s*2.197,1.546-j*.265,7.726+.746*j,.041,.856,.046,'42666a')
  attach('reader',s*1.63,.051,11.409)
 stairFlight(10.8495,0,2.168,.491,1.124/6,6)
 for j in range(6):
  H=(j+1)*(1.124/6);z=10.604-.491*j
  box(0,H*.5,z,4.294,H,.492,'b5aa97')
  box(0,H-.033,z+.186,4.262,.061,.072,'807968')
  flat(0,H+.004,z+.196,4.253,.063,'dbc063')
  pad(0,z,4.336,.495,H-.01)
 box(0,.562,6.995,4.328,1.124,1.875,'b5aa97')
 pad(0,6.995,4.361,1.897,1.111)
 attach('reader',0,.043,11.571)
 for s in [-1,1]:
  for j in range(4):
   X=s*.814
   flat(X,.047,11.647+j*.908,.384,.894,'d6af4a')
   for v in range(3):flat(X+(v-1)*.103,.048,11.644+j*.908,.029,.894,'e5c465')
  for x in [1.018,5.632]:attach('schoolLight',s*x,3.964,12.074)
  attach('schoolLight',s*1.121,3.953,8.2)
 # Office with ticket counter, fare display and two ticket machines in the entrance.
 box(5.992,1.854,10.761,6.962,3.713,.134,'d9cead',True)
 solid(5.975,11.179,6.216,.472,.665,1.64)
 # Viewed from the street: a ticket office, registers and display boards.
 corner(5.574,.531,13.377,5.736,.996,.829,'8c6043',.051,True)
 corner(5.517,1.066,13.461,5.834,.136,.924,'af7b4a')
 for x in [3.694,5.719,7.587]:attach('till',x,1.144,13.33)
 for k in range(5):
  x=3.524+1.222*k
  box(x,2.409,11.087,.093,3.38,.113,wood)
  box(x,1.453,11.291,1.147,1.571,.091,'5f796f')
  if k%2==0:attach('stationPoster'+str(k//2),x,.117,11.36)
  else:attach('stationGuide',x,1.775,11.387)
 board('み ど り の 窓 口',5.975,2.694,13.538,3.354,.419,'35674f')
 for x in [4.523,7.429]:box(x,3.411,13.544,.027,1.452,.028,iron)
 for x in [4.131,7.634]:
  desk(x,8.342);attach('dailyBooks',x+.113,.777,8.454)
  attach('schoolLight',x,4.022,8.027)
 for z in [12.718,13.649]:attach('icTicket',2.033,.048,z,-pi/2)
 for k in range(3):attach('platformBench',-4.613-k*1.476,.047,9.348,pi/2)
 for j,x in enumerate([-7.931,-6.184,-4.383]):attach('stationPoster'+str(j),x,.331,6.309)
 box(-5.91,.539,6.243,6.991,1.032,.112,'81583f')
 box(-9.34,.537,10.541,.159,1.036,8.879,wood)
 for h in [.123,1.032,3.272]:
  box(-5.938,h,6.327,7.134,.106,.112,'70452e')
  box(-9.266,h,10.595,.119,.106,8.829,'70452e')
 for k in range(29):box(-9.243,.563,6.45+k*.298,.027,.819,.022,'987253')
 for x in [-8.812,-7.154,-5.373,-3.363]:
  box(x,2.584,6.281,.103,3.071,.096,'926144')
  box(x,3.976,10.571,.087,.248,8.715,'805943')
 for x in [-7.591,-4.843]:
  attach('schoolLight',x,3.842,8.079)
  attach('schoolLight',x,3.847,12.813)
 box(-8.962,1.962,10.437,.549,1.381,1.836,'835237',True)
 attach('stationGuide',-8.673,1.948,10.423,pi/2)
 attach('stationGuide',-2.22,1.964,8.607,pi/2)
 attach('roundClock',-2.229,2.924,8.764,pi/2)
 attach('vending',-7.629,.052,13.843,pi/2)
 attach('pot1',-8.87,.05,13.728)
 attach('bench',-5.096,.046,13.991,pi)
 attach('umbrellaRack',-3.617,.014,14.55)
 # Suspended wayfinding and station clock, visible walking from both directions.
 for x in [-1.162,1.162]:
  box(x,3.693,10.267,.026,.729,.044,iron)
 board('１　青庭線 →',0,3.141,10.271,3.048,.534,'304953')
 word('出口　南口',0,3.142,10.181,1.706,.237,ivory,pi)
 attach('roundClock',-1.721,2.981,14.759)
 attach('stationDisplay',.119,3.109,14.642)
 box(-1.724,3.592,14.699,.052,1.086,.094,wood)
 # Transverse gable above a tiled main roof. All end grain, purlins, seams and
 # ridge strips are 3-D elements; the roof projects 1.3 m over the entrance.
 for s in [-1,1]:
  box(0,4.911,10.681+s*2.871,21.103,.168,6.051,ridgeTile,tilt=.299*s)
  for j in range(54):box((j-26.5)*.391,5.023,10.681+s*2.871,.061,.059,6.086,'48686a',tilt=.299*s)
  for j in range(16):box(0,5.896-j*.111,10.681+s*(.137+j*.361),21.112,.034,.091,'3d595c',tilt=.299*s)
  P.geo([(9.621*s,3.957,5.113),(9.621*s,3.957,16.247),(9.621*s,5.803,10.68)],[(0,1,2)],'cfbf9c')
  box(0,3.968,10.688+s*5.789,21.312,.266,.158,'6f4630')
  box(0,4.132,10.695+s*5.801,21.395,.153,.174,'355a59')
  for t in [-1,1]:
   post((t*9.811,3.995,10.692+s*5.809),(t*9.691,2.874,10.692+s*4.831),.073,'5b655d')
   cyl(t*9.693,.011,10.69+s*4.835,.061,2.919,'657269')
  for j in range(4):box(s*(3.025+.481*j),3.478,16.258,.063,.94,.085,stain)
 P.geo([(-3.317,4.056,16.472),(3.317,4.056,16.472),(0,6.479,16.472)],[(0,1,2)],'f4e4bc')
 box(0,5.148,16.497,.159,2.329,.111,'76492c')
 for y in [3.923,4.197,4.738]:box(0,y,16.511,6.95-(y-3.85)*2.719,.141,.168,'694734')
 for s in [-1,1]:
  box(1.813*s,5.239,14.722,4.452,.139,4.433,staff,roll=-.609*s)
  box(1.818*s,5.217,16.888,4.451,.227,.234,'694734',roll=-.609*s)
  for j in range(13):box((.09+j*.289)*s,6.606-.201*j,14.728,.068,.081,4.472,'537976',roll=-.609*s)
  box(s*.776,5.034,16.503,.137,1.263,.118,stain)
  box(s*2.214,3.301,16.436,.115,1.414,.261,wood)
  post((s*2.327,2.888,15.278),(s*2.274,3.954,16.422),.088,'714832')
  box(s*2.026,3.989,15.928,.14,.169,1.454,'845633')
  post((s*3.197,3.83,16.432),(s*2.612,3.251,16.424),.063,stain)
 box(0,5.863,10.68,21.382,.235,.326,'365a5c')
 frontPanel(0,3.484,16.521,4.104,1.039,'27564f','cba967')
 word('青　庭　駅',0,3.589,16.633,3.14,.477,'f6e3ae')
 word('A O N I W A    S T A T I O N',0,3.153,16.632,2.652,.126,letter)
 post((0,5.071,16.527),(0,5.071,16.751),.502,staff,n=40)
 post((0,5.071,16.75),(0,5.071,16.775),.443,'f4e9c7',n=37)
 for j in range(12):
  a=j*pi/6
  box(.363*sin(a),5.071+.363*cos(a),16.786,.026,.089,.02,'684335',roll=-a)
 attach('shortHandStation',0,5.071,16.791)
 attach('longHandStation',0,5.071,16.818)
 attach('sweepHandStation',0,5.071,16.837)
 post((0,5.071,16.821),(0,5.071,16.853),.049,brass,n=16)
 for x in [-2.554,2.554]:attach('gardenLight',x,2.694,15.259)
place('station',-5,0,0)
place('platform',-5,0,0)
plan['blocks'].append(['station',-5,10.637,19.462,9.471])
visit('station',-2.218,3.504,1.113,1.409)
random.setstate(stationState)
