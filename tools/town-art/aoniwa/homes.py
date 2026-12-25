"""The ground floor is playable. Every flat has a street door, working
window wall, verandah and garden. The observer and walk share the same geometry.
"""
read('study')
read('quietStudy')
read('handwork')
read('egret')
read('linen')
with model('fridge'):
 corner(0,.916,0,.699,1.622,.647,'c9cec2',.061,True)
 for h,H in [(.364,.454),(1.178,1.121)]:
  corner(0,h,.363,.673,H,.098,'e8e5d9',.047)
  box(.224,h+.062,.417,.049,.33,.042,'9b9c8f')
 for i in range(4):
  x=U(-.184,.064);y=1.53-i*.175
  start=len(P.v)
  box(x,y,.414,.107,.147,.003,pick([ivory,'efbeb0','d7f0dc']))
  tilt=U(-.32,.32)
  post((x,y+.043,.412),(x,y+.043,.428),.013,pick([red,jade,sea,gold]),n=12)
  inkOnPaper(['牛乳','たまご','お茶','パン'][i],x,y+.011,.418,.073,.023,'6f6255')
  for j in range(4):
   box(x+.005,y-.016-j*.011,.418,.057-.012*(j%2),.0018,.0012,'846655')
   box(x-.035,y-.016-j*.011,.418,.005,.005,.0012,'788658')
  turnCard(start,x,y,tilt)
 for k in range(13):
  box(.024+(k-6)*.041,.123,.316,.024,.059,.024,'576363')
 box(.239,1.604,.414,.118,.035,.012,'66807d')
 inkOnPaper('sora',.239,1.604,.421,.089,.021,'f6e9c4')
read('service')
with model('entryShoes'):
 for s in [-1,1]:
  x=s*.064
  ball(x,.038,.012,.052,.045,.131,walnut,12,5)
  ball(x,.057,.049,.047,.041,.055,'d1ad8f',10,4)
  box(x,.021,0,.101,.019,.221,'343843')
with model('pulldown'):pulledPrints(0)
stashPrints=random.getstate()
with model('pulldownAlt'):pulledPrints(2)
random.setstate(stashPrints)
with model('sheer'):
 # Double pleated gathered cloth with a separate lower hem.
 v=[];f=[]
 for j in range(24):
  y=j/23
  for i in range(39):
   x=i/38;w=.562-.354*math.exp(-22*(y-.631)**2)
   px=x*w+.047*sin(y*4.682)
   pz=.074*sin(x*25+.814*sin(y*4.51))+.02*sin(x*38)
   v.append((px,-2.347*y+.018*sin(12*x)*y,pz+.043*sin(y*6.7)))
   if i<38 and j<23:
    t=j*39+i;f.append((t,t+1,t+40,t+39))
 P.geo(v,f,coat('f5efe1',fabric))
 # Bottom hems and narrow woven selvages sit on the fabric folds.
 for side in [0,1]:
  for j in range(22):
   index=39*j+(37 if side else 1)
   post(v[index],v[index+39],.004,'d9d6c5',n=4)
  for k in range(38):
   index=(22+side)*39+k
   post(v[index],v[index+1],.004,'b3bab0',n=5)
 # Cord and tassel encircle the whole curtain, not just one face.
 for i in range(28):
  def tie(k,h):return .112+.139*cos(k*pi/14),-1.456+.032*cos(k*pi/14)+h,-.006+.131*sin(k*pi/14)
  for j in range(3):
   post(tie(i,j*.012),tie(i+1,j*.012),.0074,'b38a56' if j else 'edcea1',n=6)
 for side in (-1,1):
  end=(.122+side*.052,-1.642+.03*side,.141)
  post((.118,-1.449,.125),end,.005,'b89861',n=6)
  X,Y,Z=end
  ball(X,Y,Z,.016,.019,.016,'965438',10,6)
  for j in range(10):
   a=2*pi*j/10
   post((X,Y-.008,Z),(X+.024*cos(a),Y-.109+.01*sin(6.72*j),Z+.021*sin(a)),.0034,'c39c62',.006,5)
def rug(x,z,w,d,c):
 corner(x,.01,z,w,.019,d,coat(c,fabric))
 for side in [-1,1]:
  for k in range(4):box(x,.021,z+side*(d*.5-.059-.038*k),w-.074,.002,.013,ivory)
  for k in range(round(w/.037)):
   box(x-w*.5+k*.037,.011,z+side*(d*.5+.027),.019,.011,U(.057,.088),'ccb89c')

