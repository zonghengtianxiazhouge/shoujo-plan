"""Repeatable fittings. Originals and linked copies remain editable in Blender."""
def paper(x,y,z,w,d,c,a=0):
 box(x,y,z,w,.005,d,c,a=a)
def trim(x,y,z,w,c):
 box(x,y,z,w,.026,.027,c)
 box(x,y+.026,z-.003,w,.017,.036,c)
def lip(x,y,z,w,h,c):
 box(x,y,z,w,h,.047,c)
 box(x,y-h*.419,z+.012,w-.012,h*.115,.052,gold)
def slats(x,y,z,w,h,n,c):
 for j in range(n):
  box(x+w*((j+.5)/n-.5),y,z,w/n*.571,h,.033,c)
def sideframe(x,y,z,w,h,c):
 for q in [-1,1]:
  box(x,y+q*h*.5,z,.117,.072,w+.083,c)
  box(x,y,z+q*w*.5,.109,h,.063,c)
 box(x,y,z,.083,h,.041,c)
 box(x,y+h*.256,z,.073,.034,w,c)
def windowSide(x,y,z,w,h,c):
 box(x,y,z,.049,h,w,glass)
 sideframe(x,y,z,w,h,c)
 box(x,y-h*.5-.056,z,.336,.063,w+.242,'9a9d95')
 box(x,y+h*.5+.138,z,.452,.047,w+.242,iron)
def rail(x,y,z,w,h,c=iron):
 for j in range(1+round(w/.143)):
  box(x-w*.5+j*w/round(w/.143),y+h*.5,z,.023,h,.028,c)
 for H in (0,h*.822,h):box(x,y+H,z,w+.043,.036,.041,c)
def pane(w,h):
 # Reflective but genuinely transparent at grazing angles in Three.js.
 name='Glass'+str(round(w*1000))+'x'+str(round(h*1000))
 if name not in parts:
  with model(name):
   P.geo([(-w/2,-h/2,0),(w/2,-h/2,0),(w/2,h/2,0),(-w/2,h/2,0)],[(0,1,2,3)],'72929c',1)
 return name
with model('shopSlider'):
 frame(0,1.081,0,.974,2.162,.059,.067,'364843')
 box(0,.277,0,.931,.481,.064,jade)
 box(0,.548,0,.949,.049,.091,oak)
 box(0,1.951,0,.931,.036,.079,wood)
 box(0,1.102,0,.943,.069,.022,ivory)
 for s in [-1,1]:
  box(-.317,1.031,s*.046,.045,.559,.074,'9b754b')
  post((-.317,.815,s*.105),(-.317,1.243,s*.105),.023,gold)
  for h in [.814,1.24]:post((-.317,h,s*.041),(-.317,h,s*.115),.017,gold)
with model('homeSlider'):
 # A shallow inset finger pull fits inside the closed wall pocket.
 startSlider=len(P.v)
 corner(0,1.073,0,1.059,2.146,.087,'764d36',.026)
 frame(0,1.057,.059,.968,2.011,.037,.048,'a9754e')
 for j in range(6):
  x=-.362+j*.147
  box(x,1.135,.061,.086,1.599,.017,'62778d')
  box(x+.057,1.138,.077,.026,1.663,.035,'9f704e')
 for y in [.27,.912,1.652]:box(0,y,.079,.941,.048,.044,wood)
 corner(-.393,1.076,.113,.118,.364,.056,iron)
 post((-.393,.956,.151),(-.393,1.199,.151),.018,gold)
 post((-.395,1.342,.107),(-.395,1.342,.149),.029,gold,n=10)
 box(0,1.043,-.041,.982,1.938,.034,'bf9468')
 frame(0,1.042,-.063,.947,1.906,.04,.025,wood)
 frame(-.379,1.052,-.092,.073,.266,.012,.049,'ab814e')
 box(-.379,1.052,-.082,.054,.251,.042,iron)
 for j in range(startSlider,len(P.v)):
  x,z,h=P.v[j];P.v[j]=(x,.414*z,h)
with model('classSlider'):
 box(0,.536,0,1.041,1.072,.066,'ba976f')
 frame(0,1.158,0,1.053,2.316,.068,.073,wood)
 frame(0,.546,.032,.923,.855,.039,.051,oak)
 box(0,1.057,0,.997,.059,.086,wood)
 for j in range(2):box(-.172+.344*j,1.674,0,.027,1.172,.04,wood)
 box(-.343,.988,.051,.055,.204,.045,iron)
with model('wallAc'):
 corner(0,.324,0,.886,.628,.382,'dddcd1',.04)
 for s in [-1,1]:
  box(.336*s,.053,0,.098,.106,.452,iron)
  for y in [.098,.56]:box(0,y,.191,.867,.013,.017,'8d8f86')
 post((-.111,.364,.192),(-.111,.364,.21),.192,'697479',n=23)
 for i in range(8):box(-.109,.189+.051*i,.219,.407,.009,.021,'b9bcb8')
 for i in range(9):box(-.308+.05*i,.367,.223,.008,.389,.012,'b7bdbb')
 post((-.111,.364,.22),(-.111,.364,.247),.046,'d7d8d3',n=16)
 box(.244,.472,.198,.141,.062,.011,'69919a')
 solid(0,0,.887,.384,0,.64)
