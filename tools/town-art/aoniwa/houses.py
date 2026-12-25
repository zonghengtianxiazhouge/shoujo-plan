"""Houses are families of joinery rather than colour swaps. Local +Z faces the street."""
district=random.getstate();random.seed(9801)
paint(grainY,'875943','775544','614e42','583e34','754c39','674638','a16c48','ba815e')
paint(paver,'958f7f','bdb6a8','aaa596','a3a49d','82877c','c4bdac','b4ac99','947f72')
paint(slate,'455666','456263','465664','456e72','884f41','595857','536563','65777c','714740')
with model('airCabinet'):
 solid(0,0,.364,.271,0,.975)
 corner(0,.492,0,.366,.974,.269,'858785')
 for i in range(4):box(0,.46+i*.088,.137,.333,.032,.011,iron)
 for j in [-1,1]:
  post((j*.072,.037,0),(j*.072,-.427,0),.021,iron)
  post((j*.072,-.427,0),(j*.125,-.481,-.259),.023,iron)
 box(0,.813,.143,.161,.076,.018,ivory)
with model('towels'):
 solid(-.027,.119,2.412,.231,-.939,.943)
 post((-1.426,0,0),(1.426,0,0),.016,iron)
 for n,c in enumerate(['f4eed3','9ec6cb','e7a8a4','f2eddb']):
  x=-.986+.633*n;h=U(.572,1.01)
  for j in range(12):
   def line(k,t):
    u=k/12
    return (x+.496*(u-.5),.012-h*t+.012*sin(7*u+t),t*.227+.023*cos(u*17.6+t*3))
   for k in range(8):
    a=k/8;b=(k+1)/8
    P.geo([line(j,a),line(j+1,a),line(j+1,b),line(j,b)],[(0,1,2,3)],coat('87a2a5' if k==6 and n!=1 else c,fabric))
  for s in [-1,1]:box(x+s*.182,.018,0,.023,.086,.042,pick([wood,jade,red]))
with model('terraceHerbs'):
 box(0,.113,0,1.269,.226,.279,'ae7655')
 box(0,.227,0,1.343,.054,.338,'c78862')
 box(0,.256,0,1.266,.01,.276,'614e42')
 for i in range(63):
  a=i*2.4;x=U(-.59,.59);h=U(.274,.461)
  whorl(Vector((x,h,.081*sin(a))),a,.135,shrubTones[i%3])
  if i%4==0:ball(x,h+.029,.081*sin(a),.053,.046,.05,pick(['f1c85b','eb7953','e68373','f1dbb0']),6,3,.12)
with model('tvMast'):
 cyl(0,0,0,.024,2.372,iron)
 for s in [-1,1]:post((.018,1.533,.017),(s*.769,.232,s*.388),.006,'485354',n=4)
 box(0,2.226,0,1.367,.019,.024,iron)
 for j in range(9):box(-.584+.147*j,2.225,0,.021,.038,.88-.049*j,iron)
with model('rainTank'):
 solid(0,0,.814,.814,0,1.46)
 solid(.498,0,.444,.526,.853,.706)
 cyl(0,.077,0,.412,1.39,'91a99e',n=19)
 for h in [.149,.211,.994,1.392]:cyl(0,h,0,.429,.045,iron,n=19)
 for j in [-1,1]:
  post((.709,.871,-.217*j),(.136,1.634,-.217*j),.039,'a9aca0')
  box(j*.283,.058,0,.107,.124,.614,tile)
with model('streetGate'):
 for s in [-1,1]:
  x=1.133*s
  box(x,.644,0,.347,1.287,.374,'aaa596',True)
  for j in range(6):box(x,.117+j*.202,.184,.359,.016,.036,'73766c')
  box(x,1.314,0,.412,.076,.456,'455666')
  if s>0:
   box(x,1.107,.244,.353,.207,.153,'a53e2c')
   box(x,1.131,.326,.251,.022,.024,'353232')
   box(x,.751,.206,.098,.215,.047,'38454a');box(x,.729,.232,.042,.042,.023,white)
  else:
   box(x,.886,.197,.22,.366,.035,'37484e')
   box(x,1.44,0,.169,.216,.184,ivory)
   box(x,1.567,0,.241,.077,.243,jade)
