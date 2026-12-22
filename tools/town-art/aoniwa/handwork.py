"""Wear, cloth and the things left by the front door. Local support heights
and the depth of the upholstered chair match the sitting survey."""
def padded(x,y,z,width,height,depth,tone,piping,back=False):
 # Rounded edge rolls are stitched around the outside, not through the sitter.
 # A regular grid across the broad back avoids a star-shaped pinch at
 # its centre, where three fabric buttons indent the padded front.
 if back:
  def pt(u,v,s):
   X=u*width*(1.-.057*v**6)
   Y=v*height*(1.-.052*u**6)
   loft=max(0.,(1-u**8)*(1-v**8))**.326
   tuck=sum(.0175*math.exp(-54*(u-k*.608)**2-57*(v-.18)**2) for k in (-1,0,1))
   Z=depth*loft*s-.037*v-(tuck if s>0 else .0)
   return x+X,y+Y,z+Z
  for side in [-1,1]:
   v=[];f=[]
   for j in range(29):
    for i in range(33):
     v.append(pt(i/16-1,j/14-1,side))
     if j and i:
      k=j*33+i;f.append((k-34,k-33,k,k-1))
   P.geo(v,f,coat(tone,fabric),.828)
   for k in range(32):
    for kind in [0,1]:
     def sidePoint(k):
      u=k/16-1
      return pt(u,side*.943,1) if kind==0 else pt(side*.943,u,1)
     post(sidePoint(k),sidePoint(k+1),.0033,coat(piping,fabric),n=6)
  for i in [-1,0,1]:
   ball(*pt(i*.608,.18,1),.015,.015,.009,coat(piping,fabric),12,7)
  return
 def mul(t,r):return math.copysign(abs(t)**r,t)
 def at(t,b):
  u=mul(cos(t),.31)*mul(cos(b),.37)
  v=mul(sin(t),.31)*mul(cos(b),.37)
  d=mul(sin(b),.54)
  u*=1+.016*sin(11*v)*max(0.,d)
  w=.0015*sin(u*32+v*22)*max(0.,d)

  return x+u*width,y+d*height+w,z+v*depth
 points=[];quads=[];N=56;M=18
 for j in range(M+1):
  for i in range(N):
   points.append(at(i*2*pi/N,pi*j/M-pi*.5))
   if j:
    k=N*j+i;o=N*j+(i+1)%N
    quads.append((k-N,k,o,o-N))
 P.geo(points,quads,coat(tone,fabric),.788)
 for i in range(N):
  post(at(i*2*pi/N,.997),at((i+1)*2*pi/N,.997),.0036,coat(piping,fabric),n=5)
def armThrow():
 # A folded ochre throw. It lies over the timber arm rather than clipping
 # the side of the seat; the falling edge gathers into short cotton tassels.
 def point(u,t):
  z=-.098+u*.135
  if t<.203:
   x=-.246+.01*cos(6.71*t);y=.45+t*.361
  elif t<.415:
   x=-.238-(t-.203)*.554;y=.525+.007*sin((t-.203)*pi/.212)
  else:
   x=-.355-.021*(t-.415);y=.525-(t-.415)*.587
  a=.008*sin(u*13.11-2.17*t)+.002*sin(u*26.34)
  return x+a*min(1,.262+2*t),y+a*(1.-.32*t)+.008*sin(5.57*u)*t,z+.015*sin(3*t)
 for j in range(31):
  points=[]
  for i in range(19):
   for k in [0,1]:points.append(point(i/9-1,(j+k)/31))
  hue='f4d6a1' if j in (3,12,22,25,26,29) else 'a64a35' if j in (11,15,24) else 'cb8b41'
  P.geo(points,[(i,i+1,i+3,i+2) for i in range(0,36,2)],coat(hue,fabric),.92)
  for q in (-1,1):
   post(point(q,j/31),point(q,(j+1)/31),.0034,'a76035',n=5)
 for i in range(21):
  p=point(i*.1-1,1)
  post(p,(p[0]-.005,p[1]-.036+.007*sin(i*5),p[2]+.006*cos(i*3)),.0029,'eac382',n=4)
