"""Secondary cast made for the seats in the two school rooms.
Rest pose faces +Z. Zero is the seat plane, not a guessed hip height.
Only the four named residents belong to the life simulation.
"""
def notesOnDesk(index):
 # The desk is .291 m above the chair, its nearest edge is at z=.2775.
 hue=['bc7d57','6c8399','589587','d4ad6f'][index%4]
 corner(0,.296,.509,.346,.01,.221,hue,.009)
 for q in [-1,1]:
  x=.084*q
  box(x,.305,.51,.163,.01,.211,'f4f2e0',roll=-q*.023)
  for k in range(13):
   z=.429+.0132*k
   box(x,.312,z,.142,.0007,.0007,'b3bcbb')
   if q<0 and k<8 or q>0 and k<11:
    for j in range(2+(k*13+index)%3):
     box(q*.145-q*j*.034,.3126,z+.005,.028,.0005,.0046,'7b8790' if k%7 else 'b27060')
 for k in range(5):
  z=.421+k*.041
  post((-.006,.313,z),(.006,.313,z),.0014,'8a8679',n=5)
 # Pencil case zipped up in the far corner.
 if index%3:
  corner(-.168,.311,.671,.184,.04,.073,['42687c','a36c50','578781'][index%3],.017)
  box(-.167,.331,.67,.171,.005,.009,'e2d1ae')
  box(-.218,.334,.67,.017,.008,.015,brass)
 else:
  for k in range(2):post((-.218,.296,.689-.019*k),(-.06,.296,.681-.015*k),.0045,hue)
def schoolMeal(index):
 start=len(P.v)
 # The dining table is slightly lower, and wider. Eat while facing the
 # person opposite. Dishes belong to their diners, not to the empty tables.
 c=['8e5b46','52625b','aa6a4a'][index%3]
 corner(0,.259,.552,.441,.014,.358,c,.019)
 corner(0,.266,.552,.425,.008,.342,'d9b38a',.013)
 for q in (-1,1):
  x=.123*q
  cyl(x,.27,.62,.043,.012,'cec9a4',n=14)
  cyl(x,.28,.62,.046,.055,'f3f0dd' if q==1 else '65423c',.08,16)
  cyl(x,.33,.62,.076,.009,'f1ebd6' if q==1 else 'a56639',n=16)
  if q==1:
   ball(x,.339,.62,.069,.026,.069,'f8f4e0',12,5)
   for k in range(5):ball(x+.021*sin(k*7),.366,.62+.021*cos(k*7),.004,.0023,.0016,'67504a',6,4)
  else:
   for k in range(6):ball(x+.034*sin(k),.34,.62+.033*cos(k),.013,.005,.008,'819954',7,4)
 corner(.024,.283,.451,.297,.022,.122,'e9dbba',.022)
 for k in range(3):
  x=.051*k
  ball(x,.306,.448,.036,.024,.042,['ae622e','c28040','dcaa59'][(index+k)%3],9,6,.116)
 for k in range(5):ball(-.082+.015*sin(k*5),.305,.451+.025*cos(k*5),.017,.016,.013,['648948','93aa59','dd7e44'][k%3],7,5)
 cyl(.196,.253,.467,.032,.086,'628c87',.041,14)
 cyl(.196,.337,.467,.036,.003,'8f7b46',n=14)

 # Centre on the real 744.5 mm tabletop and the 458 mm chair pad.
 for j in range(start,len(P.v)):
  u,v,h=P.v[j];P.v[j]=(u,v,h+.0125)

