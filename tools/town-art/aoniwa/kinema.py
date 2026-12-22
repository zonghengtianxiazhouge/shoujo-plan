"""A small one-screen town theatre, with real lobby, stalls and a recessed screen."""
with model('velvetSeat'):
 for s in [-1,1]:
  box(s*.289,.249,0,.091,.471,.397,'38373b')
  box(s*.289,.009,0,.094,.026,.414,'25262b')
  corner(s*.338,.634,.036,.079,.087,.512,'704e36')
  box(s*.339,.51,.04,.047,.294,.361,'382d30')
  cyl(s*.334,.681,-.131,.043,.011,'28272a')
 corner(0,.351,.066,.664,.162,.436,coat('9b3341',fabric),.058)
 corner(0,.763,.267,.656,.719,.151,coat('812839',fabric),.057)
 corner(0,.957,.178,.623,.325,.114,coat('b2494e',fabric),.04)
 for s in [-1,1]:box(s*.219,.784,.191,.014,.549,.021,'6b2f39')
 box(0,.998,.346,.138,.073,.014,'bd8e5d')
 solid(0,.013,.728,.624,0,1.139)
with model('seatCurtain'):
 for j in range(34):
  Z=.101*cos(j*.674)
  box((j-16.5)*.051,2.636,Z,.079,5.23,.077,coat(pick(['611f2d','7c2436','842b36','82273b']),fabric))
 box(0,.313,0,1.842,.026,.341,brass)
with model('queue'):
 cyl(0,0,0,.195,.059,brass,.156)
 cyl(0,.013,0,.039,.902,brass)
 ball(0,.939,0,.073,.073,.073,brass)
 solid(0,0,.286,.294,0,.92)
with model('popcorn'):
 cyl(0,0,0,.074,.212,'90343d',.12,n=16)
 for j in range(7):
  a=2*pi*j/7
  post((cos(a)*.073,.006,sin(a)*.073),(cos(a)*.115,.209,sin(a)*.115),.011,ivory,n=4)
 for j in range(19):
  a=j*2.399;r=U(.012,.096)
  ball(r*cos(a),U(.201,.262),r*sin(a),.031,.028,.03,'e8c87e',6,3,.139)
