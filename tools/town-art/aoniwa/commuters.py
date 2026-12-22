"""Small, anonymous figures seen through the local train windows.
Sitting surface is y=0, aisle is +Z. These are part of the carriage,
not cast members, and have no link to schedules, memory or game events.
"""
def taper(rings,tone,n=18):
 # Ring = y, horizontal radius, depth radius, fore/aft centre.
 points=[];polys=[]
 for k,(y,a,b,z) in enumerate(rings):
  for i in range(n):
   t=i*2*pi/n
   points.append((a*sin(t),y,z+b*cos(t)))
   if k:
    u=k*n+i;v=k*n+(i+1)%n
    polys.append((u-n,v-n,v,u))
 polys.extend([tuple(reversed(range(n))),tuple(range(n*(len(rings)-1),n*len(rings)))])
 P.geo(points,polys,tone,.78)
def travelHead(variant,height,skin,hair,tilt,pan,gaze,eyes=None):
 start=len(P.v)
 shade='533434';iris='312b34'
 taper([(-.114,.019,.027,.041),(-.096,.048,.048,.03),(-.069,.071,.072,.016),
        (-.04,.084,.088,.002),(.004,.09,.092,-.001),(.049,.087,.091,-.002),
        (.095,.064,.064,-.006),(.113,.021,.029,-.011)],skin,24)
 for q in [-1,1]:
  ball(q*.085,-.026,-.016,.013,.022,.014,skin,8,6)
  if eyes:eyes(q)
  else:
   # Eyelids, near iris and brow. Keep the planes clean at platform distance.
   H=-.027
   for i in range(9):
    def lid(j,d,w):
     t=j/9;x=q*(.017+.038*t)
     u=math.sqrt(max(.01,1-(x/.089)**2))
     return (x,H+(.004 if gaze else -.004)*sin(t*pi)+w+.003*t,.003+.09*u+d)
    post(lid(i,.0016,0),lid(i+1,.0016,0),.0029,iris,n=5)
    post(lid(i,-.001,.022),lid(i+1,-.001,.022),.002,hair,n=4)
   if gaze:
    ball(q*.035,-.03,.087,.016,.009,.004,'f4e7d1',10,6)
    ball(q*.035,-.028,.09,.01,.011,.004,iris,10,6)
    ball(q*.033,-.025,.094,.0022,.002,.002,ivory,6,4)
  if variant in (0,3,5):
   for j in range(15):
    def ring(j):
     a=2*pi*j/15
     return (q*(.041+.03*cos(a)),-.031+.019*sin(a),.101-.009*cos(a))
    post(ring(j),ring(j+1),.0019,'51443a',n=4)
   post((q*.07,-.025,.092),(q*.089,-.013,.001),.002,'604639',n=5)
   post((q*.012,-.026,.109),(0,-.023,.104),.0019,iron,n=5)
 if eyes:
  P.geo([(-.006,-.058,.088),(.006,-.058,.088),(0,-.049,.097),(0,-.032,.088)],[(0,2,3),(1,3,2),(0,1,2)],skin,.95)
 else:post((0,-.043,.085),(0,-.056,.098),.0083,'e2ab8b',.0038,7)
 for j in range(6):
  x=(j-3)*.004
  post((x,-.076+x*x*12,.086),(x+.004,-.076+(x+.004)**2*12,.086),.0016,'945554',n=5)
 # A chestnut crown, layered fringe and sideburns rather than a cap sphere.
 bob=variant in [1,4,6]
 locks=len(P.v)
 for i in range(27):
  t=i*2*pi/27;t1=t+2*pi/27
  def fringe(a,p,edge=0):
   crown=max(0,cos(a))
   end=(1.96+.24*(1-cos(a))-.77*crown**2+.074*cos(9*a+variant))*p
   d=sin(end)*(1+.035*sin(11*a+variant)+edge)
   return (.103*sin(a)*d,.006+.127*cos(end),-.011+.116*cos(a)*d)
  v=[];f=[]
  for j in range(9):
   v.extend([fringe(t,j/8),fringe(t1,j/8)])
   if j:f.append((j*2-2,j*2-1,j*2+1,j*2))
  P.geo(v,f,hair,.57)
  if cos(t+.103)<.39 and not eyes:
   tip=-.137-(.087 if bob else .002)+.014*sin(7*t)
   x,z=.111*sin(t+.127),-.006+.108*cos(t+.127)
   points=[fringe(t,.8),fringe(t1,.8),(.108*sin(t1),-.113,-.007+.129*cos(t1)),(x,tip,z),(.108*sin(t),-.111,-.007+.129*cos(t))]
   P.geo(points,[(0,1,2,4),(4,2,3)],toneAt(hair,i))
 for j in range(13):
  u=j/12;a=-1.33+u*2.529
  curl=.106+(.102 if variant%2 else .031)
  le=.107+.017*cos(j*2.84+variant)
  if j in (0,1,12):le+=.065
  v=[]
  for k in range(7):
   t=k/6;w=.143*(1.-t**3)
   b=a+.413*(1-t)-curl*t
   radius=.051+.069*math.sin((.043+t)*1.981)
   for r in (-1,1):
    angle=b+r*w
    v.append((radius*.901*math.sin(angle),.112-le*t,-.006+radius*math.cos(angle)))
  P.geo(v,[(k,k+1,k+3,k+2) for k in range(0,12,2)],toneAt(hair,j),.718)
 if eyes:
  # Silhouette locks. Cross-sections twist under the ear and narrow to a
  # point, rather than reading as tubes from the side or against the sky.
  for j in range(29):
   a=.898+(pi-.898)*j/14
   v=[];f=[]
   side=1 if a<pi else -1
   front=max(0,cos(a))
   le=(.166+.035*cos(variant*.792) if bob else .085)+.016*sin(5.71*a)+.013*cos(j*3.17)
   if not bob:le*=1.-.374*front
   for i in range(10):
    t=i/9
    phase=.082*(j+variant)*t
    w=.172*(1.-.91*t**5)
    r=.113+.008*sin(t*5.871+phase)+.006*sin(j*5.26)
    for k in (-1,0,1):
     b=a+w*k+.062*side*t+.065*sin(4.325*t+.321*j)
     depth=r+.005*(1-abs(k))-.014*(1.-t)**3
     v.append((depth*.966*sin(b),.063-(le+.063)*t,-.01+depth*1.123*cos(b)-.023*t))
    if i:
     for k in (0,1):
      p=3*i+k
      f.append((p-3,p-2,p+1,p))
   P.geo(v,f,toneAt(hair,j+variant),.765)
  if variant in (2,6):
   for i in range(locks,len(P.v)):
    x,z,h=P.v[i];factor=1.-.257*min(1,max(0,(h-.013)*30))
    P.v[i]=(factor*x,z*factor,h*factor)
 elif bob:
  for j in range(15):
   a=.967+j*.305
   root=Vector((.098*sin(a),-.071,-.016+.114*cos(a)))
   end=Vector((.093*sin(a+.116),-.178+.018*cos(j*1.662),-.013+.119*cos(a+.116)))
   post(root,end,.03,toneAt(hair,j+2),.017,n=7)
 if variant==4:
  # Hair knot and a thin red band.
  ball(0,.059,-.118,.055,.052,.055,hair,13,9)
  post((0,.037,-.104),(0,.056,-.129),.049,'9b443f',n=14)
 if variant==2:
  # Pull the fringe under the cap band, including for the driver.
  for j in range(locks,len(P.v)):
   x,z,h=P.v[j];s=1.-.176*min(1,max(0,(h-.019)/.022))
   P.v[j]=(x*s,z*s,h)
  taper([(.036,.109,.119,-.009),(.098,.102,.111,-.014),(.128,.071,.072,-.022),(.139,.012,.02,-.025)],'415866')
  taper([(.038,.112,.122,-.009),(.052,.112,.123,-.008),(.055,.109,.12,-.009)],'344555',24)
  ball(0,.043,.096,.111,.009,.086,'3e5661',18,6)
  box(0,.08,.105,.067,.029,.007,'d9bb7c')
 if variant==6:
  taper([(.035,.119,.128,-.013),(.111,.093,.107,-.019),(.121,.081,.093,-.017)],'d2b07b')
  cyl(0,.045,-.011,.118,.039,'875244',.11,24)
  ball(0,.042,-.012,.181,.011,.189,'e0c896',24,6)
 # Pitch the whole head toward a book or the view, never individual features.
 for j in range(start,len(P.v)):
  x,Z,Y=P.v[j];z=-Z
  u=sin(tilt)*Y+cos(tilt)*z
  P.v[j]=C((x*cos(pan)+sin(pan)*u,height+Y*cos(tilt)-z*sin(tilt),.026+u*cos(pan)-x*sin(pan)))
  if not eyes:P.tags[j]=34+variant*.023
