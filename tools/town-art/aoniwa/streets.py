plan['blocks']=[]
def blockPlace(name,x,z,w,d,s=1):
 a=0 if s>0 else pi
 plan['blocks'].append([name,x,z-d*.5*s,w,d])
 place(name,x,0,z,a)
# Local courts and paths. Model the small level changes at the gate, not an entire
# raised platform over each building lot.
with model('flagstones'):
 flat(0,.008,1.769,1.529,3.528,'aaa596')
 for j in range(5):
  for s in [-1,1]:
   corner(s*.362,.019,.362+j*.698,.703,.027,.677,pick(['bdb6a8','c4bdac','c7b8a5','b4ac99']))
 pad(0,1.763,1.461,3.521,.034)
with model('herbBed'):
 flat(0,.009,0,3.691,1.312,'635946')
 for s in [-1,1]:
  for i in range(9):
   box(-1.648+i*.413,.067,s*.623,.406,.134,.147,pick(['9c765e','a87756','936653','bb8f6b']))
  box(1.807*s,.056,0,.119,.114,1.197,'ad825c')
  attach('hedge1' if s==1 else 'hedge0',s*.914,.057,0)
  for j in range(2):attach('meadow'+str(j),s*.917+.472*(j-.5),.057,.349)
with model('drive'):
 for x in [-.973,.973]:flat(x,.009,1.448,.443,3.772,'a3a49d')
 for j in range(6):flat(0,.011,.108+j*.583,2.774,.564,'b4ac99')
with model('awningPark'):
 for x in [-2.436,2.436]:
  for z in [-.836,.836]:box(x,1.24,z,.078,2.48,.082,iron,True)
 box(0,2.47,0,5.273,.061,2.571,'749392',tilt=.072)
 for j in range(12):box(-2.502+.454*j,2.516,0,.057,.07,2.667,tile,tilt=.072)
 for s in [-1,1]:box(0,2.456-s*.084,s*1.28,5.376,.131,.074,iron)
with model('steppingPath'):
 for i in range(6):
  flat(0,.005,i*.729,2.681,.714,pick(['b4ac99','c7b8a5','c4bdac']))
# Place cars with a conservative footprint when parked. Moving cars have a
# separate oriented footprint computed along their lane, not a static blocker.
def parked(i,x,z,a=pi/2):
 place('car'+str(i%7),x,.014,z,a)
 w=abs(1.577*cos(a))+abs(3.379*sin(a));d=abs(3.379*cos(a))+abs(1.577*sin(a))
 plan['walls'].append([x,z,w,d,.02,2.143 if i%7==6 else 1.827])
read('corners')
def homestead(x,z,i,s,kind,mode=0):
 w,d,*_=lots[kind]
 a=0 if s>0 else pi
 # Resolve the original zoning choices first. Changing one parcel must
 # not reshuffle trees, parked cars and yards on the rest of the street.
 wall=pick(['planterWall','cedarFence','fernFence','planterWall'])
 parkingAngle=pi/2+U(-.03,.047) if mode in (2,5) else None
 nextTree=('tree'+str(pick([0,1,3,0])),x+5.778*s,0,z+U(-1.626,2.629)*s,U(-pi,pi)) if (i+kind)%4!=0 else None
 replacement=plots.get((x,round(z)))
 if replacement:
  blockPlace(replacement,x,z,*infill[replacement],s)
  return
 blockPlace('house'+str(kind),x,z,w,d,s)
 place('flagstones',x,0,z,a)
 for sign in [-1,1]:
  if sign==-1 and mode in [2,4,5]:continue
  place(wall,x+sign*3.142*s,0,z+s*3.597,a)
  if wall!='fernFence' and (i+sign)%3!=1:
   place('hedge'+str((i+sign)%4),x+sign*3.136*s,0,z+s*2.891,a)
  if (i+sign)%3==2:place('meadow1',x+sign*2.855*s,0,z+3.981*s,a)
 if mode==1:
  place('streetGate',x,0,z+3.608*s,a)
  place('pot2',x+1.641*s,0,z+4.429*s,a)
 if mode in [2,4,5]:
  place('drive',x-3.151*s,0,z,a)
  if mode==5:place('awningPark',x-3.462*s,0,z+2.341*s,a)
  if parkingAngle is not None:parked(i,x-3.294*s,z+2.274*s,parkingAngle)
  else:place('cycleSky',x-2.092*s,0,z+2.143*s,a-.137)
 if mode==0:place('pot1',x-1.287*s,0,z+2.16*s)
 if nextTree:place(*nextTree)
 if i%2:place('pot3',x+1.349*s,0,z+.476*s)
 if mode==3:place('cycleInk',x+2.446*s,0,z+4.156*s,a+.081)
