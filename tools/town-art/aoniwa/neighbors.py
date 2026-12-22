"""Pedestrians with the local railway's proportions. Rest pose faces +Z.
The _surface channel doubles as a sewing pattern for stroll-pose.ts:
40 jacket; 41 face; 42 lids; 43/44 sleeves; 45/46 legs; 47/48 shoes;
49/50 shopping bags. No painted plane or character portrait.
"""
@contextmanager
def cutout(part):
 i=len(P.v)
 yield
 for j in range(i,len(P.v)):P.tags[j]=part

def features(hand,hair,iris):
 # Three thin curved layers: sclera, iris and ink line. Compress the first
 # two at a blink; the line on top closes onto the lower lid.
 brows='493136'
 def point(t,h,d):
  x=.015+.042*t
  return (x*hand,h-.029+.004*t,.006+sqrt(max(.001,.09**2-x*x))+d)
 def arc(path,r,col):
  for a,b in zip(path,path[1:]):post(a,b,r,col,n=5)
 arc([point(t/9,.022+.005*sin(pi*(.052+t/9)),-.002) for t in range(10)],.002,hair)
 upper=[];lower=[];start=len(P.v)
 def borders(t,d):
  return [point(t,-.013*max(0,sin(pi*t))**.55-.001,d),point(t,.009*max(0,sin(pi*t))**.6,d)]
 for i in range(13):
  t=i/12
  a,b=borders(t,.001)
  upper.append(b);lower.append(a)
 P.geo([p for row in zip(upper,lower) for p in row],[(k,k+2,k+3,k+1) for k in range(0,24,2)],'fffbef')
 # Match the lid curvature and the highlight to the direction of the cheek.
 centre=.486
 for width,delta,ink in [(.276,.0022,'372a31'),(.213,.0033,iris),(.128,.0043,'342830')]:
  v=[]
  for i in range(13):
   a=(i-6)/6
   t=centre+a*width
   h=sqrt(1-a*a)*(.0116 if width>.14 else .0073)
   v.extend((point(t,min(.009,h-.0017),delta),point(t,-.002-h,delta)))
  P.geo(v,[(k,k+2,k+3,k+1) for k in range(0,24,2)],ink)
 ball(*point(centre-.101*hand,.002,.0056),.00283,.00285,.00276,'fff9ef',7,5)
 ball(*point(centre+.108*hand,-.008,.0054),.00173,.00136,.00162,'f9dbbd',6,4)
 arc([point(t/12,.009*sin(pi*t/12)**.6,.0053) for t in range(13)]+[point(1.081,.002,.0052)],.00236,brows)
 for j in range(start,len(P.v)):P.tags[j]=42

def handbag(x,c,shopping):
 # Centre under a curled hand. Handles hang from the wrist.
 if shopping:
  for q in (-1,1):
   path=[(x,.741,.012),(x+q*.031,.698,.063),(x+q*.052,.616,.159)]
   for a,b in zip(path,path[1:]):post(a,b,.0078,'c1a17a')
   path=[(x,.741,.012),(x+q*.032,.697,-.011),(x+q*.052,.616,-.111)]
   for a,b in zip(path,path[1:]):post(a,b,.0078,'c1a17a')
  corner(x,.476,.021,.142,.284,.327,c,.034)
  corner(x,.603,.02,.149,.031,.331,ivory,.013)
  for q in (-1,1):
   ball(x+q*.072,.49,.017,.006,.039,.036,'5b8157',10,6)
   ball(x+q*.072,.527,.035,.006,.012,.027,'658761',8,5)
  for i in range(4):
   ball(x+.036*sin(i),.614,-.082+cos(i)*.045,.031,.047,.032,'729347',8,6)
  for i in range(3):
   post((x,.557,.099),(x+.03*cos(i*3),.745+.043*i,.154+i*.029),.009,'6b9f62',.022,8)
  ball(x,.609,.007,.037,.041,.04,'c56936',8,6)
 else:
  for q in (-1,1):
   post((x,.731,q*.056+.023),(x,.671,q*.071+.023),.012,'4d372a')
  box(x,.732,.023,.029,.021,.141,'543b2d')
  corner(x,.539,.024,.112,.276,.403,c,.029)
  for q in [-1,1]:
   corner(x+q*.052,.591,.024,.025,.144,.381,c,.009)
   for j in (-1,1):
    box(x+q*.067,.524,.024+j*.137,.007,.069,.032,'684738')
    box(x+q*.07,.544,.024+j*.137,.009,.021,.039,'c49a57')

