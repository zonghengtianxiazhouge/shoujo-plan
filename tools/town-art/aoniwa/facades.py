"""Street elevations of the three larger homes. Same entrance, floor and
rear gallery as the interior plan. Local coordinates face the street (+Z).
"""
facadeSeed=random.getstate();random.seed(35646)

def stoneBase(x,z,w,h,colour):
 # Staggered, cut end bricks rather than a repeated texture.
 rows=round(h/.076)
 box(x,h*.5,z-.017,w,h,.04,'cbc1b2')
 unit=w/round(w/.241)
 for j in range(rows):
  lo=-w/2
  while lo<w/2-.001:
   hi=min(w/2,lo+(unit*.5 if lo==-w/2 and j%2 else unit))
   box(x+(lo+hi)/2,(j+.5)*h/rows,z+.008,hi-lo-.008,h/rows-.009,.023,pick(colour))
   lo=hi
 box(x,h+.029,z+.022,w+.023,.054,.149,'ded1ba')

def butterfly(x,y,z,w,h,c):
 # Two hinged, louvered timber shutters sitting proud of the wall.
 for s in (-1,1):
  xx=x+s*(w/2+.198)
  frame(xx,y,z,.355,h,.044,.056,c)
  for j in range(13):
   box(xx,y+(j-6)*(h-.123)/13,z,.283,(h-.079)/13,.029,c,tilt=.427)
  for H in [-.314,.314]:box(xx-s*.153,y+H*h,z+.039,.071,.038,.032,iron)

def lampArc(x,y,z,r,col):
 for j in range(24):
  a=(j+.5)*pi/24
  box(x+r*cos(a),y+r*.643*sin(a),z,r*math.hypot(sin(a),.643*cos(a))*pi/24+.005,.052,.092,col,roll=atan2(-.643*cos(a),sin(a)))