with model('flue'):
 cyl(0,0,0,.067,1.172,'6f7271');cyl(0,1.156,0,.114,.066,'8b9194')
 for j in range(4):cyl(0,1.021+j*.039,0,.076,.017,iron)
with model('planterWall'):
 # Cast concrete blocks with a slotted upper course and a slate cap.
 box(0,.376,0,3.517,.752,.159,'a3a49d',True)
 for i in range(4):
  H=.09+i*.186
  box(0,H-.091,.081,3.518,.009,.012,'82877c')
  for j in range(8):box(-1.667+.417*j+.19*(i%2),H,.081,.012,.183,.013,'82877c')
 for i in range(9):
  X=-1.566+.391*i;box(X,.843,0,.069,.211,.164,'aaa596')
  for s in [-1,1]:box(X+.104*s,.841,0,.039,.241,.162,'bdb6a8',roll=-s*.701)
 box(0,.984,0,3.634,.099,.211,'52615d')
with model('cedarFence'):
 for j in range(19):
  X=-1.656+j*.184
  box(X,.717,0,.16,1.21,.058,coat(pick(['744c3b','855439','926344','774f3b']),grainY))
 box(0,.123,0,3.572,.246,.211,'a3a49d',True)
 for y in [.32,1.289]:box(0,y,-.036,3.572,.062,.085,walnut)
 for x in [-1.713,0,1.713]:box(x,.753,0,.089,1.39,.097,wood)
 solid(0,0,3.54,.136,.218,1.124)
with model('fernFence'):
 box(0,.171,0,3.6,.342,.327,'947f72',True)
 for s in [-1,1]:attach('hedge0',s*.888,.258,0)
with model('climber'):
 for j in range(18):
  z=U(-.074,.041)
  last=Vector((U(-.78,.78),.016,z))
  for i in range(random.randrange(6,18)):
   pos=last+Vector((U(-.094,.106),U(.092,.153),U(-.02,.02)))
   post(last,pos,.006,wood,n=4)
   whorl(pos,j*1.22,.109,shrubTones[1]);last=pos
def veranda(x,y,z,w,c,key):
 corner(x,y-.059,z+.532,w,.138,1.231,'c4bdac')
 for s in [-1,1]:
  box(x+s*(w/2-.026),y+.524,z+1.06,.059,1.068,.067,c)
  box(x+s*(w/2-.029),y+.944,z+.531,.067,.051,1.069,c)
  for k in range(7):box(x+s*(w/2-.029),y+.433,z+.134+k*.142,.033,.889,.038,c)
 if key%4==2:
  box(x,y+.365,z+1.061,w,.758,.131,'b4aca1')
  box(x,y+.779,z+1.061,w+.065,.046,.163,c)
  for j in range(5):box(x-w*.46+j*w*.23,y+.858,z+1.062,.049,.201,.052,c)
  box(x,y+.963,z+1.066,w,.045,.058,c)
 else:rail(x,y+.045,z+1.062,w,.92,c)
 for j in range(2):
  box(x+(j-.5)*w*.911,y+1.486,z+.861,.034,1.178,.041,iron)
  box(x+(j-.5)*w*.911,y+1.93,z+.814,.041,.031,.433,iron)
 if key%3==0:attach('towels',x,y+1.991,z+.761)
 elif key%3==1:attach('terraceHerbs',x,y+.863,z+1.13)
 else:attach('wallAc',x+w*.334,y+.009,z+.403)
def sash(x,y,z,w,h,c,key):
 # Split sash, glazing bars, inside blinds, folded storm shutter and metal hood.
 panes(x,y,z+.083,w,h,c,True)
 box(x,y-h*.49-.066,z+.132,w+.173,.058,.33,c)
 if key%3!=2:
  for j in range(8+(key%2)*8):
   box(x,y+h*.459-.039*j,z+.118,w-.083,.021,.019,'bcbaa1' if key%3==1 else '879fa6',tilt=.18)
 if key%4:
  box(x,y+h*.5+.083,z+.178,w+.283,.051,.438,'4a5e5e',tilt=.127)
  box(x,y+h*.5+.049,z+.387,w+.314,.051,.044,'a5a393')
 if key%5==2:
  for s in [-1,1]:
   box(x+s*(w*.5+.156),y,z+.116,.282,h+.033,.068,c)
   for j in range(13):box(x+s*(w*.5+.156),y+(j-6)*.068,z+.149,.256,.023,.034,'a69375')
 if key%4==0:attach('terraceHerbs',x,y-h*.5-.024,z+.227)