def toneAt(h,i):
 return tint(color(h),1.196 if i%4==1 else 1 if i%4 else .827)
def clothFold(sections,c,n=15):
 # Paired rings pass through the knee or elbow; there is no separate
 # cylinder cap, which would leave a sharp, sawtooth shadow at the bend.
 points=[];polys=[]
 for j,(x,y,z,r,h,roll) in enumerate(sections):
  for k in range(n):
   t=2*pi*k/n
   b=h*cos(t)
   points.append((x+r*sin(t),y+b*cos(roll),z+b*sin(roll)))
   if j:
    a=j*n+k;d=j*n+(k+1)%n
    polys.append((a-n,d-n,d,a))
 P.geo(points,polys,c,.816)
def commuter(i,height,skin,hair,coatC,legs,accent,business):
 # Sitting bone to crown: 0.86–0.95 m. The 481 mm drop to the carriage
 # floor is the same as the guard at the ends of the bench.
 jacket=coat(coatC,fabric);trousers=coat(legs,fabric)
 readBook=business in ('book','paper')
 phone=business=='phone'
 nap=business=='nap'
 tie=i in [0,5]
 spread=.085 if i in [1,3,4,6] else .128
 # Hips and gently tapered trouser legs.
 for q in [-1,1]:
  x=spread*q
  clothFold([
   (q*.084,.076,-.038,.085,.073,0),(q*.092,.083,.11,.086,.081,.01),
   (q*.104,.081,.22,.081,.077,.02),(x,.074,.321,.075,.069,.13),
   (x,.066,.351,.074,.069,.451),(x,.051,.361,.073,.067,.817),
   (x,.024,.359,.068,.069,1.264),(x,-.029,.348,.064,.066,1.537),
   (x,-.084,.337,.069,.071,1.604),(x,-.147,.332,.063,.065,1.603),
   (x,-.307,.318,.051,.056,1.62),(x,-.321,.318,.056,.057,1.681),
   (x,-.341,.316,.051,.054,1.611),(x,-.353,.315,.055,.056,1.568),
   (x,-.37,.315,.055,.053,1.611)],trousers)
  post((x,-.347,.316),(x,-.433,.347),.042,'323035',.037,n=9)
  shoe='603c2d' if i%3==2 else '322e2f'
  corner(x,-.458,.397,.113,.039,.267,'2e292b',.046)
  ball(x,-.427,.401,.058,.043,.131,shoe,13,7)
  ball(x,-.391,.339,.061,.061,.087,shoe,10,7)
  box(x,-.392,.417,.089,.012,.023,'78665c')
 # Curved shirt. The chest rests forward of the cushion seam.
 y=height-.219
 taper([(.003,.132,.092,-.024),(.067,.176,.121,-.013),(.127,.185,.135,-.007),
        (.163,.163,.13,-.021),(.21,.146,.118,-.022),(.254,.149,.117,-.017),
        (y-.135,.166,.109,-.006),(y-.055,.189,.119,.002),
        (y,.175,.1,.003),(y+.046,.064,.066,.007)],jacket,22)
 post((0,y,.011),(0,height-.069,.015),.056,skin,.045,13)
 if tie:
  for q in [-1,1]:
   P.geo([(q*.097,y+.025,.065),(q*.042,y+.069,.057),(.006*q,y,.14),(.059*q,y-.081,.138)],[(0,1,2,3)],'f3f5ee')
  P.geo([(-.021,y,.14),(.021,y,.14),(.032,.297,.121),(0,.268,.125),(-.032,.297,.121)],[(0,1,2,3,4)],accent)
  ball(0,y,.137,.022,.021,.012,accent,8,5)
  frame(.102,y-.162,.088,.081,.096,.006,.008,'839497')
  box(.101,y-.159,.092,.078,.084,.008,coatC)
  box(.077,y-.105,.099,.011,.064,.009,accent)
 elif i in (1,3,6):
  # The two borders of a light linen cardigan.
  for q in [-1,1]:
   v=[(q*a,h,z) for a,h,z in [(.061,y+.036,.07),(.099,y+.011,.09),(.087,y-.059,.118),(.011,.334,.124),(.004,.376,.128),(.035,y-.041,.131)]]
   P.geo(v,[(0,1,2,5),(2,3,4,5)],accent)
  P.geo([(-.053,y+.011,.088),(.053,y+.011,.088),(.063,y-.055,.13),(0,.379,.133),(-.063,y-.055,.13)],[(0,1,2,4),(4,2,3)],'fff6eb')
  for j in range(4):ball(0,.221+j*.041,.113,.007,.007,.007,'e2ca9f',6,4)
 else:
  taper([(y+.006,.097,.091,.016),(y+.052,.089,.089,.009),(y+.073,.079,.077,.008)],accent,18)
  if i==2:
   box(.087,.438,.107,.094,.052,.014,accent)
   if business=='driving':
    box(.087,.438,.117,.091,.046,.004,'f5e9cd')
    box(.087,.451,.12,.09,.012,.004,'345a69')
    word('運転士',.087,.43,.125,.067,.019,'2c3845')
    for j in range(4):ball(0,.239+.081*j,.132,.007,.007,.004,'d6b981',7,4)
   box(0,.351,.108,.014,.383,.044,'574a47')
 # Objects are modelled at rest in the lap, rather than rigidly welded to the train wall.
 if readBook:
  W=.299 if business=='paper' else .238
  h=.243 if business=='paper' else .161
  Y=.334;z=.341
  for q in [-1,1]:
   x=q*W*.25
   cover='dfd9ca' if business=='paper' else accent
   box(x,Y,z,W*.5,h,.017,cover,a=.414*q,tilt=-.236)
   box(x,Y+.009,z-.013,W*.477,h-.012,.013,'fff3d8',a=.414*q,tilt=-.236)
   if business=='paper':
    for j in range(11):
     box(x,Y+.079-.016*j,z+.01+(.079-.016*j)*-.238,W*.399,.004,.003,'918b81',a=.414*q)
   else:
    for j in range(3):box(x,Y+.032-.011*j,z+.013-.004*j,W*.279,.006,.004,'e6d2b0',a=.414*q)
  post((0,Y-h*.5,z+.051),(0,Y+h*.5,z+.001),.01,cover)
 if phone:
  box(.018,.308,.319,.079,.153,.016,'3e474e',tilt=-.33)
  box(.018,.308,.308,.068,.129,.004,'aec6c7',tilt=-.33)
  ball(.039,.363,.312,.009,.009,.008,'252127',8,5)
 if not phone and not readBook and business!='driving':
  corner(0,.232,.242,.349,.20,.172,accent,.061)
  for q in [-1,1]:
   box(q*.136,.232,.329,.018,.192,.013,'654938')
   post((q*.094,.309,.293),(q*.094,.376,.249),.012,accent)
  box(0,.311,.333,.314,.023,.024,'9d7654')
  post((-.096,.379,.248),(.096,.379,.248),.012,accent)
 for q in [-1,1]:
  x=.192*q
  elbow=Vector((x,.222 if readBook else .202,.058))
  arm=Vector((q*.158,y-.038,.019))
  hand=Vector((q*(.128 if business=='paper' else .109),.298,.322)) if readBook else Vector((q*.048+.012,.289,.318)) if phone else Vector((q*.087,.367,.193))
  if business=='driving':hand=Vector((q*.157,.316,.387))
  wrist=hand.lerp(elbow,.146)
  sleeve=arm.lerp(elbow,.701)
  fore=elbow.lerp(wrist,.248)
  shoulder=[(.123*q,y+.018,.01,.042,.052,1.448),(.158*q,y+.001,.012,.053,.06,1.566),
   (arm.x,arm.y,arm.z,.066,.069,1.58),(*arm.lerp(elbow,.456),.062,.061,1.596),
   (*arm.lerp(elbow,.61),.065,.064,1.689),(*sleeve,.058,.059,1.693)]
  joint=[(*elbow.lerp(arm,.164),.054,.054,1.806),
   (*elbow,.054,.055,2.141),(*elbow.lerp(wrist,.089),.054,.054,2.688),
   (*fore,.052,.052,3.12)]
  if i in [0,2]:
   clothFold(shoulder,jacket)
   post(arm.lerp(elbow,.619),sleeve,.066,jacket,.063,14)
   clothFold([(*sleeve,.045,.045,1.612),*joint],skin)
   post(fore,wrist,.044,skin,.026,11)
  else:
   clothFold(shoulder+joint,jacket)
   post(fore,wrist,.052,jacket,.037,14)
   for k in range(2):
    at=elbow.lerp(wrist,.323+k*.113)
    post(at,at.lerp(wrist,.077),.053-k*.003,jacket,.048-k*.003,n=12)
   post(wrist.lerp(elbow,.08),wrist,.039,accent if i==4 else jacket,.038,13)
  post(wrist,hand,.027,skin,.029,10)
  ball(*hand,.027,.033,.031,skin,9,6)
  for j in range(4):
   p=hand+Vector((.017*q,.012*(j-1.5),.016))
   post(p,p+Vector((-.021*q,.001,.029)),.007,skin,.006,6)
 if tie:
  # The small briefcase sits under the knees, where people leave their feet free.
  corner(.014,-.317,.045,.418,.323,.145,'483b34',.038)
  box(.014,-.294,.117,.403,.019,.012,'97714e')
  for s in [-1,1]:box(s*.062,-.145,.041,.017,.044,.024,'5c4733')
  box(0,-.119,.043,.139,.021,.024,'755b43')
 travelHead(i,height,skin,hair,.297 if readBook else .316 if phone else .218 if nap else .073,
            .012 if business=='driving' else [.071,-.194,-.383,.389,.065,-.04,-.246][i],not nap)

