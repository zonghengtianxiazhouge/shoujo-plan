"""The railway occupies one narrow strip of the valley. All pieces of
the exhibition siding are on the PUBLIC side of the railway fence.
"""
trackSeed=random.getstate();random.seed(371415)
def hanamichi():
 for t,colors in enumerate([['e28163','e55d44','bf4332','fa9967'],['7194d1','7998d9','91bafa','daeaff'],['f8c149','f8aa4c','fed36d','ffcf47']]):
  with model('petalBand'+str(t)):
   mid=atRange()
   for i in range(29):
    part=twigMark()
    X=U(-.832,.824);Z=U(-.257,.234)
    a=i*2.398;H=U(.332,.703)+.034*t
    m=Vector((cos(a),0,sin(a)));n=Vector((-sin(a),0,cos(a)))
    foot=Vector((X,-.016,Z));bud=Vector((X,H,Z))+m*.127
    bent=foot*.44+bud*.56+n*.043
    post(foot,bent,.0054,coat('517549',32),.0037,3)
    post(bent,bud,.0042,coat('759442',32),.0034,3)
    for j in range(6):
     o=foot.lerp(bent,(j+.221)/5.441);u=a+j*2.39
     wing=Vector((-sin(u),0,cos(u)))*U(.014,.035)
     v=Vector((cos(u),U(.161,.581),sin(u)))*U(.116,.231)
     P.geo([o,o+v*.527+wing,o+v+Vector((0,-.085,0)),o+v*.527-wing,o+v*.68+Vector((0,.021,0))],
       [(0,1,4),(1,2,4),(2,3,4),(3,0,4)],coat(pick(shrubTones[t]),32),.502)
    if i%6==5:
     ball(*bud,.017,.031,.021,coat('728749',32),6,3);continue
    b=U(.226,.988)
    up=Vector((cos(a)*sin(b),cos(b),sin(a)*sin(b)))
    v=up.cross(n);r=U(.039,.077);col=pick(colors);N=[5,8,8][t]
    for j in range(N):
     u=2*pi*j/N;out=(n*cos(u)+v*sin(u))*r
     w=(n*sin(u)-v*cos(u))*.551*r
     lip=up*r*U(.181,.471)
     P.geo([bud,bud+out*.683+w,bud+out+lip+w*.586,bud+out*1.056+lip,bud+out+lip-w*.586,bud+out*.683-w,bud+out*.681+up*.005],
       [(j,(j+1)%6,6) for j in range(6)],coat(col,32),.721)
    ball(*(bud+.011*up),r*.27,.014,r*.27,coat('5a4325' if t!=1 else 'f2b753',32),6,3)
    if i%3==0:retainTwigs(mid,part)
 with model('railGardenBed'):
  flat(0,.047,0,3.331,.851,'725740')
  box(0,.047,0,3.32,.089,.818,'715241')
  for v in [-1,1]:
   for j in range(8):
    box((j-3.5)*.429,.083,v*.413,.423,.167,.091,pick(['925243','ae6c56','945842','b77349']))
   box(v*1.669,.084,0,.083,.164,.84,'965f4e')
  solid(0,0,3.418,.927,.009,.218)
 with model('railBench'):
  for s in [-1,1]:
   box(.751*s,.249,0,.116,.483,.492,coat('735034',grainY))
   box(.755*s,.522,.251,.097,.871,.094,'345954',tilt=.103)
   post((s*.747,.393,-.156),(s*.747,.657,.194),.034,'3b5f54')
   box(.748*s,.642,.018,.112,.067,.539,'946238')
  for j in range(5):
   box(0,.452,(j-2)*.097,1.728,.066,.091,'986047')
  for j in range(3):
   box(0,.588+.127*j,.228+j*.014,1.742,.113,.061,'a86843',tilt=.103)
  solid(0,0,1.81,.58,.01,.949)
 for x,z in [(63.928,10.571),(75.719,11.229),(100.422,10.757),
             (111.116,10.092),(142.313,10.144),(152.77,10.682),(189.365,10.182),(210.644,11.489)]:
  place('railBench',x,.012,z)
  place('tree'+str(1+int(x)%3),x-.475,.005,z+1.247,U(-pi,pi))
  place('meadow3',x+.649,.013,z+.936)
  place('verge1',x+1.772,.015,z+.477,pi/2)
 for x,z,t in [(66.938,9.824,0),(71.067,10.078,1),(105.796,10.19,2),(115.833,10.194,0),
               (138.558,10.021,1),(148.522,10.516,1),(192.981,10.433,2),(200.745,10.413,2),(205.456,10.681,0)]:
  place('railGardenBed',x,.003,z)
  for j in [-1,1]:place('petalBand'+str(t),x+j*.814,.082,z,pi*int(j<0))
 for j,(l,r,t) in enumerate([(63.23,74.861,0),(77.164,87.763,1),(90.191,109.611,2),(112.394,119.65,1),
              (134.761,152.916,1),(157.723,165.021,0),(168.389,179.74,2),(181.251,194.5,1),(201.051,215.892,0),(230.449,245.11,1)]):
  k=math.ceil((r-l)/1.674)
  for i in range(k):
   x=l+(r-l)*(i+.5)/k
   z=4.136+.233*sin(x*.439)
   if i%5==2:
    place('hydrangea'+str(j%4),x-.217,.016,z)
    place('hydrangea'+str((j+1)%4),x+.469,.017,z+.146)
   else:
    place('petalBand'+str(t),x,.006,z,0 if i%2 else pi)
   place('verge'+str((i+j)%5),x,.001,z+.348)
   place('meadow'+str((i+j)%4),x+.228,.005,z-.483)
   if i%3==0 and (x<80 or x>96):
    place('hydrangea'+str((i+j)%4),x-.065,.012,z+.043)
    place('hedge1',x-.368,.006,-4.251)
   if i%4==3:
    place('petalBand'+str((t+2)%3),x-.386,.001,-4.765,pi)
    place('verge1',x+.254,.007,-4.991)
  if j in [0,2,4,8]:
   for x in [l,r]:place('gardenPathLight',x,.017,5.036)
 for j,x in enumerate([65.115,74.457,82.227,96.016,105.49,117.91,135.973,148.657,164.563,181.237,195.882,205.77,214.158,232.13,239.263]):
  z=12.927-.149*cos(x*.513)
  for i in [-1,1]:
   place('cedarFence',x+i*1.798,.006,z)
   if i==-1:place('climber',x+i*1.559,.174,z-.079,pi)
   else:place('verge3',x+i*1.74,.009,z-.325)
  if j not in [0,1,4,7,12]:
   place('tree'+str(j%4),x+.154,.006,z-1.311,U(-pi,pi))
   place('meadow3',x-.247,.009,z-1.551)
 for x,z in [(98.512,11.615),(124.073,13.209),(177.734,10.64),(216.998,12.109),(237.25,9.643)]:
  if x<122 or x>132:place('cycleSky',x,.012,z,-1.218)
 # Back gates face the footpath. The larger bicycle buffers stay off
 # the plinth at the old signal, and there is space to walk both ways.
 with model('roadRailside'):
  for name,w,line in [
    ('青庭线花径',2.133,[[61.158,8.248],[66.141,7.991],[70.773,7.49],[77.322,7.507],[81.361,6.858],[88.089,6.807],[92.314,6.928],[97.118,7.724],[102.61,7.875],[109.178,7.031],[113.618,6.981],[117.216,7.664],[121.842,8.981]]),
    ('保线小道',1.979,[[132.156,8.267],[136.477,7.843],[143.871,7.688],[149.914,7.91],[155.398,7.523],[161.819,6.368],[165.593,6.18],[175.361,6.159],[181.153,6.661],[189.737,7.957],[194.597,7.469],[201.291,7.3],[208.19,7.658],[212.674,7.692],[217.834,8.562]]),
    ('东口花圃',1.931,[[228.162,7.972],[233.145,7.683],[236.512,6.928],[242.735,6.847]])]:
   weave(w,line,.008)
   plan['alleys'].append([name,w,line])
  flat(86.701,.011,9.891,12.451,3.687,'c2b49f')
  flat(171.374,.014,10.217,8.898,5.25,'b3ada2')
 place('roadRailside',0,0,0)
