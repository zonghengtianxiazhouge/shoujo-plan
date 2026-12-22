"""The town's print shop. The photo studio's backdrop is a rolled paper
sweep; the little woodcuts, labels and camera fittings are proper geometry.
"""
def localPrint(x,y,z,w,h,n):
 # Four local motifs shared by the studio, bookstore and school club.
 # The original marina stays in the set alongside the EMU and school.
 if n%4==0:
  poster(x,y,z,w,h,(n//4)%4)
  return
 sky,hills,grassC,ink,disk,lightC=[
  ('b7d0cb','7d9a91','aab48b','2a5a52','ebc876','faf0ce'),
  ('e2b897','847986','3a6f75','454b64','ffe2b0','f9d9af'),
  ('6b8798','476176','254d57','253d54','efe3bb','e6d4a5')][n%4-1]
 def tile(u,v,i,a,b,c):
  box(x+w*u,y+v*h,z+.012+i*.003,w*a,h*b,.0028,c)
 def disc(u,v,i,r,c):
  t=z+.012+i*.003
  post((x+w*u,y+v*h,t),(x+w*u,y+v*h,t+.002),r*w,c,n=16)
 def shape(points,i,c):
  P.geo([(x+u*w,y+v*h,z+.012+i*.003) for u,v in points],[tuple(range(len(points)))],c)
 frame(x,y,z,w,h,min(w,h)*.043,.05,'674d3b')
 box(x,y,z,w*.94,h*.944,.021,'f8e7c9')
 tile(0,.029,1,.815,.797,sky)
 disc(.182,.248,2,.119,disk)
 for j in range(4):
  u=-.4+.208*j
  shape([(u,-.091),(min(.398,u+.378),-.091),(u+.123,.049+.081*sin(j*2.133+n))],3,hills)
 tile(0,-.213,4,.815,.309,grassC)
 if n%4==1:
  tile(0,-.161,5,.808,.059,ink)
  for i in range(2):
   u=i*.393-.196
   tile(u,-.026,6,.381,.181,lightC)
   tile(u,-.112,7,.38,.058,ink)
   tile(u,.073,7,.387,.017,ink)
   tile(u,-.068,7,.381,.013,disk)
   for j in range(5):tile(u+(j-2)*.067,-.004,7,.044,.072,ink)
   for s in [-1,1]:disc(u+s*.119,-.149,8,.024,'483b33')
  tile(0,.174,6,.801,.006,'615041')
  tile(-.309,.051,9,.009,.371,'5f473a')
  tile(-.307,.157,9,.121,.01,'5f473a')
  for j in range(7):disc(-.327+.103*j,-.217-.039*sin(j*3.842),7,.017+j%2*.015,'f3dc7a')
 elif n%4==2:
  tile(0,-.093,8,.811,.047,'a84531')
  for j in range(13):
   u=(j-6)*.059
   t=sqrt(.393**2-u**2)-.226
   tile(u,(t-.094)*.5,6,.012,t+.094,'b4523b')
  for j in range(21):
   def arch(a):return (x+.376*w*cos(a),y+h*(.237*sin(a)-.099),z+.036)
   post(arch(j*pi/21),arch((j+1)*pi/21),.016*w,'b94330',n=6)
  for j in range(9):tile(.326*cos(j*2.37),-.162-j*.021,7,.091,.006,lightC)
 else:
  tile(-.062,-.111,6,.212,.368,lightC)
  shape([(-.219,.069),(.087,.069),(-.066,.219)],7,ink)
  tile(-.058,-.087,7,.162,.046,ink)
  disc(-.061,.008,8,.068,ink);disc(-.061,.008,9,.053,lightC)
  tile(-.065,.027,10,.009,.043,ink);tile(-.044,.008,10,.037,.011,ink)
  for j in range(9):
   u=-.348+j*.086
   tile(u,-.294,7,.086,.109,ink)
   shape([(u-.043,-.243),(u+.043,-.243),(u,-.208-.039*sin(j*2.477))],8,ink)
   tile(u,-.273,9,.023,.021,disk)
  for j in range(7):disc(.339*cos(j*4.281),.247+.11*sin(j*2.741),4,.008,lightC)
 for j in range(3):tile((j-1)*.081,-.419,6,.064,.009,ink)
with model('fieldCamera'):
 # Mahogany plate camera with concertina bellows, ground-glass back and rails.
 for s in (-1,1):
  box(s*.122,.041,0,.028,.036,.464,'c89158')
  box(s*.135,.072,.186,.01,.093,.057,brass)
  post((.128*s,.062,.195),(.185*s,.062,.195),.022,brass,n=14)
  box(s*.142,.176,-.169,.044,.301,.047,wood)
 corner(0,.203,-.184,.289,.291,.054,walnut,.023)
 box(0,.213,-.213,.232,.23,.017,'748a8a')
 frame(0,.213,-.222,.247,.245,.014,.021,brass)
 for j in range(11):
  k=j/11
  d=.253-k*.084
  box(0,.201,-.127+.026*j,d,d,.022,coat('58323a',fabric))
  box(0,.201,-.123+.026*j,d+.009,d+.009,.009,'3a2c34')
 box(0,.199,.141,.232,.241,.044,'9b5d36')
 frame(0,.201,.168,.217,.227,.012,.021,brass)
 for j,(r,col) in enumerate([(.086,iron),(.082,brass),(.067,iron),(.069,brass),(.058,iron),(.046,'345362')]):
  post((0,.201,.147+j*.022),(0,.201,.175+j*.022),r,col,n=24)
 post((.013,.223,.284),(.013,.223,.289),.011,'a6ced7',n=14)
 for s in [-1,1]:
  for q in [-1,1]:post((s*.087,.201+q*.091,.159),(s*.087,.201+q*.091,.171),.006,brass)
with model('portraitStand'):
 for j in range(3):
  a=j*2*pi/3-.476
  def leg(h,off=0):
   r=.514-h*.364
   return (r*cos(a)+off*sin(a),h,r*sin(a)-off*cos(a))
  post(leg(.011),leg(.086),.031,iron,n=6)
  post(leg(.063),leg(.822),.027,oak,n=6)
  for s in (-.023,.023):post(leg(.527,s),leg(1.18,s),.023,wood,n=6)
  for v in (.556,.71,1.113):post(leg(v-.023),leg(v+.029),.053,brass,n=8)
  post(leg(.503),(0,.445,0),.009,brass)
 cyl(0,.371,0,.033,.849,iron)
 for i in range(3):cyl(0,1.162+i*.037,0,.126-.018*i,.034,brass if i%2 else iron,n=21)
 attach('fieldCamera',0,1.273,0)
 solid(0,0,.861,.803,0,1.61)
with model('studioCabinet'):
 oakCase(0,0,2.314,.784,.588,'8d5032')
 corner(0,.077,0,2.367,.139,.677,walnut)
 for x in (-1.115,0,1.115):box(x,1.564,-.189,.069,1.502,.217,walnut)
 box(0,1.581,-.214,2.289,1.498,.116,'483331')
 for j in range(4):
  H=.817+.472*j
  corner(0,H,-.042,2.334,.049,.485,wood,.017)
  if j==3:continue
  box(0,H+.429,.137,2.289,.022,.042,coat('ffe5af',bulb))
  for s in (-1,1):
   X=.561*s
   if j==0 and s>0:
    attach('fieldCamera',X,H+.026,-.031,-.114)
    attach('twinLens',X-.334,H+.026,.043,.257)
   elif j==1 and s<0:
    for k in range(3):attach('twinLens',X+.296*(k-1),H+.026,.009,-.134*k)
   elif j==2 and s<0:
    for k in range(8):
     x=X+(k-3.5)*.119
     box(x,H+.196,.016,.111,.342,.311,coat(['623e33','325a57','4c5774','815049'][k%4],fabric))
     for d in [.064,.23,.29]:box(x,H+d,.177,.083,.011,.014,brass)
     box(x,H+.181,.177,.071,.071,.009,'f1d7b0')
   elif j==1:
    for k in range(4):
     x=X+(k-1.5)*.239
     for d in range(3):
      t=H+.026+d*.081
      cyl(x,t,.012,.105,.079,'87a29c' if d%2 else '54666c',n=20)
      cyl(x,t+.058,.012,.107,.013,brass,n=20)
   else:
    for k in range(5):
     for d in range(3):
      x=X+(k-2)*.189
      col=['cc9241','d3a446','335d54','a84b36','cba269'][(k+int(s))%5]
      box(x,H+.079+d*.101,-.022,.177,.092,.218,col)
      box(x,H+.089+d*.101,.087,.163,.041,.009,ivory)
      box(x,H+.089+d*.101,.096,.071,.013,.006,'563635')
 corner(0,2.267,-.031,2.451,.084,.581,walnut)
 solid(0,0,2.297,.544,0,2.313)
 glow(0,1.979,.29,1.969,.751)
def portraitSpace():
 # A continuous paper cove on rollers. The curved sheet meets the floor
 # tangentially, so that a low camera sees a sweep rather than a right angle.
 beam='52372e'
 box(0,1.746,-8.681,9.221,3.237,.073,'836754')
 for i in range(68):box((i-33.5)*.133,1.53,-8.625,.113,2.832,.055,coat(['684335','77503d','815a42'][i%3],grainY))
 for j in range(4):
  z=-8.08+j*.128
  post((-2.042,3.221-j*.097,z),(2.042,3.221-j*.097,z),.076,['354d5d','c8bbb4','847e8d','dfd5bf'][j],n=28)
  for s in [-1,1]:post((s*2.042,3.221-j*.097,z),(s*2.175,3.221-j*.097,z),.029,brass)
 for s in (-1,1):box(s*2.131,3.096,-7.954,.044,.531,.751,iron)
 profile=[(.13,-5.309),(.13,-7.273)]
 for j in range(1,13):
  a=pi*j/24
  profile.append((.649-.519*cos(a),-7.273-.519*sin(a)))
 profile.extend([(2.334,-7.792),(2.873,-7.792)])
 vs=[(s*2.065,y,z) for y,z in profile for s in (-1,1)]
 P.geo(vs,[(2*i,2*i+1,2*i+3,2*i+2) for i in range(len(profile)-1)],'d7cdb3',.88)
 solid(0,-8.177,4.091,.909,.12,3.189)
 # Velvet curtains gathered to brass tiebacks.
 for s in [-1,1]:
  for j in range(21):
   u=j/20
   prev=None
   for n in range(16):
    f=n/15
    tuck=sin(f*pi)**1.6
    x=s*(1.448+.812*u+.533*tuck*(1.341-u))
    z=-7.434+.057*cos(41*u)+.036*sin(6*f+18*u)
    y=.179+f*2.985+.067*sin(pi*u)*sin(3*f)
    if prev:post(prev,(x,y,z),.048-.021*tuck,coat('496264' if j%3!=1 else '395252',fabric),n=6)
    prev=(x,y,z)
  for j in range(4):post((1.975*s,1.449+j*.014,-7.359),(2.328*s,1.294+j*.014,-7.346),.011,brass)
  post((2.157*s,1.407,-7.329),(2.091*s,1.059,-7.294),.008,brass)
  cyl(2.091*s,.94,-7.294,.039,.123,gold,.012)
  attach('parasol',s*2.079,.114,-5.028,-s*1.043)
  solid(s*1.916,-7.461,.947,.256,.11,3.023)
  for j in range(2):attach('pot'+str(1+j),s*(2.816+.566*j),.114,-7.329+j*.13)
  attach('studioCabinet',s*4.196,.114,-4.082,-s*pi/2)
  for j in range(2):
   for k in range(3):localPrint(s*(2.74+.634*k),1.607+j*.692,-8.562,.534,.613,(j*3+k+(s+1))%6)
  beadLamp(s*3.373,2.502,-7.391,'304963')
  for z in [-7.862,-4.593,-1.514]:
   box(s*3.883,3.273,z,1.386,.127,.193,beam)
   box(s*4.358,3.133,z,.262,.287,.229,beam)
 # Restored studio chair on a little paper sweep.
 for s in [-1,1]:
  for t in [-1,1]:
   post((.239*s,.134,-6.672+.208*t),(.18*s,.529,-6.672+.16*t),.022,walnut,.033,n=8)
   ball(.238*s,.177,-6.672+.204*t,.029,.033,.029,brass)
  post((.201*s,.469,-6.831),(.223*s,1.018,-6.93),.021,walnut,.029,n=8)
 corner(0,.54,-6.66,.548,.097,.473,walnut,.041)
 corner(0,.603,-6.651,.51,.083,.445,coat('954f42',fabric),.065)
 corner(0,.921,-6.912,.507,.286,.073,walnut,.066)
 corner(0,.921,-6.866,.451,.213,.052,coat('9d5c4d',fabric),.052)
 for k in range(5):ball(.082*(k-2),.922,-6.833,.008,.008,.008,brass)
 solid(0,-6.71,.52,.54,.126,.966)
 glow(.543,2.467,-6.691,3.512,.968,1)
 glow(-.841,2.368,-6.884,2.111,.389)
 attach('portraitStand',-.093,.114,-3.78,pi-.068)
 # Antique print counter with sample books and a film strip instead of a till alone.
 oakCase(-3.204,-2.333,2.119,.868,.747,'9f6047',.114)
 attach('till',-3.624,1.012,-2.382)
 attach('littleDaisies',-2.427,1.016,-2.414)
 attach('dailyBooks',-2.914,1.017,-2.288,-.078)
 board('現像　・　プリント',-3.172,.673,-1.918,1.324,.241,midnight,ivory)
 for j in range(3):
  Z=-2.63-j*1.362
  post((-2.34,3.216,Z),(2.34,3.216,Z),.032,iron)
  for s in [-1,1]:
   x=s*(1.361+.247*j)
   post((x,3.212,Z),(x,3.009,Z),.031,brass)
   cyl(x,2.898,Z,.102,.151,iron,.052,12)
   cyl(x,2.872,Z,.103,.029,'ffda91')
   glow(x,2.754,Z,2.741,.406)