with model('softChair'):
 for s in (-1,1):
  for q in (-1,1):
   cyl(s*.236,.008,-.067+q*.169,.029,.239,walnut,.041,10)
   cyl(s*.236,.003,-.067+q*.169,.031,.017,iron,n=10)
   post((s*.285,.231,-.086+q*.193),(s*.292,.486,-.071+q*.221),.021,coat('886048',grainY),.026,11)
  corner(s*.29,.482,-.071,.093,.047,.54,coat('ac7953',timber),.024)
  for q in [-1,1]:
   post((s*.306,.464,-.071+q*.221),(s*.328,.464,-.071+q*.221),.009,'c49d62',n=8)
 corner(0,.244,-.086,.609,.114,.495,coat('765039',timber),.02)
 corner(0,.294,-.083,.589,.077,.481,coat('665849',fabric),.023)
 padded(0,.374,-.062,.294,.058,.235,'849685','bac3a4')
 padded(0,.629,-.311,.313,.288,.094,'7c907f','b4b99b',True)
 solid(0,0,.675,.671,0,.92)
with model('goldThrow'):armThrow()

with model('dayBag'):
 # Rounded school bag, twin fasteners, book pocket, loops, key ring and charm.
 outer=coat('364e66',fabric);gusset=coat('293a50',fabric)
 trim=coat('704530',fabric);zipper='c89c64'
 corner(0,.177,0,.356,.349,.172,outer,.034)
 for s in (-1,1):
  corner(s*.157,.172,.005,.055,.291,.165,gusset,.031)
  corner(s*.161,.142,.003,.058,.147,.169,outer,.021)
  box(s*.183,.198,0,.011,.017,.159,trim)
  for k in range(18):
   def strap(t):
    f=t/18
    return (s*(.103+.021*sin(f*pi)),.071+.257*f,-.076-.083*sin(f*pi))
   post(strap(k),strap(k+1),.016,'263644',n=6)
  for j in range(2):box(s*.118,.082+.134*j,.119,.038,.024,.022,trim)
 corner(0,.129,.102,.305,.185,.049,coat('425970',fabric),.031)
 box(0,.114,.128,.27,.009,.005,'1c3144')
 corner(0,.258,.104,.332,.182,.063,outer,.028)
 box(0,.184,.136,.302,.008,.006,trim)
 box(0,.282,.137,.101,.043,.004,trim)
 box(0,.282,.14,.091,.034,.002,'c19462')
 word('青 庭',0,.283,.143,.073,.018,'593f30')
 for s in (-1,1):
  x=s*.103
  corner(x,.178,.145,.027,.149,.009,trim,.007)
  frame(x,.151,.151,.044,.043,.005,.009,zipper)
  post((x,.174,.154),(x,.189,.154),.005,zipper,n=5)
  for j in range(5):box(x,.103+j*.011,.153,.003,.004,.002,'40352c')
  post((s*.061,.338,0),(s*.048,.404,.006),.011,trim,n=9)
 post((-.051,.402,.006),(.051,.402,.006),.013,trim,n=11)
 for j in range(9):
  x=.157+.009*sin(j*1.7)
  ball(x,.281-j*.008,.138,.0047,.0047,.0047,zipper,7,4)
 ball(.164,.189,.137,.026,.023,.014,'ecdcba',15,7)
 for s in [-1,1]:
  ball(.166+s*.016,.211,.137,.011,.012,.008,'d8b176',9,5)
  ball(.164+s*.01,.191,.151,.0027,.003,.0024,iron,7,4)
 ball(.164,.183,.151,.004,.0025,.0024,'a06952',7,5)