def pack(c,t,trim,height=.373):
 # Gusseted canvas pack, zipper and curved shoulder straps.
 corner(0,1.146,-.189,.306,height,.178,c,.052)
 corner(0,1.24,-.205,.303,.145,.154,c,.045)
 corner(0,1.084,-.279,.266,.163,.047,c,.028)
 box(0,1.143,-.306,.22,.008,.006,trim)
 box(-.081,1.13,-.311,.012,.031,.007,trim)
 box(0,1.237,-.285,.078,.033,.009,trim)
 for q in [-1,1]:
  path=[(.118*q,1.236,-.188),(.147*q,1.346,-.055),(.129*q,1.366,.03),(.125*q,1.323,.089),
        (.109*q,1.249,.111),(.132*q,1.146,.093),(.149*q,1.098,.038),(.139*q,1.07,-.138)]
  for j,(a,b) in enumerate(zip(path,path[1:])):
   post(a,b,.018 if j<5 else .012,t,n=8)
  box(.112*q,1.219,.124,.041,.03,.008,trim)

def shoe(q,lace):
 x=.099*q
 c,sole=('f5f0da','526471') if lace else ('564039','31292c')
 # Contoured sole, instep and a small raised heel.
 start=len(P.v)
 taper([(.005,.055,.128,.057),(.012,.063,.133,.058),(.029,.062,.135,.059),(.036,.056,.134,.059)],sole,18)
 taper([(.031,.06,.131,.057),(.064,.061,.131,.057),(.078,.054,.119,.044),
        (.087,.053,.084,.011),(.134,.049,.066,-.002)],c,18)
 for i in range(start,len(P.v)):
  a,b,h=P.v[i];P.v[i]=(a+x,b,h)
 if lace:
  for k in range(4):
   post((x-.031,.09+.007*k,.118-.018*k),(x+.031,.09+.007*k,.129-.018*k),.0046,white,n=5)
  for r in (-1,1):
   post((x+.057*r,.077,.018),(x+.061*r,.053,.066),.009,'845044')
 else:
  box(x,.083,.103,.094,.014,.026,'6e5342',tilt=.133)

