"""小舟堀. A curving millrace on the southern boundary. North is the
public walk; the south side leads to the mill, orchards and five footbridges.
The creek is cut through the field, with the street carried over it.
"""
stateOfMill=random.getstate();random.seed(47291)
def millrace():
 points=[(-262,171.48),(-179,171.48),(-163,170.36),(-155,172.65),(-135,172.65),
   (-123,170.84),(-109,170.84),(-99,172.71),(-89,173.15),(-79,171.31),(-65,171.31),
   (-55,170.13),(-46,172.46),(-32,172.46),(-17,170.35),(-6,171.32),(4,172.99),
   (16,172.99),(31,170.06),(41,170.06),(49,171.93),(63,171.93),(72,175.59),
   (106,175.59),(115,172.96),(120,171.72),(134,171.72),(145,173.31),(157,172.12),
   (165,170.37),(183,170.37),(193,172.71),(204,173.09),(216,171.27),(230,171.27),
   (245,173.17),(330,173.17)]
 plan['brook']=points
 def flow(x):
  for (a,z),(b,w) in zip(points,points[1:]):
   if a<=x<=b:return z+(w-z)*(x-a)/(b-a)
  raise ValueError(x)
 lanes=sorted(crossings)
 walks=[-138.61,-72.864,9.632,103.161,174.124]
 slots=sorted([(x-5.23,x+5.23) for x in lanes]+[(x-1.074,x+1.074) for x in walks])
 def band(a,b,lo,hi,y,c,wall=0):
  P.geo([(a,y,flow(a)+hi),(b,y,flow(b)+hi),(b,y+wall,flow(b)+lo),(a,y+wall,flow(a)+lo)],[(0,1,2,3)],c,1)
 with model('roadMillrace'):
  for (a,z),(b,w) in zip(points,points[1:]):
   P.geo([(a,-.007,z-1.171),(b,-.007,w-1.171),(b,-.007,162.971),(a,-.007,162.971)],[(0,1,2,3)],coat('95a273',grass),1)
   P.geo([(a,-.007,191.018),(b,-.007,191.018),(b,-.007,w+1.171),(a,-.007,z+1.171)],[(0,1,2,3)],coat('98a063',grass),1)
   band(a,b,-1.186,1.186,-.277,coat('407d7b',pond))
   band(a,b,-1.221,1.221,-.729,'606353')
   for s in [-1,1]:
    band(a,b,1.248*s,1.071*s,-.713,'797966',.765)
    band(a,b,min(1.063*s,1.401*s),max(1.063*s,1.401*s),.043,'868471')
    for j in range(round((b-a)/.713)):
     L=(b-a)/round((b-a)/.713)
     v=a+j*L+.005;u=v+L-.01
     band(v,u,min(1.062*s,1.424*s),max(1.062*s,1.424*s),.057,pick(['a59e8c','918c7d','9c9486','928875']))
     band(v,u,1.158*s,1.057*s,-.412,'65665a',.465)
   # The two broad slabs under the main road stop at the culvert wings.
  for x in lanes:
   flat(x,-.014,flow(x),10.411,3.633,'777269')
  # Sweep the shallow water with axis-aligned obstacles. Leave actual
  # openings over bridge decks. No fake walkable faces on the channel.
  xs=sorted(set([-169,246]+[x for x,_ in points if -169<x<246]+[p for gap in slots for p in gap]))
  for a,b in zip(xs,xs[1:]):
   if any(l<(a+b)*.5<r for l,r in slots):continue
   N=math.ceil((b-a)/1.18)
   for j in range(N):
    x=a+(b-a)*(j+.5)/N
    solid(x,flow(x),(b-a)/N+.016,2.741,-.716,1.527)
  for i,(l,r) in enumerate(zip([-165.83]+[x+5.157 for x in lanes],[x-5.157 for x in lanes]+[242.844])):
   for s in [-1,1]:
    # Step out of the mill building, rather than laying a path through it.
    L=-141.251 if s==1 and i==0 else l
    line=[[x,flow(x)+s*3.229] for x in [L]+[v for v,_ in points if L+.51<v<r-.51]+[r]]
    if s<0:
     weave(2.411,line,.009)
     plan['alleys'].append(['小舟堀北岸 '+str(i+1),2.411,line])
    else:
     for (a,z),(b,w) in zip(line,line[1:]):
      band(a,b,2.079,4.084,.008,coat('baa483',48))
 place('roadMillrace',0,0,0)
 # Stone retaining wall, curving timber guard and short rail gaps.
 with model('brookFence'):
  for x in [-1.197,0,1.197]:
   box(x,.501,0,.107,.968,.101,'734d35')
   box(x,.112,0,.191,.198,.166,'797369')
   box(x,.993,0,.128,.039,.121,iron)
  solid(0,0,2.467,.114,0,1.014)
  for y in [.458,.902]:
   box(0,y,0,2.472,.071,.089,'926544')
 with model('ironFoot'):
  for s in [-1,1]:
   x=1.063*s
   for z in [-1.623,-.541,.541,1.623]:
    box(x,.524,z,.103,.939,.121,'83553d')
    box(x,.994,z,.134,.08,.134,'42605a')
   for h in [.281,.641,.937]:box(x,h,0,.093,.081,3.438,'a6714a' if h>.7 else '80523b')
   solid(x,0,.162,3.402,.004,1.031)
   box(x*.787,-.123,0,.174,.251,3.539,'664535')
  # A caulked 3 mm joint on the abutting edges, 4 mm below the planks.
  for j in range(15):box(0,.027,(j-7)*.222,2.149,.029,.004,'533d32')
  for j in range(16):
   z=(j-7.5)*.222
   box(0,.012,z,2.152,.067,.219,coat(pick(['b5855c','aa7953','b07952','b17e56']),timber))
   for s in [-1,1]:cyl(.846*s,.044,z,.013,.005,'545354',n=6)
  pad(0,0,2.151,3.568,.045)
 with model('bridgeCoping'):
  for s in [-1,1]:
   for j in range(3):
    z=(j-1)*1.736
    corner(5.181*s,.591,z,.289,1.157,.313,'9a967c',.031)
    box(5.181*s,1.19,z,.314,.119,.354,'717367')
   for j in range(13):box(5.179*s,.588,(j-6)*.254,.053,.899,.039,'44655e')
   for h in [.216,1.051]:box(5.179*s,h,0,.101,.087,3.76,'4d736a')
   solid(5.179*s,0,.271,3.76,.011,1.237)
  box(0,-.289,0,10.499,.348,3.761,'66685e')
  box(0,-.029,0,10.481,.055,3.762,'8c8a7e')
  for s in [-1,1]:box(0,-.43,1.426*s,10.518,.812,.58,'908c79')
 for v in lanes:place('bridgeCoping',v,0,flow(v))
 for v in walks:
  place('ironFoot',v,0,flow(v))
  plan['alleys'].append(['小舟堀木桥 '+str(walks.index(v)+1),1.876,[[v,flow(v)-3.229],[v,flow(v)+3.229]]])
  for s in [-1,1]:place('gardenPathLight',v+1.392*s,.006,flow(v)+1.562*s,0 if s<0 else pi)
 def inRoad(x,r=0):return min(abs(x-P) for P in lanes)<5.31+r
 def byBridge(x,r=0):return inRoad(x,r) or min(abs(x-P) for P in walks)<1.373+r
 for j in range(172):
  x=-174+2.511*j;z=flow(x)
  if byBridge(x,1.18) or -154.7<x< -140.311:continue
  angle=atan2(flow(x-1.25)-flow(x+1.25),2.5)
  if j%7 in [0,1,2,3,4] and not 70<x<83:
   place('brookFence',x,.017,z-1.343,angle)
  if j%5!=0:place('reed',x+.361,-.39,z+.83,angle+pi)
  if j%3==1:place('verge3',x,.001,z-1.595,angle)
  if j%4==0:place('meadow1',x,.012,z+1.68,angle)
  if j%6==0 and not 66<x<102:place('gardenPathLight',x,.005,z-(4.56 if x< -156 else 5.04))
  if j%9==6 and z<174:
   place('willow',x,.013,z+1.707,pi)
  elif j%4==2:place('hedge2',x,.004,z+1.681,angle)
 return flow,walks
