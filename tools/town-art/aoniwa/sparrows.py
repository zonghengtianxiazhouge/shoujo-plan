"""Eurasian tree sparrows in the same survey as the paths and perches.
Dimensions in metres: a 15 cm body and a 22 cm open wingspan. The birds
perch in the exported .blend. Three animates them, never the life clock.
"""
with model('sparrow'):
 # The round chest, white collar and chestnut crown are readable at 4 m.
 rust='9c5830';umber='6e432b';buff='d1ab76';biscuit='e4cfab';inkBr='342923'
 ball(0,.052,-.007,.032,.031,.051,'8a5a38',16,9)
 ball(0,.044,.004,.029,.025,.046,biscuit,14,9)
 ball(0,.067,.022,.03,.019,.024,'f1e5d0',13,7)
 ball(0,.083,.027,.027,.026,.028,'86502f',16,10)
 ball(0,.091,.029,.028,.019,.028,rust,17,9)
 ball(0,.069,.044,.012,.014,.013,inkBr,11,6)
 post((0,.081,.051),(0,.08,.069),.008,inkBr,.0007,n=9)
 for q in (-1,1):
  ball(q*.019,.079,.028,.01,.015,.024,'f6e7cc',11,8)
  ball(q*.027,.077,.024,.004,.008,.007,'46322b',9,6)
  ball(q*.022,.085,.043,.006,.006,.008,'241f20',9,6)
  ball(q*.0266,.087,.047,.0014,.0016,.0015,'ffeece',6,4)
  ball(q*.024,.056,-.012,.011,.021,.039,umber,11,7)
  for j in range(6):
   u=Vector((q*(.026+.0017*j),.043+.005*j,-.001+.004*j))
   post(u,u+Vector((-.008*q,.011,-.069+.005*j)),.0053,[umber,buff,inkBr,umber,'7b4d2d','bd8c59'][j],.002,6)
  for j in range(2):
   post((q*.033,.047+.006*j,-.011),(q*.032,.063+.006*j,-.002),.0028,'ecd9b5',.002,6)
  # Tapered rear feathers; curled toes meet the deck at y=0.
  for j in range(3):
   x=q*(.0026+j*.005)
   box(x,.058-.0013*j,-.064,.006,.004,.053-.005*j,inkBr if j!=1 else '856648',tilt=.19)
  post((q*.013,.032,.002),(q*.011,.004,-.001),.0023,'935f42',.0016,6)
  for dx,z in [(-.005,.012),(.006,.011),(0,-.009)]:
   post((q*.011,.004,-.001),(q*.011+dx,.0013,z),.0015,'765440',.0006,5)
with model('sparrowFan'):
 # Separate hooked flight feathers, rotating around the shoulder at the origin.
 for i in range(10):
  a=-.218+.17*i
  length=.095-.003*i-.0011*(i-4)**2
  tip=Vector((length*cos(a),.006+.009*cos(2*a),-length*sin(a)-.009))
  delta=Vector((.006*sin(a),0,.006*cos(a)))
  root=tip*.19
  base=tip*.67
  P.geo([(0,0,0),root+delta*1.65,base+delta*1.34,tip,base-delta*1.28,root-delta*1.65],[(0,1,2,3,4,5)],['5a3b26','68462e','915b37'][i%3])
  post(base,tip,.0016,'ad8258',.0007,4)
  post(root,base,.004,'84502e',.0037,5)
  post(tip*.503,tip*.621,.004,'dfc899',n=5)
# One record supplies the initial pecking spot, the orientation and the
# return perch. Pick the perch against an actual placed mesh and transform
# its local frame. Relocating a bench also relocates its flock.
plan['sparrows']=[]
def roost(prop,X,Z,*birds):
 matches=[item for item in plan['items'] if item[0]==prop and math.hypot(item[1]-X,item[3]-Z)<.137]
 assert len(matches)==1,(prop,X,Z,matches)
 _,x,y,z,a=matches[0]
 ca,sa=cos(a),sin(a)
 def loc(u,h,v):return [x+u*ca+v*sa,y+h,z-u*sa+v*ca]
 for u,v,h,angle,p,q,l in birds:
  # The flight ends on top of the rail, not at a generic height in the air.
  plan['sparrows'].append([*loc(u,h,v),a+angle,*loc(p,l,q)])
roost('streetGate',-52,-33.632,
 (-.32,1.318,.025,.842,-1.133,0,1.606),
 (.241,1.148,.025,-1.125,1.133,0,1.353))
roost('gate',56,-37,
 (-.336,2.154,.004,.274,-4.639,.281,2.773),
 (.28,2.507,.004,-1.24,4.466,.084,2.773),
 (.972,2.173,.004,2.24,5.094,.016,2.773))
for x,z in [(-24.5,-29.34),(45.18,-29.36),(-11.2,30.63),(-42.33,14.713)]:
 roost('roadRail',x,z,
 # Keep the pecking foot on the flat of the pavement before the bevel.
 (-1.924,-.827,.008,.678,.61,0,.723),
 (-2.433,-.761,.008,-2.058,-.173,0,.723))
for x,z,h in [(-56.558,-15.94,-.006),(-12.567,43.357,.007),(67,-55,-.014),
  (11.973,19.996,.001),(-55.404,-211.626,-.008),(106.649,117.482,-.017),(68,-119.78,-.006)]:
 roost('bench',x,z,
  (-.447,2.879,h,1.182,-.57,-.293,.904),
  (-.147,2.488,h,2.821,.322,-.293,.904))
for x in [81,115,195]:
 roost('riverRail',x,83.221,
  (1.541,-2.063,.005,.378,-.566,0,1.093),
  (1.919,-2.681,.005,-.836,.28,0,1.093))