def row(xs,z,s,seed,choices=None):
 r=random.Random(seed)
 for j,x in enumerate(xs):
  kind=choices[j] if choices else (seed+5*j+((j+2)//5)*2)%12
  i=j+seed
  homestead(x,z+r.uniform(-.29,.337),i,s,kind,i%6)
west=[-157,-143,-129,-102,-88,-74,-60,-22,-8]
row(west,-173,1,5)
row(west,-149,-1,14)
row(west,-130,1,9)
row(west,-106,-1,3)
row([-157,-143,-129,-102,-87,-22,-8],-87,1,7)
row(west,-62,-1,2)
row([-157,-143,-129,-100,-67,-9],-37,1,12,[0,8,3,9,2,5])
row([-157,-143,-129,-101,-87,-73,-58,-25,-11,4,18,32,46,69,83,97,111,143,157,171,185,199,237],-14.88,-1,16)
plan['homes']={}
for x,z,name in [(-52,-37,'room'),(-82,-37,'chinatsu-home'),(-66,-87,'rina-home'),(-24,-37,'shiori-home')]:
 w,d,_,_=households[name]
 plan['homes'][name]=[x,.113,z-d/2]
 blockPlace(name,x,z,w,d)
 site(name,x-.283,z-d*.5-.306,0,-.191 if name=='room' else -.128)
 place('tree2' if name in ['room','rina-home'] else 'tree0',x-5.611,0,z+1.154)
 place(['cycleInk','cycle','cycleSky','cycleInk'][list(households).index(name)],x+2.74,0,z+1.416,-.3)
 place('flagstones',x,0,z)
 place('pot2',x-1.099,0,z+.625)
 i=list(households).index(name)
 place('gate'+str(i) if i else 'streetGate',x,0,z+3.368)
 for s in [-1,1]:
  place('herbBed',x+s*3.219,0,z+3.018)
  for k in [-1,1]:place('meadow'+str(1+int(s>0)),x+s*3.644+k*.67,.006,z+3.424)
  for j in range(3):
   place('planterWall' if name=='room' else 'cedarFence',x+s*5.196,0,z+1.45-3.592*j,-s*pi/2)
  place('climber',x+s*4.984,0,z+.125,-s*pi/2)
 if not i:place('airCabinet',x+2.019,.351,z+.221)
 else:place('airCabinet',x+w*.5+.169,.478,z-3.926,pi/2)
 place('pot1',x+.901,0,z+.541)
 place('pot3',x-1.526,0,z+.963)
 if not i:place('terraceHerbs',x-1.244,3.361,z+.739)
 if i in (0,1):place('towels',x+.671 if not i else x-1.724,4.693,z+.743)
# Register the pavement position at the service window, not the rail crossing.
_,bx,_,bz,_=next(it for it in plan['items'] if it[0]=='houseBaker')
site('bakery',bx-2.38,bz-1.987)
site('residential',-53,-30,0,.542);site('street',-43.424,-13.538,0,2.83);site('commerce',-28.61,38.62,0,2.475)
for x,z,s,name in [(-52,22,1,'convenience'),(-65.22,22,1,'flower'),(-81,22,1,'supermarket'),(-53,45,-1,'bookstore'),(-25,45,-1,'cafe'),(-10,45,-1,'studio'),(3,45,-1,'tea'),(91,152,-1,'cinema')]:
 w,d=storefronts[name][-2:]
 blockPlace(name,x,z,w,d,s)
 marker=visit if name in ('flower','studio','tea') else site
 marker(name,x,z-1.986*s,0,0 if s>0 else pi)
 place('lamp',x-4.943,0,z+s*4.662)
row([69,83,98,112,143,157,171,185,199,236],22,1,4)
row([-103,-90,-77,-65,15,29,42,69,83,98,112,143,157,171,185,199,236],45,-1,3,[7,6,2,5,8,3,10,1,5,0,10,7,3,11,4,0,2])
row(west+[6],76,1,3)
row(west+[6],101,-1,9)
row(west+[6,141,155,169,183,197,211,239],129,1,1)
row(west+[6,20,35,69,112,143,157,171,185,199],153,-1,4)
for x,z,a in [(-44.961,-34,-.481),(-49,25,0),(-17,42,pi),(63,-33,0),(74,136,0),(-27,25,0)]:place('vending',x,0,z,a)
for x in [-32,49,121]:place('streetSign',x,0,30)
for x,z,a in [(-12,16.939,0),(-15,42,pi),(41,-32,0),(-108,-83,0),(73,135,0)]:place('mail',x,0,z,a)
read('station')
read('arrival')
read('lanes')
read('hills')
