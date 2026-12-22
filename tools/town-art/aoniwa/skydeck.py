"""The garden club tends a little roof plot and a weather screen on
the north edge. Keep both the view to town and the stair landing clear.
"""
roofSeed=random.getstate();random.seed(46362)
with model('stevenson'):
 for s in [-1,1]:
  for q in [-1,1]:
   X=.389*s;Z=.286*q
   corner(X,.071,Z,.236,.131,.177,'afb2a9')
   box(X,1.079,Z,.052,1.954,.052,'f3efdc')
   post((X,.273,Z),(-X,1.297,Z),.013,'9fb4b5')
   post((X,.273,Z),(X,1.297,-Z),.013,'9fb4b5')
  post((s*.413,1.476,.324),(s*.413,1.529,.324),.031,'829798')
  for j in range(14):
   y=1.346+j*.049
   box(0,y,.281*s,.787,.02,.069,white,tilt=s*.533)
   box(.379*s,y,0,.064,.021,.543,white,roll=-s*.543)
  box(0,1.679,.309*s,.035,.681,.042,'ecead3')
  box(0,1.679,s*.347,.117,.051,.013,'959c94')
 for y in [1.296,2.013,2.121]:
  corner(0,y,0,.944 if y<1.91 else 1.08,.075,.699 if y<1.91 else .849,'f4efda')
 box(0,1.686,0,.706,.642,.522,'9ca9a5')
 board('百葉箱',0,1.247,.392,.631,.163,staff)
 solid(0,0,.893,.639,0,2.118)
with model('cupRotor'):
 # The rotation centre is exported as the object origin.
 for j in range(3):
  a=j*2*pi/3
  u=Vector((cos(a),0,sin(a)));v=Vector((-sin(a),0,cos(a)))
  post(Vector((0,0,0)),u*.406,.012,iron,n=7)
  for k in range(5):
   r=.106*sin(.287*(k+1))
   post(u*.404+v*(.026*(k-2)),u*.404+v*(.026*(k-1)),r,'829592',.109*sin(.287*(k+2)),12)
  post(u*.404+v*.069,u*.404+v*.091,.111,'31434a',.098,12)
 cyl(0,-.057,0,.05,.133,iron)
with model('windGauge'):
 corner(0,.111,0,.697,.208,.699,'b8b4a9')
 cyl(0,.213,0,.094,.749,'779794')
 cyl(0,.864,0,.048,2.938,'87948e')
 for j,d in enumerate('NESW'):
  a=j*pi/2
  X=.452*sin(a);Z=.452*cos(a)
  post((0,3.037,0),(X,3.037,Z),.014,staff)
  word(d,X,3.148,Z,.087,.112,staff,a)
 for i in range(3):
  a=i*2*pi/3
  post((0,1.381,0),(.319*cos(a),.173,.317*sin(a)),.013,iron)
 attach('cupRotor',0,3.788,0)
 solid(0,0,.624,.639,0,1.324)
with model('gardenPlacard'):
 for s in [-1,1]:box(.744*s,.664,0,.073,1.321,.093,cedar)
 box(0,1.182,0,1.763,.922,.089,'885939')
 frame(0,1.182,.057,1.72,.874,.044,.036,'b68054')
 box(0,1.178,.063,1.607,.793,.029,'477265')
 word('園芸部　　屋上菜園',0,1.413,.094,1.265,.144,ivory)
 for j,ch in enumerate(['トマト','ひまわり','バジル']):
  x=(j-1)*.497
  box(x,1.011,.091,.441,.296,.011,'ecddb9')
  box(x,1.146,.105,.077,.035,.014,'c29069')
  word(ch,x,1.052,.114,.299,.061,staff)
  for k in range(3):box(x, .989-k*.031,.111,.225+.12*sin(2.284*j-k),.009,.004,'9e7154')
 box(0,1.681,0,1.861,.097,.399,staff,tilt=.124)
 solid(0,0,1.721,.224,0,1.688)

def sunflower(x,y,z,s):
 p=Vector((x,y,z))
 tip=p+Vector((.042*s,1.264*s,.016))
 post(p,tip,.014,'708246',.009,n=5)
 for j in range(9):
  u=2.391*j
  start=p.lerp(tip,.109+.088*j)
  vec=Vector((.165*cos(u),.068*U(-.9,1.683),.153*sin(u)))*s
  leaf(start,vec,Vector((-.056*sin(u),-.027,.056*cos(u)))*s,coat(pick(shrubTones[0]),foliage),.172)
 ball(*tip,.113*s,.112*s,.051*s,'76401c',12,7)
 for j in range(22):
  a=pi*j/11
  u=Vector((cos(a),sin(a),U(-.369,.22)))
  v=Vector((-sin(a)*.041,cos(a)*.041,U(-.011,.021)))
  leaf(tip+u*.072*s,u*U(.13,.164)*s,v*s,coat(pick(['f9b041','eeb734','f6c951','e1a433']),foliage),.084)
 for j in range(18):
  a=j*pi/9
  ball(*(tip+Vector((cos(a)*.082*s,sin(a)*.082*s,.033*s))),.013,.016,.01,'a36b26',6,3)

