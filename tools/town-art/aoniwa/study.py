"""A homework corner, a linen-covered bed, and the wall display. Lengths in m.
The horizontal top at .720 is also the support for the rigged exercise book.
"""
# A few upright volumes, short cloth-bound guides and one leaning bookend.
def tomes(x,y,z,n,seed=0):
 rng=random.Random(32431+seed)
 palette=['375966','ddc5a0','ba816c','ded9bd','647e74','9c9db0','576689','d19973','b88566','655647']
 u=x
 for i in range(n):
  w=rng.uniform(.019,.041)
  h=rng.uniform(.167,.231) if i%7>3 else .192
  c=palette[(seed+i//2 if i<n*.571 else seed+i*3)%len(palette)]
  d=.166 if h>.18 else .128
  v=z+rng.uniform(-.015,.021)
  box(u+w*.5,y+h*.5,v,w-.001,h,d,c)
  box(u+w*.5,y+h+.0003,v-.002,w-.004,.001,d-.007,'e3d6bd')
  ink='623c2d' if c in ['ddc5a0','ded9bd','b88566','d19973'] else 'fae6bf'
  for Y in [.018,h-.025]:box(u+w*.5,y+Y,v+.501*d,w-.002,.002,.002,ink)
  for j in range(5):
   box(u+w*.5,y+h-.046-j*.013,v+.502*d,w*(.376+.26*sin(j*3.71)),.007,.002,ink)
  u+=w
 box(u+.016,y+.004,z,.081,.006,.163,'9ca8a9')
 box(u+.003,y+.074,z,.005,.142,.161,'9ca8a9')
def satchel(x,y,z,w,d,c):
 # Cotton box with a rolled lip and stitched-in label.
 corner(x,y+.097,z,w,.194,d,coat(c,fabric),.047)
 corner(x,y+.193,z,w+.005,.014,d+.008,'d6c7a3')
 box(x,y+.106,z+d*.5,.109,.049,.009,'ded7c6')
 box(x,y+.107,z+d*.5+.005,.069,.012,.005,walnut)
with model('pencils'):
 paper(0,.003,0,.231,.174,'e1ba75',-.146)
 paper(-.014,.009,.007,.218,.161,'eddfb9',-.087)
 for j in range(8):box(-.096+j*.024,.014,.067,.001,.001,.017,'9b6331')
 corner(.001,.042,-.008,.237,.057,.092,coat('4a7384',fabric),.027)
 box(.003,.071,-.008,.204,.003,.004,'b6ac94')
 box(-.084,.073,-.014,.027,.003,.013,'cba05f')
 for i in range(10):
  box(-.078+.016*i,.073,-.03,.008,.002,.003,'628990')
 post((-.137,.022,-.067),(-.069,.022,.086),.006,'7a5539',n=6)
 corner(.153,.012,.038,.058,.024,.029,'dfdecf',.007)
 box(.148,.013,.038,.033,.025,.031,jade)
with model('studyTable'):
 # Support the 22.7 cm notebook in every seated writing pose, right to the trim.
 corner(0,.691,.061,1.734,.058,.769,coat('bc8d61',timber),.023)
 box(0,.685,.446,1.648,.015,.004,'ddaf7d')
 for s in [-1,1]:
  for q in [-1,1]:
   post((s*.796,0,.055+.325*q),(s*.754,.674,.056+.30*q),.033,walnut,.046)
   box(s*.764,.371,q*.247,.024,.511,.024,oak)
  box(s*.766,.194,.056,.045,.042,.631,wood)
  corner(s*.603,.604,.055,.401,.107,.629,'9e6945')
  post((s*.691,.604,.401),(s*.522,.604,.401),.008,gold)
  for dx in [-.051,.051]:
   post((s*.607+dx,.604,.369),(s*.607+dx,.604,.401),.009,gold)
 box(0,.319,-.224,1.503,.126,.055,'996644')
 solid(0,.061,1.734,.762,0,.72)
 # Desk-mounted light with two joints and a ceramic shade.
 corner(-.779,.751,-.165,.133,.062,.157,'365951')
 for a,b in [((-.779,.765,-.156),(-.838,1.199,-.231)),((-.838,1.199,-.231),(-.596,1.409,-.057))]:
  for j in [-1,1]:post((a[0]+.014*j,a[1],a[2]),(b[0]+.014*j,b[1],b[2]),.006,'4b5559')
  ball(*b,.021,.021,.022,'ba904e')
 cyl(-.592,1.371,-.056,.054,.041,'49716f')
 cyl(-.592,1.236,-.056,.132,.136,coat('37635d',enamel),.058,24)
 cyl(-.592,1.229,-.056,.135,.009,'daa650',n=24)
 cyl(-.592,1.228,-.056,.128,.009,'fff2c4',n=24)
 glow(-.592,1.206,-.053,1.896,1.284,radius=.081)
 # Raised display. Shallow-relief text, an index strip, a bookmark.
 corner(-.094,.729,-.207,.279,.018,.161,'45505b')
 box(-.102,.827,-.24,.072,.19,.051,iron)
 corner(-.12,1.051,-.231,.546,.34,.042,'35424d',.016)
 box(-.12,1.062,-.207,.526,.292,.009,'405461')
 box(-.066,1.059,-.199,.394,.273,.01,coat('b7cbc2',fluorescent))
 box(-.062,1.059,-.192,.287,.25,.005,coat('ebdcbc',fluorescent))
 for i in range(4):
  box(-.341,1.151-.027*i,-.197,.048,.005,.003,'e5cea4')
  box(-.371,1.15-.027*i,-.197,.007,.008,.003,'dfa066')

 box(.021,1.152,-.186,.029,.064,.003,'c26a56')
 ball(.091,.897,-.207,.003,.003,.004,'ffeebd')
 # A 75% keyboard. The active row has 15 units at a 19.05 mm pitch;
 # staggered modifiers, a long space bar, raised legends and two home bumps.
 corner(-.105,.728,-.058,.326,.016,.126,coat('334d56',enamel),.008)
 box(-.105,.736,-.058,.319,.002,.12,'253642')
 for j,line in enumerate([
    [('Esc',1)]+[(str(k),1) for k in range(1,10)]+[('0',1),('-',1),('=',1),('Del',2)],
    [('Tab',1.5)]+[(k,1) for k in 'QWERTYUIOP']+[('[',1),(']',1),('',1.5)],
    [('Caps',1.75)]+[(k,1) for k in 'ASDFGHJKL']+[(';',1),(':',1),('Enter',2.25)],
    [('Shift',2.25)]+[(k,1) for k in 'ZXCVBNM']+[(',',1),('.',1),('/',1),('Shift',2.75)],
    [('Ctrl',1.25),('Fn',1.25),('Alt',1.25),('',1),('',5),('',1),('Alt',1.25),('Ctrl',1.25),('',.875),('',.875)]]):
  ox=-.105-.01905*7.5
  for key,u in line:
   z=-.086+.0198*j;w=.01905*u-.0015;x=ox+.01905*u/2;ox+=.01905*u
   shade='9b563a' if key=='Esc' else '507479' if u>1 and u<5 else 'd7dfd4'
   corner(x,.741,z,w,.009,.0178,shade,.0017)
   if key:
    mark='fff3d8' if shade!='d7dfd4' else '354550'
    vx,fx=glyph(key)
    weight=.00303*len(key) if len(key)>1 else .00345
    P.geo([(x+weight*u,.74569+.00026*t,z-.00412*v-.001) for u,v,t in vx],fx,mark,1.)
   if key in ('F','J'):box(x,.7458,z+.0057,.005,.0006,.001,'a49f83')
  assert abs(ox-(-.105+7.5*.01905))<.0001
 # Two function clusters, roller bar, power indicator and a short cloth lead.
 for j in range(12):
  x=-.218+.01905*j+.009*(j//4)
  corner(x,.741,-.107,.0168,.008,.013,['718987','cacec1','a8b5a8'][j//4],.0015)
  box(x,.7452,-.107,.004,.0004,.002,'536564')
 cyl(.034,.736,-.107,.009,.011,'bf9a59',n=18)
 box(.035,.737,-.09,.006,.002,.002,coat('b1dfbf',fluorescent))
 for k in range(9):
  def cable(i):
   t=i/9
   return (-.105+.045*sin(t*pi),.731+.035*sin(t*pi*.834)+.017*t,-.116-.103*t)
  post(cable(k),cable(k+1),.0025,'28333e',n=5)
 box(-.105,.766,-.205,.015,.01,.023,'293840')
 # A curved mouse shell, scroll wheel, blue wool mouse mat.
 corner(.169,.7215,-.047,.143,.003,.194,coat('3e626c',fabric),.009)
 vs=[];fs=[]
 for j in range(9):
  b=j*pi/16
  for i in range(20):
   a=i*pi/10
   vs.append((.175+.032*cos(b)*sin(a),.724+.029*sin(b),-.055+.052*cos(b)*cos(a)))
   if j<8:
    k=20*j+i;o=j*20+(i+1)%20
    fs.append((k,o,o+20,k+20))
 P.geo(vs,fs,'b6c6bf',.68)
 box(.175,.746,-.083,.0014,.006,.034,'465561',tilt=-.47)
 post((.17,.75,-.073),(.18,.75,-.073),.005,'3c5155',n=12)
 # The actor takes the middle of the desk. Keep the 40 cm writing area empty.
 attach('pencils',.626,.72,.177,-.137)
 tomes(.252,.72,-.217,11,3)
 cyl(.431,.72,-.029,.047,.11,coat('548e88',porcelain),.05,15)
 cyl(.431,.83,-.029,.052,.009,'ac9459',n=15)
 for i in range(10):
  a=2.39*i;h=.92+.048*sin(a)
  post((.431,.769,-.029),(.431+.059*cos(a),h,-.029+.066*sin(a)),.004,pick([red,walnut,ivory,jade]),n=6)
 # A shut cloth notebook and a narrow elastic band. Leave a clear view of the hands.
 corner(-.623,.723,.141,.167,.006,.217,'3c5f5b',.007)
 box(-.623,.731,.141,.161,.012,.209,'ede3c7')
 corner(-.623,.74,.141,.168,.006,.219,coat('557c76',fabric),.006)
 box(-.565,.744,.141,.009,.002,.22,'314a43')
 box(-.633,.744,.091,.082,.002,.041,'e0c99e')
 for j in range(3):box(-.633,.7454,.084+.007*j,.051-.009*j,.001,.002,'977555')
 box(-.646,.733,.259,.006,.002,.035,'edaa66')
 post((-.489,.726,.069),(-.479,.726,.203),.005,'773e31')
 post((-.479,.726,.203),(-.478,.726,.222),.005,'d8ab6b',.001)
 # Cable, outlet and the little shelf underneath.
 post((-.111,.947,-.244),(-.16,.762,-.328),.004,'353944',n=6)
 for j in range(12):
  def cord(k):
   f=k/12;return (-.16+.859*f,.762-.478*f-.277*sin(pi*f),-.328-.016*sin(pi*f))
  post(cord(j),cord(j+1),.004,'353944',n=5)
 box(.691,.292,-.361,.097,.132,.015,white)
 box(.698,.282,-.349,.049,.047,.031,iron)
 # Two narrow oak wall shelves, some schoolbooks, box and pinboard.
 for j in range(2):
  box(.549,1.345+.361*j,-.247,.614,.028,.227,'b68359')
  for x in [.301,.814]:
   post((x,1.169+.361*j,-.351),(x,1.338+.361*j,-.164),.009,iron)
 tomes(.28,1.361,-.247,14,5)
with model('teaSeat'):
 for s in (-1,1):
  for q in (-1,1):
   post((s*.178,.009,q*.176),(s*.158,.386,q*.149),.019,walnut,.023)
  post((s*.173,.325,.136),(s*.173,.851,.239),.019,wood)
 box(0,.354,.042,.391,.053,.375,'85573f')
 corner(0,.401,.052,.436,.064,.404,coat('668079',fabric),.042)
 corner(0,.797,.219,.424,.137,.046,coat('9e7046',timber),.022)
 solid(0,0,.43,.45,0,.86)
