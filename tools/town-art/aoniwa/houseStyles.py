"""Visible 'thresholds' for the other three families. Furnishings, switches,
screens and books share the measured floor datum of the seated action rigs.
"""
def hinoki():
 cedar=coat('824d32',timber);end=coat('915839',grainY)
 # Traditional chigai-dana screen above the backs of the fixed bench, clear
 # of the shoji to the garden and of the one-metre passage to the alcove.
 for z in [-2.29,.512,3.561]:
  box(0,2.583,z,8.587,.172,.169,cedar)
  box(0,2.473,z,8.578,.051,.213,walnut)
  for s in [-1,1]:box(s*4.197,1.337,z,.142,2.672,.137,end)
 for x in [-3.683,-2.354,-1.02,.327,1.678,3.033]:
  box(x,2.679,0,.082,.08,8.12,cedar)
 for x in [.995,2.96,4.177]:
  box(x,1.276,.518,.092,2.552,.108,end,True)
 for l,r in [(.996,2.96),(2.96,4.172)]:
  X=(l+r)*.5;W=r-l
  box(X,2.27,.518,W,.35,.054,'ecddbc')
  box(X,2.076,.518,W,.057,.093,cedar)
  for j in range(1,round(W/.092)):
   box(l+W*j/round(W/.092),2.27,.548,.018,.359,.029,cedar)
  if l<2:continue
  box(X,1.102,.518,W,1.907,.046,'efe4c3',True)
  for j in range(1,6):
   for q in [-1,1]:box(l+W*j/6,1.063,.518+q*.03,.023,1.961,.024,end)
  for j in range(11):box(X,.142+j*.19,.518,W,.018,.078,cedar)
  box(X,.154,.518,W,.284,.084,cedar)
 # Split indigo noren; embroidered white roundels using cut solid faces.
 X=-2.816;Z=-2.294;whiteTea='f5e5c3'
 post((-4.202,2.339,Z),(-1.409,2.339,Z),.019,cedar)
 for x in [-4.103,-1.471]:post((x,2.319,Z),(x,2.491,Z),.012,walnut)
 for j in range(5):
  x=X+(j-2)*.508;D=Z+.03;H=1.758+.014*sin(j)
  ink=coat(['365676','314d69','3b5871'][j%3],fabric)
  def curtain(u,y):return (x+u,y,D+.019*sin(u*21.44+j)+.009*sin(12*y))
  for k in range(16):
   a,b=(k-8)*.03092,(k-7)*.03092
   P.geo([curtain(a,H),curtain(b,H),curtain(b,2.313),curtain(a,2.313)],[(0,1,2,3)],ink)
   for y in [H+.058,H+.08]:
    p,q=curtain(a,y),curtain(b,y)
    post((p[0],p[1],p[2]+.015),(q[0],q[1],q[2]+.015),.0046,whiteTea,n=4)
  for u in (-.17,.177):box(x+u,2.318,D,.039,.108,.054,ink)
  y=2.041
  post((x,y,D+.034),(x,y,D+.038),.112,whiteTea,n=24)
  post((x,y,D+.038),(x,y,D+.041),.101,ink,n=24)
  for k in range(5):
   t=k*2*pi/5
   post((x+sin(t)*.047,y+cos(t)*.047,D+.042),(x+sin(t)*.047,y+cos(t)*.047,D+.046),.035,whiteTea,n=9)
  post((x,y,D+.046),(x,y,D+.049),.019,ink,n=9)
 # Six half-step woven mats. Long cloth selvage on opposed sides, not a rug.
 for j in range(2):
  for k in range(3):
   x=1.508+j*1.743;z=1.05+k*.931
   box(x,.009,z,1.736,.021,.923,coat(['d4be84','c5b47c','c6b87c'][(j+k)%3],fabric))
   for q in [-1,1]:box(x,.019,z+.439*q,1.739,.004,.052,coat('455f54',fabric))
   for m in range(18):box(x,.02,z+(m-8.5)*.045,1.725,.001,.003,'aa9767')
 # A wicker bowl with mikan, stems and one green leaf.
 x=-1.993;z=-.669
 cyl(x,.724,z,.104,.068,cedar,.18,21)
 for j in range(4):cyl(x,.739+j*.016,z,.134+.016*j,.008,oak,n=21)
 for j in range(7):
  t=j*pi/3;r=.093 if j<6 else .024
  u=x+cos(t)*r;v=z+sin(t)*r;y=.805 if j<6 else .864
  ball(u,y,v,.047,.042,.048,['ee902a','e7ab30','e5861d'][j%3],10,6)
  cyl(u,y+.038,v,.008,.006,'586a34',.003)
  if j%3==0:ball(u+.024,y+.04,v,.028,.003,.011,'628234',7,3)
 for x,z in [(-1.766,-.827),(1.967,2.148)]:attach('akari',x,1.899,z)