millFlow,footSpans=millrace()
# Former grain mill. The shaft in the bearing and the paddles are one
# separate Blender object, keyed about its local Z by the real-time water.
def oldMill():
 woodD='654432';oakB='8f603d';ironB='3e4544'
 with model('millWheel'):
  def pt(t,r,z):return (r*cos(t),r*sin(t),z)
  for s in [-1,1]:
   z=s*.292
   for k in range(12):
    a=k*pi/6
    box(.754*cos(a),.754*sin(a),z,1.398,.094,.085,coat(oakB,timber),roll=a)
    post(pt(a,1.287,z+.068*s),pt(a,1.287,z-.068*s),.03,ironB,n=8)
   for j in range(48):
    a=pi*j/24
    for r,h,w,col in [(1.296,.134,.088,woodD),(1.474,.093,.085,'936945'),(.387,.06,.065,oakB)]:
     box(*pt(a,r,z),2*r*math.tan(pi/48)+.004,h,w,coat(col,timber),roll=a+pi/2)
   post((0,0,z-.061),(0,0,z+.061),.228,woodD,n=20)
   post((0,0,z-.087),(0,0,z+.087),.169,ironB,n=20)
  for i in range(24):
   a=pi*i/12
   box(*pt(a,1.427,0),.276,.049,.652,coat(pick(['9d713e','a37345','8c623f','775137']),timber),roll=a-.163)
   post(pt(a,1.354,-.356),pt(a,1.354,.356),.016,ironB,n=6)
  post((0,0,-1.929),(0,0,1.823),.092,ironB,n=16)
  post((0,0,-1.975),(0,0,-1.902),.131,'7c7961',n=7)
 with model('millBarn'):
  w=9.071;d=6.171;h=4.136
  box(0,2.017,-d/2,w,4.14,d,'e1d4b5',True)
  gable(w,d,h,'4a5453')
  box(0,h+.592,.108,2.049,.752,.076,'4f4c3e')
  for k in range(16):box((k-7.5)*.127,h+.59,.177,.041,.754,.106,'71503a')
  for H in [.201,.993]:box(0,h+H,.186,2.231,.106,.197,'714430')
  for q in [-1,1]:
   box(0,.273,-d/2,w+.128,.622,d+.106,'686b63')
   box(w*.5*q,2.026,-d*.5,.172,4.051,d+.187,woodD)
   for j in range(23):
    X=(w*.5+.098)*q
    box(X,1.604,-.143-.265*j,.061,2.331,.253,coat(pick(['966643','805236','865735','774d30']),grainY))
   for z in [-1.417,-4.812]:
    box(q*4.692,2.121,z,.04,1.217,1.556,'3c504f')
    for a in range(7):box(q*4.736,2.124,z-.746+.249*a,.068,1.333,.061,woodD)
    for H in [1.456,2.764]:box(q*4.732,H,z,.176,.086,1.86,oakB)
  for j in range(68):box((j-33.5)*.133,.878,.064,.128,1.418,.062,coat(pick([oakB,'815a3f','865735']),grainY))
  for k in range(7):
   x=(k-3)*1.496
   box(x,2.011,.128,.116,4.097,.147,woodD)
   box(x,.226,.126,.192,.463,.224,'767265')
   box(x,3.827,.321,.132,.112,.543,woodD,tilt=.161)
  for y in [1.421,2.826,3.716]:box(0,y,.112,w,.144,.147,woodD)
  for x in [-3.716,-2.243,-.742,.749,2.236,3.72]:
   panes(x,2.088,.134,1.377,1.253,oakB,True)
   for i in range(10):box(x+(i-4.5)*.124,2.081,.216,.029,1.238,.061,'745037')
  box(0,2.901,.359,w+.416,.113,.844,'465654',tilt=.148)
  box(0,2.814,.764,w+.566,.107,.073,woodD)
  for i in range(38):box((i-18.5)*.247,2.981,.356,.069,.019,.866,'5d6662',tilt=.148)
  for j in range(3):box((j-1)*2.991,3.275,.169,2.772,.587,.083,'ebe2cc')
  board('小 舟 水 車',0,3.284,.266,2.558,.577,'765235','f9eee0')
  for i in [-1,1]:
   post((i*2.173,2.815,.692),(i*2.173,2.513,.692),.012,ironB)
   cyl(i*2.173,2.494,.692,.161,.092,'8e7450',.059)
   ball(i*2.173,2.453,.692,.067,.086,.067,'fff2c4')
   glow(i*2.173,2.396,.699,5.421,2.116,1)
 place('millBarn',-146.613,.006,174.322,pi)
 plan['blocks'].append(['millBarn',-146.613,177.4075,9.071,6.171])
 place('millWheel',-146.063,1.172,172.529)
 with model('shaftStand'):
  for q in [-1,1]:
   corner(q*.357,.248,0,.422,.464,.391,'848575')
   box(q*.342,.736,0,.164,.921,.196,oakB)
   post((q*.763,.065,.014),(q*.337,.771,.014),.071,woodD)
  box(0,1.013,0,1.068,.147,.236,'7a5239')
  box(0,1.172,0,.301,.289,.237,'45514e')
  box(0,1.339,0,.364,.077,.27,ironB)
  solid(0,0,1.489,.336,0,1.398)
 place('shaftStand',-146.063,0,170.821)
 for x in [-152.769,-140.954]:
  place('willow',x,.008,174.631,pi)
  place('meadow3',x,.003,174.449)
 for x in [-151.324,-150.294,-142.433,-141.542]:
  place('reed',x,-.287,173.436)
 for j in range(12):
  place('meadow'+str(j%3),-153.25+j*1.165,.003,167.444)
 for q in [-1,1]:
  place('tree3' if q<0 else 'tree1',-146.381+q*5.644,.018,166.175,.721*q)
  place('gardenPathLight',-146.381+q*4.376,.009,167.648)
 visit('mill',-142.446,169.425,0,-2.381)