with model('gardenLight'):
 glow(0,.086,.446,3.785,1.688,3)
 box(0,.162,0,.132,.326,.083,iron)
 post((0,.167,.032),(0,.254,.254),.019,iron)
 cyl(0,.057,.237,.091,.133,'ffe5af',.112,14)
 cyl(0,.189,.237,.175,.079,iron,.045,16)
 cyl(0,.043,.237,.109,.023,iron)
with model('chairA'):
 for s in [-1,1]:
  for q in [-1,1]:
   post((s*.202,.002,q*.18),(s*.168,.422,q*.145),.023,walnut,.018)
   cyl(s*.202,-.003,q*.18,.022,.01,'403635',n=8)
  post((s*.176,.294,.162),(s*.184,.874,.253),.021,wood,.029)
 corner(0,.403,.043,.443,.041,.383,walnut,.021)
 corner(0,.431,.051,.456,.054,.406,coat('52716d',fabric),.046)
 for j in range(3):box(0,.631+j*.092,.214+j*.021,.394,.074,.047,wood,tilt=.196)
 solid(0,0,.45,.45,0,.87)
with model('news'):
 corner(0,.511,0,.485,1.022,.34,wood)
 box(0,.871,.195,.416,.18,.054,'ede3c5')
 word('新聞',0,.881,.231,.263,.098,iron)
 for i in range(12):
  box(.006*sin(i*1.2),.139+i*.039,.203,.388,.034,.102,pick([white,'ece1bf','bdcdc9']),roll=.236)
 solid(0,0,.51,.46,0,1.08)
with model('watering'):
 solid(.094,0,.517,.295,.068,.387)
 cyl(0,.063,0,.144,.235,jade,.155)
 post((.074,.12,0),(.342,.322,0),.057,jade,.033)
 for i in range(12):
  def hand(j):return (cos(pi*j/12)*.121,.296+.184*sin(pi*j/12),0)
  post(hand(i),hand(i+1),.016,jade)
 post((.336,.319,0),(.373,.352,0),.041,iron,.066)
with model('crate'):
 for s in [-1,1]:
  for j in range(3):
   box(0,.056+j*.087,.202*s,.608,.07,.025,oak)
   box(.298*s,.056+j*.087,0,.029,.071,.389,oak)
  for q in [-1,1]:box(s*.269,.139,q*.179,.031,.278,.032,wood)
 for j in range(13):
  x=U(-.218,.222);z=U(-.123,.117);y=U(.17,.286)
  ball(x,y,z,.071,.077,.072,pick(['efac36','ec9741','e5b447','ee8f3e']),8,4)
  cyl(x,y+.057,z,.009,.025,jade)
 solid(0,0,.615,.425,0,.33)
with model('backpack'):
 corner(0,.238,0,.321,.427,.169,coat('334868',fabric),.051)
 corner(0,.153,.1,.291,.199,.053,'3f5874',.031)
 box(0,.232,.13,.253,.016,.009,'969896')
 box(0,.373,.092,.091,.057,.008,'e2d4ad')
 for s in [-1,1]:
  post((s*.098,.399,-.064),(s*.093,.263,-.179),.022,iron)
  post((s*.093,.263,-.179),(s*.116,.061,-.069),.023,'30415d')
  box(s*.061,.447,0,.019,.077,.024,iron)
 box(0,.487,0,.142,.019,.025,iron)
with model('dailyBooks'):
 for j in range(3):
  c=['44697e','be7c61','e0bb77'][j];a=.124*sin(j*2.22)
  for v in [0,.038]:box(0,.004+j*.044+v,0,.201,.006,.274,c,a=a)
  box(0,.024+j*.044,0,.19,.033,.261,ivory,a=a)
  box(-.095,.023+j*.044,.095*sin(a),.012,.038,.279,c,a=a)
 for i in range(3):box(0,.135,-.091+i*.013,.13,.002,.006,'874b37',a=-.116)
with model('potBlue'):
 cyl(0,.002,0,.063,.139,coat('4c7f8e',porcelain),.092,19)
 cyl(0,.126,0,.097,.024,coat('346678',porcelain),n=19)
 spray(0,.204,0,.133,.122,greens,93)
with model('smallLamp'):
 cyl(0,.003,0,.119,.037,'416455',n=22)
 cyl(0,.04,0,.013,.293,gold)
 cyl(0,.309,0,.071,.063,gold,.019)
 cyl(0,.269,0,.143,.137,'ffeebd',.094,26)
 cyl(0,.267,0,.149,.014,'91694a',n=26)
 cyl(0,.405,0,.096,.011,'91694a',n=26)