with model('akari'):
 cyl(0,.458,0,.007,.339,iron)
 cyl(0,-.009,0,.078,.036,walnut,n=20)
 for j in range(14):
  def rib(k):return .091+.187*pow(max(0,sin(k*pi/14)),.744)
  cyl(0,j*.034,0,rib(j),.034,coat('ebd19a',bulb),rib(j+1),n=22)
  cyl(0,j*.034,0,rib(j)+.003,.004,'c59860',n=22)
 cyl(0,.477,0,.071,.023,walnut,n=20)
 post((.124,.123,.196),(.124,-.089,.196),.0025,walnut,n=4)
 ball(.124,-.095,.196,.009,.019,.009,oak,7,4)

def maison():
 rose=coat('cc847d',plaster);cream=coat('f9e8ce',plaster);rim=coat('b99661',copper)
 # Pressed plaster, with a narrow brass inset in the reveal. The curved soffit
 # has its own underside rather than a painted silhouette.
 Z=.38
 def arch(x,r,rise,col):
  def xy(j,z):
   t=pi*j/26
   return x+r*cos(t),1.862+rise*sin(t),z
  for j in range(26):
   a,b,c,d=xy(j,Z+.101),xy(j+1,Z+.101),xy(j,Z-.101),xy(j+1,Z-.101)
   P.geo([a,b,c,d,(a[0],2.738,a[2]),(b[0],2.738,b[2]),(c[0],2.738,c[2]),(d[0],2.738,d[2])],[(1,0,4,5),(2,3,7,6),(0,1,3,2)],col,.952)
   post(a,b,.046,cream,n=9)
   post((a[0],a[1],a[2]+.047),(b[0],b[1],b[2]+.047),.008,rim,n=6)
  for s in (-1,1):
   u=x+s*r
   box(u,1.371,Z,.132,2.742,.241,col,True)
   post((u,.024,Z+.114),(u,1.87,Z+.114),.053,cream,n=11)
   for y,h in [(.061,.119),(1.791,.021),(1.856,.041)]:
    box(u,y,Z,.185,h,.332,rim)
 arch(.063,1.46,.718,rose)
 arch(2.539,.931,.619,cream)
 box(-2.557,2.449,Z,2.261,.591,.197,rose)
 box(-2.559,2.148,Z,2.28,.067,.247,cream)
 # Fluted painted skirting wrapping both side walls, wall mouldings.
 for s in (-1,1):
  x=s*3.635
  box(x,.45,0,.026,.877,7.996,'dfb4a9')
  for y in [.082,.829,.898,2.612]:
   box(x-.028*s,y,0,.072,.051,7.996,cream)
 # A rail of pleated dresses with shoulders, hangers and an open shoe shelf.
 x=-3.291
 for z in [-1.731,.018]:
  cyl(x,.134,z,.018,1.571,rim)
  ball(x,1.715,z,.036,.041,.037,rim)
 post((x,1.679,-1.755),(x,1.679,.04),.018,rim)
 corner(x,.106,-.859,.523,.118,1.94,cream,.032)
 solid(x,-.84,.479,1.811,0,1.697)
 attach('entryShoes',x,.171,-.339,pi/2)
 for j,col in enumerate(['7e94ad','f7dcbd','a8524e','41526c','c5aa9e','9d556c','d9ae97','f5dab8']):
  z=-1.592+.179*j;X=x+.015*sin(3*j);H=.41 if j%2 else .701
  post((X,1.562,z),(X,1.678,z),.006,rim)
  for q in [-1,1]:
   post((X,1.553,z),(X+q*.192,1.495,z),.009,oak)
  v=[];f=[]
  for k,(w,y) in enumerate([(.059,1.545),(.194,1.476),(.159,1.215),(.123,1.09),(.233,H)]):
   for t in range(22):
    a=t*pi/11;u=cos(a)*w
    v.append((X+u,y-.017*sin(a*4),z+sin(a)*(.068+.012*sin(a*8))))
    if k>0:
     n=k*22+t;m=k*22+(t+1)%22
     f.append((n,m,m-22,n-22))
  P.geo(v,f,coat(col,fabric))
  box(X,1.091,z,.254,.039,.137,coat('fbefdc',fabric))
 for x,z in [(-1.598,-.94),(1.81,1.934)]:
  for j in range(3):
   y=1.979+.227*j;X=x+(j-1)*.32
   cyl(X,y,z,.006,2.681-y,rim)
   cyl(X,y+.079,z,.048,.063,rim,.032,n=13)
   ball(X,y,z,.133,.136,.133,coat('f9e7bd',bulb),18,9)
 # A take-up reel, film canisters and the theatre's current programme,
 # viewed from the couch. A branch of the cinema, not external artwork.
 attach('pictureHouse',1.873,0,3.76,pi)
 glow(1.981,1.976,3.643,1.98,.525)
