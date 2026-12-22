"""Aoniwa High. 80 x 14 m, two floors at 3600 mm, a working roof exit,
the same navigable flight geometry in Blender and the walking controller."""
seed_school=random.getstate();random.seed(15367)
read('academic')
read('schoolLife')
with model('shoeLockers'):
 # Steel banks with ventilation holes, brass numbering and pairs of indoor shoes.
 corner(0,.919,0,2.437,1.831,.449,'5f706d',.035,True)
 solid(0,.326,2.432,.229,.173,1.622)
 for j in range(6):
  for k in range(4):
   x=(j-2.5)*.391;y=.271+.432*k
   if (j+2*k)%7!=1:
    corner(x,y,.244,.379,.416,.042,pick(['bdd1c8','c5d5c8','cddacf']),.013)
    for t in range(3):box(x,y+.093+.021*t,.268,.187,.008,.009,'627670')
    box(x+.128,y+.018,.273,.043,.094,.016,'536963')
    box(x-.1,y-.096,.273,.103,.051,.009,ivory)
    box(x-.098,y-.097,.284,.054,.011,.014,'616356')
   else:
    for s in [-1,1]:
     corner(x+.072*s,y-.131,.357,.114,.098,.234,'eee4cd',.043)
     box(x+.072*s,y-.091,.412,.114,.036,.072,'537890')
    box(x,y-.209,.275,.379,.036,.41,'d7d0bf')
 corner(0,1.862,0,2.48,.046,.521,'718f87')
with model('drinkSink'):
 corner(0,.758,0,2.982,.186,.44,'ccd3c6',.053,True)
 for j in range(3):
  X=(j-1)*.871
  corner(X,.851,0,.717,.017,.371,'6d8c8a',.054)
  corner(X,.856,.008,.624,.013,.296,'bbc9bf',.047)
  post((X,.713,0),(X,.113,0),.034,'829196')
  post((X,.11,0),(X,.11,-.416),.033,'829196')
  post((X,.842,-.161),(X,1.138,-.161),.019,'829196')
  post((X,1.135,-.161),(X,1.136,.074),.019,'829196')
  cyl(X,1.092,.067,.021,.059,'829196')
  box(X,1.028,-.161,.167,.019,.041,'829196')
  box(X-.063,1.044,-.161,.028,.016,.024,jade)
with model('umbrellaRack'):
 for j in range(6):
  x=-.337+j*.134
  cyl(x,.037,0,.034,.629,pick([jade,iron,red,'4b686b']),.056)
  cyl(x,.629,0,.012,.186,iron)
  for k in range(8):
   def hook(n):return (x+.048-.048*cos(pi*n/8),.816+.059*sin(n*pi/8),0)
   post(hook(k),hook(k+1),.013,walnut,n=5)
 for s in [-1,1]:
  box(s*.419,.293,0,.036,.586,.362,iron)
  for k in range(3):box(0,.074+.223*k,.166*s,.856,.029,.031,iron)
 solid(0,0,.862,.373,0,.81)
with model('stairHand'):
 stairFlight(0,0,1.508,.4,.18,20)
 # This is the ascending flight, 20 treads, 180 rise, 400 going.
 for j in range(20):
  z=-.2-.4*j;h=.18*(j+1)
  box(0,h-.094,z,2.993,.19,.404,'b8b9ab')
  box(0,h-.021,z,2.988,.046,.407,'d8caad')
  box(0,h+.003,z+.171,2.957,.009,.052,'886c50')
  box(0,h-.076,z+.207,2.982,.066,.026,'859996')
  if j%2==0:
   for s in [-1,1]:
    box(1.396*s,h+.463,z,.044,.922,.05,'627976')
 box(0,1.664,-4,2.98,.248,8.741,'b4ae9f',tilt=.423)
 for s in [-1,1]:
  x=1.399*s
  for y,r,c in [(1.008,.044,wood),(.51,.021,'77918b'),(.271,.021,'77918b')]:
   post((x,y,0),(x,y+3.6,-8),r,c,n=8)
  solid(s*1.458,-4,.134,8,.005,4.725)
  for j in range(8):box(s*1.48,4.112,-.447-j,.039,1.023,.04,'738985')
  for h in [3.695,3.938,4.211,4.6]:box(s*1.48,h,-4,.067,.046,8,wood if h>4.57 else '7a958f')
  post((x,4.608,-8),(x,4.609,-8.289),.042,wood)
 for j in range(15):box((j-7)*.201,4.098,0,.042,1.03,.049,'7b948d')
 box(0,4.628,0,3.089,.079,.103,wood)
 box(0,3.749,0,2.969,.273,.169,'9aab9e')
 solid(0,0,3.013,.144,3.581,1.071)