def schoolSlacks(index,c,lunch):
 # Under a classroom desk there is only 101 mm between seat and steel
 # book shelf. Taper from the thigh to a knee below the shelf lip.
 for q in [-1,1]:
  x=(.071 if lunch else .092 if index%2 else .079)*q
  ankle=.291+.034*sin(q*index+1.56)
  clothFold([(q*.081,.067,-.043,.081,.066,0),(q*.085,.072,.089,.084,.072,.024),
   (q*.092,.058,.187,.079,.067,.042),(x,.029,.291,.069,.062,.078),
   (x,.02,.328,.066,.061,.266),(x,.008,.349,.064,.061,.67),
   (x,-.012,.356,.06,.063,1.11),(x,-.041,.354,.06,.062,1.451),
   (x,-.107,.339,.062,.063,1.582),(x,-.154,.334,.056,.059,1.612),
   (x,-.308,ankle,.049,.052,1.616),(x,-.324,ankle,.055,.054,1.597),
   (x,-.344,ankle,.051,.05,1.622),(x,-.36,ankle,.053,.054,1.611)],c,12)
  foot=-.465 if lunch else -.453
  post((x,-.316,ankle),(x,foot+.049,ankle),.041,'343a43',.037,n=10)
  corner(x,foot+.013,ankle+.047,.111,.026,.232,'46566a',.042)
  ball(x,foot+.054,ankle+.046,.054,.036,.112,'ede7d6',14,6)
  ball(x,foot+.075,ankle-.002,.052,.046,.068,'e8e4d5',11,6)
  for j in [-1,1]:
   post((x+.049*j,foot+.064,ankle+.039),(x+.047*j,foot+.039,ankle+.077),.009,'536a83',n=6)
  box(x,foot+.089,ankle+.062,.083,.013,.027,'809aa4',tilt=.29)

def cardigan(idx,uniform,skin,trim):
 # Shoulder darts, doubled collar, bow or tie and the three visible buttons.
 taper([(.002,.122,.102,-.021),(.066,.159,.127,-.016),(.103,.168,.128,-.014),
  (.135,.158,.121,-.016),(.149,.16,.119,-.016),(.204,.139,.115,-.003),
  (.268,.134,.109,.011),(.318,.132,.095,.027),(.384,.139,.093,.043),
  (.457,.157,.11,.051),(.498,.172,.102,.052),(.53,.156,.091,.057),
  (.545,.126,.079,.059),(.561,.068,.068,.06)],uniform,22)
 post((0,.507,.059),(0,.67,.086),.047,skin,.044,n=12)
 for q in (-1,1):
  # Cuffs, collar points, shirt opening and tie lie on successive
  # curved layers; otherwise the jacket punches through at the shoulders.
  P.geo([(0,.557,.149),(q*.081,.534,.143),(0,.457,.166),(q*.035,.46,.163),(0,.403,.149)],
    [(0,1,2),(1,3,2),(2,3,4)],'f4eee5')
  P.geo([(q*.046,.581,.112),(0,.546,.158),(q*.054,.508,.171),(q*.092,.537,.138),
    (q*.047,.547,.158)],[(0,1,4),(4,1,2),(4,2,3),(0,4,3)],'fffcee')
  # A wraparound collar closes at the nape rather than ending mid-air.
  P.geo([(q*.046,.581,.112),(q*.067,.576,.022),(q*.059,.543,-.029),
    (q*.114,.532,.035),(q*.092,.537,.138)],[(0,1,3,4),(1,2,3)],'f5f0e5')
  P.geo([(q*.084,.534,.133),(q*.118,.482,.137),(q*.071,.476,.158),(q*.087,.455,.151),(0,.359,.146)],
    [(0,1,2),(0,2,4),(2,3,4)],'39405b' if idx in (5,7) else tint(color(uniform),1.425))
  if idx%2:
   P.geo([(0,.505,.182),(q*.062,.528,.174),(q*.07,.474,.183),(q*.04,.419,.171),(q*.009,.425,.178)],
     [(0,1,2),(0,2,3,4)],trim,.811)
   post((0,.506,.182),(q*.049,.494,.186),.003,'d0b099',n=6)
  if q>0:box(.086,.405,.129,.051,.011,.008,tint(color(uniform),.451),a=.571)
 if not idx%2:
  P.geo([(0,.362,.158),(-.022,.392,.162),(-.009,.524,.181),(.009,.524,.181),(.022,.392,.162)],[(0,1,2,3,4)],trim)
  for j in range(4):box(0,.393+j*.031,.164+j*.0046,.026,.004,.001,'dfb897',tilt=.142,roll=-.448)
 ball(0,.518,.18,.019,.021,.014,trim,8,6)
 for j,(height,z) in enumerate([(.343,.139),(.274,.125),(.199,.114)]):
  ball(.005,height,z,.007,.008,.005,'c7a776',8,5)
  if j:post((-.01,height,z),(-.01,height+.069,z+.014),.002,tint(color(uniform),.531),n=4)

