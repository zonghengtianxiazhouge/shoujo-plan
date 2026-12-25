"""Inaho: timber framing, a cast bronze roof, a pair of messengers and a
rope of alternating straw and folded shide. All offsets ground-relative.
"""
shrineSeed=random.getstate();random.seed(71051)
azuki=coat('8c3223',timber);vermilion=coat('ae4127',timber)
shrineGold=coat('d5ac61',copper);sumi=coat('382d2c',timber);mulberry=coat('79452b',timber)
bronze=coat('43645f',metal);eaves=coat('293f40',metal);paper='f7f2d7'
def straw(x,y,z,w,dip):
 def pt(t):
  return (x+w*(t-.5),y-dip*sin(pi*t),z)
 for j in range(35):
  a,b=pt(j/35),pt((j+1)/35)
  post(a,b,.033+.021*sin(j*pi/35),['c19950','dab570','b38e51'][j%3],n=8)
 for j in range(9):
  X,Y,Z=pt(.103+.099*j)
  if j%2==0:
   for k in range(6):
    t=pi*k/3
    post((X,Y,Z),(X+.056*cos(t),Y-.252,Z+.037*sin(t)),.009,'d7ae68',.027,6)
   cyl(X,Y-.094,Z,.041,.022,'aa7539')
  else:
   for k in range(4):
    box(X+.047*(k%2),Y-.078*k-.068,Z+.041,.073,.124,.007,coat(paper,fabric),roll=-.19)
def mon(x,y,z,r):
 post((x,y,z),(x,y,z+.014),r,shrineGold,n=28)
 post((x,y,z+.014),(x,y,z+.021),r*.913,azuki,n=27)
 for a in (0,2*pi/3,4*pi/3):
  X=x+.468*r*sin(a);Y=y+.468*r*cos(a)
  post((X,Y,z+.021),(X,Y,z+.028),.332*r,shrineGold,n=18)
  t=a-.494
  post((x+.632*r*sin(t),y+.632*r*cos(t),z+.021),(x+.632*r*sin(t),y+.632*r*cos(t),z+.028),.113*r,shrineGold,n=7)
with model('inahoGate'):
 # Both supporting columns have a slight inward taper. Ends of the kasagi
 # flare up above the tree canopy, separately modelled collars and wedges.
 for q in [-1,1]:
  x=q*2.143
  cyl(x,0,0,.416,.194,'868683',.341,12)
  post((x,0,0),(1.973*q,4.728,0),.235,vermilion,.183,21)
  post((x,.158,0),(x-.037*q,1,0),.251,sumi,.231,22)
  solid(x,0,.498,.522,0,4.723)
  for h,r,c in [(.232,.264,eaves),(1.012,.244,shrineGold),(4.299,.224,sumi),(4.351,.244,azuki)]:
   cyl(x-.037*h*q,h,0,r,.054,c,n=17)
  box(2.307*q,3.921,0,.262,.073,.205,sumi,roll=.143*q)
 box(0,3.72,0,5.708,.309,.238,vermilion)
 box(0,4.122,0,.373,.774,.299,azuki)
 for j in range(22):
  def cap(k):
   u=(k-11)/11;return (3.592*u,4.586+.434*u**4)
  a,b=cap(j),cap(j+1);da=atan2(b[1]-a[1],b[0]-a[0])
  for c,h,d,l in [(vermilion,0,.276,.493),(sumi,.178,.105,.569)]:
   box((a[0]+b[0])/2,(a[1]+b[1])/2+h,0,math.dist(a,b)+.042,d,l,c,roll=da)
 straw(0,3.437,.013,4.119,.307)
 box(0,4.028,.203,.512,1.063,.116,'2e4843')
 frame(0,4.028,.262,.51,1.074,.036,.046,shrineGold)
 for j,c in enumerate('稲穂神社'):word(c,0,4.359-j*.221,.278,.182,.169,shrineGold)