garments=[
 (.819,'e9ba98','3d3336','d0dce3','465266','3a6277','paper'),
 (.757,'f0bfa9','653f36','bea75b','446056','8c3927','book'),
 (.792,'daa481','3c3635','45647c','615849','c8b083','case'),
 (.762,'e8b594','76716b','829084','656067','9b6440','case'),
 (.732,'f7ccb6','302a38','a27175','4f4361','efe0cc','nap'),
 (.802,'f0c8ab','423b44','c0cfca','303c49','6b373c','phone'),
 (.728,'f1c6a0','5b3c37','f5e5bb','99725b','537a7a','case')]
for i,style in enumerate(garments):
 with model('commuter'+str(i)):commuter(i,*style)
# Seat centres are shared with the eight-person benches of rollingStock.py.
# Keep empty bays for clear views through the two cars and across the station.
for cx,bay,s,seat,style in [
 (-9.6,-1,-1,1,3),(-9.6,-1,1,4,0),(-9.6,1,-1,0,6),(-9.6,1,-1,4,2),
 (-9.6,1,1,2,1),(-9.6,1,1,7,4),(9.6,-1,-1,0,0),(9.6,-1,-1,3,1),
 (9.6,-1,-1,6,5),(9.6,-1,1,2,4),(9.6,1,-1,2,6),(9.6,1,-1,7,2),
 (9.6,1,1,4,3)]:
 x=cx+bay*3.063-1.896+seat*.543
 trainPart('commuter'+str(style),x,1.611,.964*s,pi if s>0 else 0)