def elbowPose(idx,q,skin,shirt,lunch):
 # Palm down on the notebook on the left; right hand on a pencil or
 # chopsticks. The cuff follows the wrist instead of bending the nib.
 pen=q==-1
 colour=shirt
 h=.414 if lunch and pen else .334 if pen else .339 if not lunch else .313
 X=.081 if pen else .123
 z=.472 if pen else .436
 if not pen and lunch:
  X=.202;z=.398
 dy=.016 if lunch and pen else -.007 if lunch else .034
 with cutout(43 if pen else 40):
  clothFold([(.122*q,.523,.059,.038,.044,1.371),(.157*q,.504,.068,.059,.07,1.215),
   (.172*q,.476,.076,.063,.077,1.13),(.193*q,.393,.132,.057,.064,.996),
   (.197*q,.34+dy,.177,.053,.059,.834),(.201*q,.314+dy,.201,.055,.062,.651),
   (.202*q,.303+dy,.22,.05,.055,.473),(.206*q,.298+dy,.244,.057,.059,.294),
   (.194*q,.297+dy,.267,.055,.056,.149),((X+.071)*q,(h+.305+dy)*.5,z-.129,.051,.05,.089),
   ((X+.052)*q,h-.005,z-.104,.047,.048,.018),((X+.04)*q,h-.003,z-.076,.044,.041,0)],colour,14)
  post(((X+.054)*q,h,z-.104),((X+.014)*q,h,z-.031),.028,skin,.026,10)
  post(((X+.04)*q,h-.002,z-.083),((X+.03)*q,h,z-.062),.043,white,.039,11)
  ball((X+.01)*q,h+.002,z-.017,.035,.023,.042,skin,12,8)
  if pen:
   for i in range(4):
    Y=h+.025-.012*i
    a=(-X-.015,Y,z-.012);b=(-X+.016,Y-.002,z+.019+.004*sin(i))
    post(a,b,.0085,skin,.0075,7);ball(*b,.007,.007,.008,skin,7,4)
   post((-X+.017,h+.016,z-.033),(-X+.024,h+.011,z+.011),.011,skin,.009,8)
  else:
   # Four fingertips resting on the sheet, or curled around the tea cup.
   for i in range(4):
    x=X+.026-.014*i
    start=(x,h,z-.006)
    if lunch:
     mid=(x+.02,h+.026-.014*i,z+.031)
     end=(.236+.002*i,h+.025-.013*i,.461)
    else:
     mid=(x-.007,h-.011,z+.024)
     end=(x-.021,.319,z+.045+.012*sin(i))
    post(start,mid,.009,skin,.008,7);post(mid,end,.008,skin,.006,7)
    ball(*end,.006,.006,.006,skin,7,5)
   post((X-.004,h,z-.021),(X-.037,h-.01,z+.009),.011,skin,.009,8)
   post((X-.037,h-.01,z+.009),(X-.046,h-.019,z+.034),.009,skin,.007,7)
  if pen and not lunch:
   # Tip rests on the leaf at .3126 m. Include a metal ferrule and cap.
   post((-.042,.313,.513),(-.05,.32,.501),.0013,'89694e',.0044,7)
   post((-.05,.32,.501),(-.138,.412,.391),.0046,['526b8e','ba5a47','d49e46'][idx%3],n=7)
   post((-.131,.405,.399),(-.14,.414,.389),.0051,'bac3b9',n=7)
   post((-.14,.414,.389),(-.145,.42,.382),.0051,'da8e72',n=7)
  if pen and lunch:
   for s in (-1,1):
    post((-.12,.478,.385+s*.009),(-.009,.365,.535+s*.003),.0042,'865735',.0024,7)
   ball(-.009,.367,.535,.014,.013,.014,'d78940',8,6)

