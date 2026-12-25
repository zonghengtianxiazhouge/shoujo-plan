"""Assemble the Blender workshop parts on the common town survey.

The workshop origin of a furnished interior is retained as a *local* frame.
A stamp hence moves doors, stair flights, seats, cameras, staff and collisions
together. The old test street itself never enters the exported placement list.
"""
from collections import defaultdict
survey=json.loads((out/'survey.json').read_text(encoding='utf8'))
kit,stamps=plan,_building_roots
_building_roots=None
bakeryKit=[i for i in kit['items'] if abs(i[1]-bx)<5.22 and abs(i[3]-bz)<3.4 and not i[0].startswith('Glass')]
plan={key:[] for key in ['items','walls','flights','pads','doors','lamps','visits','shelter','blocks','cats','sparrows','work','promenades','traffic','loops']}
plan.update({key:kit[key] for key in ['floors','steps','oval','schoolSeats','consist']})
plan.update({key:survey[key] for key in ['frame','domain','rail','railStops','junctions','brook','guide','exclusion','trails']})
plan.update(sites={},visits={},homes={},frames={},tracks=[b[0] for b in survey['railStops']],
            alleys=[[name,w,p] for name,t,w,p in survey['roads']],kinds=[t for name,t,w,p in survey['roads']],
            bridges=survey['bridges'],ponds=[[h,p] for h,p in survey['banks'] if h>=-2],banks=[p for h,p in survey['banks'] if h < -2])
marks=survey['landmarks']
parcels={id:(x,z,t,w,d) for id,kind,x,z,t,w,d,_ in survey['lots'] if id}
blueprints={r[0]:r[1:] for r in kit['blocks']}
models={n:(x,y,z,t) for _,n,x,y,z,t in stamps}
random.seed(62071)
def delta(x,z,a,u,v):
 return x+cos(a)*u+sin(a)*v,z-sin(a)*u+cos(a)*v
def at(n,x,z,a,u=0,v=0,h=0,t=0):
 X,Z=delta(x,z,a,u,v)
 place(n,X,h,Z,a+t)
def register(id,X,Z,a=0,fromPoint=None):
 if fromPoint is None:fromPoint=(kit['sites'].get(id) or kit['visits'][id])[::2]
 x,z=delta(X,Z,a,-fromPoint[0],-fromPoint[1])
 plan['frames'][id]=[x,z,a]
 return x,z,a
def mapped(id,x,z):return delta(*plan['frames'][id],x,z)
def stamp(id,n,x,y,z,t=0):
 u,v=mapped(id,x,z)
 place(n,u,y,v,t+plan['frames'][id][2])
def stop(id):
 for db in ['sites','visits']:
  if id in kit[db]:
   x,y,z,a=kit[db][id];X,Z=mapped(id,x,z)
   plan[db][id]=[X,y,Z,a-plan['frames'][id][2]]
   return
 raise KeyError(id)
def shade(x,z,w,d,t=0,h=3,y=0):
 plan['shelter'].append([x,z,w,d,y,h,t])
def cadastral(n,x,z,w,d,t):
 plan['blocks'].append([n,x,z,w,d,t])
def cuboid(n,x,z,w,d,t,h=1.4,y=0):
 plan['walls'].append([x,z,w,d,y,h,t])
def anchor(id,x,z,a=0):
 register(id,x,z,a);stop(id)
def assemble(id,files):
 for fn,n,x,y,z,t in stamps:
  if fn in files:stamp(id,n,x,y,z,t)
# The north-facing ground plan is rigidly registered on the main gate.
# Keep the teaching block's local survey (including the 400 m track) exact.
for id in ['school','library','classroom','canteen','field','rooftop','art','photoClub','pool','gymnasium','tennis','greenhouse']:
 register(id,0,0,0,(0,0));stop(id)
assemble('school',{'school.py','campus.py','gymnasium.py','schoolSports.py','trackclub.py'})
for sh in kit['shelter']:
 if sh[0]>0 and sh[1]<-36:plan['shelter'].append([*sh,0])