def sideLiving(w,d,n,i,c):
 # A street viewed from the alley is mostly returns and back windows.
 # Old wooden windbreaks, sheet metal sunshades, pipes and service fittings
 # sit outside these walls. They don't point mysteriously at the front door.
 S=w*.5
 for s in [-1,1]:
  X=s*(S+.084)
  for k in range(n):
   for j in range(2):
    z=-d*[.26,.714][j];y=1.731+2.881*k
    W=1.56 if not j else 1.826
    key=(i*3+j+2*k+(2 if s<0 else 0))%7
    if key in (0,3,6):
     for t in range(10 if key!=3 else 5):
      box(X,y+.493-t*.076,z,.056,.053,W-.12,'b4b2a2' if i%2 else 'c5af90',roll=s*.231)
     for q in [-1,1]:box(s*(S+.096),y+.171,z+q*.427,.018,.689,.021,iron)
    if key in (1,3,5):
     box(s*(S+.156),y-.392,z,.093,.058,W+.161,iron)
     for t in range(11):box(s*(S+.188),y-.501,z+(t-5)*W*.096,.02,.271,.023,iron)
     if key==1:
      box(X,y+.046,z+W/2+.211,.103,1.289,.424,c)
      for t in range(12):
       box(s*(S+.147),y+.567-.09*t,z+W/2+.211,.029,.056,.331,'ac9482')
    if key==4:
     for q in [-1,1]:
      box(s*(S+.081),y,z+q*(W/2+.15),.093,1.276,.284,c)
      for t in range(12):box(s*(S+.128),y+.521-t*.096,z+q*(W/2+.15),.024,.069,.226,'805e48')
     for q in [-1,1]:box(s*(S+.083),y,z+q*.293,.053,1.149,.03,c)
    if not k and key in [1,4,6]:
     attach('terraceHerbs',s*(S+.246),y-.678,z,s*pi/2)
  for j in range(n):
   box(s*(S+.031),.242+j*2.881,-d*.5,.092,.049,d+.166,'8d8070' if i%3 else '73634f')
  if i in (0,2,3,5,7,8,10):
   for j in range(9):
    box(s*(S+.047),.514+j*.069,-d*.483,.049,.064,d*.957,coat('855f45' if i%3!=2 else '836b54',timber))
   box(s*(S+.089),1.127,-d/2,.131,.058,d,'563c31')
  # Rainwater downpipe and electrical service.
  z=-.472*d
  post((s*(S+.11),2.504,z),(s*(S+.11),n*2.881,z),.021,'626a6a')
  box(s*(S+.113),2.04,z,.186,.617,.398,'bdbcb1')
  box(s*(S+.211),2.173,z,.027,.166,.277,'696b66')
  post((s*(S+.217),2.159,z),(s*(S+.231),2.159,z),.067,'ded4bb',n=10)
  for t in [-1,1]:
   post((s*(S+.107),.363,z+.086*t),(s*(S+.107),1.749,z+.086*t),.019,iron)
  for t in range(3):box(s*(S+.211),1.826+t*.05,z,.025,.021,.304,'78807e')
  for k in range(n):
   y=2.881*k+1.661
   x=s*.287*w
   if (i+k+(s>0))%3==0:
    slats(x,y+.012,-d-.121,w*.254,1.363,13,coat('79563c',grainY))
   else:
    for j in range(7):box(x,y+.542-.063*j,-d-.108,w*.237,.044,.033,'afa791',tilt=-.247)
    if not k and i%2==1:rail(x,y-.65,-d-.24,w*.272,.447,c)
   box(x,y+.806,-d-.207,w*.33,.064,.498,'566264',tilt=-.094)
  box(s*(S-.213),1.513,-d-.062,.082,2.754,.083,c)
 if i not in [1,5,9,11]:
  attach('wallAc',w*.21,.031,-d-.258,pi)
 if i%3==1:attach('climber',-w*.183,0,-d-.187,pi)
 if i in [1,4,6,9]:
  box(-.713,1.081,-d-.08,1.172,2.162,.137,c)
  for j in range(4):box(-.711,1.841-.324*j,-d-.154,1.035,.265,.021,glass)
  for j in [-1,1]:box(-.709+j*.163,1.339,-d-.183,.033,1.256,.023,c)
  box(-.221,.986,-d-.218,.059,.048,.08,gold)
  box(-.722,2.231,-d-.262,1.64,.101,.619,'505957')