with model('washitsu'):
 # Privacy side is a closed alcove. No opening into a bath and no model inside.
 box(0,1.372,0,1.995,2.744,.142,'e6dbc9',True)
 box(0,1.077,-.092,.877,2.135,.056,'c59c72')
 for x in (-.459,.459):box(x,1.064,-.149,.046,2.122,.081,'9b6845')
 box(0,2.116,-.135,.937,.058,.089,wood)
 box(0,1.522,-.131,.7,.977,.029,'61737b')
 for i in range(13):box(-.316+i*.0527,1.522,-.157,.046,.936,.024,'8fa5aa')
 for j in range(3):box(0,1.3+.256*j,-.177,.662,.017,.009,ivory)
 post((.312,.91,-.124),(.312,.91,-.197),.033,iron,n=10)
 post((.31,.91,-.197),(.22,.91,-.197),.012,iron,n=10)
 box(0,.318,-.131,.656,.268,.029,'6c5848')
 for i in range(8):box(0,.214+i*.03,-.154,.623,.024,.019,'c39161',tilt=-.214)
 for k in range(2):
  x=(-1)**k*.723
  post((x,.807,-.104),(x,.807,-.176),.024,wood)
  box(x,1.584,-.098,.105,.175,.046,'f0e6cc')
  box(x,1.611,-.126,.067,.066,.014,ivory)
with model('verandaSlider'):
 frame(0,1.176,0,1.12,2.352,.045,.044,'795f48')
 for s in (-1,1):
  post((.462,.852,.057*s),(.462,1.094,.057*s),.01,iron)
  for h in (.856,1.095):post((.462,h,0),(.462,h,.061*s),.011,gold)
 box(0,.537,0,1.097,.029,.039,'6b6758')
 box(0,.078,0,1.098,.113,.043,'8c745b')
with model('northScreen'):
 # Gallery textile and paper in the style of a railway print.
 box(0,0,0,1.031,.727,.034,'aa7049')
 frame(0,0,.033,1.032,.728,.033,.049,'855235')
 box(0,0,.021,.967,.68,.015,'fcf0d8')
 box(0,.033,.031,.847,.487,.006,'86afbb')
 post((.201,.139,.036),(.201,.139,.039),.077,'fce3a1',n=40)
 for m,c in enumerate(['598b92','286978','355b61']):
  y=-.021-.039*m;z=.04+.003*m
  for j in range(44):
   def hillpoint(k):
    v=k/44;return ((v-.5)*.847,y+.076*sin(7*v+1.91*m)+sin(24*v+.24*m)*.019+.007*sin(k*28),z)
   p,q=hillpoint(j),hillpoint(j+1)
   P.geo([p,q,(q[0],-.201,z),(p[0],-.201,z)],[(0,1,2,3)],c,.861)
 box(0,-.103,.051,.844,.007,.008,iron)
 for k in range(9):box((k-4)*.099,-.153,.051,.009,.101,.006,'292e32')
 for i in range(4):
  x=-.234+i*.148
  box(x,-.072,.054,.143,.045,.006,'eedebb')
  box(x,-.088,.059,.143,.009,.004,'c95136')
  for j in range(6):box(x-.057+.023*j,-.067,.061,.017,.017,.003,iron)
 word('A O N I W A',0,-.268,.041,.283,.021,'5e5144')
with model('crockery'):
 # Lacquer rice bowls, crockery, two jars and a tea tin within arm's reach.
 for i in range(4):
  cyl(-.207,.009+i*.029,0,.041,.072,'596f6e',.096,n=20)
  cyl(-.207,.078+i*.029,0,.097,.008,'e0bf81',.096,n=20)
 for i in range(2):
  x=-.024+.134*i
  cyl(x,.002,.008,.047,.151,'d5b786' if not i else '658073',n=16)
  cyl(x,.149,.008,.05,.028,walnut,n=16)
  box(x,.087,.056,.048,.059,.009,ivory)
  word('米' if not i else '茶',x,.089,.064,.032,.033,jade)
 for i in range(5):cyl(.308,.006+i*.016,.009,.098,.027,coat('f2e5d1',porcelain),.115,n=17)