with model('meshFence'):
 # Diamond chain link modelled from thin crossing strips, not an alpha plane.
 box(-.993,.829,0,.048,1.658,.057,staff)
 for h in [.041,1.616]:box(0,h,0,2.071,.041,.048,staff)
 for i in range(-10,11):
  a=i*.182
  for s in [-1,1]:
   u=max(-.772,-.989-a);v=min(.772,.989-a)
   if v-u<.016:continue
   x0=(a+u)*s;x1=(a+v)*s
   P.geo([(x0,.819+u,0),(x0+.012,.819+u,0),(x1+.012,.819+v,0),(x1,.819+v,0)],[(0,1,2,3)],'426662')
with model('roofTank'):
 for x in [-1.44,1.44]:
  for z in [-1.356,1.356]:
   box(x,1.094,z,.196,2.187,.194,'6c8886')
   box(x,.139,z,.446,.278,.447,'c3bdb2')
   post((x,0,z),(-x,1.957,z),.028,'718583')
   post((x,0,z),(x,1.957,-z),.031,'768d89')
 corner(0,2.021,0,3.841,.214,3.65,staff)
 corner(0,3.089,0,3.434,1.93,3.112,'dddac7',.143)
 for j in range(3):
  for s in [-1,1]:
   box(0,2.263+j*.809,1.543*s,3.322,.071,.088,'839892')
   box(s*1.71,2.263+j*.809,0,.081,.071,3.131,'839892')
   box((j-1)*.968,3.084,1.542*s,.066,1.624,.078,'829196')
 for q in range(13):box(-1.113,.223+q*.336,1.963,.576,.034,.047,iron)
 for q in [-1,1]:box(-1.113+q*.248,2.227,1.969,.051,4.561,.054,iron)
 box(.272,4.106,.063,.756,.113,.697,'8e9088')
 solid(0,0,3.742,4.077,0,4.432)
read('skydeck')
def rooftop():
 y=7.2
 roofLab(y+.018)
 for Z in [-13.934,-.078]:
  box(0,y+.268,Z,80,.531,.234,'c6c4b6')
  box(0,y+.563,Z,80,.083,.342,'8a9b96')
  solid(0,Z,80,.218,y,2.249)
  for j in range(40):attach('meshFence',-39+j*2,y+.604,Z)
 for X in [-39.912,39.912]:
  box(X,y+.264,-7,.196,.528,14,'c6c4b6')
  solid(X,-7,.245,14,y,2.219)
  for j in range(7):attach('meshFence',X,y+.534,-1-j*2,pi/2)
 for j in range(20):box(-38+4*j,y+.011,-7,.033,.007,13.897,'84918e')
 for j in range(4):box(0,y+.011,-1.847-j*3.363,79.554,.008,.039,'879391')
 attach('roofTank',-33.381,y+.031,-9.518)
 for k in range(6):
  X=-25.491+k*2.831
  corner(X,y+.655,-11.829,2.273,1.297,1.614,'c9ccc4',.048,True)
  for j in range(8):box(X,y+.269+.105*j,-11.012,1.916,.049,.043,'778783')
  for s in [-1,1]:
   cyl(X+s*.539,y+1.298,-11.843,.454,.048,'455657',n=24)
   for a in range(6):box(X+s*.536,y+1.351,-11.84,.916,.014,.015,'bcc2ba',a=a*pi/6)
 box(-19.44,y+.163,-10.349,15.68,.332,.317,'a9b3ae',True)
 # Roof stair enclosure: a real opening on the south side, no teleport trigger.
 for X in [28.947,33.074]:
  box(X,y+1.568,-7,.207,3.147,9.397,'d5d3c2',True)
  box(X,y+3.12,-7,.299,.275,9.613,'557770')
 box(31,y+1.563,-11.736,4.389,3.123,.213,'d5d3c2',True)
 box(31,y+3.237,-7.002,4.832,.196,10.079,'6b9088')
 box(31,y+2.862,-2.409,4.031,.602,.197,ivory)
 for s in [-1,1]:box(31+s*1.769,y+1.564,-2.397,.539,3.082,.21,staff,True)
 board('屋 上',31,y+2.876,-2.282,1.427,.411,staff)
 attach('tvMast',32.256,y+3.34,-9.327)
 for j in range(3):
  X=-6.979+j*8.016
  attach('bench',X,y+.021,-4.261)
  attach('streetPlanter',X+1.869,y+.02,-4.28)
  attach('pot1',X-1.424,y+.018,-4.231)
 attach('backpack',-6.729,y+.471,-4.211,-.254)
 attach('dailyBooks',-7.292,y+.507,-4.287)
 attach('bottle',-6.32,y+.506,-4.174)
 for j in range(3):
  X=15.262+j*3.262
  attach('bench',X,y+.018,-9.916,pi)
  attach('streetPlanter',X,y+.014,-11.256)
 attach('watering',18.793,y+.019,-11.811)