def studentFace(idx,hairStyle,skin,hair,iris):
 start=len(P.v)
 travelHead(hairStyle,.731,skin,hair,0,0,True,lambda q:features(q,hair,iris))
 if idx in (1,4,7):
  for j in range(2):post((.074,.768+.01*j,.087),(.107,.73+.009*j,.047),.0032,'daa55b' if idx==1 else 'ae5965',n=6)
 if idx in (3,7):
  for j in range(14):
   v=[]
   for k in range(11):
    t=k/10
    for s in [-1,1]:
     a=j*.449+s*.393*(1-t**3*.95)
     x=(.052-.028*t)*cos(a)+.04*sin(t*5)
     v.append((x,.764-.239*t+.017*cos(j*2.46)*t*t,-.118-.119*t+(.047-.022*t)*sin(a)))
   P.geo(v,[(k,k+2,k+3,k+1) for k in range(0,20,2)],toneAt(hair,j))
  ball(0,.75,-.133,.047,.029,.032,'8e4352',10,7)
 # Lean just a little over the work; align the registered neck and eyelids.
 scale=1.061 if idx%2==0 else 1.094
 for j in range(start,len(P.v)):
  if P.tags[j]!=42:P.tags[j]=41
  u,v,h=P.v[j]
  P.v[j]=(u*scale,v*scale-.084,.712+(h-.731)*scale)

read('noon')

def schoolCast():
 variants=[
  (0,'efbca8','372e34','674239','3a455d','343c4d','783647'),
  (1,'edbfae','63403a','7a483e','ba9f82','413e50','853f48'),
  (7,'db9f81','33282a','885d48','536578','31404c','405679'),
  (4,'f5c9ba','43323c','674641','424f65','373e57','753c4f'),
  (3,'edb89b','513736','504248','dcd6c8','3e465a','833644'),
  (1,'f3b69c','3b323a','765741','d4b69b','343651','345578'),
  (9,'e1ac90','4e342b','716046','343a45','38373d','804349'),
  (1,'f6caba','342834','514057','eee2d1','3d4156','853f4e'),
 ]
 # Use actual chair transforms, including the offsets of the feet on
 # the two different floor finishes. Never sit on a lead or partner mark.
 seats=plan['schoolSeats']=[]
 for lunch in (False,True):
  for idx,(variant,skin,hair,iris,shirt,trousers,trim) in enumerate(variants):
   with model(('diner' if lunch else 'pupil')+str(idx)):
    with cutout(40):
     if lunch:schoolMeal(idx)
     else:notesOnDesk(idx)
     schoolSlacks(idx,trousers,lunch)
     cardigan(idx,shirt,skin,trim)
    for q in [-1,1]:elbowPose(idx,q,skin,shirt,lunch)
    studentFace(idx,variant,skin,hair,iris)
 desks=[item for item in plan['items'] if item[0]=='classChair' and item[2]>3]
 assert len(desks)==3*5*6
 # All three classes share joinery, not a seating order.
 rng=random.Random(12280)
 for room in range(3):
  order=list(range(8))
  used={}
  for r in range(5):
   for k in range(6):
    if k not in pupilsAt[r]:continue
    # Avoid repeating the same face twice in a line of sight across desks.
    adjacent={n for (R,K),n in used.items() if abs(R-r)+abs(K-k)<=2}
    choices=[n for n in order if n not in adjacent]
    idx=rng.choice(choices[:2])
    used[r,k]=idx
    order.remove(idx);order.append(idx)
    _,x,y,z,a=desks[room*30+r*6+k]
    seats.append(['pupil'+str(idx),x,y+.454,z,a+pi])
 # Lunch clusters. Leave the middle strip free for four cast members.
 cafeteria=[item for item in plan['items'] if item[0]=='chairA' and .047<item[2]<.049 and 16<item[1]<40 and -96<item[3]<-88]
 assert len(cafeteria)==12*6
 tables=[(0,[(1,3),(4,1)]),(2,[(2,7),(5,4),(1,5)]),(3,[(0,0),(3,2)]),
         (7,[(0,5),(3,3),(4,6)]),(8,[(2,1),(5,7)]),(11,[(0,4),(1,5),(3,0)])]
 for table,guests in tables:
  for pos,idx in guests:
   _,x,y,z,a=cafeteria[6*table+pos]
   seats.append(['diner'+str(idx),x,y+.458,z,a+pi])
 noonPeople(variants)
schoolCast()