with model('stoneLight'):
 st=coat('8e8571',paver);s2=coat('9e9684',paver)
 for y,w,h,c in [(0,.632,.148,st),(.14,.433,.125,s2),(.262,.272,.677,st),(.93,.409,.111,s2),(1.03,.584,.086,st)]:
  box(0,y+h*.5,0,w,h,w,c)
 box(0,1.312,0,.366,.419,.365,coat('ffcd7d',bulb))
 for s in (-1,1):
  for t in (-1,1):box(.189*s,1.302,.189*t,.061,.413,.061,st)
  for j in [-1,0,1]:
   box(.079*j,1.31,.191*s,.017,.382,.022,st)
   box(.191*s,1.31,.079*j,.021,.388,.017,st)
 box(0,1.532,0,.49,.088,.49,s2)
 cyl(0,1.571,0,.575,.178,st,.161,n=4)
 ball(0,1.79,0,.103,.127,.103,s2,10,6)
 solid(0,0,.566,.56,0,1.839)
 glow(0,1.283,0,3.522,.978,3)
with model('fox'):
 # Seated guardian, narrow neck, triangular ears, stone tail and bib.
 st=coat('9b9284',paver);pale=coat('c3b69e',paver)
 for h,w,d,l in [(.087,.829,1.207,.173),(.394,.628,.941,.469),(.676,.784,1.163,.138)]:
  corner(0,h,0,w,l,d,st,.029)
 solid(0,0,.793,1.071,0,1.538)
 frame(0,.403,.482,.391,.358,.029,.07,pale)
 word('奉納',0,.396,.494,.296,.14,'615543')
 ball(0,1.029,-.054,.228,.329,.302,st,12,7)
 post((0,1.031,-.117),(0,1.584,.162),.214,st,.123,14)
 for side in (-1,1):
  x=side*.135
  ball(x,.941,-.036,.129,.204,.239,st,9,6)
  post((x,.817,.321),(.111*side,1.345,.126),.056,pale,.08,9)
  ball(x,.794,.346,.081,.062,.107,pale)
  post((x*.74,1.674,.109),(x*1.43,1.966,.067),.099,st,.012,6)
  P.geo([(x*1.381,1.933,.108),(x*.513,1.708,.203),(x*1.326,1.719,.156)],[(0,1,2)],'756e66')
  ball(.091*side,1.664,.314,.037,.011,.017,'544a44',8,4)
 ball(0,1.621,.16,.196,.158,.202,st,13,8)
 post((0,1.605,.226),(0,1.641,.459),.106,pale,.049,10)
 ball(0,1.664,.464,.042,.026,.027,'5d544e')
 for i in range(8):
  def tuft(j):return (.179+.086*sin(j*.682),.936+j*.076,-.19-.223*sin(j*.322))
  post(tuft(i),tuft(i+1),.042+.048*sin(i*.458),st,.039+.076*sin((i+1)*.395),n=9)
 post((0,1.497,.082),(0,1.408,.112),.173,'ac3828',.202,14)
 P.geo([(-.198,1.467,.196),(.198,1.467,.196),(.137,1.159,.311),(0,1.103,.322),(-.137,1.159,.311)],[(0,1,2,3,4)],coat('b03321',fabric))
 ball(0,1.293,.306,.034,.047,.041,shrineGold)
with model('chouchin'):
 post((0,.701,0),(0,.949,0),.018,iron)
 for j in range(17):
  r=.153+.139*sin(j*pi/17)**.64
  cyl(0,.041*j,0,r,.042,coat('f5dbb1',bulb),.153+.139*sin((j+1)*pi/17)**.64,19)
  cyl(0,.041*j,0,r+.002,.003,'cd9362',n=21)
 for y in [-.014,.686]:cyl(0,y,0,.167,.044,sumi,n=15)
 for j,c in enumerate('御神燈'):word(c,0,.523-j*.177,.298,.136,.142,'463632')
 glow(0,.294,.241,3.291,.731,3)