def frontage(level):
 y=3.6*level
 for j in range(20):
  x=-38+4*j
  for z in [-14,0]:
   if not level and z<0 and x==30:
    box(x,2.969,z,4,1.01,.226,ivory)
    for s in [-1,1]:
     box(x+s*1.634,1.251,z,.719,2.519,.239,staff,True)
     door('classSlider',x+s*.551,0,z+.139,1.071,0 if s>0 else pi)
     door(pane(.984,1.097),x+s*.551,1.68,z+.136,1.071,0 if s>0 else pi)
    board('体育館 へ',x,2.733,z+.193,1.931,.406,staff)
    box(x,2.327,z,2.713,.29,.226,staff)
    continue
   if not level and z==0 and abs(x)<4:
    box(x,2.959,z,4,.897,.226,ivory)
    continue
   box(x,y+.457,z,4,.914,.224,'dcdacb')
   box(x,y+3.109,z,4,.694,.212,'deddd2')
   solid(x,z,4,.226,y,3.436)
   panes(x,y+1.836,z,3.842,1.86,staff)
   box(x-1.958,y+1.74,z,.158,3.469,.249,'d2cdbb')
   box(x,y+2.831,z,4,.097,.573,'b5c1b3')
   box(x,y+.792,z,4,.077,.267,'94a69c')
   if z<0:
    for q in [-1,1]:attach('pleat',x+q*1.773,y,z+.149,0 if q<0 else pi)
    box(x,y+2.822,z+.199,3.941,.069,.061,'607974')
    glow(x,y+1.699,z+.168,4.861,.798,1)
   else:
    glow(x,y+1.75,z+.058,3.627,.394,1)
    if j%2==0:box(x-1.922,y+1.792,.191,.351,3.555,.411,'d1cdbf')
  attach('schoolLight',x,y+3.234,-1.701)
 for h in [.098,3.411]:
  if level or h>1:box(0,y+h,.142,80,.181,.327,'6f948e')
  else:
   for s in [-1,1]:box(s*22,y+h,.142,36,.181,.327,'6f948e')
  if level or h>1:box(0,y+h,-14.107,80,.166,.326,'729b94')
  else:
   box(-5.68,y+h,-14.107,68.64,.166,.326,'729b94')
   box(35.68,y+h,-14.107,8.64,.166,.326,'729b94')
 for k in range(11):box(0,y+.017,-.133-.297*k,79.734,.008,.014,'a6957d')
 # Painted guide stripe and a bronze strip just below the doors.
 for z in [-.571,-2.794]:box(0,y+.022,z,79.737,.01,.042,'8e9d8d')
 for s in [-1,1]:
  box(s*39.9,y+1.705,-7,.213,3.409,14,'edead7',True)
  box(s*39.591,y+.179,-7,.124,.397,13.761,'9ea396')
def schoolRoom(level,index,unit,title,x,w,gate):
 # X is measured from the wing centre. Partitions are full-height.
 y=3.6*level;z=-3.412
 box(x+w/2,y+1.691,-8.676,.146,3.393,10.574,'eee6d1',True)
 for X0,X1 in [(x-w/2,gate-1.09),(gate+1.09,x+w/2)]:
  mid=(X0+X1)/2;B=X1-X0
  assert B>.427
  box(mid,y+.586,z,B,1.172,.166,'ded8c3')
  box(mid,y+2.942,z,B,.892,.149,'e4dec9')
  solid(mid,z,B,.151,y,3.42)
  panes(mid,y+1.829,z,B-.083,1.359,'975b3f')
  for h in [.136,1.026,2.546]:box(mid,y+h,z,B,.077,.211,wood)
  for k in range(round(B/.128)):box(X0+(k+.5)*.128,y+.574,z+.093,.12,.78,.021,coat(pick(['bb926a','bc9566','b48961']),grainY))
  if B>3.214:
   exhibits=('schoolMeals','bulletin','schoolAgenda','schoolClubs','schoolPrints') if level==0 else ('schoolAgenda','schoolPrints','schoolClubs','bulletin','schoolPrints')
   if B>8 and mid>gate:attach('schoolClubs',mid,y+.136,z+.152)
   else:attach(exhibits[index],mid,y+.136,z+.152)
 for s in [-1,1]:
  box(gate+s*1.088,y+1.354,z,.113,2.711,.195,wood)
  a=0 if s>0 else pi
  door('classSlider',gate+s*.523,y+.021,z+.131,1.049,a)
  door(pane(.984,1.097),gate+s*.523,y+1.698,z+.129,1.049,a)
 box(gate,y+2.893,z,2.223,1.122,.178,ivory)
 board(title,gate,y+2.736,z+.139,1.772,.432,'315e58')
 blade(''.join(title.split()),gate+1.583,y+2.509,z+.048,staff)
 attach(unit,x,y+.013,-8.702,-pi/2 if unit=='homeroom' else 0)
 if unit=='homeroom':
  attach(('chalkWords','chalkWaves','chalkLeaves')[index-1],x+5.153,y+.036,-8.702,-pi/2)