# Room section faces west; other kitchens face south. Cooker centre u=.531,
# basin u=-.501. Counter height .849 above the finished floor.
def steelBasin(x):
 # Rectangular counter cut-out, rolled lip and a deep tapered steel bowl.
 # Build the sidewalls from the outside inward, so the drain is actually visible.
 def loop(half,y,r):
  return [(x+sx*(half-r)+r*cos(a-j*pi/8),y,sz*(half-r)+r*sin(a-j*pi/8))
   for sx,sz,a in [(1,1,pi/2),(1,-1,0),(-1,-1,-pi/2),(-1,1,pi)] for j in range(5)]
 rim=loop(.238,.848,.017)
 for w,y,r,shade in [(.236,.854,.017,'dce1df'),(.221,.856,.043,'c5ceca'),(.214,.851,.046,'939fa1'),
  (.209,.839,.047,'acbabd'),(.193,.696,.057,'9baeb3'),(.186,.681,.063,'718487'),(.176,.675,.065,'b5c4c6')]:
  inside=loop(w,y,r)
  P.geo(rim+inside,[(j,(j+1)%20,(j+1)%20+20,j+20) for j in range(20)],coat(shade,metal),.79)
  rim=inside
 P.geo(rim,[tuple(range(20))],coat('94a8ae',metal))
 cyl(x,.675,-.042,.046,.002,coat('d3dbdd',metal),n=24)
 cyl(x,.677,-.042,.035,.002,iron,n=24)
 cyl(x,.679,-.042,.028,.002,coat('94a8ae',metal),n=16)
 for j in range(9):
  a=j*2*pi/9
  cyl(x+.018*cos(a),.681,-.042+.018*sin(a),.003,.001,iron,n=6)
 # High gooseneck, pivot and lever, with an aerator over the bowl.
 chrome=coat('becbce',metal);stem=x-.026
 cyl(stem,.847,-.254,.032,.013,'9ca8a9',n=20)
 cyl(stem,.86,-.254,.025,.114,chrome,.022,20)
 post((stem,.922,-.254),(stem+.063,.938,-.251),.02,chrome)
 post((stem+.064,.937,-.251),(stem+.079,.959,-.167),.009,chrome,.013)
 cyl(stem,.97,-.254,.016,.082,'9ca8a9',n=20)
 def arc(j):return (stem,1.05+.144*sin(j*pi/21),-.084-.17*cos(j*pi/21))
 for j in range(21):post(arc(j),arc(j+1),.014,chrome,n=14)
 cyl(stem,1.019,.086,.019,.037,chrome,.016,20)
 cyl(stem,1.015,.086,.017,.006,iron,n=18)
 # A small pump bottle and the folded cloth on the rail below the sink.
 bx=x+.174
 cyl(bx,.854,-.248,.031,.117,coat('77aea4',enamel),.033,18)
 cyl(bx,.971,-.248,.033,.026,coat('a4c8bc',enamel),.014,18)
 cyl(bx,.998,-.248,.015,.021,ivory,.01)
 box(bx+.019,1.022,-.248,.062,.011,.016,ivory)
 box(bx,.915,-.215,.039,.047,.003,'e5ebd2')
 for j,c in enumerate(['648883','98bbb2','98bbb2']):box(bx,.922-.008*j,-.213,.026-j*.003,.003,.001,c)
 for z,y,h in [(.338,.578,.155),(.368,.551,.215)]:
  for j in range(8):
   side=z+.004*cos(j*2.27)
   box(-.699+.015*j,y,side,.016,h,.011,coat('e8e2ca',fabric))
   for H in [.018,.032]:box(-.699+.015*j,y-h/2+H,side+.006,.016,.005,.002,coat('70a4ab',fabric))
 corner(-.646,.673,.352,.122,.019,.044,coat('e8e2ca',fabric))

def worktop(i):
 corner(0,.329,0,1.769,.61,.611,'cfb08b',.02)
 solid(0,0,1.769,.612,0,.842)
 for x,w in [(-.807,.155),(.303,1.163)]:box(x,.709,0,w,.18,.611,'cfb08b')
 for q in (-1,1):box(-.502,.709,.266*q,.454,.18,.078,'cfb08b')
 for j in range(4):
  X=(j-1.5)*.432
  corner(X,.467,.314,.408,.659,.031,coat(['74928c','9c5e33','d29c95','35655c'][i],enamel))
  box(X,.658,.35,.154,.021,.021,'cda05e')
  corner(X,1.992,-.145,.412,.631,.384,coat(['ddb98b','be8556','f7e4d2','72503c'][i],timber),.015)
  box(X,1.719,.065,.131,.026,.017,walnut)
 for j in range(14):
  for k in range(6):
   box(-.853+j*.131,.912+.128*k,-.306,.127,.125,.038,coat(pick(['ddd7c9','c3d4cc','d3d6d3','dbdcc5']),porcelain))
 for X,W in [(-.817,.176),(.311,1.18)]:box(X,.823,0,W,.053,.661,'e8decb')
 for q in (-1,1):box(-.502,.824,.279*q,.454,.051,.104,'e8decb')
 steelBasin(-.502)
 box(.588,.856,0,.563,.017,.464,'33404a')
 for j in range(2):
  cyl(.466+j*.242,.865,.013,.109,.003,'7e8d8a',n=22)
  cyl(.466+j*.242,.868,.013,.103,.002,'435057',n=22)
 box(.561,1.588,-.024,.636,.123,.572,'536464')
 box(.554,1.523,.09,.511,.011,.014,'fffef0')
 attach('crockery',-.238,1.349,-.161)
 box(-.238,1.331,-.166,.965,.035,.252,'ac805d')
 cyl(.39,.87,-.041,.086,.138,coat('9d4934',enamel),.102,22)
 cyl(.39,1.007,-.041,.109,.032,ivory,.05,22)
 ball(.39,1.045,-.041,.023,.016,.024,walnut)
 for q in [-1,1]:
  box(.39+q*.121,.965,-.041,.056,.025,.035,iron)
 fineTile(i)
 for i in range(13):
  def handle(k):return (.39+.079*cos(k*pi/13),1.01+.125*sin(k*pi/13),-.041)
  post(handle(i),handle(i+1),.009,iron,n=6)
 corner(-.117,.862,-.017,.288,.031,.453,'c69563')
 attach('broadleafHerbs',-.795,.852,.132)
 glow(.296,1.483,.213,1.747,1.116,radius=.092)
