"""The Aoniwa shopping street. Every frontage contains a playable shop.
Smaller fittings are linked meshes; lighting records are placed by their shades.
"""
ms=random.getstate();random.seed(1737)
paint(timber,'693e2b','b2794e','784326','d8a76a','69412f','c18354','694235','865533','b58760','a56d48')
paint(enamel,'334a53','263a4b','acf1dc','6a5134','794e3d','3b6c67','91353d','286461','283f50','304963','2e6657','187d80')
paint(bulb,'ffe5af','ffe8bb','fff4cc','ffda91','ffc569','fff3d7')
paint(porcelain,'ece3c6','56918a','c4c5ba','e9ebe3')
paint(metal,'7b8285','4c6064','363736','6c797b','9da79d','7a897f','848d8d')
cocoa='633d31';midnight='253d49';chalk='f6eacc';brass=coat('cba25f',copper)
def frontPanel(x,y,z,w,h,col,frameC):
 corner(x,y,z,w,h,.142,col,.026)
 frame(x,y,z+.081,w-.065,h-.053,.031,.037,frameC)
def portico(w,tone):
 for s in [-1,1]:
  X=s*(w/2-.123)
  solid(X,.199,.288,.433,0,2.711)
  for H,r,h in [(.242,.29,.484),(.527,.283,.148),(2.581,.293,.168),(2.724,.332,.17)]:
   corner(X,H,.199,r,h,.433,tone)
  for j in range(4):box(X+(j-1.5)*.04,1.542,.321,.027,2.049,.033,tone)
  post((X,2.471,.14),(X,2.841,.876),.036,iron)
  box(X,2.823,.568,.139,.096,1.081,tone)
def valance(x,y,z,w,c):
 # Alternating cloth panels on a real pitched frame, with scalloped ends.
 count=round(w/.312)
 for i in range(count):
  col=c if i%4<2 else 'f7e9cb'
  A=x-w*.5+(i+.5)*w/count;f=w/count
  box(A,y,z+.693,f+.002,.049,1.516,coat(col,fabric),tilt=.238)
  box(A,y-.24,z+1.421,f+.001,.158,.038,coat(col,fabric))
  v=[(A-f/2,y-.311,z+1.443),(A+f/2,y-.311,z+1.443)]
  for j in range(9):v.append((A+f*.501*cos(pi*j/8),y-.311-.084*sin(pi*j/8),z+1.443))
  P.geo(v,[(0,1,k) if k==3 else (0,k-1,k) for k in range(3,10)],coat(col,fabric))
  box(A+f*.497,y+.022,z+.695,.014,.013,1.534,ivory,tilt=.238)
 for s in [-1,1]:
  X=x+s*(w*.5-.13)
  post((X,y-.724,z+.146),(X,y-.238,z+1.394),.014,iron)
  post((X,y-.615,z+.128),(X,y+.238,z+.128),.021,iron)
 post((x-w*.5,y-.164,z+1.391),(x+w*.5,y-.164,z+1.391),.024,walnut)
def marquee(title,w,tone,ink=chalk):
 sw=min(7.771,w*.913)
 corner(0,3.438,.411,sw+.16,.795,.142,'513931')
 corner(0,3.442,.497,sw,.704,.106,tone)
 frame(0,3.44,.558,sw-.055,.62,.019,.021,brass)
 word(title,0,3.444,.599,min(sw*.767,len(title)*.684),.412,ink)
 for s in [-1,1]:
  X=s*sw*.415
  for i in range(3):box(X,3.413+i*.044,.571,.361-.082*i,.017,.021,brass)
  for j in range(2):
   x=s*(1.001+j*sw*.236)
   post((x,3.946,.323),(x,4.042,.837),.021,iron)
   cyl(x,3.891,.827,.118,.152,tone,.043,n=16)
   cyl(x,3.884,.827,.093,.012,'ffda91')
   glow(x,3.805,.81,.937,.514)