def machiya(w,d):
 # The Fujiwaras: an old tiled hipped roof, continuous eave, reed blinds,
 # shoji, a bamboo rain chain and a low kitchen garden at the gate.
 c='6b402a';r='405158';S=w*.5
 hip(w,d,5.6,'455666')
 box(0,5.461,-d*.5,w+.366,.163,d+.399,c)
 box(0,5.291,.052,w,.081,.069,c)
 for j in range(32):
  X=(j-15.5)*w/32
  box(X,5.386,.245,.094,.106,.677,'b87f55')
  box(X,2.711,.665,.068,.115,1.39,c,tilt=.177)
 box(0,2.815,.594,w+.693,.137,1.52,coat(r,slate),tilt=.177)
 for j in range(39):
  X=(j-19)*(w+.519)/38
  post((X,2.768,1.341),(X,3.033,-.134),.062,'4d5f62',n=9)
  post((X,2.769,1.334),(X,2.769,1.37),.049,'66777a',n=9)
 box(0,2.665,1.327,w+.683,.123,.11,'593f34')
 box(0,2.599,1.383,w+.831,.077,.134,'667870')
 for s in [-1,1]:
  W=S-.569;X=s*(.555+W/2)
  for j in range(35):
   box(X+(j-17)*W/35,.473,.136,W/35-.008,.862,.054,coat(pick(['795039','875943','8b5234']),grainY))
  box(X,.918,.147,W,.073,.173,c)
  for k in range(3):
   u=X+(k-1)*.898
   box(u,1.764,.132,.869,1.276,.043,coat('dbcdb2',fabric))
   frame(u,1.764,.177,.883,1.282,.048,.064,c)
   for j in range(5):box(u,1.323+j*.211,.175,.824,.018,.019,'a06e4a')
   for a in [-1,0,1]:box(u+a*.214,1.761,.171,.017,1.19,.026,'946947')
  for j in range(19):box(X+(j-9)*.158,1.623,.285,.032,1.541,.079,'70432c')
  for H in [1.067,1.937]:box(X,H,.263,3.014,.068,.038,c)
  for R in [S-.074,.618]:
   box(s*R,1.393,.144,.104,2.713,.14,c)
  box(s*(S-.099),4.093,.016,.173,2.617,.131,c)
  panes(X,4.079,.106,2.834,1.802,'70462e',True)
  # Bamboo sudare drawn to a different height at each window.
  for k in [-1,0,1]:
   u=X+k*.971
   h=(.439 if s<0 else .763)+.179*cos(k*2.169+s)
   for j in range(round(h/.025)):
    box(u,5.058-j*.025,.298,.929,.021,.016,'c7995c' if j%3 else 'a2814f')
   for q in [-1,1]:box(u+q*.317,5.061-h*.5,.31,.009,h,.011,'705035')
   post((u-.473,5.069-h,.306),(u+.473,5.069-h,.306),.043,'b4824f')
  for H in [.374,2.832,5.38]:
   box(s*(S+.028),H,-d*.5,.088,.109,d,c)
  for k in [0,1]:
   windowSide(s*S,4.264,-d*(k+.631)*.491,1.86,1.251,c)
  for t in [-1,1]:
   box(s*(S+.012),2.789,-d/2+t*(d/2-.061),.077,5.479,.126,c)
 box(0,3.11,.451,w-.314,.174,1.073,'95654b')
 for H in [3.276,4.057]:box(0,H,.992,w-.287,.074,.095,c)
 for j in range(59):box((j-29)*(w-.37)/58,3.666,.992,.046,.779,.063,'80543a')
 for s in [-1,1]:
  x=(S-.186)*s
  box(x,3.876,.946,.118,1.741,.118,c)
  box(x,3.979,.491,.063,.072,.982,c)
  box(x,3.586,.475,.051,.701,.94,wood)
  box(x+(.027 if s==1 else -.027),3.576,.449,.011,.64,.867,c)
 attach('terraceHerbs',1.637,4.034,1.062)
 attach('terraceHerbs',3.094,4.034,1.062)
 # Brass cups carry the water down into a small stone bowl.
 u=-S+.372
 for j in range(17):
  H=2.48-j*.131
  cyl(u,H,1.363,.018,.084,coat('86603d',copper),.063,10)
  cyl(u,H-.07,1.363,.007,.101,coat('977045',copper),n=6)
 cyl(u,.017,1.363,.223,.283,'79796e',.285,17)
 cyl(u,.299,1.363,.215,.012,'486065',n=19)
 solid(u,1.363,.548,.551,0,2.5)
 attach('pot1',u+.546,0,1.144)
 for j in range(7):
  x=-.004+(j-3)*.152
  box(x,2.26,.947,.146,.294,.011,coat('365069',fabric))
  box(x,2.133,.954,.146,.009,.006,'e8debb')
 post((-.626,2.422,.942),(.626,2.422,.942),.019,c)
 attach('wallAc',S+.312,.012,-2.569,pi/2)
 attach('tvMast',S-.938,5.966,-d*.711)