with model('worktop'):worktop(0)
# The hand-set tile pattern stays constant as the wood, paint and handles vary.
worktopSeed=random.getstate()
for variant in (1,2,3):
 with model('worktop'+str(variant)):worktop(variant)
 random.setstate(worktopSeed)
with model('linenRail'):
 post((-.478,0,0),(.478,0,0),.012,coat('a0b4b4',metal),n=13)
 for side in (-1,1):post((side*.458,0,0),(side*.489,0,0),.015,'d8ebde',n=10)
def gallery(w,d,i):
 # Sliding threshold and two stationary leaves; the third really opens.
 middle=-.012 if not i else -.286
 rear=-d
 fixedWidth=1.258
 left=middle-.56-fixedWidth
 right=middle+.56+fixedWidth
 # At the larger flats the study sill is taller and extends over the desk.
 for a,b in [(-w/2,left),(right,w/2)]:
  if i and a>0:
   box((a+b)/2,.372,rear,b-a,.744,.143,'ecdfc3',True)
   box((a+b)/2,2.611,rear,b-a,.618,.143,'ecdfc3')
   panes((a+b)/2,1.52,rear,b-a,1.568,'84604c')
   solid((a+b)/2,rear,b-a,.167,.6,2.16)
  else:box((a+b)/2,1.437,rear,b-a,2.874,.156,'ecdfc3',True)
 box(middle,2.681,rear,right-left,.428,.14,'ecdfc3')
 box(middle,2.451,rear,right-left,.079,.166,'704b35')
 for s in (-1,1):
  X=middle+s*(.56+.5*fixedWidth)
  panes(X,1.276,rear,fixedWidth,2.338,'755641')
  solid(X,rear,fixedWidth,.095,0,2.35)
  box(X,.278,rear,fixedWidth,.35,.099,wood)
  attach('sheer',middle+s*(1.818+.073),2.51,rear+.136,pi if s>0 else 0)
  for i0 in range(7):cyl(middle+s*(1.841-.071*i0),2.493,rear+.152,.012,.073,wood)
 for j in range(5):
  box(middle,2.46-.046*j,rear+.114,3.562,.014,.068,'cc985e',tilt=.436)
 post((left-.114,2.552,rear+.157),(right+.114,2.552,rear+.157),.017,walnut)
 door('verandaSlider',middle,.109,rear+.059,-1.145)
 door(pane(1.069,2.291),middle,1.281,rear+.059,-1.145)
 for q in (-1,1):box(middle,.117,rear+q*.031,3.676,.021,.014,iron)
 if i in (0,2):attach('pulldown' if not i else 'pulldownAlt',middle-.16,2.169,rear+.296)
 if not i:
  attach('fishBell',.886,2.599,rear-.829)
  attach('windTag',.886,2.414,rear-.829)
 if i==3:
  for j in range(4):box(middle,2.476-j*.057,rear+.221,3.644,.064,.063,coat('395b5a',fabric))
 glow(middle-.581,1.742,rear+.2,4.478,.786,2)
 glow(middle+.896,1.584,rear+.193,3.631,.648,2)
 # A low wood verandah and a planting bed just beyond the clothes line.
 W=w-.223;Z=rear-1.677
 for j in range(11):
  box(0,.057,rear-.113-j*.145,W,.069,.14,coat(pick(['b07d51','915b41','b78556']),timber))
 pad(0,rear-.857,W,1.648,.091)
 for x in [-W/2+.057,W/2-.057]:
  box(x,.625,rear-.839,.074,.969,1.678,'a79275')
  box(x,1.106,rear-.839,.092,.043,1.686,wood)
  solid(x,rear-.839,.081,1.677,0,1.167)
  post((x,.03,Z),(x,2.639,Z),.042,'6e5147')
 rail(0,.115,Z,W,.938,'426461');solid(0,Z,W,.089,0,1.064)
 box(0,1.049,Z,W+.063,.059,.096,wood)
 box(0,2.688,rear-.867,W+.041,.066,1.942,iron,tilt=-.071)
 for j in range(8):box(-W/2+.137+j*(W-.274)/7,2.627,rear-.835,.057,.096,1.696,wood,tilt=-.07)
 attach('wallAc',W/2-.411,.095,rear-.341,pi)
 attach('watering',W/2-.478,.093,rear-1.162)
 for j in range(3):
  u=1.166+.473*j
  attach('pot'+str(j+1),u,.074,Z-.443,-.216*j)
 for u in [-W/2+.66,W/2-.719]:
  attach('terraceHerbs',u,.892,Z-.184,pi)
 for j in range(4):attach('meadow2',-1.783+j*1.031,0,Z-1.392)
 # The hand-held shirt rises onto the lower bar while the towels dry on
 # the high rail behind. The hook turns at 1.624 m, 340 mm from her feet.
 reach=-.69 if i==0 else -2.29
 k=Z+(.887 if i==0 else .837)
 for q in (-1,1):
  x=reach+.461*q
  post((x,1.717,k),(x,2.579,k),.008,'627375',n=8)
  post((x,1.702,k),(x,1.744,k),.022,'456361',n=10)
  post((x-.047,2.581,k),(x+.047,2.581,k),.019,'5a594e',n=8)
 attach('linenRail',reach,1.715,k)
 L=-1.277 if i==0 else -2.282
 solid(L-.034,Z+.325,1.292,.088,1.289,.587)
 post((L-.777,1.89,Z+.398),(L+.717,1.89,Z+.398),.016,'9ca8a9')
 for s in (-1,1):
  x=L+s*.654;post((x,1.878,Z+.398),(x,2.618,Z+.398),.008,iron)
  attach('potBlue',x,.096,Z+.132)
 for j in range(3):
  x=L-.484+j*.451;H=.58-.089*j
  v=[];f=[]
  for a in range(11):
   for b in range(17):
    v.append((x+.376*(b/16-.5),1.873-a*.1*H+.015*sin(b*1.124)*a*.1,Z+.325+.019*cos(b*.943)+.024*sin(a*.42)))
    if a<10 and b<16:
     k=a*17+b;f.append((k,k+1,k+18,k+17))
  P.geo(v,f,coat(['93b8bd','f9e4c3','bb8f7a'][j],fabric))
  for s in [-1,1]:box(x+s*.141,1.892,Z+.389,.016,.078,.041,ivory)