# Motorman faces down the track. Keep elbows inside the side sill and
# both hands on the handles, rather than draping them over a bag.
with model('commuterDriver'):
 commuter(2,.826,'e8b89b','372f2c','30445e','354057','dcb67b','driving')
trainPart('commuterDriver',18.293,1.732,-.807,pi/2)
with model('trainControls'):
 # Seat pedestal and driver's footrest, raised 123 mm above the aisle floor.
 corner(0,-.044,.012,.486,.099,.449,coat('385950',railSeat),.044)
 corner(0,.205,-.164,.473,.532,.097,coat('3e615e',railSeat),.044)
 cyl(0,-.602,-.014,.078,.55,iron,.073,12)
 box(0,-.549,.361,.514,.137,.371,'526163')
 for k in range(12):box(0,-.478,.206+.026*k,.478,.008,.007,'384345')
 box(0,-.187,.577,.709,.836,.138,'475655')
 box(0,.187,.488,.768,.083,.318,'354446')
 for s in [-1,1]:
  x=s*.157
  cyl(x,.22,.421,.065,.021,'91a3a0',n=14)
  post((x,.239,.419),(x,.324,.381),.021,'2d353e',.019,9)
  post((x-.043,.312,.382),(x+.043,.312,.382),.021,'363738',n=8)
  post((x,.296,.566),(x,.296,.531),.052,'81908b',n=20)
  post((x,.296,.561),(x,.296,.528),.044,'e3e1cd',n=20)
  post((x,.296,.523),(x+.02*s,.324,.523),.003,red,n=5)
 box(0,.294,.589,.731,.134,.071,'42534e')
 for j in range(6):box((j-2.5)*.028,.287,.545,.018,.024,.017,'e3af53' if j==2 else '9ca997')
 for i in range(2):
  box(0,.371+i*.023,.604,.713,.026,.103,'506361' if i==0 else '27363b')
trainPart('trainControls',18.293,1.732,-.807,pi/2)
trainPart('trainControls',-18.293,1.732,.807,-pi/2)