def stucco(w,d):
 # The Mizunos: small late-Showa stucco house. The arched entryway,
 # pink tiled piers and cobalt rail carry colours from the dressing room.
 S=w*.5;brick=['a96456','be816e','a26359','b27362'];trim='f8eddc';ink='3f565c'
 flatRoof(w,d,5.62,'efe1d2')
 for s in (-1,1):
  W=S-.555;X=s*(.555+W/2)
  stoneBase(X,.139,W,.72,brick)
  panes(X,1.666,.153,1.696,1.456,trim,True)
  butterfly(X,1.663,.172,1.741,1.461,'547476')
  box(X,.909,.26,2.129,.129,.335,trim)
  box(X,2.453,.256,1.919,.105,.373,trim)
  box(X,1.116,.386,1.841,.263,.229,'c58168')
  box(X,1.23,.391,1.916,.047,.271,'8c5447')
  solid(X,.341,2.127,.412,.833,.617)
  for k in range(9):
   u=X+(k-4)*.199
   for j in range(3):
    p=Vector((u+U(-.061,.061),1.267+U(0,.212),U(.373,.498)))
    post((u,1.216,.405),p,.006,'56834d',n=4)
    whorl(p,j*.942,.113,shrubTones[j])
    ball(*p,.061,.052,.057,pick(['f9ebda','ee9bac','db8284','ea6b57']),7,4)
  # Deep side returns and three bands in the render.
  for Z in [-.369,-d+.259]:
   box(s*S,2.827,Z,.154,5.679,.436,trim)
  for y,h in [(.343,.521),(2.953,.183),(5.473,.162)]:
   box(S*s,y,-d*.5,.143,h,d,trim)
  for k in range(2):windowSide(s*(S+.027),4.189,-d*(k+.629)*.484,2.072,1.399,trim)
  # French casements and coloured folding canvas.
  panes(X,4.203,.117,2.18,1.853,trim,True)
  for j in range(10):
   u=X+(j-4.5)*.251
   c='a15958' if j%2 else 'f7ebcf'
   box(u,5.041,.567,.251,.041,1.046,coat(c,fabric),tilt=.361)
   box(u,4.787,1.057,.252,.156,.025,coat(c,fabric))
   post((u,4.721,1.039),(u,4.721,1.067),.126,coat(c,fabric),n=18)
  for k in [-1,1]:
   x=X+k*1.217
   post((x,4.176,.147),(x,4.864,1.031),.016,ink)
   box(x,3.623,.66,.039,.948,1.205,ink)
  x=s*(S-.197)
  box(x,1.447,.125,.235,2.884,.199,trim)
  post((x,2.557,.256),(x,5.551,.256),.042,'f2dcca',n=10)
 box(0,2.931,.579,w+.302,.308,1.411,trim)
 box(0,2.909,1.283,w+.329,.072,.045,'b57064')
 box(0,5.559,.164,w+.281,.147,.317,trim)
 box(0,5.721,.134,w+.289,.061,.27,'b57064')
 # Curved transom and reeded porch columns.
 for s in (-1,1):
  x=s*.834
  corner(x,.294,1.026,.216,.595,.224,trim,.024,True)
  cyl(x,.45,1.026,.081,1.819,trim,.064,14)
  for h in [.591,.641,2.138,2.189]:cyl(x,h,1.026,.115,.039,trim)
  solid(x,1.026,.17,.17,.51,1.838)
 lampArc(0,2.207,1.027,.819,trim)
 lampArc(0,2.205,1.027,.744,'ab6256')
 for j in range(7):
  a=(j+.5)*pi/7
  post((0,2.201,1.026),(.715*cos(a),2.201+.454*sin(a),1.026),.011,ink)
 box(0,2.214,1.029,1.65,.047,.05,ink)
 # Metal handrail with alternating rosettes.
 for H in [3.211,3.567,4.03]:box(0,H,1.214,w-.05,.044,.047,ink)
 for j in range(41):
  X=(j-20)*(w-.092)/40
  box(X,3.573,1.212,.022,.936,.024,ink)
  if j%2:
   for s in [-1,1]:
    for r in [-1,1]:box(X+s*.067,3.801+r*.068,1.231,.191,.014,.019,ink,roll=-s*r*.776)
   ball(X,3.794,1.244,.03,.03,.023,gold,7,4)
 box(0,6.067,.007,w+.372,.067,.328,'a36a64')
 attach('terraceHerbs',-.147,3.127,.633)
 attach('pot2',3.185,.018,.861)
 attach('wallAc',-S-.309,0,-2.779,-pi/2)