def hall(w,d,c,plasterC,i):
 H=2.947
 boards=(('c39161','c99869','c69366','d19f72'),('b67c4a','ac7348','b78058','a77051'),('dec3ab','e9c5b2','e5c7b1','edcfb2'),('815841','8f6448','774e3a','8a5c42'))[i]
 pad(0,-d/2,w,d,.113)
 box(0,.038,-d/2,w,.126,d,walnut)
 for j in range(round(d/.214)):
  D=d/round(d/.214);Z=-D*(j+.5)
  x=U(-.761,.954)
  for a,b in [(-w/2,x),(x,w/2)]:
   box((a+b)*.5,.101,Z,b-a-.003,.025,D-.004,coat(pick(boards),timber))
 box(0,H,-d/2,w+.216,.178,d+.233,'eee4d1')
 for s in [-1,1]:
  box(s*(w/2-.068),1.472,-d/2,.136,H,d,plasterC,True)
  for y in [.179,2.73,2.825]:
   box(s*(w/2-.149),y,-d/2,.055,.074,d,'a87a50')
  # Closed shutters, dividers, small transoms and plinths on the street.
  W=w*.5-.555;X=s*(.555+W*.5)
  if s==1:
   # The door can slide into the wall. Model the linings independently
   # of the one solid navigation boundary so neither pull floats outside.
   for z in [-.053,.099]:box(X,1.47,z,W,2.94,.022,plasterC)
   solid(X,.023,W,.174,0,2.94)
   box(X,2.64,.023,W,.595,.131,plasterC)
  else:box(X,1.47,.023,W,2.94,.174,plasterC,True)
  if i:continue
  for v in range(11):
   box(X,.109+v*.061,.123,W,.056,.021,'986047')
  box(X,.809,.139,W,.071,.128,'634a3f')
  box(s*.612,1.366,.138,.106,2.739,.24,walnut)
  box(s*(w/2-.052),1.467,.112,.137,2.931,.167,'634a3f')
  panes(X,1.849,.154,W*.631,.831,walnut,True)
  for k in range(7):box(X+W*.075*(k-3),1.848,.217,.023,.831,.041,wood)
  box(X,2.372,.246,W*.721,.083,.483,iron)
 gallery(w,d,i)
 for j in range(3):
  box(0,2.82,-d*(.16+.324*j),w,.092,.117,wood)
 box(0,2.579,.011,1.226,.733,.192,plasterC)
 # The upper lintel and two jambs no longer stamp a 79 mm-high
 # wooden crosspiece through the lower track of the sliding door.
 for z,b in [(.151,.112),(-.069,.041)]:
  for s in [-1,1]:box(s*.546,1.227,z,.079,2.276,b,walnut)
  box(0,2.3255,z,1.013,.079,b,walnut)
  box(0,.093,z,1.013,.031,b,walnut)
 box(0,2.29,.019,1.244,.046,.154,wood)
 for z in (-.032,.079):box(0,.114,z,1.139,.015,.016,'81624a')
 box(0,2.522,.423,1.826,.128,1.103,c,tilt=.116)
 for x in [-.708,.708]:
  post((x,2.071,.18),(x,2.41,.841),.041,wood)
 door('homeSlider',0,.114,.012,1.127)
 corner(0,.046,.453,1.62,.093,.994,'bdb5a6')
 pad(0,.482,1.61,.934,.093)
 for j in range(5):box(0,.099,.493+.043*j,1.009,.02,.034,walnut)
 attach('gardenLight',.852,1.92,.145)
 board(['朝倉','藤原','水野','小林'][i],.862,1.694,.163,.399,.222,'4e473b')
 box(.849,1.37,.141,.118,.206,.087,iron)
 attach('entryShoes',.314,.114,-.521)
 corner(0,.128,-.92,1.211,.031,.667,coat('b18a67',fabric))
 box(0,H+1.353,-d*.5,w,2.63,d,plasterC)
 if i:attach('elevation'+str(i),0,0,0)
 else:
  for s in [-1,1]:
   panes(s*w*.234,H+1.283,.059,w*.327,1.597,walnut,True)
   for j in range(2):windowSide(s*w/2,H+1.161,-d*(j+.55)*.48,w*.241,1.264,iron)
   box(s*(w*.5-.036),H+.051,-d/2,.131,5.671,.113,wood)
   post((s*(w/2+.008),.047,.272),(s*(w/2+.008),5.681,.272),.054,iron)
  box(0,H+.246,.472,w+.131,.188,1.179,'cab998')
  rail(0,H+.337,.984,w*.961,.892,jade)
  gable(w,d,H+2.654,'46636d')
  attach('wallAc',-w/2+.756,H+.352,.383)
  attach('wallAc',-w/2+.711,0,.399)
 for j in range(5):
  attach('hedge'+str((j+i)%4),(j-2)*1.964,0,-d-3.592)
 if i==2:
  # The footpath behind Rina's kitchen leads to the neighbor's glasshouse.
  attach('tree1',-.21,0,-d-4.633)
  attach('tree0',-1.48,0,-d-7.183)
 else:
  attach('tree1',2.81,0,-d-5.472)
  attach('tree3',-4.148,0,-d-6.439)
 attach('gardenLight',w/2-.411,1.623,-d-.137,pi)