# Side buildings and the second courtyard sit inside the outer school grounds.
with model('annexWest'):
 for floorN in [0,1]:
  Y=floorN*3.59
  box(0,Y+1.78,0,13.48,3.56,18.91,'e7ddc5')
  box(0,Y+3.55,0,14.08,.263,19.63,'959a99')
  for side in [-1,1]:
   for j in range(7):
    z=(j-3)*2.623
    box(side*6.763,Y+1.843,z,.14,1.752,2.249,'628795')
    for r in [-1,0,1]:box(side*6.843,Y+1.843,z+r*1.116,.085,1.794,.065,'d5d2bb')
    box(side*6.91,Y+.914,z,.355,.089,2.42,'aca99d')
    box(side*6.86,Y+2.908,z,.256,.121,2.47,'71857c')
   for j in range(4):box(-4.5+3*j,Y+1.913,9.518,2.56,1.883,.134,'608597')
 box(0,7.337,0,14.42,.36,19.87,'52737b')
 solid(0,0,13.81,19.3,0,7.421)
for z in [-84.73,-104,-123.43,-148.04,-167.36]:place('annexWest',-12,0,z)
for z in range(-64,-212,-7):
 place('tree1',-23.31,.009,z,U(0,6.2))
 place('hedge2',-22.13,0,z+.73,pi/2)
for z in [-77,-117,-165]:
 for x in [-1.8,3.08]:place('lamp',x,0,z+2)
for j in range(38):
 x=9+5.84*j;place('tree3',x,0,-227-U(0,3),U(0,6))
for j in [0,1,2,3]:place('hedge1',-2.7+j*1.88,0,-63)
# Plot centres, not the old street coordinates, determine the orientation.
# The four homes keep the authored dressing outside their entrance as well.
for id in [*kit['homes'],'bakery','bookstore','cafe','convenience','supermarket','studio','flower','tea','cinema']:
 name='houseBaker' if id=='bakery' else id
 x,z,t,w,d=parcels[id]
 x0,z0,width,depth=blueprints[name];u,v,q,angle=models[name]
 register(id,x,z,t-angle,(x0,z0))
 stamp(id,name,u,v,q,angle)
 stop(id);cadastral(name,x,z,width,depth,t);shade(x,z,width,depth,t)
 frontX,frontZ=delta(x,z,t,0,depth/2)
 if id in kit['homes']:
  plan['homes'][id]=[x,kit['homes'][id][1],z]
  # The garden is attached to the door rather than to the street centre.
  for fn,n,X,Y,Z,T in stamps:
   if fn=='streets.py' and n!=id and abs(X-u)<5.75 and -7.48<Z-q<4.52 and n in {
      'tree2','tree0','cycleInk','cycle','cycleSky','flagstones','pot2','pot3','pot1','streetGate','gate1','gate2','gate3',
      'herbBed','meadow2','meadow1','planterWall','cedarFence','climber','airCabinet','terraceHerbs','towels'}:
    stamp(id,n,X,Y,Z,T)
  if id=='room':
   plan['departure']=[*delta(frontX,frontZ,t,1.09,4.08),t]
 elif id=='bakery':
  at('tree3',frontX,frontZ,t,-5.99,1.15)
  at('mail',frontX,frontZ,t,4.88,.27)
 elif id=='cinema':
  stamp(id,'cinemaStaff',91,0,169)
  for j in [-1,1]:
   at('tree3',frontX,frontZ,t,9.4*j,2.24)
   at('lamp',frontX,frontZ,t,6.88*j,2.97)
   at('streetPlanter',frontX,frontZ,t,6.54*j,1.379)
 else:
  at('lamp',frontX,frontZ,t,width*.5+.411,1.923)
  at('pot3',frontX,frontZ,t,-width*.5-.31,.56)
  if id in ['bookstore','tea']:at('streetPlanter',frontX,frontZ,t,width*.5-1,2.72)
  if id=='supermarket':
   for j in range(3):at('cycleSky',frontX,frontZ,t,width*.5-2.1+.726*j,2.21,t=pi*.47)
  if id=='studio':
   at('tree2',frontX,frontZ,t,5.27,2.628)
   name,X,Y,Z,A=kit['cats'][0]
   X,Z=mapped(id,X,Z)
   plan['cats'].append([name,X,Y,Z,A+plan['frames'][id][2]])