def onFoot(style,variant,skin,hair,iris,shirt,pants,accent,schoolDay=False,carrying=False,onShift=False):
 dress=style in ('brass','books','milk','overalls','market')
 field=style in ('baseball','parcel','field')
 suit=style in ('office','brass')
 bag=not onShift and not schoolDay and style in ('office','books','milk','market')
 school=schoolDay or style in ('brass','books','baseball')
 with cutout(40):
  # Fitted shoulder, soft folds at the hem. +Y is upright in browser space.
  dept=.117 if dress else .11
  taper([(.839,.184,.143,-.007),(.853,.193,.147,-.007),(.905,.189,.142,-.007),
   (.943,.172,.131,-.01),(.975,.162,.119,-.008),(1.008,.166,.12,-.011),
   (1.072,.142,.107,-.01),(1.168,.148,.103,-.002),(1.235,.17,dept+.004,.008),
   (1.281,.178,.113,.008),(1.329,.184,.091,.001),(1.357,.127,.082,0),
   (1.372,.056,.069,0)],shirt,24)
  post((0,1.312,.017),(0,1.479,.017),.052,skin,.049,15)
  if suit or style=='books':
   for q in (-1,1):
    a=q*.079
    P.geo([(0,1.354,.099),(a,1.353,.071),(0,1.171,.132)],[(0,1,2)],'ede7d9')
    P.geo([(q*.058,1.406,.044),(0,1.359,.105),(q*.047,1.297,.131),(q*.103,1.347,.08)],[(0,1,2,3)],white)
   if suit:
    for q in (-1,1):
     P.geo([(q*.109,1.349,.082),(q*.13,1.267,.103),(q*.083,1.256,.125),(q*.116,1.244,.121),
      (0,1.084,.107)],[(0,1,2),(0,2,4),(2,3,4)],tint(color(shirt),1.44))
   if style in ('brass','books'):
    for q in [-1,1]:
     P.geo([(0,1.313,.142),(.073*q,1.334,.136),(.075*q,1.274,.14),
      (.045*q,1.209,.147),(.011*q,1.229,.15)],[(0,1,2),(0,2,3,4)],accent)
    ball(0,1.302,.137,.023,.02,.017,'932f38',10,7)
   elif style=='office':
    P.geo([(0,1.153,.134),(-.023,1.189,.138),(0,1.344,.126),(.022,1.189,.138)],[(0,1,2,3)],accent)
    ball(0,1.336,.11,.017,.02,.015,accent)
  if not schoolDay and not onShift and style in ('books','brass','baseball','parcel','overalls'):
   pack(accent,'565365','e6bc7c')
  if style in ('office','books','milk','market','overalls','brass'):
   # Piping follows the change of radius towards the hem. Pocket flaps
   # curl back under the hand instead of projecting as rigid boxes.
   fabricEdge=tint(color(shirt),.591)
   along=[(1.148,.104),(1.065,.101),(1.014,.114),(.981,.115),(.944,.125),(.904,.138),(.853,.143)]
   for j,(u,v) in enumerate(zip(along,along[1:])):
    post((-.012,*u),(-.012,*v),.0024,fabricEdge,n=5)
    if j in (0,1,3,5):ball(.008,*u,.0073,.0074,.005,'c3a464',8,6)
   for q in (-1,1):
    points=[]
    for j in range(7):
     t=j/6;X=.062+.09*t
     v=.142*sqrt(1.-(X/.194)**2)-.004
     points.extend([(q*X,.918+.042*t,v-.009),(q*X,.891+.033*t,v+.004)])
    P.geo(points,[(j,j+2,j+3,j+1) for j in range(0,12,2)],tint(color(shirt),.778))
    post((q*.063,.89,.137),(q*.15,.922,.088),.0026,fabricEdge,n=5)
  if style in ('parcel','baseball','field'):
   # Colour-blocked work or sports jacket with piped seams.
   for q in (-1,1):
    v=[]
    for i in range(11):
     X=.01+i*.0146
     z=.013+.117*sqrt(1-(X/.178)**2)
     v.extend([(q*X,1.237+i*.006,z),(q*X,1.207+i*.006,z+.002)])
    P.geo(v,[(i,i+2,i+3,i+1) for i in range(0,20,2)],accent)
    box(q*.006,1.133,.113,.006,.245,.006,'596876',tilt=.125)
   taper([(1.331,.111,.092,0),(1.384,.068,.076,.009),(1.39,.071,.075,.009)],accent)
   box(-.054,1.282,.126,.046,.029,.007,'fddbb8')
   for j in range(3):box(-.069+j*.014,1.282,.131,.007,.012+j*.003,.005,'664f43')
  if style in ('milk','market'):
   taper([(1.321,.11,.106,.014),(1.334,.125,.108,.019),(1.347,.127,.114,.015),
          (1.369,.111,.109,.016),(1.381,.104,.114,.013),(1.401,.097,.103,.015),
          (1.414,.079,.087,.009)],accent,22)
   for q in [-1,1]:
    corner(q*.061,1.326,.13,.084,.061,.054,accent,.019)
    box(q*.052,1.244,.145,.071,.231,.017,accent,tilt=.118,roll=q*.241)
    for j in range(5):
     X=.078*q+(j-2)*.014;Y=1.133+.003*(j-2)*q
     post((X,Y,.159),(X+.009*q,Y-.018,.157),.0038,accent,.002,5)
    for j in (0,.021):box(q*.081,1.145+j,.161,.067,.009,.014,'f1d5b5',roll=q*.241)
 for hand,q in enumerate([-1,1]):
  x=.279*q
  if carrying:takeTray(q,skin,shirt)
  else:
   with cutout(43+hand):
    def ring(a,y,z,r,d):return(y,r,d,z,a*q)
    # Slight bend at the elbow. Keep a continuous mesh across each joint.
    def sleeve(sections,c,n=14):
     begin=len(P.v)
     taper([p[:4] for p in sections],c,n)
     for i in range(begin,len(P.v)):
      u,v,h=P.v[i];P.v[i]=(u+sections[(i-begin)//n][-1],v,h)
    sleeve([ring(.163,1.344,.002,.04,.049),ring(.182,1.312,.007,.059,.081),
            ring(.187,1.277,.002,.063,.077),ring(.209,1.159,-.021,.059,.068),
            ring(.227,1.077,-.042,.054,.062),ring(.225,1.058,-.044,.059,.071),
            ring(.234,1.018,-.041,.057,.065),ring(.236,.995,-.038,.062,.065),
            ring(.241,.963,-.033,.054,.062),ring(.252,.893,-.015,.052,.056),
            ring(.267,.814,.012,.049,.051),ring(.27,.799,.019,.053,.052)],shirt)
    sleeve([ring(.268,.82,.01,.052,.055),ring(.271,.781,.023,.043,.043)],accent if field else shirt)
    post((q*.269,.829,.012),(x,.741,.032),.032,skin,.029,10)
    ball(x,.734,.026,.034,.056,.039,skin,10,7)
    for k in range(4):
     z=.003+k*.016
     post((x,.722,z),(x-.009*q,.678+.003*abs(k-2),z+.006),.011,skin,.0079,7)
    post((x-.027*q,.757,.049),(x-.032*q,.705,.069),.013,skin,.01,n=7)
  if hand==0 and bag:
   with cutout(49):handbag(x,accent if school else '563f37' if suit else 'edd9b4',not (school or suit))
  with cutout(45+hand):
   start=len(P.v)
   taper([(.109,.058,.061,-.003),(.125,.066,.069,-.003),(.153,.062,.072,-.005),
          (.179,.068,.076,-.005),(.261,.063,.073,-.016),(.324,.065,.081,-.017),
          (.441,.068,.074,.004),(.474,.071,.076,.009),(.505,.068,.074,.006),
          (.526,.072,.076,-.005),(.633,.08,.089,-.009),(.729,.079,.097,-.011),(.802,.075,.09,-.009),
          (.898,.07,.081,-.008),(.923,.061,.068,-.009)],pants,16)
   for j in range(start,len(P.v)):
    u,v,h=P.v[j];P.v[j]=(u+q*(.096-max(0,h-.654)*.074),v,h)
   if field:
    post((.164*q,.26,-.006),(.172*q,.495,.002),.006,accent)
    post((.172*q,.495,.002),(.163*q,.841,-.018),.006,accent)
  with cutout(47+hand):shoe(q,field or school)
 start=len(P.v)
 travelHead(variant,1.519,skin,hair,0,0,True,lambda q:features(q,hair,iris))
 # Hair has its own layered side locks. A silk tie, ribbon or hat changes
 # the silhouette as well as the colour seen from behind.
 if style in ('brass','books','market'):
  # A single coloured clip sits along the right temple.
  post((.079,1.539,.103),(.102,1.488,.067),.0031,'cebfa2')
  post((.081,1.537,.098),(.108,1.502,.059),.0028,accent)
 if style=='brass':
  for j in range(14):
   a=j*.449
   v=[]
   for k in range(10):
    t=k/9
    for sign in [-1,1]:
     b=a+sign*.37*(1-.82*t*t)
     v.append(((.052-.024*t)*cos(b)+.021*sin(t*4.4),
      1.554-.296*t+.023*cos(j*4.31)*t*t,-.111-.047*sin(2.466*t)-.062*t+(.043-.023*t)*sin(b)))
   P.geo(v,[(k,k+2,k+3,k+1) for k in range(0,18,2)],toneAt(hair,j))
  ball(0,1.52,-.112,.054,.04,.037,'924438',10,6)
 if style=='office':
  for r in range(7):
   delta=r/6
   post((-.084+.144*delta,1.582,-.063),(-.041+.116*delta,1.504,.095*cos(1.287*delta)),.023,toneAt(hair,r),.002,7)
 # In the same shot as the lead, trim the standing figures' shoulders
 # slightly to match the width of the hand-painted student cardigans.
 for j in range(start):
  x,z,y=P.v[j]
  P.v[j]=(x*(.884 if dress else .959),z,y)
 hs=1.098 if school or dress else 1.053
 for i in range(start,len(P.v)):
  if P.tags[i]!=42:P.tags[i]=41
  u,v,h=P.v[i];P.v[i]=(u*hs,v*hs,1.519+(h-1.519)*hs)

walkStyles={
 # hair style, skin, hair, iris, upper, lower, trim
 'books': (1,'f5c6b2','573b39','935741','d7b797','3d485c','7f3446'),
 'office':(0,'e3ac92','342c2b','62412d','40556b','364052','9a4140'),
 'brass':(4,'f2c0ab','322d3b','574f73','566078','394256','964047'),
 'parcel':(2,'c89470','362620','794c2f','305969','445560','e3b658'),
 'market':(4,'f6c2a7','5a3c2f','975946','d4b772','766859','427268'),
 'milk':(6,'e0ac8c','696461','714f3b','7d9c93','5d5b60','bd684f'),
 'field':(2,'d59d7d','352627','50302a','c5936a','454c60','f3d5ad'),
 'baseball':(2,'e4a889','2f2028','594b32','e5e2d4','354660','36466e'),
 'overalls':(3,'eebba4','55403a','644338','9a5b58','516b76','675448')
}
walkStyles.update({
 'denim':(6,'edba9c','3e342f','885445','ce997e','5b6679','689581'),
 'plum':(1,'f7c4a4','493337','71443f','875050','564c4b','dbbb86'),
 'olive':(5,'e2ad8e','6c6564','75513d','6a7162','3b4344','564833'),
 'crew':(2,'d9a682','362c25','673925','497881','344f61','e5e9e4')
})
for name,style in walkStyles.items():
 cut={'denim':'overalls','plum':'market','olive':'office','crew':'field'}.get(name,name)
 with model('walkby_'+name):onFoot(cut,*style)


# Routes are separate stretches of pavement or garden paths. No simulated
# crossing, teleport to the far kerb or turn in traffic. Each end has a real
# object to pause at, e.g. a departure board, the bakery or a river lookout.
plan['promenades']=[]
def walk(name,scale,pace,start,hours,points,sheltered=False):
 plan['promenades'].append(dict(model='walkby_'+name,scale=scale,speed=pace,start=start,hours=hours,
  path=points,sheltered=sheltered))
def mark(x,z,rest=0,face=0,h=.094):return [x,h,z,rest,face]
walk('market',.978,1.115,.565,[7.5,18.6],[
 mark(-81.74,-29.976,21,3.31),mark(-46.211,-29.915,14,3.308)])
walk('books',.944,1.227,.193,[7,8.8,14.7,18.4],[
 mark(-24.853,-21.972,15,.104),mark(43,-21.989,5,1.19)])
walk('parcel',1.054,1.276,.797,[8,16.7],[
 mark(37.863,-29.986,14,2.87),mark(-31.869,-29.95,23,3.167)])
walk('milk',.952,.831,.628,[7.85,17.72],[
 mark(-82.915,30.063,26,3.06),mark(-65.311,29.936,18,3.12),mark(-51.851,30.214,23,3.357)])
walk('plum',.958,1.063,.73,[10.15,19.84],[
 mark(3.478,38.082,29,.192),mark(-10.2,38.092,18,.039),mark(-25.761,38.136,22,.17),
 mark(-32.114,37.875,9,-1.7)])
walk('office',1.061,1.23,.771,[6.1,22.7],[
 mark(-20.248,3.832,19,3.213,1.128),mark(1.336,3.69,26,2.972,1.128),mark(10.641,3.953,12,3.27,1.128)],True)
walk('brass',.954,1.167,.413,[7.2,9,11.85,13.2,14.92,18.8],[
 mark(57.398,-79.603,11,3.05,.013),mark(57.301,-39.28,6,1.104,.013)])
walk('baseball',1.018,1.322,.282,[6.82,8.32,12.01,13.11,14.82,18.14],[
 mark(54.654,-38.184,7,-1.36,.013),mark(54.612,-78.554,14,3.27,.013)])
walk('denim',.953,.978,.624,[6.49,17.49],[
 mark(-108.315,-51.566,17,-1.483,.008)]+[mark(x,z,0,0,.008) for x,z in plan['alleys'][0][2][1:-1]]+
 [mark(-45.329,-51.416,17,1.16,.008)])
walk('field',1.038,.903,.549,[5.53,17.56],[
 mark(-112.55,-207.545,21,-.912,.018),mark(-68.703,-207.58,29,2.163,.018)])
walk('olive',1.006,.897,.411,[6.9,19.31],[
 mark(116.081,84.918,26,2.72,.0115),mark(94.524,84.975,27,3.38,.0115)])
walk('overalls',.969,1.246,.371,[7.31,20.4],[
 mark(-74.3,38.147,17,-.259),mark(-52.478,38.053,22,.119),mark(-46.917,38.147,9,1.447)])
walk('crew',1.019,1.437,.68,[6.5,8.6,12.1,20.87],[
 mark(91+20.62*sin(i*pi/32),111+20.62*cos(i*pi/32),0,0,.0675 if abs(i-round(i/8)*8)<.91 else .045)
 for i in sorted(set(range(65))|{j+d for j in range(0,65,8) for d in [-.83,.83] if 0<j+d<64})])