oldMill()
# A wisteria arcade faces the channel. Water side seats are recessed
# north of the walk. The braces, woven crowns and pendants are separate.
def fujidana():
 with model('vineWalk'):
  for s in [-1,1]:
   z=1.618*s
   box(0,3.057,z,9.957,.143,.211,'785333')
   for j in range(4):
    x=(j-1.5)*3.082
    box(x,1.58,z,.146,3.131,.148,'81553b',True)
    corner(x,.179,z,.266,.377,.258,'77786c')
    for t in [-1,1]:post((x,2.246,z),(x+.716*t,3.052,z),.051,'945d36',n=6)
    for k in range(14):
     def stem(K):return (x+.125*sin(K*1.148),.193+K*.211,z+.127*cos(K*1.148))
     post(stem(k),stem(k+1),.038,'756444',.033,6)
   for t in [-1,1]:glow(t*3.21,2.814,z,4.342,1.347,0)
  for i in range(6):
   box(0,3.204,(i-2.5)*.598,9.788,.072,.069,'966443')
  for j in range(21):
   x=(j-10)*.482
   box(x,3.14,0,.073,.147,4.235,'98664b')
   for k in range(5):
    z=(k-2)*.875
    clump(x,3.37,z,.572,.208,.544,shrubTones[(k+j)%4],8,5)
    if k in (0,4) or j%4==(k%2):
     attach('wisteria',x+U(-.091,.107),U(3.049,3.328),z+.085*(k-2),U(-pi,pi))
   if j%4==2:
    for t in [-1,1]:attach('wisteria',x-.137,3.071,t*1.277,1.416*j*t)
  for x in [-3.076,0,3.076]:
   attach('bench',x,.009,-1.797)
   for t in [-1,1]:
    cyl(x+.919*t,2.827,-1.652,.053,.313,'fff4cd')
    cyl(x+.919*t,2.802,-1.652,.081,.041,iron)
  box(0,2.161,-1.74,2.663,.52,.123,walnut)
  board('小 舟 堀　　藤 棚',0,2.164,-1.653,2.571,.436,'375b58')
 place('vineWalk',77.159,.002,172.361)
 for j in range(9):
  x=72.694+j*1.094
  place('hydrangea'+str(j%4),x,.217,169.811,pi)
  place('verge'+str(j%5),x,.016,173.998)
 for x in [68.951,82.932]:
  place('willow',x,.009,millFlow(x)-6.21)
  place('bench',x-.628,.016,millFlow(x)-5.4)
 visit('wisteria',73.66,172.361,0,1.604)
