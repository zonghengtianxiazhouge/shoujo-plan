# Loose leaves, hydrangeas, street trees and the little details repeated between blocks.
paint(foliage,'7b954d','75995e','4f8059','a3b656','468071','355f47','a5b554','77984a','c0c05c','88a24d','f0a3a1','ffc1bc','f5c4cc','fbdfd4','dc9c9b','376859','347060','65935c','729452')
def spray(x,y,z,w,h,palette,N):
 for _ in range(N):
  a=U(0,6.28);t=U(-.62,1.41);r=w*U(.28,1)*cos(t)
  o=Vector((x+r*cos(a),y+h*sin(t),z+r*sin(a)))
  u=Vector((cos(a),U(-.63,.78),sin(a)))*U(.069,.163)
  b=Vector((-sin(a),U(-.46,.45),cos(a)))*U(.025,.052)
  P.geo([o-u*.4,o+b,o+u,o-b,o+Vector((0,.014,0))],[(0,1,4),(1,2,4),(2,3,4),(3,0,4)],pick(palette),.69)
greens=['7b954d','75995e','4f8059','a3b656','468071','355f47']
def pot(x,y,z,r=.16,flowers=True):
 cyl(x,y,z,r*.68,r*1.48,pick(['95614d','bd6c44','eee8cd','608382']),r,14)
 cyl(x,y+r*1.31,z,r*1.053,.065,'bb805f')
 cyl(x,y+r*1.48,z,r*.91,.01,'43312a')
 spray(x,y+r*2,z,r*1.24,r,greens,69)
 if flowers:
  hue=pick([['fb9083','ffb297','ffeec2'],['a586c3','c8c3f4','92addf'],['ffcf52','fff597','e6a050']])
  for i in range(9):
   a=i*2.4;w=r*.78*sin(i*2.)
   ball(x+w*cos(a),y+r*(2.4+.063*i),z+w*sin(a),r*.27,r*.211,r*.26,pick(hue),6,3,.27)
def light(x,y,z):
 glow(x,y-.615,z,3.93,.899,radius=.151)
 cyl(x,y-.38,z,.015,.38,iron);cyl(x,y-.51,z,.236,.131,jade,.058,20)
 ball(x,y-.517,z,.092,.089,.091,'fff2c4')
read('garden')
with model('bench'):
 for s in [-1,1]:
  for z in [-.196,.151]:box(s*.764,.18,z,.074,.463,.072,iron)
  post((s*.766,.37,-.208),(s*.766,.928,-.307),.038,iron)
 for j in range(5):box(0,.414,-.204+j*.088,1.933,.049,.081,wood)
 for j in range(3):box(0,.611+j*.121,-.231-j*.026,1.93,.102,.048,oak,tilt=-.2)
 solid(0,0,1.96,.64,0,.96)
with model('lamp'):
 cyl(0,0,0,.093,4.05,iron,.042);cyl(0,-.046,0,.141,.418,jade)
 cyl(0,3.873,0,.249,.48,'fff4cd',.293,8);cyl(0,4.35,0,.409,.245,jade,.049,8)
 for a in range(4):
  x,z=.243*cos(pi*a/2),.243*sin(pi*a/2)
  post((x,3.85,z),(x*1.16,4.35,z*1.16),.025,iron)
 solid(0,0,.25,.25,0,4)
 glow(0,3.674,0,8.596,2.688,3)
read('bicycle')
with model('vending'):
 # Sea-breeze soda machines. Keep the condenser and service side modelled:
 # at the depot the reverse of the case is visible from the platform.
 corner(0,.956,0,1.249,1.836,.755,red,.036,True)
 corner(0,.083,0,1.181,.151,.708,iron)
 corner(0,1.296,.391,1.155,1.049,.091,iron)
 frame(0,1.313,.439,1.12,.996,.032,.031,white)
 box(0,1.308,.438,1.091,.986,.012,coat('c6e2df',fluorescent))
 for row in range(3):
  y=.886+.298*row
  box(0,y,.474,1.083,.086,.099,white)
  box(0,y+.044,.479,1.082,.007,.103,iron)
  for j in range(9):
   x=-.476+.119*j
   c=pick([red,jade,sea,white,gold])
   if (row+j)%4==0:
    cyl(x,y+.049,.473,.041,.133,c,n=8)
    cyl(x,y+.179,.473,.039,.007,'9ca8a9',n=8)
   else:
    cyl(x,y+.049,.473,.038,.147,c,n=8)
    cyl(x,y+.194,.473,.037,.028,'b9dadd',.019,n=8)
    cyl(x,y+.219,.473,.019,.022,white,n=8)
   cyl(x,y+.084,.473,.042,.035,white if c!=white else jade,n=8)
   post((x,y,.52),(x,y,.533),.026,iron,n=10)
   post((x,y,.533),(x,y,.546),.017,coat('458bc2' if row else 'dd7854',fluorescent),n=10)
   box(x-.039,y,.526,.023,.011,.006,iron)
 corner(-.075,.301,.399,.884,.234,.057,iron)
 box(-.074,.32,.436,.797,.142,.031,tile)
 box(-.074,.234,.449,.796,.013,.028,'9ca8a9')
 corner(.423,.645,.401,.274,.304,.066,iron)
 box(.426,.727,.443,.214,.067,.019,'1a2f37')
 word('１００',.414,.727,.455,.107,.032,'e9e17a')
 for x,c in [(.369,sea),(.485,red)]:post((x,.619,.421),(x,.619,.457),.034,c,n=10)
 for x in [-.497,-.431,-.365]:
  box(x,.734,.388,.062,.032,.015,white)
 word('海風サイダー',-.13,.596,.398,.654,.119)
 word('UMIKAZE  SODA',-.133,.468,.398,.541,.043)
 for s in [-1,1]:
  box(s*.624,1.741,0,.005,.039,.664,ivory)
  for i,ch in enumerate('海風サイダー'):
   word(ch,s*.628,1.502-i*.201,0,.172,.157,ivory,s*pi/2)
  for i in range(7):box(s*.625,.184+i*.027,0,.007,.013,.464,iron)
 box(0,1.063,-.379,1.134,1.436,.021,coat('bc3d36',enamel))
 for y in [.218,.251,.284,.317,.35,1.549,1.582,1.615]:
  box(0,y,-.392,.907,.014,.012,'772e27')
 word('海風サイダー',0,1.036,-.402,.895,.144,white,pi)
 word('UMIKAZE',0,.865,-.402,.6,.072,ivory,pi)
 glow(0,1.252,.849,1.783,.254,1)