# The cost of the neighbourhood is shared mesh instances, not 700 new GLBs.
catalogue=[('house'+str(i),*lots[i][:2]) for i in range(12)]
shopTypes=['houseBarber','houseCycle','houseBoats','houseSento','houseAoba','houseWakaba','housePost','houseKura','housePacking']
power=[(x,z) for n,x,_,z,_ in survey['elements'] if n=='wirepole']
def driveway(x,z,t):
 for u,v in power:
  if abs(u-x)>3 or abs(v-z)>3:continue
  if abs((u-x)*cos(t)-(v-z)*sin(t))<1.29 and abs((u-x)*sin(t)+(v-z)*cos(t))<2.19:return False
 return True
for i,(id,kind,x,z,t,w,d,style) in enumerate(survey['lots']):
 if id or kind not in ('house','shop'):continue
 choices=sorted(catalogue,key=lambda r:abs(w-r[1])+.82*abs(d-r[2]))
 n,width,depth=choices[(style+i)%3]
 budget=survey['yards'][i]
 if (kind=='shop' and budget>6.41) or (w>=10 and i%7==0 and budget>7.13):
  options=sorted(shopTypes,key=lambda k:abs(w-infill[k][0])+abs(d-infill[k][1]))
  n=options[(i+style)%4];width,depth=infill[n]
 u,v=delta(x,z,t,0,depth*.5)
 place(n,u,0,v,t);cadastral(n,x,z,width,depth,t)
 garden=budget-depth/2
 # A bathhouse or cycle shop already has a furnished forecourt.
 if n in shopTypes:continue
 if kind=='shop':
  if garden<1.21:continue
  at('pot1',u,v,t,-width*.365,.547)
  if i%3==1 and garden>2.64:at('streetPlanter',u,v,t,-width*.27,1.643)
  if i%7==0:at('vending',u,v,t,width*.38,1.036)
  continue
 if garden>3.22:at('flagstones',u,v,t)
 if garden>3:at('drive' if i%3==0 else 'herbBed',u,v,t,-2.553,1.47)
 if i%3==0 and garden>4.57 and driveway(*delta(u,v,t,-2.576,2.461),t):
  at('car'+str(i%7),u,v,t,-2.576,2.461,.024,.02)
  X,Z=delta(u,v,t,-2.576,2.461)
  cuboid(n,X,Z,1.59,3.39,t,1.85)
 elif i%3==1 and garden>2.46:at('cycle',u,v,t,1.637,1.051,t=.331)
 if i%4 and garden>3.94:at(['planterWall','cedarFence','fernFence'][i%3],u,v,t,2.66,3.066)
 if i%3 and garden>1.45:at('pot'+str(i%4),u,v,t,1.402,.692)
 if i%5==2 and garden>4.9:at('tree0',x,z,t,width*.5+.97,depth*.38,t=U(0,6))
 if i%7==3:at('towels',u,v,t,.68,.719,3.745)
# The rail is curved except for the actual stopping length. Do not offset
# the platform independently from the track or the six physical steps.
x,z,t=survey['railOrigin']
register('station',x,z,t,(-5,0));stop('station')
assemble('station',{'station.py'})
for fn,n,X,Y,Z,T in stamps:
 if fn=='arrival.py' and n in ['island','townGuide','recycle','vending','cycle','bench','tree1','lamp','streetPlanter','hedge1'] and -22<X<15 and Z<26:
  stamp('station',n,X,Y,Z,T)
for Z,w,d,h in [(10.81,19.4,9.4,4.79),(3.88,37.87,4.609,4.34)]:
 u,v=mapped('station',-5,Z)
 shade(u,v,w,d,t,h);cadastral('station',u,v,w,d,t)
# Shrine with two climbable stairways and a second entrance from the fields.
x,z,t,_,_=parcels['inaho']
register('inaho',x,z,t,(-39,-216.641));stop('inaho')
for fn,n,X,Y,Z,T in stamps:
 if fn=='pilgrimage.py' and n not in ['stoneFace','roadInaho'] and abs(X+39)<31 and abs(Z+212)<25:
  if n.startswith(('sugi','hedge')):
   u,v=mapped('inaho',X,Z)
   if any((u-a)**2+(v-b)**2<5.66 for name,_,_,path in survey['roads'] if name.startswith('山') for a,b in path):continue
  stamp('inaho',n,X,Y,Z,T)