with model('cottonBag'):
 # Folded canvas shopper: top at .41, handles at .66. The canvas is hollow.
 def at(i,k):
  a=i*pi/18;u=k/12;f=.945+.06*sin(u*pi)
  x=.183*math.copysign(abs(cos(a))**.61,cos(a))*f
  y=.051+.368*u+.018*u*u*cos(2*a)-.036*sin(a*3)**2*u**7
  z=.068*sin(a)*f+.008*cos(4*pi*u+5*a)+.003*cos(16*a)
  return x,y,z
 rows=[];faces=[]
 for k in range(13):
  for i in range(36):
   rows.append(at(i,k))
   if k:
    a=k*36+i;b=k*36+(i+1)%36
    faces.append((a-36,b-36,b,a))
 faces.append(tuple(range(36)))
 P.geo(rows,faces,coat('e0d2af',fabric),.814)
 for j in range(36):
  post(at(j,12),at(j+1,12),.005,'7a6653',n=5)
  post(at(j,1),at(j+1,1),.003,'a88265',n=5)
 for q in [-1,1]:
  for j in range(20):
   def curve(k):
    a=k*pi/20
    return (.092*cos(a),.398+.254*sin(a),q*(.06-.055*sin(a)))
   post(curve(j),curve(j+1),.011,coat('426e6b',fabric),n=6)
 for t in [-1,1]:
  box(t*.092,.363,.065,.024,.069,.014,coat('426e6b',fabric))
  post((t*.092,.359,.069),(t*.092,.359,.078),.005,gold)
 # Sewn-on pocket follows the bag body.
 for i in range(5,13):
  v=[tuple(Vector(at(j,k))+Vector((0,0,.004))) for k in range(2,8) for j in (i,i+1)]
  P.geo(v,[(k,k+1,k+3,k+2) for k in range(0,10,2)],coat('60908a',fabric))
 for j in range(5):box(-.038+j*.019,.201,.083,.003,.043-.006*j,.003,'dec7a1',roll=.722-j*.322)
with model('strawHat'):
 # Brim wobbles slightly around a single continuous, crocheted crown.
 profile=[(.026,.131),(.082,.117),(.108,.093),(.12,.034),(.129,.018),(.206,.005),(.218,0)]
 def edge(r,d,a):
  return r*cos(a),r*sin(a)-.021,d+.016*sin(a*3+.746)*(r/.218)**4
 for j in range(6):
  v=[edge(*profile[j+k],i*pi/24) for i in range(49) for k in [0,1]]
  P.geo(v,[(k,k+1,k+3,k+2) for k in range(0,96,2)],coat('d5aa68' if j!=3 else '8d5a42',fabric))
 post((0,-.021,.107),(0,-.021,.132),.029,'caa561',n=20)
 for i in range(48):
  for j in range(3):
   def brim(k):return edge(.197+.01*j,.009,k*pi/24)
   post(brim(i),brim(i+1),.0027,['e2c286','c28d4e','996234'][j],n=5)
  if not i%4:
   post(edge(.132,.02,pi*i/24),edge(.193,.01,pi*i/24),.0018,'e3bc77',n=5)
 post((0,-.021,.021),(0,-.021,.054),.124,'415f62',.122,32)
 for s in (-1,1):box(.109+s*.026,-.09,.069,.049,.061,.02,'42696c',roll=s*.42)
 ball(.108,-.082,.074,.016,.022,.016,'486863')
with model('brassKey'):
 for j in range(20):
  def pt(i):return (.03*cos(pi*i/10),.033*sin(pi*i/10),.007)
  post(pt(j),pt(j+1),.0028,gold,n=6)
 for i in range(2):
  x=.019*i
  box(x,-.079,.016*i,.012,.094,.008,'b58749',roll=.114*i)
  for j in range(3):box(x+.004*j-.009,-.101-.007*j,.016*i,.019,.005,.006,'bd965a')
 corner(-.024,-.09,.032,.049,.127,.017,coat('8b513a',fabric),.009)
 inkOnPaper('07',-.024,-.066,.042,.036,.021,'e6bc82')