def hip(x,y,z,w,d,rise):
 # Curved copper seam roof with lower hip and raised gable. Folded-sheet ribs
 # diminish towards the ridge. There are no textured faces or flat impostors.
 for s in [-1,1]:
  def edge(t,k):
   u=t/12
   return (x+k*(w*.5-u*1.477),y+rise*(.655*u+.345*u*u)+.369*k**6*(1-u),z+d*.5*(1-u)*s)
  for j in range(16):
   k,l=j*.125-1,j*.125-.875
   for t in range(12):
    a,b,c,g=edge(t,k),edge(t,l),edge(t+1,l),edge(t+1,k)
    P.geo([a,b,c,g],[(0,1,2,3)],bronze)
    if t==0:
     hi=[a,b];lo=[(v[0],v[1]-.18,v[2]) for v in hi]
     P.geo(hi+lo,[(0,1,3,2)],eaves)
     post(lo[0],lo[1],.043,sumi,n=5)
    if j%2==0:
     post(a,g,.029,eaves,n=4)
    if j==15:
     post(b,c,.038,eaves,n=5)
   u=edge(0,k)
   if j>0:post((u[0],u[1]-.263,u[2]-.257*s),(u[0],u[1]-.149,u[2]-.247*s),.064,mulberry,n=4)
 for s in [-1,1]:
  for k in range(12):
   def point(t,m):
    a=2*t/12-1;v=m/12
    return x+s*(w/2-v*1.477),y+rise*(.655*v+.345*v*v)+.369*a**6*(1-v),z+a*d*.5*(1-v)
   for m in range(12):
    P.geo([point(k,m),point(k+1,m),point(k+1,m+1),point(k,m+1)],[(0,1,2,3)],bronze)
   a=point(k,0);b=point(k+1,0)
   P.geo([a,b,(b[0],b[1]-.184,b[2]),(a[0],a[1]-.184,a[2])],[(0,1,2,3)],eaves)
 box(x,y+rise,z,w-2.35,.246,.369,bronze)
 for q in [-1,1]:
  X=x+q*(w/2-1.052)
  box(X,y+rise+.098,z,.347,.422,.395,eaves,roll=-.191*q)
  post((X,y+rise+.078,z-.209),(X,y+rise+.078,z+.209),.13,shrineGold,n=17)