shade(x,z,9.42,6.71,t,9.71)
name,X,Y,Z,A=kit['cats'][1]
u,v=mapped('inaho',X,Z)
plan['cats'].append([name,u,Y,v,A+t])
x,z,t,_,_=parcels['farmstand']
place('aobaStand',x,.018,z,t)
at('pot2',x,z,t,-1.73,1.13)
anchor('farmstand',*delta(x,z,t,0,2.24),t)
# Watermill, timber yard, wisteria walk and the paddy trail.
# The bearings straddle the cut. At rest each paddle dips 14 cm into
# the pond rather than clipping the shore or spinning above the water.
u,v=survey['millHub'];t=plan['frame']['angle']+pi*.5
x,z=delta(u,v,t,.55,-1.793)
place('millBarn',x,.006,z,t)
place('millWheel',u,.912,v,t+pi)
at('shaftStand',x,z,t,-.55,3.501,-.26)
at('willow',x,z,t,-6.67,-1.59)
for i in [-5.2,-3.4,-2.7,2.81,3.63,4.19]:
 at('reed',u,v,t,i,.98,-.45)
for i in [-5.3,5.23]:at('meadow3',x,z,t,i,.22)
at('gardenPathLight',x,z,t,-4.68,-2.14)
anchor('mill',*marks['mill'],t-1.77)
x,z,t,_,_=parcels['lumber']
register('lumber',x,z,t,(-144,10.313))
for fn,n,X,Y,Z,T in stamps:
 if fn=='lumber.py' and n in ['sawHall','lumberOffice','sugiRack','sugiBoards','forklift','cycleInk','railDolly','sugiStool','rawSugi0','rawSugi1']:
  stamp('lumber',n,X,Y,Z,T)
u,v=mapped('lumber',-143.518,26.118)
plan['visits']['lumber']=[u,0,v,t-.574]
x,z=marks['paddies']
anchor('paddies',x,z,1.62);place('scarecrow',x-4.13,0,z+2.817,.391)
x,z=marks['wisteria']
place('vineWalk',x,0,z,-.696)
anchor('wisteria',x,z,1.01)
# Flower heads are children of a shrub, not ground-cover props. Follow the
# two surveyed verges, leaving the driveways, lamp and willow clear. Offsets
# are measured from each landmark along and across its lane in metres.
for id,t,beds in [
 ('ajisai',1.046,[(-3.25,-2.46,'12231'),(1.53,2.51,'1123'),(1.68,-8.44,'31')]),
 ('railpath',-.32,[(-1.59,-4.57,'31211'),(-1.28,6.29,'123'),(2.04,-8.24,'212'),(2.12,1.39,'131')])
]:
 x,z=marks[id]
 anchor(id,x,z,-1.48)
 plan['visits'][id][3]=pi/2-t
 for v,u,colors in beds:
  for j,color_id in enumerate(colors):
   at('hedge'+color_id,x,z,t,u+1.87*j,v+.081*sin(j*1.73),.006,.04*sin(j*2.43))
# Keep the through path on the landward side of the bank. The outdoor
# diorama markers below are restrained to pedestrian space, not asphalt.
for id in ['residential','street','commerce','river','park','leisure']:
 x,z=marks[id]
 if id=='commerce':x+=6.86;z+=3.97
 if id=='street':x+=4.93;z-=3.775
 if id=='leisure':x+=6.47;z+=2.84
 anchor(id,x,z)
x,z=marks['park']
place('townFountain',x-6.91,.019,z-8.91)
place('arbor',x-13.42,0,z+4.02,-.21)
for side in [-1,1]:
 at('bench',x,z,0,6.48189*side,9.64867,.017,pi+side*pi/8)
 at('tree3',x,z,0,8.16*side,10.49)
 at('lamp',x,z,0,9.463*side,9.422)
for j in range(3):
 angle=pi-.39+j*.39
 X=x-6.91+sin(angle)*6.26;Z=z-8.91+cos(angle)*6.26
 place('roseBank',X,0,Z,angle)