def porch(w,h,c,tile,style):
 x=0
 box(x,1.168,.114,1.281,2.333,.128,c)
 frame(x,1.164,.176,1.302,2.329,.066,.09,'5d4536')
 for k in range(7):
  X=x+(k-3)*.156
  box(X,1.414,.198,.112,1.529,.023,'567582' if k in [1,2,4,5] else '875943')
  box(X+.071,1.115,.221,.026,2.081,.027,walnut)
 for H in [.507,1.942]:box(x,H,.214,1.213,.056,.041,walnut)
 post((x-.427,.909,.267),(x-.427,1.215,.267),.019,gold)
 aw=2.148 if style%2==0 else 1.744
 box(x,2.542,.536,aw,.156,1.403,tile,tilt=.097)
 for j in [-1,1]:
  post((x+j*.697,2.007,.112),(x+j*.697,2.426,1.045),.038,wood)
 corner(x,.081,.48,1.741,.174,1.109,'bdb6a8')
 box(x,.034,1.123,1.829,.076,.331,'aaa596')
 attach('gardenLight',.777,1.903,.165)
def flatRoof(w,d,h,c):
 box(0,h,-d*.5,w+.392,.196,d+.371,c)
 for s in [-1,1]:
  box(s*(w*.5-.034),h+.205,-d*.5,.17,.412,d+.163,c)
  box(0,h+.221,-d*.5+s*d*.5,w+.177,.442,.167,c)
  box(0,h+.473,-d*.5+s*d*.5,w+.223,.039,.224,iron)
 box(w*.29,h+.472,-d*.793,1.071,.926,.931,'afa99e')
 attach('tvMast',-w*.312,h+.021,-d*.682)
def hip(w,d,h,c):
 a=w*.5+.521;b=d*.5+.491;z=-d/2;l=a*.366;rise=1.56
 v=[(-a,h,z+b),(a,h,z+b),(a,h,z-b),(-a,h,z-b),(-l,h+rise,z),(l,h+rise,z)]
 P.geo(v,[(0,1,5,4),(1,2,5),(2,3,4,5),(3,0,4)],coat(c,slate))
 box(0,h-.056,z,2*a,.152,2*b,'554d43')
 box(0,h+rise+.023,z,2*l+.19,.182,.178,c)
 for j in range(4):post(v[j],v[4 if j==0 or j==3 else 5],.073,c,n=6)
 for j in range(1,15):
  u=j/15
  for s in [-1,1]:
   box(0,h+rise*u+.026,z+b*(1-u)*s,2*(a-(a-l)*u),.046,.074,c)
# footprint, number of storeys, eaves, plaster, joinery, roof, type
lots=[
 (8.61,7.73,2,'e1d5be','654937','455666','gable'),
 (7.93,8.02,2,'ece8e0','3c5158','456263','flat'),
 (9.49,7.84,1,'d6bd97','785038','595857','hip'),
 (8.83,7.44,2,'dae1d4','3f655a','456e72','hip'),
 (7.86,8.24,2,'e4d1c7','834b3e','884f41','gable'),
 (9.07,7.93,2,'eddfbd','5d6954','536563','gable'),
 (8.93,8.21,3,'d5cfbd','56626a','526b71','flat'),
 (7.72,7.63,1,'e3d7c5','4f473e','455666','gable'),
 (9.41,7.87,2,'eddfcd','966342','714740','hip'),
 (8.39,8.12,2,'b5c9ca','52606c','65777c','flat'),
 (7.81,7.96,2,'d8c393','644539','536563','gable'),
 (8.18,7.41,3,'d6e0d6','2b4954','5f716d','flat')]