def cedarLibrary(w,d):
 # The Kobayashis: a darker weatherboard return with a faced reading bay,
 # hipped metal roof, clerestory, string course and a pergola on the left.
 S=w/2;ced='465958';cream='efdec0';inky='2f484e'
 colours=['86554a','815342','945d48','734d3e','9d6a54']
 hip(w,d,5.599,'3c545b')
 # The little gable over the left room is set into, not balanced atop, the hip.
 x=-1.976
 for s in [-1,1]:
  box(x+s*.832,6.037,-.991,1.756,.106,3.191,coat('375157',slate),roll=-s*.418)
  box(x+s*.839,5.977,.636,1.861,.192,.131,inky,roll=-s*.418)
  box(x+s*.839,5.977,.719,1.83,.043,.034,cream,roll=-s*.418)
  box(x+s*1.549,5.553,-.591,.117,.261,2.071,cream)
 for j in range(15):
  t=(j-7)/7
  h=.813-.652*abs(t)
  box(x+t*1.52,5.507+h/2,.24,.213,h,.061,coat('d8cdb4',grainY))
 panes(x,5.911,.371,1.059,.401,inky,True)
 for j in range(4):box(x+(j-1.5)*.212,5.912,.411,.019,.333,.026,cream)
 box(0,5.431,.183,w+.61,.098,.69,inky)
 for s in [-1,1]:
  X=s*(S+.555)/2;W=S-.555
  stoneBase(X,.126,W,.698,colours)
  for j in range(20):
   box(X,.797+j*.104,.141,W,.097,.072,coat(pick(['3c5457','405758','40585c','3d5051']),timber),tilt=.087)
  for j in range(22):box(X,3.091+j*.111,.025,W,.107,.056,coat(pick(['c7c8ae','d7d7c2','d5ceba']),timber),tilt=.094)
  for j in range(19):
   box(s*(S+.048),.782+j*.111,-d*.5,.066,.104,d,coat(ced,timber))
  for k in range(2):
   X1=-d*(k+.564)*.485
   windowSide(s*(S+.057),4.19,X1,1.866,1.339,inky)
   if s<0:
    # Shaded, backed side windows on the elevation visible from the crossing.
    windowSide(s*(S+.09),1.749,X1,2.13,1.244,cream)
    for j in [-1,0,1]:box(s*(S+.167),1.734,X1+.533*j,.061,1.199,.038,inky)
    box(s*(S+.114),2.46,X1,.417,.065,2.487,inky)
  for j in [0,1]:
   z=-.152 if not j else -d+.152
   box(s*S,2.778,z,.189,5.56,.198,cream)
   post((s*(S+.121),.036,z),(s*(S+.121),5.523,z),.046,iron)
   for y in [.622,2.362,4.072]:cyl(s*(S+.121),y,z,.055,.061,'8d958b')
  for y,t in [(.671,.083),(2.863,.123),(5.433,.162)]:
   box(s*(S+.052),y,-d/2,.174,t,d+.17,inky)
  panes(X,4.253,.184,1.927,1.399,cream,True)
  butterfly(X,4.259,.203,1.95,1.42,inky)
  for j in [-1,1]:box(X+j*.462,4.247,.248,.031,1.367,.038,cream)
  box(X,4.171,.24,1.914,.041,.063,cream)
  box(X,3.478,.317,2.376,.111,.504,inky)
  for q in [-1,1]:box(X+q*.882,3.342,.237,.098,.286,.212,inky)
  if s==1:
   # A pair of sash windows behind the vines.
   panes(X,1.669,.245,2.234,1.283,cream,True)
   for j in range(5):box(X+(j-2)*.362,1.656,.304,.023,1.188,.047,cream)
   box(X,2.472,.381,2.687,.104,.726,inky)
   box(X,.987,.321,2.751,.072,.405,inky)
   solid(X,.322,2.751,.401,.951,1.357)
   attach('terraceHerbs',X-.532,1.021,.503)
   attach('terraceHerbs',X+.831,1.021,.503)
 # A deep sill, the volumes and linen curtains are behind the glass.
 X=-2.422
 box(X,1.585,.191,2.732,1.481,.022,'675241')
 box(X,1.726,.225,2.628,1.144,.075,'c5ab84')
 corner(X,.851,.471,2.991,.141,.792,cream)
 box(X,.681,.43,2.741,.302,.658,inky)
 for h in [.971,1.327,1.719]:
  box(X,h,.426,2.551,.036,.426,walnut)
  if h<1.5:
   for k in (-1,0,1):
    tomes(X-.352+k*.817,h+.018,.481,19,int(h*13)+k)
  else:
   for q in (-1,1):
    tomes(X-.297+q*.764,h+.018,.48,15,31+q)
   attach('smallLamp',X-.076,h+.018,.491)
   glow(X-.071,h+.249,.627,2.04,.824,3)
 box(X,2.413,.45,3.127,.093,.884,inky,tilt=.083)
 panes(X,1.631,.754,2.722,1.407,cream)
 for q in (-1,1):
  attach(pane(.494,1.286),X+1.312*q,1.617,.464,pi*.5*q)
  box(X+1.324*q,1.61,.471,.048,.051,.556,cream)
  box(X+1.347*q,1.633,.232,.087,1.503,.093,cream)
  box(X+q*.443,1.627,.787,.067,1.351,.069,'6e5037')
  box(X+q*1.11,.487,.435,.114,.819,.126,'745443')
 solid(X,.408,2.983,.83,.155,2.328)
 for k in range(7):box(X+(k-3)*.342,2.165,.775,.021,.209,.044,cream)
 box(0,2.806,.445,w+.427,.16,1.108,inky,tilt=.072)
 box(0,2.674,.994,w+.583,.078,.085,'ad8960')
 for x in [-S+.308,-.893,.893,S-.256]:
  box(x,1.369,.213,.126,2.682,.179,inky)
  post((x,2.272,.267),(x,2.72,.941),.06,inky,n=6)
 # Street corner pergola. The vines descend along the end posts.
 for j in range(13):
  z=-.576-.583*j
  box(-S-.228,2.834,z,.921,.06,.076,'957454')
 box(-S-.594,2.781,-4.038,.078,.081,7.242,'77583b')
 for j in range(4):
  Z=-.627-j*2.291
  post((-S-.083,2.293,Z),(-S-.592,2.79,Z),.045,'76573a',n=6)
  for k in range(15):
   t=k/14
   whorl(Vector((-S-.17-U(.0,.542),2.861+U(-.272,.115),Z+t*.73)),k,.221,shrubTones[j])
 attach('wallAc',S+.291,0,-1.414,pi/2)
 attach('tvMast',1.23,7.065,-d*.488)