with model('wallClock'):
 post((0,0,0),(0,0,.052),.202,coat('865d44',timber),n=48)
 post((0,0,.052),(0,0,.058),.183,coat('e8e1ce',porcelain),n=48)
 for j in range(60):
  a=j*pi/30
  box(.163*sin(a),.163*cos(a),.059,.008 if j%5==0 else .002,.021 if j%5==0 else .008,.004,'364453',roll=-a)
 for j in (3,6,9,12):word(str(j),.13*sin(j*pi/6),.13*cos(j*pi/6),.064,.032 if j==12 else .015,.024,iron)
 post((0,0,.059),(0,0,.083),.013,'b06f48',n=14)
 attach('shortHand',0,0,.069)
 attach('longHand',0,0,.075)
with model('shortHand'):
 box(0,.036,0,.012,.119,.006,'354349')
with model('longHand'):
 box(0,.061,0,.008,.156,.004,'344958')
def tinyHome(w,d):
 # All positions relative to the floor centre. Walkable space in the middle
 # follows the apartment gait survey, including access to the terrace.
 linen(1.48,-1.48,('74959c','f0e5cf','cba371'),'room')
 attach('readingLight',2.318,0,-2.218)
 attach('wallClock',2.218,1.836,-d/2+.092)
 attach('studyTable',-2.113,0,-1.669,pi/2)
 attach('deskFile0',-2.113,0,-1.669,pi/2)
 attach('teaSeat',-1.379,0,-1.666,pi/2)
 glow(-1.461,1.534,-2.692,2.94,.354,2)
 attach('dayBag',-1.949,.002,-1.141,1.377)
 # Corner bookcase by the entrance and linen storage behind the sofa.
 attach('softChair',-1.989,0,-.287,pi/2)
 attach('goldThrow',-1.989,0,-.287,pi/2)
 attach('washitsu',-1.68,.001,1.287)
 box(-.726,1.389,2.06,.111,2.779,1.72,'e6dbc9',True)
 solid(-1.685,2.13,1.893,1.594,0,2.731)
 for s in (-1,1):
  box(-.637,1.061,2.157+s*.492,.062,2.041,.051,wood)
  box(-.633,1.067,2.157+s*.234,.059,2.003,.458,'caa477')
  box(-.588,.991,2.157+s*.079,.052,.219,.017,iron)
 box(-.627,2.09,2.146,.103,.068,1.05,walnut)
 corner(-2.244,.522,.664,.637,1.022,.888,'be8052',.042,True)
 for i in range(3):
  y=.217+.294*i
  box(-1.919,y,.664,.039,.272,.798,'d9b283')
  box(-1.879,y,.664,.057,.021,.159,gold)
 attach('littleDaisies',-2.358,1.044,.451)
 attach('dailyBooks',-2.149,1.04,.824,1.48)
 attach('northScreen',-w*.5+.139,1.798,.018,pi/2)
 # Dining oak with a folding backrest. Narrow width leaves a usable aisle.
 corner(.718,.694,.936,.741,.062,.632,'be8052',.034,True)
 post((.716,.057,.936),(.716,.658,.936),.054,iron)
 corner(.716,.033,.936,.581,.053,.477,'48676b',.015)
 solid(.718,.936,.736,.623,0,.721)
 attach('teaSeat',.718,0,.255,pi)
 corner(.723,.731,1.124,.58,.011,.13,coat('889b7f',fabric))
 cup(.953,.734,1.127)
 # Mirror the kitchen along its run, keeping the labels, feet and positions
 # of the sink, pan and extractor correct for this west-facing installation.
 with model('eastKitchen'):
  top=parts['worktop']
  P.v=[(-x,y,z) for x,y,z in top.v]
  P.c=list(top.c);P.tags=list(top.tags);P.f=[tuple(reversed(v)) for v in top.f]
  for part,x,y,z,a in top.kids:attach(part,-x,y,z,-a)
  for x,y,z,k,l,m,r in top.lamps:glow(-x,y,z,k,l,m,r)
  solid(0,0,1.769,.612,0,.842)
 attach('eastKitchen',2.197,0,1.014,-pi/2)
 attach('fridge',2.179,-.099,2.36,-pi/2)
 attach('smallLamp',-.64,1.179,2.871)
 corner(-.634,.605,2.835,.161,1.142,.181,'a87852',.034)
 rug(-.409,-1.161,1.049,2.564,'87a19d')
 attach('broadleafSill',-2.314,.003,-2.739)
 # A pendant with a pull chain, and spare journals on the bedside ledge.
 light(.358,2.701,-.184)
 for i in range(11):
  ball(.62,2.477-i*.027,-.179,.005,.009,.005,walnut,6,3)
 ball(.619,2.158,-.179,.013,.026,.013,oak,9,5)
 glow(.41,2.283,-.201,4.32,.638)
 corner(2.478,1.643,-1.443,.243,.041,1.619,wood)
 attach('broadleafSill',2.459,1.67,-.832)
 attach('egret',2.609,1.209,-1.403,-pi/2)
 attach('dailyBooks',2.468,1.67,-1.479,1.569)
 for j in range(5):box(2.49,1.776,-1.886-j*.046,.167,.226,.041,[gold,jade,white,'658490',red][j])
 # The small strip at the entrance is a recessed key rail, not a floor obstacle.
 for X in [1.012,1.338,1.704]:
  post((X,1.627,2.979),(X,1.64,2.867),.012,coat('be9251',copper),n=10)
  ball(X,1.645,2.861,.019,.02,.019,gold,10,5)
 box(1.364,1.629,2.99,1.012,.091,.055,walnut)
 attach('cottonBag',1.012,.987,2.891,pi)
 attach('brassKey',1.338,1.605,2.89,pi)
 attach('strawHat',1.704,1.443,2.91,pi)
 # Small display ledge above the day bed, with brackets under each end.
 for z in [-2.129,-.747]:
  post((2.604,1.468,z),(2.414,1.621,z),.009,'8e7052',n=7)
  box(2.613,1.512,z,.024,.222,.039,'816144')
  box(2.606,1.616,z,.091,.039,.073,'946241')
 # Cable covers flush to the plaster by the desk.
 box(-2.602,.311,-2.352,.046,.153,.139,'ece5ce')
 post((-2.452,.275,-2.366),(-2.584,.275,-2.366),.009,'404449',n=6)