def glassChime():
 # Hand-blown glass shell with a scalloped rim, ceramic striker and a
 # separately suspended paper wind-catcher on its own pivot.
 with model('GlassBell'):
  vs=[];fs=[]
  for i in range(13):
   a=(i+.27)*pi/17.94
   for k in range(26):
    t=k*pi/13
    r=.069*sin(a)*(1+.012*sin(t*9))
    vs.append((r*cos(t),.073*cos(a)-.244,r*sin(t)))
    if i:
     u=26*i+k;v=26*i+(k+1)%26
     fs.append((u-26,u,v,v-26))
  P.geo(vs,fs,'c1e3f0')
 with model('fishBell'):
  attach('GlassBell',0,0,0)
  post((0,0,0),(0,-.184,0),.0027,iron,n=6)
  for d in [.014,.152,.169]:ball(0,-d,0,.007,.009,.007,gold,7,4)
  for j in range(26):
   def pt(k):
    t=k*pi/13
    return (.057*cos(t),-.284+.001*sin(8*t),.057*sin(t))
   post(pt(j),pt(j+1),.002,'618691',n=6)
  for a in [.473,2.61,4.724]:
   for j in range(3):
    t=a+j*.221
    X=.072*cos(t);Z=.072*sin(t)
    ball(X,-.233+.011*sin(j*2.751),Z,.009,.011,.008,'c05a46' if j==0 else '538895',8,5)
 with model('windTag'):
  post((0,0,0),(0,-.233,0),.0024,'a74031',n=5)
  cyl(0,-.127,0,.016,.058,'4d7d85',.009,13)
  ball(0,-.119,0,.021,.009,.021,coat('497c8d',porcelain),13,5)
  # Bow the printing and the paper together, including the fish and eyelet.
  # The cut-out is only 76 mm wide; keep the passes close to its surface.
  v=[];f=[]
  def fold(x,y):
   t=(-y-.216)/.228
   return .008*sin(5.32*t)+.082*x*t
  for j in range(25):
   y=-.216-.0095*j
   for q in [-1,1]:v.append((.038*q,y,fold(.038*q,y)))
   k=2*j
   if j:f.append((k-2,k,k+1,k-1))
  P.geo(v,f,coat('d9e6d8',fabric),.899)
  for x in [-.032,.032]:
   for j in range(24):
    y=-.216-.0095*j
    post((x,y,fold(x,y)),(x,y-.0095,fold(x,y-.0095)),.0012,'659087',n=4)
  start=len(P.v)
  for i in range(3):inkOnPaper('夕涼み'[i],0,-.266-.046*i,.00083,.031,.033,'2e6576')
  ball(0,-.229,.001,.005,.005,.003,'ad563f',8,5)
  P.geo([(-.029,-.401,.001),(-.011,-.388,.001),(-.026,-.376,.001)],[(0,1,2)],'b85a3f')
  ball(.004,-.394,.0007,.019,.011,.0014,'ca5841',14,6)
  ball(.013,-.394,.0024,.0024,.0024,.0009,iron,7,5)
  for j in range(start,len(P.v)):
   x,negZ,y=P.v[j];P.v[j]=(x,negZ-fold(x,y),y)
glassChime()