with model('cinema'):
 title,tone,w,d=storeShell('cinema')
 # Upper facade and a stepped, enamel marquee over the street.
 box(0,4.922,-.119,w,3.173,.436,'dec699')
 for s in [-1,1]:
  X=s*7.374
  for q in range(3):
   h=7.492-q*.43
   box(X+s*(q-1)*.363,h*.5,.291,.341,h,.611,'983946' if q!=1 else tone,True)
   box(X+s*(q-1)*.363,h*.5,.619,.042,h-.236,.047,'efb65d')
  for q in range(3):box(s*4.293,4.532+q*.317,.181,4.792,.081,.211,'934339')
  for j in range(3):
   x=s*(2.17+j*1.729)
   poster(x,1.448,.187,1.247,1.719,j)
   box(x,1.434,.098,1.392,1.888,.111,'664a35')
   box(x,2.368,.336,1.246,.094,.414,brass,tilt=.426)
   glow(x,2.188,.482,1.941,.828)
  attach('streetPlanter',s*6.038,0,2.423)
  attach('banner',s*6.517,0,3.886)
 for j in range(3):
  corner(0,3.012+j*.179,1.921,13.244-.179*j,.172,3.991-.174*j,'94313d' if j!=1 else 'f0b864',.127)
 corner(0,3.746,1.914,12.73,.568,3.632,'fff0c4',.071)
 word('上映中　汐風の手紙　　１０：００　１４：１０　１８：２０',0,3.711,3.771,10.834,.284,'382832')
 for j in range(54):
  x=-6.26+j*.236
  ball(x,2.992,3.934,.061,.06,.061,'ffce85',7,4)
 corner(0,5.149,.406,10.547,1.619,.533,'8d3741',.111)
 frame(0,5.129,.701,10.318,1.381,.041,.018,'ffcf73')
 word(title,0,5.174,.749,8.941,.938,'ffe5af')
 for s in [-1,1]:box(s*5.698,3.456,2.241,.163,6.91,.164,'823b3c',True)
 for j in range(4):glow((j-1.5)*2.292,2.654,2.084,3.237,.751)
 # A two-sided screen wall; the opening leads down a clear centre aisle.
 for s in [-1,1]:
  X=s*4.531
  box(X,3.195,-4.167,6.819,6.388,.183,'653640',True)
  box(X,1.011,-4.014,6.822,.082,.13,brass)
  attach('seatCurtain',s*1.994,.114,-4.009)
  solid(s*1.994,-4.007,1.83,.311,.116,2.516)
  for j in range(5):
   z=-5.94-j*2.222
   box(s*7.682,2.437,z,.161,4.868,2.079,coat('562e3a',fabric))
   box(s*7.552,2.411,z,.191,1.044,.186,brass)
   cyl(s*7.397,2.21,z,.127,.399,'ffc569')
   glow(s*7.159,2.378,z,2.39,.764)
  for j in range(7):
   z=-5.633-1.193*j
   for k in range(7):attach('velvetSeat',s*(1.399+k*.791),.116,z)
   box(s*.974,.131,z,.106,.028,.711,'ffe5af')
  box(s*4.613,.169,-15.824,6.672,.179,1.964,'5e3432')
  attach('seatCurtain',s*6.458,.117,-16.381)
  solid(s*6.458,-16.381,1.839,.327,.114,5.212)
 box(0,5.132,-4.161,2.404,2.671,.189,'653640')
 board('１ 番 館',0,3.049,-3.912,2.343,.489,'392f3e')
 # A modeled title card (not a movie or a flat painted exterior).
 solid(0,-16.566,11.427,.353,.723,4.813)
 corner(0,3.121,-16.646,11.427,4.793,.187,'221f27')
 corner(0,3.139,-16.517,10.994,4.469,.128,'c9e3dd')
 box(0,2.149,-16.441,10.931,2.311,.036,'507f86')
 post((3.81,4.102,-16.413),(3.81,4.102,-16.401),.531,'fff4cc',n=38)
 for j in range(31):
  box(U(-4.836,4.876),U(1.041,3.019),-16.404,U(.058,.671),.029,.016,'8fb5ad')
 word('汐 風 の 手 紙',0,3.459,-16.293,6.338,.782,'383549')
 word('Letters on the sea breeze',0,2.567,-16.319,3.951,.237,'ffefd4')
 glow(0,3.33,-15.921,6.892,.984,1)
 for s in [-1,1]:glow(s*3.93,3.982,-15.841,6.341,1.247,1)
 # Ticket counter, concessions and a pair of queue ropes.
 oakCase(4.846,-2.683,4.336,.902,.87,'a17654',.114)
 attach('till',4.261,1.064,-2.493)
 for j in range(9):attach('popcorn',5.001+j%3*.301,1.058,-2.399-.244*(j//3))
 board('ポップコーン　380　　ソーダ　240',5.066,2.491,-3.802,4.286,.429,tone)
 oakCase(-4.663,-2.79,3.658,.946,.784,'70412f',.114)
 attach('till',-4.536,1.108,-2.716)
 board('チ ケ ッ ト',-4.861,2.226,-3.78,3.808,.518,tone)
 for x in [-5.863,-3.476]:
  attach('queue',x,.114,-2.209);attach('queue',x,.114,-.711)
  def sag(j):return (x,.923-.356*sin(j*pi/12),-2.21+j*.125)
  for k in range(12):post(sag(k),sag(k+1),.032,tone)
  solid(x,-1.461,.151,1.499,.562,.383)
 for X in [-5.332,-2.215,2.177,4.882]:
  beadLamp(X,2.237,-2.41,tone)
 box(0,3.258,-2.01,w-.115,.206,4.129,'84574a')