for i,(name,(w,d,finish,tone)) in enumerate(households.items()):
 if not i:continue
 with model('elevation'+str(i)):
  (machiya,stucco,cedarLibrary)[i-1](w,d)
 with model('gate'+str(i)):
  for s in [-1,1]:
   x=s*1.133
   if i==1:
    cyl(x,0,0,.172,.318,'959693',n=9)
    box(x,.866,0,.224,1.283,.256,coat('815239',grainY))
    box(x,1.519,0,.355,.053,.393,'573723')
    for u in [-1,1]:box(x+u*.094,1.581,0,.228,.086,.427,'485454',roll=-u*.483)
   elif i==2:
    corner(x,.578,0,.331,1.156,.336,'efe2cb',.037)
    for H in [.26,1.12]:box(x,H,0,.369,.079,.377,'b76759')
    cyl(x,1.169,0,.083,.109,iron)
    ball(x,1.373,0,.117,.133,.117,'fff2c4',12,8)
   else:
    box(x,.683,0,.356,1.361,.339,'745646')
    stoneBase(x,.169,.36,1.316,['805646','905d49','7e5145'])
    corner(x,1.39,0,.457,.083,.457,'304a4e')
   if s>0:
    corner(x,.971,.212,.341,.213,.196,coat(['86342c','397578','933c35'][i-1],enamel))
    box(x,1.002,.316,.238,.029,.018,'332d27')
    box(x,.941,.315,.124,.022,.009,'e9d8bc')
   else:
    box(x,1.016,.194,.133,.241,.101,'3b4443')
    post((x,.962,.231),(x,.962,.264),.027,'bda46c',n=10)
    for k in range(5):box(x,1.024+k*.019,.246,.067,.008,.009,'86887b')
   if i==2:glow(x,1.321,.13,1.868,.913,3)
   solid(x,0,.357,.382,0,1.532)
random.setstate(facadeSeed)