fujidana()
def mikanTips(o,a,pal,r,grade,mid):
 # Leave open sky between clusters, with individual arched twigs and
 # freshly unfolded, brighter leaves catching light at each tip.
 old=random.getstate()
 random.seed(3001+int(a*1439))
 for k in range(18):
  t=k*2.399+a
  s=(k+.61)/18*1.98-.997
  side=Vector((cos(t),0,sin(t)))
  n=side*sqrt(1-s*s)+Vector((0,.719*s,0))
  tip=o+r*n*U(.55,1.065)
  joint=o.lerp(tip,.574)+side*.027+Vector((0,.09,0))
  mark=twigMark()
  post(o,joint,.014,'68482e',.007,4)
  post(joint,tip,.009,'6e5b33',.004,4)
  if k%2==0:retainTwigs(mid,mark)
  w=U(.118,.192)*r
  mark=twigMark()
  clump(*joint.lerp(tip,.427),w,w*.884,w,pal,7,4,grade*U(.559,.719))
  smallLobe(mid,mark)
  for i in range(5):
   u=i*.208+.136
   b=t+i*2.38
   c=joint.lerp(tip,u)+Vector((cos(b),.126,sin(b)))*.141
   mark=twigMark()
   whorl(c,b,U(.116,.209),pal,grade*U(.851,1.173))
   if i in [1,4]:retainTwigs(mid,mark)
  for j in range(9):
   b=t+(j-4)*.692
   ray=Vector((cos(b),.113+.493*s+U(-.71,.621),sin(b)))*U(.11,.215)
   tangent=Vector((-sin(b),.153,cos(b)))*ray.length*U(.192,.257)
   leaf(tip,ray,tangent,coat(tint(color(pick(pal)),grade*U(.954,1.292)),foliage),U(.085,.231))
 random.setstate(old)