x,z=plan['sites']['leisure'][::2];place('parkGate',x-2,0,z,-pi*.5+.37)
for j,(x,z,t) in enumerate(survey['trails']['benches']):
 place('bench',x,.013,z,t)
 at('tree3' if j%2 else 'willow',x,z,t,-1.64,-1.56)
 at('pot2',x,z,t,1.423,-.05)
 if j==4:
  X,Z=delta(x,z,t,-.496,.014)
  plan['cats'].append(['rojiCat2',X,.013+.4385,Z,t])
for i,(x,z,t) in enumerate(survey['ducks']):place('duck',x,-2.413,z,t)
plan['sites']['river'][3]=-survey['trails']['benches'][4][2]+pi
# Start looking down the street or into the garden. These are bearings
# only, never new coordinates for travel, a doorway or a simulation event.
for id,yaw in {'residential':2.43,'street':-1.68,'commerce':1.51,'leisure':1.99}.items():
 plan['sites'][id][3]=yaw
plan['sites']['bakery'][3]-=pi
plan['visits']['wisteria'][3]=2.14
for n,where,m,x,y,z,t,k in kit['work']:
 u,v=mapped(where,x,z);plan['work'].append([n,where,m,u,y,v,t+plan['frames'][where][2],k])
for i in [6,7]:plan['promenades'].append(kit['promenades'][i])
for i,line in enumerate(survey['walks']):
 old=kit['promenades'][i if i<6 else i+2]
 path=[[x,0,z,0,0] for x,z in line]
 path[0][3:]=[6,.728];path[-1][3:]=[8,-2.21]
 plan['promenades'].append({**old,'path':path,'sheltered':False})
# Follow the real porch and the school gate. On each walkable terrace the
# birds hop on its own paving and land on a particular slat of a bench.
for id,start,end in [('room',0,2),('school',2,5)]:
 for x,y,z,a,X,Y,Z in kit['sparrows'][start:end]:
  if id=='room':y=.012 # the lane at the doorstep
  u,v=mapped(id,x,z);U0,V0=mapped(id,X,Z)
  plan['sparrows'].append([u,y,v,a+plan['frames'][id][2],U0,Y,V0])
def benchFlock(x,z,h):
 _,X,Y,Z,T=min((b for b in plan['items'] if b[0]=='bench'),key=lambda b:math.hypot(x-b[1],z-b[3]))
 assert math.hypot(X-x,Z-z)<.01,(x,z)
 for u,v,angle,p in [(-.447,2.879,1.182,-.57),(-.147,2.488,2.821,.322)]:
  a,b=delta(X,Z,T,u,v)
  c,d=delta(X,Z,T,p,-.293)
  plan['sparrows'].append([a,h,b,T+angle,c,Y+.903,d])
for x,z,h in [(57.037,-88.261,7.206),(18.387,-73.759,.0095),(67,-55,-.018),(40,-58,.0138)]:benchFlock(x,z,h)
benchFlock(*mapped('station',11.973,19.996),-.009)
benchFlock(*mapped('inaho',-55.404,-211.626),3.277)
for x,z,t in survey['trails']['benches'][:4]:benchFlock(x,z,.002)
for side in [-1,1]:benchFlock(marks['park'][0]+6.48189*side,marks['park'][1]+9.64867,-.018)
# Carry the measured path, not linear interpolation between road junctions.
for r,arcs in enumerate(survey['carways']):
 length=sum(v[2] for v in arcs)
 for i in range(3):
  s=remain=(.027+.061*r+i/3)*length
  for x,z,d,t in arcs:
   if remain<=d:break
   remain-=d
  modelName='car'+str((r*3+i)%7)
  plan['traffic'].append([modelName,x+sin(t)*remain,z+cos(t)*remain,t,1])
  plan['loops'].append([arcs,s])
x,z,t=survey['railOrigin']
plan['traffic'].insert(0,['train',x,z,t,1])
read('landscape')
assert set(marks)==set(plan['visits'])|set(plan['sites'])
# Drop the old straight roadway geometry from the GLB, not just the scene.
keep={item[0] for item in plan['items']+bakeryKit}
for n in list(parts):
 if n not in keep and n.startswith(('road','hillRidge','outRoad','laneMat','utility','ground','canal','parkLawn','lawnTrail','crossing','levee','farLots','fringe','northBrow','railTunnel')):
  del parts[n]