def blade(title,x,y,z,c,ink=ivory):
 # A hanging projecting sign legible from either end of the street.
 box(x,y+.691,z+.641,.059,.087,1.436,iron)
 for j in [-1,1]:box(x,y+.536,z+.74+j*.251,.033,.313,.039,iron)
 box(x,y,z+.739,.182,.853,.844,c)
 for s in [-1,1]:
  box(x+s*.098,y,z+.739,.017,.777,.771,brass)
  box(x+s*.112,y,z+.739,.023,.736,.733,c)
  if len(title)==1:word(title,x+s*.144,y,z+.739,.481,.49,ink,s*pi/2)
  else:
   for k,ch in enumerate(title):word(ch,x+s*.144,y+(.5-(k+.5)/len(title))*.64,z+.739,.321,.551/len(title),ink,s*pi/2)
def oakCase(x,z,w,h,d,c=wood,sill=0):
 corner(x,sill+h/2,z,w,h,d,c,.027,True)
 corner(x,sill+h,z,w+.071,.059,d+.078,'c39161',.014)
 N=max(1,round(w/.782))
 for j in range(N):
  X=x-w/2+w/N*(j+.5)
  frame(X,sill+h*.53,z+d*.5,w/N-.028,h*.781,.021,.024,walnut)
  box(X+.174,sill+h*.611,z+d*.5+.02,.085,.018,.023,brass)
def tiling(x,y,z,w,h,pal,ww=.318,hh=.143):
 n=math.ceil(w/ww);m=math.floor(h/hh)
 for j in range(m):
  f=w/n
  for i in range(n+j%2):
   W=f*.5 if j%2 and i in [0,n] else f
   xx=x-w*.5+max(0,i-.5*(j%2))*f+W/2
   # Relief tiles sit just proud of the grout bed.
   box(xx,y+(j+.5)*h/m,z,W-.011,h/m-.009,.026,pick(pal))
def beadLamp(x,h,z,tone=jade):
 post((x,h+.396,z),(x,3.29,z),.011,iron)
 cyl(x,h+.238,z,.063,.173,brass,.032)
 cyl(x,h+.132,z,.271,.196,tone,.044,18)
 cyl(x,h+.11,z,.275,.031,brass,n=18)
 ball(x,h+.085,z,.137,.109,.135,'ffda91',12,6)
 glow(x,h-.066,z,3.221,1.104,radius=.13)
def poster(x,y,z,w,h,code=0):
 # Inlaid railway/harbour prints: two rays, a headland, hulls and white chop.
 frame(x,y,z,w,h,.036,.058,'573e31')
 box(x,y,z,w-.052,h-.05,.028,'efdeb8')
 w*=.812;h*=.814
 bg,sky,watercolor,mountains,disc=[
 ('2f555e','91b3bd','44828c','2f5f68','fbebb5'),('584955','e8a37d','b56252','673c3f','fbe7a4'),('3a454f','7d999b','425975','293e4d','e7e4c7'),
 ('536151','eac785','7c9269','3a6e5b','e8735c')][code%4]
 box(x,y,z+.018,w,h,.014,sky)
 post((x+w*.215,y+h*.265,z+.024),(x+w*.215,y+h*.265,z+.031),min(w,h)*.157,disc,n=26)
 box(x,y-h*.317,z+.031,w,.363*h,.009,watercolor)
 for j in range(4):
  X=x-w*.496+j*.197*w
  P.geo([(X,y-h*.147,z+.038+j*.001),(X+.337*w,y-h*.147,z+.038+j*.001),(X+w*(.086+.021*j),y+h*(.026+.111*sin(j+code)),z+.038+j*.001)],[(0,1,2)],mountains)
 for j in range(7):box(x+.265*w*cos(j*2.693),y-h*(.177+.047*j),z+.044,.093*w,.009*h,.004,disc)
 for j in [-1,1]:post((x-.177*w,y-h*.331,z+.054),(x-.177*w,y+h*.163,z+.054),.005,ivory,n=4)
 P.geo([(x-.177*w,y+h*.153,z+.062),(x-.177*w,y-h*.213,z+.062),(x-.394*w,y-h*.213,z+.062)],[(0,1,2)],ivory)
 P.geo([(x-.152*w,y+h*.102,z+.062),(x-.152*w,y-h*.214,z+.062),(x+.074*w,y-h*.214,z+.062)],[(0,1,2)],ivory)
 box(x-.152*w,y-h*.258,z+.063,.443*w,.042*h,.009,bg)