with model('haiden'):
 box(0,.214,0,9.118,.428,6.524,'978777')
 box(0,.389,0,9.289,.103,6.711,sumi)
 solid(0,-.193,9.249,6.958,0,5.334)
 for k in range(25):
  box(0,.477,-3.313+k*.273,9.479,.071,.267,coat(pick(['814831','844733','994e39']),timber))
 box(0,2.172,-.581,8.268,3.312,4.353,coat('7b3d2d',timber))
 for s in [-1,1]:
  box(3.562*s,1.093,3.383,2.217,.104,.16,azuki)
  box(3.562*s,.746,3.383,2.207,.074,.095,vermilion)
  for j in range(10):cyl(s*(2.594+.218*j),.523,3.383,.039,.536,vermilion,n=7)
  box(4.569*s,1.091,-.024,.16,.106,6.768,azuki)
  for j in range(23):cyl(s*4.582,.521,3.265-.289*j,.047,.571,vermilion,n=6)
  box(4.222*s,3.372,0,.279,.368,6.709,azuki)
  for i in range(14):box(4.567*s,3.551,-3.061+i*.454,1.382,.092,.128,mulberry,roll=-s*.17)
 for k in range(6):
  x=-3.507+k*1.403
  box(x,1.858,1.642,1.342,2.532,.072,'3b2825')
  box(x,2.105,1.679,1.188,1.664,.051,'be8662')
  frame(x,1.909,1.747,1.359,2.387,.078,.12,vermilion)
  for j in range(8):box(x-.511+j*.146,2.113,1.748,.063,1.728,.105,sumi)
  for y in [1.274,1.772,2.683,2.949]:box(x,y,1.806,1.352,.077,.062,azuki)
  mon(x,1.017,1.807,.161)
 for side in (-1,1):
  for X in (1.439,4.165):
   x=side*X
   for z in (2.998,-2.889):
    cyl(x,.49,z,.176,2.996,vermilion,.156,16)
    for y,r,c in [(.557,.187,sumi),(.74,.184,shrineGold),(2.872,.188,sumi),(3.241,.209,azuki)]:
     cyl(x,y,z,r,.098,c,n=15)
    for i in range(3):
     box(x,3.062+.171*i,z,.466+.257*i,.126,.729,azuki)
     box(x,3.133+.174*i,z,.233,.057,.743,shrineGold)
    for j in (-1,1):post((x,2.583,z),(x+.616*j,3.166,z),.081,mulberry,n=7)
  attach('chouchin',side*2.829,2.579,3.188)
  attach('chouchin',side*3.636,2.579,3.188)
  box(2.827*side,2.704,1.941,2.541,.448,.186,vermilion)
  for j in range(20):box(side*(1.697+.118*j),2.711,2.041,.047,.347,.076,sumi)
 box(0,3.269,0,9.463,.422,6.087,azuki)
 box(0,3.116,3.133,9.791,.143,.196,mulberry)
 box(0,3.481,0,10.204,.077,7.236,mulberry)
 for j in range(37):
  x=-5.091+j*.283
  box(x,3.54,3.527,.108,.131,1.197,azuki,tilt=.151)
  box(x,3.448,4.135,.113,.119,.06,paper)
 hip(0,3.82,0,11.201,8.566,2.737)
 for i in range(5):
  x=(i-2)*1.139
  post((x,6.736,-.457),(x,6.736,.458),.135,mulberry,n=10)
  post((x,6.736,.447),(x,6.736,.518),.138,shrineGold,n=10)
 # Triangular central gable, steps, offering box, tasselled bell rope.
 for s in [-1,1]:
  P.geo([(0,5.327,4.054),(s*2.247,3.654,4.054),(0,3.655,4.054)],[(0,1,2)],azuki)
  P.geo([(0,5.357,4.178),(s*2.332,3.676,4.178),(s*2.332,3.676,2.726),(0,5.357,1.522)],[(0,1,2,3)],bronze)
  post((0,5.324,4.157),(s*2.398,3.626,4.157),.117,eaves,n=6)
  post((0,5.17,4.139),(s*2.173,3.649,4.139),.05,ivory,n=5)
  for j in range(4):
   h=1.185-.228*j
   box(s*(.206+.296*j),3.695+h/2,4.089,.079,h,.063,mulberry)
 mon(0,4.233,4.178,.286)
 box(0,3.666,4.152,4.647,.099,.118,sumi)
 for i in range(4):box(0,.065+i*.065,4.926-i*.439,4.173,.13*(i+1),.448,coat('95603e',timber))
 solid(0,4.153,4.154,1.999,0,.52)
 straw(0,3.058,3.013,3.176,.32)
 corner(0,.827,2.641,1.862,.592,.751,'83482d',.036)
 for y in [.642,1.058]:box(0,y,2.645,1.92,.091,.83,sumi)
 for i in range(13):box(-.833+.138*i,1.152,2.641,.087,.057,.734,oak,roll=.389)
 for j in [-1,1]:mon(j*.493,.857,3.026,.118)
 ball(0,2.633,3.253,.131,.132,.149,shrineGold,14,7)
 for j in range(22):
  cyl(0,1.013+j*.071,3.247,.032,.078,'ebdbb8' if j%2 else '9f3e2b')
 cyl(0,.849,3.254,.106,.179,'d6b571',.036,n=15)
 glow(0,2.129,2.359,4.264,.939,3)
random.setstate(shrineSeed)