hanamichi()

def railwayCorner():
 pine='345d57';redCoat='b64634';ironC='344551'
 # A retired wheelset on ties with the original crank signal at the far
 # end. The spectacles use dark glass: this signal is no longer in service.
 with model('exhibit'):
  corner(0,.112,0,4.514,.219,2.086,'888775',.072,True)
  for k in range(7):
   x=(k-3)*.576
   box(x,.274,0,.199,.111,1.932,'674d3c')
   for q in [-1,1]:box(x,.348,.534*q,.187,.046,.274,'42484a')
  for s in [-1,1]:
   z=.5335*s
   box(0,.39,z,4.127,.132,.066,'575c5a')
   box(0,.464,z,4.128,.031,.085,'96968b')
   for k in range(7):
    x=(k-3)*.576
    for q in [-1,1]:cyl(x,.361,z+q*.093,.026,.043,'53533e',n=6)
  for x in [-1.147,1.147]:
   y=.908
   post((x,y,-.914),(x,y,.914),.123,ironC,n=24)
   for s in [-1,1]:
    z=.5335*s
    for j in range(25):
     a=j*2*pi/25
     def p(r,T):return (x+r*cos(T),y+r*sin(T),z)
     box(*p(.388,a),.109,.081,.142,'2f4044',roll=a+pi/2)
     box(*p(.417,a),.109,.027,.157,'9a9c95',roll=a+pi/2)
     if j%2==1:post(p(.092,a),p(.367,a),.027,'2f4145',n=6)
    for q in [-1,1]:
     box(x+q*.389,.558,z,.132,.148,.217,'5c3930',roll=-q*.221)
    post((x,y,.581*s),(x,y,.742*s),.188,'2a3b3c',n=24)
    post((x,y,.741*s),(x,y,.821*s),.157,'3e5655',n=24)
    post((x,y,.812*s),(x,y,.94*s),.118,'354141',n=16)
    post((x,y,.936*s),(x,y,.951*s),.089,'65746f',n=12)
    for j in range(5):
     a=j*2*pi/5
     post((x+.064*cos(a),y+.064*sin(a),.941*s),(x+.064*cos(a),y+.064*sin(a),.968*s),.017,'c4b998',n=6)
  for s in [-1,1]:corner(s*1.15,1.217,0,.092,.117,1.163,'303e3c')
  for s in [-1,1]:box(0,1.358,.411*s,3.556,.176,.172,ironC)
  for j in [-1,0,1]:box(j*1.121,1.489,0,.251,.14,1.117,'405854')
  for j in range(9):box((j-4)*.112,1.174,0,.061,.27,.87,'47534b')
  board('旧 青 庭 線　　台 車',0,.846,.751,1.192,.357,'25544a')
  solid(0,0,3.883,1.951,.013,1.639)
 place('exhibit',86.163,.012,10.249,pi)
 with model('semaphore'):
  corner(0,.159,0,.977,.327,1.011,'827e6d',.044)
  corner(0,.356,0,.813,.086,.856,'444e4d',.048)
  cyl(0,.382,0,.126,4.308,'d6ddd1',.089,n=16)
  cyl(0,.381,0,.147,.9,'343d37',.131,n=16)
  for q in [-1,1]:
   for s in [-1,1]:cyl(.316*q,.392,.319*s,.038,.043,'946944',n=6)
   box(.193*q,2.321,-.32,.021,3.764,.021,'374744')
   for y in [.517,1.897,3.872]:post((.193*q,y,-.32),(0,y,0),.016,'374744')
  for i in range(13):box(0,.558+.29*i,-.319,.424,.019,.026,'455655')
  for y in [1.269,1.884,3.521,4.296]:
   cyl(0,y,0,.152,.089,ironC,n=15)
  cyl(0,4.682,0,.157,.087,'344444',.084)
  ball(0,4.788,0,.072,.103,.072,'bb8b51')
  box(-.913,4.117,.218,1.934,.423,.076,redCoat)
  box(-1.49,4.117,.218,.267,.425,.086,'eadebf')
  post((0,4.115,-.326),(0,4.115,.331),.146,'34413d',n=15)
  for a,c in [(0,'743029'),(-1.051,'2a5d54')]:
   x=.426*cos(a);y=4.116+.426*sin(a)
   post((0,4.119,.192),(x,y,.192),.167,'344443')
   post((x,y,.068),(x,y,.346),.229,'3e4947',n=17)
   post((x,y,.338),(x,y,.369),.148,c,n=19)
  box(.046,3.508,-.131,.701,.053,.871,'31413c')
  board('保存信号機',0,1.324,.148,.83,.258,'304f56')
  solid(0,0,1.023,1.014,.012,4.732)
 place('semaphore',89.536,.013,10.373,pi)
 with model('railSign'):
  for s in [-1,1]:box(.653*s,.674,0,.079,1.298,.093,pine)
  box(0,1.162,0,1.766,.67,.094,'394b44')
  box(0,1.165,.046,1.704,.608,.035,'f5e5c4')
  frame(0,1.166,.066,1.617,.546,.019,.013,pine)
  word('鉄 道 花 の 道',0,1.217,.083,1.333,.191,pine)
  word('青 庭 町　　緑 の 会',0,1.029,.083,1.037,.071,'7f5643')
  box(0,1.533,0,1.906,.079,.368,pine,tilt=.136)
  solid(0,0,1.671,.146,.017,1.611)
 place('railSign',81.978,.023,10.227,pi-.252)
 place('streetPlanter',81.923,.013,9.483,pi-.147)
 place('bench',91.795,.012,10.481,pi)
 for x in [84.067,88.311]:
  place('gardenPathLight',x,.018,8.831)
 for x in [161.158,182.121,209.851]:
  place('gardenPathLight',x,.012,9.496)
 # One maintenance hut, named by its duty instead of another retail sign.
 with model('trackman'):
  w=5.874;d=3.718
  box(0,1.473,-d*.5,w,2.924,d,'98a18a',True)
  box(0,.176,-d*.5,w+.159,.323,d+.213,'737972')
  for j in range(49):
   x=(j-24)*.122
   box(x,1.62,.017,.039,2.547,.062,'789386')
   box(x,1.62,-d-.021,.043,2.534,.061,'789386')
  for s in [-1,1]:
   for j in range(24):box(s*2.946,1.596,-.063-.153*j,.074,2.552,.051,'6c8e84')
   windowSide(s*2.991,1.609,-1.126,1.147,.931,pine)
   box(s*2.934,1.461,.031,.126,2.91,.125,ironC)
  gable(w,d,2.954,'457869')
  for s in [-1,1]:
   box(1.111+.532*s,1.136,.076,1.037,2.244,.092,pine)
   panes(1.111+.532*s,1.69,.152,.94,.994,'345353',True)
   box(1.111+.143*s,.999,.162,.061,.339,.076,'9d9f92')
  panes(-1.373,1.677,.147,1.842,1.114,'43625b',True)
  for t in range(9):box(-1.371+(t-4)*.212,1.689,.254,.037,1.192,.043,'496058')
  board('青庭保線区',-1.171,2.581,.115,2.241,.477,'f3e7c7',pine)
  box(1.229,2.455,.481,2.472,.095,1.044,'537467',tilt=.132)
  box(1.162,2.357,.673,.788,.046,.082,'fffcee')
  glow(1.205,2.269,.672,2.513,.966,1)
  # Spare sleepers and striped survey rods.
  for j in range(4):
   box(-1.471,.158+.177*j,.347,2.131,.153,.206,'73513c')
   for q in [-1,1]:box(-1.466+.671*q,.163+.177*j,.353,.053,.178,.227,'394d45')
  solid(-1.462,.345,2.159,.277,.043,.741)
  for x in [-2.702,2.587]:
   solid(x,.351,.077,.077,0,2.11)
   for k in range(8):cyl(x,.012+k*.248,.351,.034,.249,redCoat if k%2 else 'e4e5d2')
 place('trackman',171.427,.014,8.429,pi)
 plan['blocks'].append(['trackman',171.427,10.288,5.874,3.718])
 for x in [167.489,175.315]:
  place('pot2',x,.017,9.128)
  place('wallAc',x,.018,11.428,pi)
 visit('railpath',83.29,6.831,0,-1.391)
railwayCorner()
random.setstate(trackSeed)