read('houseStyles')
def familyFlat(i,w,d,tone):
 # Shared facilities with different widths, depths and the residents' own
 # furniture; the corridor is open to the garden, not a printed window.
 u=[0,.0,.6,.1][i];v=[0,0,.1,-.3][i]
 X=3.58-u;Z=-2.90+v
 linen(X,Z,(tone,'f6e7d2',['d5b592','cc8d68','be9da6','8ea8b1'][i]),identifier)
 attach('readingLight',X-.853,.006,Z-.752)
 deskX=1.2 if i==2 else 1.43
 attach('studyTable',deskX,.0,Z-.77)
 attach('deskFile'+str(i),deskX,0,Z-.77)
 attach('teaSeat',deskX,0,Z+.023,0)
 attach('backpack',deskX+.549,0,Z+.341,-.12)
 solid(deskX+.549,Z+.341,.334,.368,0,.477)
 attach('washitsu',-3.094+u,0,1.821-v)
 box(-2.162+u,1.378,2.919-v,.141,2.757,2.147,'e6dbc9',True)
 solid(-3.121+u,2.969-v,1.919,2.147,0,2.71)
 attach('worktop'+str(i),-2.57+u,0,-3.766+v)
 attach('fridge',-3.817+u,-.117,-3.732+v)
 table(-1.821,-.799,1.223,.798)
 attach('teaSeat',-1.821,0,-1.48,pi)
 attach('teaSeat',-1.821,0,-.112)
 attach('teaSeat',-1.002,0,-.823,pi/2)
 attach('littleDaisies',-2.31,.726,-.697)
 cup(-1.524,.726,-.593)
 if i==1:rug(-2.572,-3.012,2.262,.655,'587274')
 else:rug(1.574,1.839,2.262,1.94,tone)
 # Sofa faces the low table, rather than facing a wall.
 for j in [-1,1]:
  for q in [-1,1]:box(1.883+j*.787,.113,1.026+q*.187,.077,.223,.073,walnut)
 corner(1.883,.267,1.026,1.834,.231,.478,walnut,.061)
 for j in range(2):
  x=1.49+.786*j
  corner(x,.377,1.046,.767,.112,.431,coat(tone,fabric),.064)
  corner(x,.627,.806,.792,.521,.18,coat(tone,fabric),.062)
 solid(1.883,1.14,1.846,.758,0,.856)
 ball(2.324,.666,.932,.216,.197,.122,ivory,14,8)
 table(1.767,2.236,1.07,.614,.365)
 attach('dailyBooks',1.441,.369,2.198,.064)
 cup(1.932,.369,2.31)
 # Cabinets stand beside the bed, leaving the desk sightline open.
 corner(w/2-.408,1.014,-.879,.477,2.026,1.226,coat('bd8761',timber),.028,True)
 for q in [-1,1]:
  box(w*.5-.65,1.017,-.881+q*.281,.037,1.907,.545,'d1a373')
  box(w*.5-.696,.922,-.881+q*.077,.054,.269,.033,gold)
 attach('northScreen',w*.5-.144,1.639,-2.938+v,-pi/2)
 dressInterior(i)
 glow(-1.78,1.841,-.849,4.151,1.093,radius=.188)
 glow(1.912,1.847,2.083,4.584,.958,radius=.172)
 glow(X,1.72,Z,3.491,.532)
 if i==1:
  # Hinoki sideboard and a long collection of earthen plates.
  corner(-3.711,.449,.2,.721,.897,2.499,'b07354',.041,True)
  for j in range(3):attach('crockery',-3.69,.901,-.597+j*.811,pi/2)
  corner(-3.787,1.481,.201,.489,.044,2.429,wood)
  for j in range(4):attach('potBlue',-3.819,1.526,-.702+j*.601)
  picture(.921,1.646,4.071,.741,.99,2)
  attach('littleDaisies',2.193,.365,2.169)
 elif i==2:
  # The lamp-edged dressing mirror is mounted on its own short return wall.
  corner(.244,.981,-1.277,.142,1.962,1.372,'a77859',.026,True)
  attach('northScreen',.14,1.352,-1.312,-pi/2)
  corner(.103,.371,-1.277,.217,.739,1.287,'be8052',.032,True)
  attach('dailyBooks',.029,.749,-1.339,-1.112)
  attach('potBlue',.039,.749,-.827)
  corner(.491,.694,-1.251,.56,.059,1.277,'be8052',.028)
  solid(.471,-1.222,.581,1.262,0,.714)
  box(.324,1.314,-1.293,.041,.966,1.137,'90b8c5')
  for j in range(6):
   for s in (-1,1):ball(.364,.916+j*.156,-1.292+.608*s,.031,.043,.038,'fff2c4')
  for j in range(6):
   x=.512;z=-1.747+.18*j;h=.09+.053*sin(j)
   cyl(x,.724,z,.047,h,coat(pick([ivory,tone,gold]),porcelain))
   cyl(x,.724+h,z,.028,.044,gold)
  attach('teaSeat',1.193,0,-1.246,pi/2)
  shelf(-1.511,1.544,.908,1.681,oak,'bottle')
  glow(.633,1.233,-1.22,1.971,.673)
 else:
  attach('softChair',-3.538,0,-1.611,pi/2)
  attach('smallLamp',-3.62,.686,-2.316)
  table(-3.613,-2.318,.61,.541,.684)
  attach('dailyBooks',-3.142,.0,-1.248)
  for j in range(2):
   with model('homeShelf'+str(j)):
    shelf(0,0,1.4,2.191,['85664a',walnut][j])
   attach('homeShelf'+str(j),-3.869,0,-.794+1.478*j,pi/2)
  shelf(2.434,d/2-.361,2.964,2.247)
  glow(-3.27,1.529,-2.293,2.694,.621)
households={
 'room':(5.52,6.14,'f1e7d4','467a79'),
 'chinatsu-home':(8.84,8.34,'f2e2c2','bb7656'),
 'rina-home':(7.64,8.14,'f7e4df','a9737b'),
 'shiori-home':(8.64,8.94,'e2e6cd','4b6574')
}
for index,(identifier,(width,depth,finish,tone)) in enumerate(households.items()):
 with model(identifier):
  hall(width,depth,tone,finish,index)
  with model('interior'+str(index)):
   if not index:tinyHome(width,depth)
   else:familyFlat(index,width,depth,tone)
  attach('interior'+str(index),0,.113,-depth*.5)