def storeShell(name):
 title,p,tone,trimC,w,d=storefronts[name]
 shell(w,d,p,tone,trimC,name)
 return title,tone,w,d
with model('till'):
 corner(0,.061,0,.423,.127,.336,'494c4b')
 for j in range(5):
  for k in range(4):box(-.116+.056*j,.132,.132-.039*k,.042,.018,.029,'e2ddd1' if k!=3 else red)
 box(0,.199,-.079,.063,.17,.059,iron)
 corner(0,.313,-.055,.342,.194,.06,'333839')
 box(0,.327,-.018,.291,.113,.017,'83b59a')
 word('¥ 1,280',0,.331,-.003,.183,.047,midnight)
with model('signOpen'):
 frontPanel(0,0,0,.563,.242,'2e4944',ivory)
 word('OPEN',0,0,.115,.406,.108,'ffdda2')
 for s in [-1,1]:post((s*.211,.104,0),(0,.324,-.013),.008,brass,n=5)
with model('chalkboard'):
 for s in [-1,1]:
  for q in [-1,1]:box(s*.353,.6,q*.16,.044,1.241,.043,wood,tilt=-q*.226)
  post((s*.368,.696,-.158),(s*.368,.696,.151),.014,brass)
 corner(0,.642,.154,.686,.967,.053,'264243')
 frame(0,.642,.191,.704,.978,.038,.063,'a46944')
 word('本日のおすすめ',0,.986,.204,.566,.091,ivory)
 for j,title in enumerate(['COFFEE    420','紅 茶       450','プリン      360']):
  word(title,0,.781-j*.14,.204,.492,.059,ivory)
 for s in [-1,1]:box(0,.637+s*.227,.204,.589,.008,.01,brass)
 post((-.081,.257,.189),(-.081,.257,.208),.082,'d8b783',n=13)
 box(.106,.258,.204,.149,.021,.011,ivory)
 solid(0,0,.751,.584,0,1.226)
with model('boardFlags'):
 for x in [-1.817,1.817]:cyl(x,0,0,.021,.211,iron)
 for j in range(16):
  def point(k):return ((k-8)*.227,-.229*sin(pi*k/16),0)
  post(point(j),point(j+1),.008,iron,n=4)
  m,h,z=point(j)
  if j%2==0:
   box(m,h-.043,0,.035,.097,.033,iron)
   ball(m,h-.131,0,.053,.068,.053,'ffe5af',9,5)
with model('banner'):
 cyl(0,0,0,.239,.127,'bcb49e',.196,n=14)
 cyl(0,0,0,.023,2.919,ivory)
 box(.323,2.856,0,.702,.041,.039,iron)
 for i in range(6):
  box(.234,2.741-.264*i,0,.434,.281,.031,'ac4337')
  box(.025,2.741-.264*i,0,.076,.042,.036,white)
 for j,ch in enumerate('本日特売'):word(ch,.244,2.648-.337*j,.032,.257,.227,ivory)
 solid(0,0,.34,.34,0,2.77)
with model('streetPlanter'):
 for s in [-1,1]:box(.641*s,.261,0,.061,.472,.486,walnut)
 for j in range(5):
  for s in [-1,1]:box(0,.074+.082*j,.225*s,1.34,.072,.033,wood)
 for x in [-.55,.55]:box(x,.261,.238,.071,.48,.039,iron)
 flat(0,.44,0,1.233,.434,'574d3e')
 for i in range(47):
  a=i*2.394
  whorl(Vector((U(-.61,.61),U(.451,.552),.14*sin(a))),a,.196,shrubTones[i%4])
 for k in range(6):attach('hydrangea'+str(1+k%2),-.503+.2*k,.583+.066*sin(k),U(-.061,.118),k)
 solid(0,0,1.347,.53,0,.695)
read('atelierRow')
read('marketStalls')
read('kinema')
random.setstate(ms)