with model('schoolWing'):
 for level in range(3):
  y=level*3.6
  def slab(x,z,w,d):
   box(x,y-.104,z,w,.206,d,'c8c6b9')
   box(x,y,z,w,.012,d,'d7cbb3' if level<2 else 'a7b5b6')
  if not level:slab(0,-7,80,14)
  else:
   gap=27 if level==1 else 31
   slab((-40+gap-1.5)/2,-7,40+gap-1.5,14)
   slab((40+gap+1.5)/2,-7,40-gap-1.5,14)
   for z in [-1.5,-12.5]:slab(gap,z,3,3)
  if level==2:
   rooftop();continue
  frontage(level)
  rooms=[('libraryRoom','図 書 室',-28,24,-28),('homeroom','二年Ａ組',-10.6667,10.6666,-8),('homeroom','二年Ｂ組',0,10.6666,2.717),('homeroom','二年Ｃ組',10.6667,10.6666,13.267),('photoClub','写真部',20,8,20)] if level else [
   ('messHall','食　堂',-28,24,-28),('medRoom','保 健 室',-10.6667,10.6666,-8),('staffRoom','職 員 室',0,10.6666,0),('broadcastRoom','放送室',10.6667,10.6666,11.3),('artRoom','美 術 室',20,8,20)]
  for i,t in enumerate(rooms):schoolRoom(level,i,*t)
  if not level:
   for s in [-1,1]:
    for j in range(3):attach('shoeLockers',s*(5.781+j*2.456),.014,-.564,pi)
    attach('umbrellaRack',s*3.729,.016,-.522)
    attach('pot1',s*3.342,.01,-.618)
    attach('potBlue',s*7.312,1.921,-.672)
    attach('potBlue',s*9.614,1.921,-.672)
    attach('gardenLight',s*3.702,2.27,.217)
   corner(0,.013,-.329,6.729,.024,1.097,staff)
   for j in range(24):box((j-11.5)*.272,.027,-.329,.029,.005,1.06,'7c9a8c')
   pad(0,-.329,6.733,1.118,.027)
  for X in [-19.678,17.341]:attach('drinkSink',X,y+.031,-.447,pi)
  attach('waterStation',-37.381,y+.023,-.589,pi)
  attach('pot1',26.132,y+.012,-.628)
  attach('roundClock',-14.066,y+2.943,-3.212)
  box(36.432,y+1.655,-7.26,6.851,3.321,7.692,'e8e4d6',True)
  board('階 段',35.76,y+1.918,-3.307,1.336,.453)
  attach('schoolLight',27+level*4,y+3.239,-12.227)
  # Directional level signage, sightlines and clear landings at both ends.
  board('２Ｆ' if not level else '屋 上',27+level*4,y+2.997,-13.734,1.271,.372,staff)
  attach('stairHand',27+level*4,y,-3 if not level else -11,0 if not level else pi)
  plan['steps'].append([83+level*4,-87,-95,y,1 if not level else -1])
 box(0,3.421,1.774,10.155,.301,4.12,'507975')
 for s in [-1,1]:
  box(s*4.39,1.671,3.372,.422,3.359,.429,'d4cdb9',True)
  box(s*4.39,.47,3.372,.482,.945,.471,'778f89')
  for j in range(4):
   k=s*(16.367+6.869*j)
   solid(k,.511,.173,.173,0,7.246)
   post((k,.004,.511),(k,7.246,.511),.073,'718681')
   for t in range(5):cyl(k,.552+t*1.453,.511,.09,.063,'495b60')
 for x in [-3.182,0,3.182]:attach('schoolLight',x,3.219,2.113)
 board('青 庭 高 等 学 校',0,3.755,3.911,6.414,.983,staff)
place('schoolWing',56,0,-84)
plan['floors'].append([16,96,-98,-84])
read('campus')
random.setstate(seed_school)