def orchards():
 with model('citrus'):
  mid=atRange();mark=twigMark()
  cyl(0,0,0,.129,1.586,'725948',.084)
  for j in range(7):
   a=j*2.39;u=cos(a);v=sin(a)
   x=u*U(.624,1.164);z=v*U(.683,1.107);H=U(1.73,2.582)
   post((0,.481+.118*j,0),(x,H,z),.053,'685141',.023,n=6)
   clump(x,H,z,.339,.234,.317,shrubTones[j%3],9,5,.814)
   retainTwigs(mid,mark)
   mikanTips(Vector((x,H,z)),a,shrubTones[j%3],.882,.903+H*.086,mid)
   mark=twigMark()
   for k in range(9):
    b=a+(k-4)*.33
    X=x+.692*cos(b);Z=z+.659*sin(b);Y=H+U(-.346,.349)
    whorl(Vector((X,Y,Z)),b,.216,shrubTones[(j+k)%3],.91)
    if (k*j)%7==1 or k%4==0:
     post((x,H,z),(X,Y,Z),.014,'625031',.008,5)
     post((X,Y,Z),(X+.04,Y-.216,Z+.05),.009,'586536',.004,n=3)
     ball(X+.04,Y-.227,Z+.05,.054,.052,.056,coat(pick(['edaa46','e4a33b','d1a444','d58e32']),porcelain),9,6)
     for l in range(4):
      b2=b+1.571*l
      leaf(Vector((X+.04,Y-.177,Z+.05)),Vector((cos(b2)*.026,-.003,sin(b2)*.026)),Vector((-sin(b2)*.006,0,cos(b2)*.006)),coat('60823b',foliage))
  clump(0,2.679,0,.449,.353,.397,shrubTones[0],9,6,.794)
  retainTwigs(mid,mark)
  mikanTips(Vector((0,2.679,0)),1.393,shrubTones[0],1.009,1.123,mid)
  solid(0,0,.337,.341,0,1.78)
 with model('berryLine'):
  box(0,.017,0,3.726,.074,1.265,'8a674d')
  for s in [-1,1]:
   box(0,.083,s*.634,3.858,.178,.087,walnut)
   box(s*1.867,.083,0,.071,.177,1.224,walnut)
  for j in range(7):
   x=(j-3)*.538
   for s in [-1,1]:
    z=s*.278
    for k in range(4):whorl(Vector((x,.071,z)),1.571*k,U(.202,.398),shrubTones[(j+k)%4],1.12)
    if j%3==1:
     for k in range(3):ball(x-.069+.072*k,.241,z+.135,.047,.051,.048,'b94e3f',6,4)
  solid(0,0,3.757,1.32,.001,.268)
 with model('southPicket'):
  for x in [-1.697,1.697]:
   post((x,-.01,.007),(x,.954,.007),.068,'78654e',.059,7)
  for k in range(3):post((-1.728,.27+k*.286,0),(1.728,.27+k*.286,0),.039,'8d7459',n=6)
  solid(0,0,3.461,.093,0,.978)
 with model('trellisPatch'):
  flat(0,.012,0,11.438,6.918,coat('907962',48))
  for j in range(6):
   x=(j-2.5)*1.889
   box(x,.046,0,1.251,.137,6.759,'826750')
   for k in range(7):
    clump(x,U(.251,.429),(k-3)*.926,.567,.443,.673,shrubTones[j%4],6,3)
   for q in [-1,1]:
    post((x+q*.556,.031,-3.437),(x+q*.46,1.413,-3.212),.023,'909773')
    post((x+q*.556,.031,3.437),(x+q*.46,1.413,3.212),.023,'909773')
    post((x+q*.46,1.31,-3.279),(x+q*.46,1.31,3.274),.014,'817459')
 # Close the playable edge with planted plots rather than writing a
 # boundary on the ground. Through roads continue into the distance.
 for l,r in zip([-178]+[x+5.523 for x in crossings],[x-5.523 for x in crossings]+[255]):
  N=math.floor((r-l)/3.45)
  for j in range(N):
   x=l+(r-l)*(j+.5)/N
   if not -152.8<x< -140.599:
    place('southPicket',x,.002,180.72)
    if j%5 in (0,1):place('hedge1',x,.011,181.078)
   if j%3==1 and not (-152.6<x< -140.243):
    place('citrus',x-.682,.002,182.37,U(-pi,pi))
   if j%3==0:place('meadow'+str(j%4),x,.004,180.142,pi)
  for j in range(round((r-l)/13.87)):
   x=l+7.191+13.87*j
   if x+5.7>r:continue
   if j%2==0:place('trellisPatch',x,0,185.71)
   else:
    for k in range(3):
     place('citrus',x-4.146+4.263*k,.003,186.309+U(-.679,.701),U(-pi,pi))
 # Kitchen gardens and work yards north of the walk.
 for k,(name,x,z,w,d) in enumerate(plan['blocks']):
  if not 153<z<162 or name=='cinema':continue
  depth=millFlow(x)-5.928-(z+d*.5)
  z0=z+d*.5
  if depth<2.846:continue
  X=x+(-1 if k%2 else 1)*2.55
  if 65<X<87 or -154<X< -139:continue
  place('berryLine',X,.011,z0+depth*.54)
  if k%2:place('berryLine',2*x-X,.01,z0+depth*.61)
  else:place('citrus',2*x-X,.011,z0+depth*.557,k*1.467)
  place('verge2',X,.002,z0+depth+.16)
  if k%3!=2:place('southPicket',X,0,z0+depth+.368)
  if depth>4:place('cycleSky',x+.368,-.008,z0+1.416,1.301+k)
 for j in range(38):
  x=-164.78+10.988*j
  if min(abs(x-p) for p in crossings)<6.714 or -155<x< -138 or 67<x<103:continue
  z=millFlow(x)-5.688
  if j%4==1:place('bench',x,.019,z)
  else:
   place('tree'+str(j%4),x,.006,z-.1,U(-pi,pi))
   place('meadow3',x+.406,.007,z+.361)