for i,(w,d,n,p,c,roof,shape) in enumerate(lots):
 H=2.881*n+.158
 with model('house'+str(i)):
  box(0,H/2,-d/2,w,H,d,p,True)
  box(0,.211,-d/2,w+.132,.426,d+.135,'958f7f')
  for k in range(n):
   y=2.881*k
   if shape!='flat':
    box(0,y+.458,-d/2,w+.233,.112,d+.213,c)
    for s in [-1,1]:box(s*(w*.5-.081),y+1.518,.042,.143,2.893,.106,c)
   for s in [-1,1]:
    x=s*w*.287
    h=1.486 if k==0 else (1.918 if i%3 else 1.574)
    sash(x,y+1.647,0,w*.286,h,c,i+k+(1 if s<0 else 2))
    for q in [.26,.714]:
     windowSide(s*w*.5,y+1.731,-d*q,1.56 if q<.3 else 1.826,1.193,c)
    box(x,y+1.666,-d-.015,w*.241,1.339,.059,glass)
    for t in [-1,0,1]:box(x+t*w*.122,y+1.661,-d-.061,.043,1.378,.061,c)
    for h0 in [.958,2.348]:box(x,y+h0,-d-.092,w*.279,.117,.257,c)
    if not k and i in [0,2,7,8,10]:
     for j in range(9):box(x,.53+j*.057,.08,w*.373,.051,.059,'875943')
     for j in range(13):box(x+(j-6)*.156,1.394,.207,.016,.946,.031,walnut)
   if k and (i%2 or n==3):veranda(0,y+.22,0,w-.477,c,i+k)
   if k and i%2==0 and n!=3:veranda(-w*.278,y+.26,0,w*.39,c,i+k)
   if k and i%2==0:box(0,y+1.677,.014,.263,2.734,.071,c)
   if k==0 and i in (0,2,7,10):
    box(0,2.793,.432,w+.43,.142,1.048,roof,tilt=.169)
    for j in range(27):box((j-13)*w/26,2.848,.436,.046,.059,1.027,roof,tilt=.169)
  sideLiving(w,d,n,i,c)
  porch(w,H,c,roof,i)
  for s in [-1,1]:
   X=s*(w/2+.061)
   box(X,H-.039,-d*.5,.156,.137,d+.45,'6d7c7c')
   for z in [-d+.269,.211]:
    post((X,.038,z),(X,H+.037,z),.053,iron)
    for j in range(n):cyl(X,.732+j*2.899,z,.068,.06,'909493',n=8)
  if shape=='gable':
   gable(w,d,H,roof);attach('tvMast',w*.184,H+.984,-d*.749)
  elif shape=='hip':hip(w,d,H,roof)
  else:flatRoof(w,d,H,p)
  if i%2==1:attach('flue',-w*.299,H+.363,-d+.578)
  box(0,H-.106,-d*.5,w+.311,.118,d+.322,c)
  attach('airCabinet',w*.446,.612,.201)
  attach('wallAc',-w*.347,.003,.377)
  if i in (1,5,9,11):attach('rainTank',w*.447,0,-d-.529)
  if i%4==0:attach('climber',-w*.384,0,.271)
 # Far silhouette continues past the detailed joinery. Same dimensions.
 with model('distantHome'+str(i)):
  box(0,H*.5,-d*.5,w,H,d,p)
  if shape=='gable':
   span=w*.5+.441;pitch=min(.366,1.53/span)
   for q in [-1,1]:box(q*span/2,H+span*.5*math.tan(pitch),-d*.5,span/cos(pitch),.171,d+.93,roof,roll=-q*pitch)
  elif shape=='hip':hip(w,d,H,roof)
  else:box(0,H+.211,-d*.5,w+.37,.496,d+.26,c)
  for j in range(n):
   for s in [-1,1]:
    for r in [-1,1]:box(r*w*.255,1.62+j*2.881,-d*.5+s*d*.5,w*.279,1.44,.118,glass)
    box(s*w*.5,1.622+j*2.881,-d*.5,.105,1.383,d*.646,glass)
random.setstate(district)