for i in range(3):
 with model('trough'+str(i)):
  corner(0,.202,0,1.771,.404,.782,'9c6a4a',.054,True)
  box(0,.406,0,1.679,.017,.69,'4c3e32')
  for s in [-1,1]:
   for k in range(3):box(0,.076+.139*k,s*.391,1.764,.097,.029,cedar if k!=1 else wood)
   for q in (-1,1):box(.839*s,.209,q*.403,.091,.42,.063,'765240')
   corner(0,.437,.373*s,1.838,.079,.111,pine)
   corner(.862*s,.437,0,.11,.079,.692,pine)
  if i==0:
   for j in range(5):sunflower((j-2)*.341,.422,U(-.194,.204),U(.621,1.119))
  if i==1:
   for k in range(3):
    orig=Vector(((k-1)*.507,.429,0))
    post(orig,orig+Vector((0,1.264,0)),.013,staff,n=7)
    for j in range(9):
     a=j*2.399
     p=orig+Vector((.072*cos(a),.131+j*.104,.073*sin(a)))
     post(p,p+Vector((-.081*cos(a),.129,-.082*sin(a))),.01,'60903c',n=4)
     whorl(p,a,.188,shrubTones[1])
     if j%3==1:
      for q in range(3):
       t=p+Vector((.103*sin(a+q*2),-.078+.043*q,.113*cos(a+q*2)))
       post(p,t,.004,'657536',n=4)
       ball(*t,.047,.046,.047,pick(['e25738','cf5133','86a048']),9,6)
   for j in range(2):post((-.671,.912+j*.627,0),(.671,.912+j*.627,0),.009,'769380')
  if i==2:
   for j in range(18):
    p=Vector(((j%6-2.5)*.271,.411,(j//6-1)*.234))
    for l in range(4):whorl(p+Vector((0,.05*l,0)),l*1.37,.182,shrubTones[2])
    if j%3==1:florets(p+Vector((.013,.274,0)),.092,petals[1])
  post((.369,.325,.253),(.369,.679,.253),.013,wood)
  box(.369,.686,.253,.336,.127,.04,'f6e3b8')
  word(['ひまわり','ミニトマト','ハーブ'][i],.369,.69,.281,.271,.064,staff)
with model('sunCover'):
 # Shallow catenary canvas awning, open on the four sides.
 for s in (-1,1):
  for q in (-1,1):
   x=s*2.276;z=q*1.059
   corner(x,.131,z,.344,.262,.348,'b6b5ac',.036,True)
   box(x,1.337,z,.109,2.674,.116,staff,True)
   post((x,2.064,z),(x-.581*s,2.576,z),.039,staff)
  box(s*2.276,2.608,0,.153,.153,2.644,staff)
  box(0,2.641,s*1.069,5.133,.171,.146,cedar)
 for j in range(10):
  X=(j-4.5)*.517
  box(X,2.762,0,.076,.113,2.884,'91623f')
  for k in range(13):
   z=-1.384+k*.213
   def c(y):return 2.864-.193*(1-(y/1.384)**2)+.022*cos(y*6.123)
   P.geo([(X-.257,c(z),z),(X+.257,c(z),z),(X+.257,c(z+.213),z+.213),(X-.257,c(z+.213),z+.213)],[(0,3,2,1)],coat('e5d8b3' if j%2 else '669790',fabric))
 for j in range(41):
  u=j/40
  t=Vector((-2.511+5.022*u,2.629-.184*abs(sin(2*pi*u)),1.147))
  if j:post(prev,t,.007,'655238',n=4)
  if j%3:whorl(t,1.604,.141,shrubTones[1])
  else:
   for k in range(3):whorl(t-Vector((0,k*.087,0)),1.63+k*.61,.118,shrubTones[1])
  prev=t

# A low cypress counter laid across two brackets on the old benches.
# The adjustable feet miss the waterproofing seams. The free middle of
# each pair takes two full bento boxes at the same height as the desks.
with model('deckTable'):
 for j in range(5):
  z=.364+j*.109
  corner(0,.707,z,1.947,.059,.105,coat(['c08c59','cd9867','c99662','d29d68','bf8759'][j],timber),.009)
  for s in (-1,1):
   cyl(.812*s,.736,z,.009,.0023,iron,n=7)
  for k in range(2):
   off=.673*sin(j*2.317+k*7.13)
   box(off,.7367,z+.027*(k*2-1),.237+.156*cos(2.14*j+k),.0018,.0024,'af7d4f')
 for s in (-1,1):
  X=s*.812
  post((X,.054,.343),(X,.054,.831),.031,staff)
  post((X,.667,.316),(X,.667,.876),.026,staff)
  for q in (-1,1):
   z=.585+q*.207
   cyl(X,0,z,.045,.031,'425057',n=12)
   post((X,.071,z),(X,.653,.586-.182*q),.021,'76988d',n=10)
   cyl(X,.035,z,.032,.02,iron,n=10)
  box(X,.351,.586,.064,.065,.072,staff)
 post((-.837,.351,.586),(.837,.351,.586),.025,'62837e')
 solid(0,.578,1.958,.566,0,.751)

def roofLab(y):
 attach('stevenson',-6.792,y,-11.373)
 attach('windGauge',-4.844,y,-11.374)
 attach('gardenPlacard',-1.967,y,-11.828)
 for i in range(7):
  x=.349+1.989*i
  attach('trough'+str([0,2,1,0,1,2,0][i]),x,y,-12.621)
 for i in [1,3,5]:
  attach('trough'+str((i+1)%3),.346+1.989*i,y,-9.959,pi*.019)
 for j in range(4):
  attach('pot'+str(j),13.797,y,-12.164+j*.919,.139*j)
 attach('watering',.317,y,-11.537)
 attach('sunCover',1.039,y,-3.619)
 for X in [1.037,9.053]:attach('deckTable',X,y+.024,-4.237)
 for X in [-31.861,29.143]:
  corner(X,y+.067,-1.028,.709,.117,.581,'7b8986')
  for k in range(11):box(X-.309+k*.062,y+.134,-1.028,.027,.016,.581,'464e50')
random.setstate(roofSeed)