orchards()
def kinemado():
 # A pass between the cinema and an old villa. The covered notice cases
 # and the little film reel are dimensional enamel and brass, not decals.
 with model('cinemaStaff'):
  base='633d32';letter='f4dca7';brick='903e3c'
  for s in [-1,1]:
   box(s*4.297,.411,.104,7.421,.821,.057,'916352')
   for j in range(4):
    for k in range(15):
     x=(.843+.471*k+.166*(j%2))*s
     box(x,.104+.199*j,.147,.459,.187,.068,coat(pick(['935545','955844','844a40','ae6a51']),plaster))
   box(s*4.311,.837,.171,7.407,.073,.219,'a8947b')
   x=s*1.773
   solid(x,.234,1.41,.298,.768,1.859)
   corner(x,1.692,.157,1.409,1.831,.163,base,.046)
   frame(x,1.687,.247,1.336,1.756,.066,.051,brass)
   poster(x,1.714,.277,1.154,1.466,3 if s<0 else 1)
   box(x,1.083,.351,.919,.173,.021,brick)
   word('汐 風 の 手 紙' if s<0 else '六月のひと駅',x,1.087,.372,.767,.106,letter)
   box(x,2.652,.321,1.596,.103,.536,brick,tilt=.168)
   box(x,2.549,.466,1.183,.061,.073,'ffe5af')
   glow(x,2.461,.601,1.986,.817)
   post((s*7.468,.083,.226),(s*7.468,6.397,.226),.073,'566962',n=9)
   post((s*7.468,.069,.475),(s*7.468,.348,.226),.078,'55665f')
   for j in range(5):
    cyl(s*7.468,.217+j*1.455,.226,.084,.059,'554038')
   # Screened vents and tall projecting fins on the return.
   for j in range(7):
    box(s*4.298,4.944+j*.134,.178,2.117,.083,.141,'846755',tilt=.31)
   for j in range(2):
    box(s*(2.987+j*2.624),5.352,.144,.126,1.296,.158,'b59c7f')
   for h in [2.923,3.009,3.235]:
    box(s*4.746,h,.141,5.721,.052 if h<3.2 else .087,.161,brick if h!=3.009 else brass)
   attach('streetPlanter',s*6.182,.013,.736)
  # The small double reel points towards the front, not to a false entrance.
  corner(0,3.084,.217,3.821,.694,.174,brick,.066)
  frame(0,3.086,.308,3.741,.602,.023,.034,brass)
  word('青庭キネマ',.312,3.09,.352,2.423,.334,letter)
  post((-1.355,3.088,.342),(-1.355,3.088,.37),.241,letter,n=32)
  for j in range(5):
   x=-1.355+.141*cos(j*2*pi/5);y=3.088+.141*sin(j*2*pi/5)
   post((x,y,.365),(x,y,.385),.059,brick,n=10)
  post((-1.355,3.088,.372),(-1.355,3.088,.399),.042,brick,n=12)
  box(0,2.148,.358,.56,.069,.105,'ffe5af')
  glow(0,2.064,.406,1.993,.871,1)
  box(0,.383,.185,.656,.183,.04,'514a42')
  word('関係者専用',0,.385,.219,.546,.091,white)
  for x in [-2.822,2.864]:
   solid(x,.347,.287,.391,.007,1.506)
   cyl(x,.007,.347,.146,.271,'8b6344',.211)
   cyl(x,.27,.347,.232,.057,'985e45')
   for k in range(3):
    h=.747+.463*k
    post((x,.292,.347),(x+.121*cos(k*2.1),h,.301),.016,'735a3f',.006)
    for j in range(9):
     u=j*2.4;w=j*.106
     whorl(Vector((x+.094*w*cos(2.1*k),.328+(h-.311)*w,.363)),u,.191,shrubTones[(k+j)%4],1.097)
 place('cinemaStaff',91,0,169)
 with model('roadArcade'):
  flat(0,.014,.994,15.942,1.952,'b6af9d')
  corner(0,.035,.536,1.478,.077,.721,'827668',.018)
  box(0,.077,.536,.987,.013,.483,'6d685d')
  for j in range(11):box(0,.085,.536+(j-5)*.039,.986,.006,.013,'514d43')
  flat(-13.898,.015,1.889,9.967,1.276,'b4ad9f')
  box(-13.891,.095,.661,9.447,.196,.747,'7c6c5e')
  for s in [-1,1]:box(-13.89,.146,.661+.371*s,9.662,.289,.081,'aa9079')
  solid(-13.893,.661,9.613,.839,0,.286)
  for j in range(9):attach('meadow'+str(j%4),-18.083+j*1.069,.209,.587,pi)
 place('roadArcade',91,0,169)
 with model('roadTheaterPassages'):
  for title,path in [('藤棚横巷',[[79.281,146.149],[79.271,152.141],[80.087,156.947],[79.413,162.185],[78.848,165.056],[77.956,166.424],[76.769,166.992],[72.728,167.193],[71.605,168.032],[71.011,169.548],[71.026,171.583]]),
                     ('影院东巷',[[103.418,146.149],[103.197,151.381],[104.294,156.097],[104.387,160.251],[103.116,164.936],[103.162,171.691]])]:
   weave(1.789,path,.019)
   plan['alleys'].append([title,1.789,path])
 place('roadTheaterPassages',0,0,0)
 for x,z,a in [(75.601,155.158,-.227),(76.064,156.549,.074),(75.911,157.724,-.116),(100.578,161.987,2.869),(100.762,164.157,2.903)]:
  place('cycleSky',x,.009,z,a)
 for x,z in [(76.581,151.517),(76.888,162.187),(81.474,166.361),(101.29,153.741),(106.732,162.219),(101.243,167.781)]:
  place('tree2',x,.006,z,.317*z)
  place('meadow1',x+.138,.009,z-.215)
  place('verge3',x-.891,.006,z+.783)
 for x,z in [(77.439,153.872),(79.224,167.223),(101.856,151.673),(104.607,166.258)]:
  place('gardenPathLight',x,.015,z)
kinemado()
def millFoam():
 # Modelled sheets of aerated water and the spray off the lower paddles.
 # The fractional surface tag is the phase of a single bead. All vertices
 # on that bead have the same value, so it stays intact throughout the arc.
 with model('wheelFoam'):
  for i in range(54):
   a=U(-.47,.47);b=U(.341,1.239)
   s=.036+U(.01,.079)
   ball(b,.002+U(-.021,.009),a,.145,s*.248,s,coat(pick(['b2d8cc','75bdbb','d8eae0']),49),7,3)
  for j in range(151):
   r=U(.005,.015)
   ball(U(.422,.714),-.021,U(-.368,.402),r,.991*r,r,coat('b7dada',51+U(.011,.988)),5,3)
 place('wheelFoam',-146.063,-.277,172.529)
millFoam()
random.setstate(stateOfMill)