with model('pictureHouse'):
 corner(0,.355,-.006,2.039,.708,.47,'e3bca5',.052,True)
 for j in (-1,0,1):
  box(j*.645,.381,.231,.614,.461,.042,'f9dfc6')
  post((j*.645,.449,.248),(j*.645,.449,.289),.022,coat('c29957',copper),n=11)
 # Low relief film print in a bevelled frame.
 frame(-.371,1.556,-.16,.826,1.144,.048,.063,'8f654b')
 box(-.371,1.556,-.163,.791,1.114,.024,'fee5ba')
 box(-.371,1.571,-.141,.681,.956,.027,'374c64')
 post((-.371,1.591,-.124),(-.371,1.591,-.113),.261,'e9a989',n=40)
 for i in range(3):
  box(-.371,1.418-i*.051,-.107,.682,.033,.013,['527282','ae7361','55687a'][i])
 for j in range(4):
  X=-.641+.174*j
  P.geo([(X-.088,1.437,-.097),(X+.087,1.437,-.097),(X,1.531+.171*sin(j),-.097)],[(0,1,2)],'2c4856')
 word('汐風の手紙',-.371,1.942,-.087,.537,.094,'ffebc9')
 word('lettres en bleu',-.371,1.209,-.087,.423,.041,'f7e2ba')
 # Super 8 projector; unequal film spools on a folding feed arm.
 corner(.421,.866,.021,.427,.237,.229,'536675',.029)
 post((.212,.911,.047),(.131,.911,.047),.061,iron,n=17)
 post((.131,.911,.047),(.113,.911,.047),.046,'b0baae',n=17)
 for X,H,R in [(.251,1.141,.128),(.586,1.198,.154)]:
  post((.453,.907,.008),(X,H,.008),.024,iron)
  post((X,H,-.026),(X,H,.073),R*.899,walnut,n=28)
  post((X,H,.071),(X,H,.084),R,'ccbe98',n=29)
  post((X,H,.084),(X,H,.101),.02,iron)
  for k in range(6):
   u=X+R*.64*sin(k*pi/3);v=H+R*.64*cos(k*pi/3)
   post((u,v,.084),(u,v,.087),R*.214,'414948',n=10)
 for j in range(3):cyl(-.153,.709+j*.043,.037,.118,.039,coat(['b25948','c6b297','476562'][j],metal),n=24)
 attach('littleDaisies',-.84,.717,.044)