with model('wirepole'):
 cyl(0,-.046,0,.154,9.456,'767e83',.094);solid(0,0,.327,.327,0,9.4)
 for h in [6.29,8.32,9.02]:
  box(0,h,0,.091,.105,2.196,iron)
  for s in [-.928,0,.928]:cyl(0,h+.037,s,.062,.166,white)
 cyl(.294,6.71,0,.27,.823,'858c8c')
 for j in range(13):box(0,2.16+.311*j,0,.541,.034,.037,iron)
 for i in range(9):box(0,.51+.12*i,0,.283,.062,.283,gold,a=.47)
with model('wire'):
 for h,d in [(6.52,0),(8.55,.92),(8.55,-.92),(9.24,0),(9.24,-.92),(9.24,.92)]:
  def wpt(i):return (i*2,h-.45*sin(pi*i/12),d)
  for j in range(12):post(wpt(j),wpt(j+1),.014,iron,n=4)
with model('fence'):
 for x in (-1,1):box(x,.562,0,.069,1.124,.061,iron)
 for y in (.34,.78,1.061):box(0,y,0,2,.053,.047,iron)
 solid(0,0,2,.099,0,1.1)
with model('streetSign'):
 cyl(0,0,0,.052,2.63,iron)
 board('青庭駅　駅前通り',0,2.47,0,1.56,.37)
 board('青庭町　商店街',0,2.06,0,1.56,.35,sea)
 solid(0,0,.154,.154,0,2.3)
with model('mail'):
 # The first-model round pillar postbox, including the collection-door side.
 scarlet=coat('b63729',enamel);dark='8c3027'
 cyl(0,.008,0,.251,.106,'908e85',n=24)
 cyl(0,.076,0,.218,.167,'414548',.146,24)
 cyl(0,.214,0,.141,.287,iron,n=20)
 cyl(0,.381,0,.144,.064,'927e5f',.261,28)
 for y,h,r,t in [(.418,.069,.284,.284),(.481,.826,.263,.262),(1.287,.033,.286,.283),
                   (1.323,.049,.306,.291),(1.369,.094,.291,.132),(1.462,.02,.127,.044)]:
  cyl(0,y,0,r,h,scarlet,t,36)
 for y in [.494,1.274,1.318]:cyl(0,y,0,.27,.011,dark,n=36)
 corner(0,1.155,.229,.354,.17,.115,dark,.024)
 box(0,1.136,.294,.282,.041,.013,'2b2423')
 box(0,1.143,.313,.262,.033,.035,'705047',tilt=.385)
 corner(0,1.232,.299,.382,.061,.169,scarlet,.024)
 word('〒',0,.958,.268,.128,.108,ivory)
 word('郵 便',0,.812,.268,.169,.074,ivory)
 word('POST',0,.726,.267,.129,.042,ivory)
 box(0,.585,.249,.153,.082,.047,'c29c67')
 word('1 - 16',0,.587,.279,.103,.037,'663c2b')
 # Notice case and a brass latch around the corner.
 for q in [-1,1]:
  box(q*.248,.871,0,.067,.582,.269,dark)
  box(q*.285,.868,0,.018,.531,.226,scarlet)
  for y in [.689,1.047]:cyl(.276*q,y,.136,.02,.054,'805049',n=8)
  post((q*.28,.906,-.082),(q*.307,.906,-.082),.023,'a69668')
 box(-.304,.9,0,.024,.284,.186,ivory)
 for j in range(8):box(-.318,1.003-.031*j,0,.004,.008,.163,dark if j%3==0 else iron)
 solid(0,.024,.626,.67,0,1.48)