def fineTile(i):
 # A continuous grouted wall and narrow brass trim on the upper cabinets.
 grout='c6beaa'
 box(0,1.246,-.326,1.816,.819,.023,grout)
 for j in range(4):
  x=(j-1.5)*.432
  for s in [-1,1]:
   box(x+.172*s,2.,.046,.013,.524,.015,'c69f70' if not i else '937055')
   box(x,2.+.261*s,.046,.337,.013,.015,'c69f70' if not i else '937055')
  for q in [-1,1]:
   post((x+.063*q,.654,.317),(x+.063*q,.654,.361),.009,coat('b7955e',copper),n=9)
   post((x+.06*q,1.724,.05),(x+.06*q,1.724,.074),.009,iron,n=8)
  box(x,.182,.332,.349,.007,.004,'5c6855')
 box(0,.068,.247,1.727,.109,.047,'58493d')
 # Range hood with folded seams, grille, switch travel and a diffuser.
 box(.561,1.54,.26,.639,.027,.031,'91a198')
 box(.561,1.551,.27,.617,.012,.021,'37454b')
 for j in range(11):
  box(.561,1.521,.028-j*.022,.528,.009,.008,'293a3e')
 for j in range(4):
  box(.714+j*.034,1.594,.267,.03,.026,.014,'2e3c3b')
  box(.714+j*.034,1.591,.275,.024,.02,.007,'b1baae' if j<3 else 'd7af68')
 box(.667,1.589,.268,.015,.008,.01,coat('deeaa3',fluorescent))
 box(.323,1.595,.265,.099,.012,.006,'adb49f')
 for q in [-1,1]:
  box(.561+.289*q,1.672,-.089,.026,.067,.143,'627070')
 # Magnetic rail, wooden turner, long-handled spoon and small whisk.
 for x in [-.224,.134]:
  post((x,1.283,-.294),(x,1.283,-.195),.009,iron,n=8)
 post((-.249,1.283,-.201),(.175,1.283,-.201),.0085,'7e857c',n=12)
 for j in range(3):
  x=-.158+j*.117
  for k in range(10):
   def pt(a):return (x+.017*cos(a*pi/5),1.281+.016*sin(a*pi/5),-.192)
   post(pt(k),pt(k+1),.0029,'b69058',n=5)
  post((x,1.262,-.192),(x,1.138,-.192),.0089,['a86b41','915b38','775639'][j],.007,9)
  post((x,1.138,-.192),(x,1.102,-.192),.004,'a8abab',n=8)
  if j==0:
   ball(x,1.067,-.186,.029,.05,.009,coat('b67447',timber),15,9)
   for k in [-1,0,1]:box(x+.012*k,1.063,-.177,.004,.045,.003,'775137')
  elif j==1:
   ball(x,1.074,-.192,.031,.039,.018,coat('99adaa',metal),16,9)
   ball(x,1.074,-.186,.025,.036,.016,'617b7d',14,7)
  else:
   for k in range(5):
    a=k*pi/5
    def wire(t):
     r=.032*sin(t*pi/12)*(sin(t*pi/24)**.751)
     return (x+r*cos(a),1.076+.042*cos(t*pi/12),-.19+r*sin(a))
    for t in range(24):post(wire(t),wire(t+1),.0017,'a8b2b1',n=4)
 # Japanese two-zone induction cooktop touch panel and ring guides.
 for j in range(2):
  x=.466+j*.242
  for k in range(24):
   def arc(t,r):return x+r*cos(t*pi/12),.869,.013+r*sin(t*pi/12)
   post(arc(k,.093),arc(k+.52,.093),.0012,'96a6a4',n=4)
  for k in range(8):box(x+(k-3.5)*.015,.868,.194,.009,.004,.009,'99b1b4')
  for x1 in [x-.087,x+.087]:
   cyl(x1,.867,.194,.012,.003,'aab1a6',n=16)
   cyl(x1,.87,.194,.01,.003,'48575b',n=16)
 # The old narrow counter has its exposed end finished in oak, too.
 for q in [-1,1]:
  box(.871*q,.46,-.021,.019,.716,.529,coat('b78351',grainY))
  box(.88*q,.481,.167,.01,.649,.014,'825338')
  # Two rivets exposed in the end of the cutting board.
  post((-.117+q*.113,.852,.203),(-.117+q*.113,.852,.214),.003,'ac814b',n=6)
 # Spare chopsticks go beside the extractor.
 cyl(.815,.852,-.177,.041,.094,coat('c3b58f',porcelain),.047,17)
 cyl(.815,.946,-.177,.047,.002,coat('5e5647',porcelain),n=15)
 for j in range(9):
  a=2.392*j
  post((.815,.89,-.177),(.815+.051*cos(a),1.081+.031*sin(a),-.177+.051*sin(a)),.0039,
       '64402e' if j<6 else '893527',n=6)
 # Oiled edge of the cutting board and a milled juice groove.
 for q in [-1,1]:
  box(-.117+q*.128,.878,-.017,.003,.002,.417,'a27449')
  box(-.117,.878,-.017+q*.208,.255,.002,.003,'a27449')