def bibliotheque():
 railC=coat('674b38',timber);br=coat('c29955',copper);moss='416862'
 # Books run above the unbroken passage between the two salons.
 for s in (-1,1):
  x=s*4.145
  box(x,.558,0,.044,1.089,8.794,moss)
  for h in [.085,.982,1.112]:box(x-s*.046,h,0,.062,.061,8.814,railC)
  for j in range(18):box(x-s*.023,.534,(j-8.5)*.484,.031,.794,.033,'34564f')
  for z in [-2.691,.522,3.601]:
   box(x-s*.044,1.37,z,.144,2.737,.146,railC)
  box(s*2.543,2.628,0,.116,.173,8.8,railC)
 for z in [-2.691,.522,3.601]:box(0,2.634,z,8.31,.137,.191,railC)
 for j in range(12):
  x=(j-5.5)*.682
  attach('bookBay'+str(j%3),x,1.997,.541)
 for j in range(6):
  for k in range(2):attach('bookBay'+str((j+k)%3),3.038+k*.682,.017+.33*j,.541)
 solid(3.38,.54,1.364,.299,.005,1.995)
 for x in [-3.621,2.71,4.052]:
  box(x,.992,.521,.081,1.991,.34,railC,True)
  for y in [.111,1.863]:box(x,y,.523,.133,.148,.387,railC)
 for y in [1.994,2.323,2.655]:
  box(0,y,.722,8.139,.042,.071,railC)
  box(0,y,.761,8.133,.008,.012,br)
 # Window seat lighting. A brass library lamp over each island.
 for X,Z in [(-1.798,-.756),(1.819,2.269)]:
  cyl(X,2.107,Z,.013,.582,br)
  cyl(X,2.239,Z,.059,.09,br,.031)
  cyl(X,2.027,Z,.273,.206,coat('36776c',enamel),.076,20)
  cyl(X,2.011,Z,.282,.034,br,.268,20)
  ball(X,2.014,Z,.194,.072,.194,'ffeebd',17,6)
  post((X+.099,2.016,Z+.189),(X+.099,1.829,Z+.189),.003,br,n=5)
  ball(X+.099,1.817,Z+.189,.009,.026,.009,br)
 attach('listeningShelf',3.84,.023,2.311,-pi/2)
 glow(3.561,1.371,2.241,2.249,.56)
with model('listeningShelf'):
 C0=coat('704632',timber)
 for x in [-.78,.78]:
  for z in [-.183,.183]:box(x,.373,z,.059,.746,.059,walnut)
  box(x,.47,0,.041,.437,.463,C0)
 for y in [.229,.719]:box(0,y,0,1.743,.068,.488,C0)
 for j in range(22):
  x=.022+j*.031
  box(x,.426,.024,.027,.325,.333,['f6e5b8','ba6752','817b8c','3a4855','757566'][j%5])
  box(x,.526,.191,.018,.036,.005,'ffecc9')
 corner(-.36,.422,.016,.545,.285,.431,'495352',.018)
 for j in [-1,1]:post((-.359+.177*j,.441,.224),(-.359+.177*j,.441,.257),.034,'c69869',n=11)
 solid(0,0,1.732,.479,0,.749)
 corner(0,.81,0,.506,.107,.382,'ad6c48',.027)
 cyl(-.036,.865,.011,.164,.011,'b7aa8e',n=37)
 cyl(-.036,.876,.011,.154,.011,'333440',n=43)
 cyl(-.036,.887,.011,.052,.002,'cf553e',n=27)
 cyl(-.036,.889,.011,.005,.013,'f4d584',n=8)
 cyl(.167,.86,-.122,.027,.081,iron)
 post((.167,.937,-.122),(.095,.909,.084),.006,'cdb289')
 box(.093,.901,.081,.031,.027,.039,'f0ba59')
 for s in [-1,1]:
  x=s*.584
  corner(x,.989,.011,.316,.474,.282,C0,.018)
  for y,r in [(.911,.122),(1.124,.061)]:
   post((x,y,.147),(x,y,.158),r,iron,n=26)
   post((x,y,.158),(x,y,.183),r*.797,'202633',r*.901,n=22)
   post((x,y,.161),(x,y,.184),r*.36,'b29561',n=16)
 # Two record jackets in a picture rail, right above the turntable.
 for s in [-1,1]:
  x=s*.228
  box(x,1.632,-.248,.419,.419,.022,'ebdbae' if s<0 else '34415a')
  post((x+.033,1.654,-.239),(x+.033,1.654,-.228),.134,'357575' if s<0 else 'd97448',n=31)
  word('時雨' if s<0 else '月の夜',x-.029,1.508,-.218,.202,.057,'553b42' if s<0 else 'f8d8ae')
 box(0,1.395,-.238,1.034,.041,.108,oak)
for edition in range(3):
 with model('bookBay'+str(edition)):
  box(0,.164,-.096,.682,.328,.054,'624332')
  box(0,.016,0,.682,.032,.303,walnut)
  box(-.323,.169,0,.036,.33,.307,walnut)
  tomes(-.28,.031,.048,15+edition,36+edition)
  if edition==1:attach('potBlue',.266,.036,.039)
def dressInterior(i):
 seed=random.getstate()
 (hinoki,maison,bibliotheque)[i-1]()
 random.setstate(seed)
