"""A summer park at the mouth of the canal. Centre (91, 111).
The walk around the fountain is a small loop with four entrances; the path
crosses under the trees to a covered arbor and the riverside benches."""
paint(metal,'6a8d83','577a70','43685e','335a50','779989')
paint(grass,'90a269','8ba163','9ab26a','95aa65')
paint(paver,'cbb28c','c4b896','cbb799','c7b193','c2ae93')
def ring(x,y,z,r,width,h,c,n=56):
 v=[];f=[]
 for k in range(n):
  a=k*2*pi/n
  for R,H in [(r-width*.5,0),(r+width*.5,0),(r+width*.5,h),(r-width*.5,h)]:
   v.append((x+R*sin(a),y+H,z+R*cos(a)))
  for j in range(4):
   t=(j+1)%4;k0=k*4;k1=(k0+4)%(n*4)
   f.append((k0+j,k1+j,k1+t,k0+t))
 P.geo(v,f,c)
def stoneBand(radius,y,N,w,h,pal):
 for k in range(N):
  a=k*2*pi/N
  box(sin(a)*radius,y,cos(a)*radius,radius*2*pi/N-.013,h,w,pick(pal),a=a)
with model('parkLawn'):
 # Outer walkway and planting islands stop short of both the road and the river.
 cyl(0,.004,0,24.357,.013,'90a269',n=112)
 cyl(0,.015,0,22.813,.022,'ad9a77',n=114)
 cyl(0,.033,0,22.639,.012,'cbb799',n=114)
 cyl(0,.044,0,18.842,.013,'8ba163',n=112)
 stoneBand(18.97,.062,222,.174,.037,['b39676','b39475','c8b091'])
 stoneBand(22.558,.051,261,.197,.03,['c3ad8e','c0a779'])
 for j in range(4):
  a=j*pi/4
  L=49.15 if j==0 else (58.496 if j==2 else 43.792)
  box(0,.064,0,3.647,.007,L,'cbb799',a=a)
  for s in [-1,1]:
   box(s*1.762*cos(a),.069,-s*1.762*sin(a),.131,.009,L,'ad8b67',a=a)
   for k in range(18 if j!=2 else 21):
    q=7.941+.993*k
    box(s*sin(a)*q,.072,s*cos(a)*q,3.359,.004,.021,'b39a7f',a=a)
 cyl(0,.065,0,8.315,.024,'c7b193',n=94)
 stoneBand(8.106,.091,88,.371,.029,['a89379','b39974','ab916c'])
 stoneBand(5.361,.093,68,.136,.028,['ddc6a2','ae9469'])
 for i in range(16):
  a=i*pi/8
  def xyz(r,u):return (r*sin(a)+u*cos(a),.11,r*cos(a)-u*sin(a))
  P.geo([xyz(4.331,0),xyz(5.387,-.329),xyz(7.471 if i%2==0 else 6.381,0),xyz(5.387,.329)],[(0,1,2),(0,2,3)],'967857' if i%2 else '887555')
 for x in [-1,1]:flat(x*27.978,.061,0,5.339,3.656,'cbb799')
 flat(0,.061,-25.321,3.63,3.971,'cbb799')
 for t in [-1,1]:
  for j in range(4):
   z=t*(11.84+j*1.716)
   flat(0,.074,z,1.68,.119,'d9c492')
place('parkLawn',91,0,111)
with model('flight'):
 # Cast-bronze kingfisher above the spring. Slim remiges drawn in actual mesh.
 ball(0,0,0,.409,.223,.189,'527960',15,9)
 ball(.251,.118,0,.189,.173,.173,'456b60',14,8)
 post((.345,.144,0),(.773,.109,0),.069,'44645c',.007,10)
 for s in [-1,1]:
  ball(.317,.153,.158*s,.039,.039,.019,brass,9,6)
  for j in range(8):
   x=.186-j*.046
   p=Vector((x,.019,.103*s))
   q=Vector((x-.318-.063*j,.721-.063*j,(.711+.057*j)*s))
   b=Vector((.071,.003,.005))
   m=(p+q)*.5+Vector((0,.18,0))
   P.geo([p,m-b,m+Vector((0,.038,0)),m+b,q],[(0,1,2),(2,1,4),(0,2,3),(3,2,4)],'6a8d83' if j%2 else '43685e')
  post((-.107,.048,.083*s),(-.715,.217,.142*s),.096,'6a8d83',.036,7)
with model('townFountain'):
 stone=['b7aa90','c3b69b','cec3a9','baab92']
 cyl(0,0,0,3.687,.369,'91866d',n=64)
 ring(0,.169,0,3.544,.393,.306,'b7a689',72)
 stoneBand(3.591,.463,48,.413,.163,stone)
 ring(0,.517,0,3.367,.064,.021,'8b977d',64)
 cyl(0,.424,0,3.362,.031,coat('4d9594',pond),n=84)
 for j in range(18):
  a=j*2*pi/18
  solid(3.198*sin(a),3.198*cos(a),1.133,1.141,0,.56)
 solid(0,0,4.789,4.789,0,.543)
 # Fluted pedestal and two bowls; water leaves a gap over four ornamental plaques.
 for y,h,r,R,c in [(.451,.178,.819,.781,'bcb091'),(.602,.135,.724,.647,'6a8d83'),(.704,.711,.589,.297,'b5aa91'),(1.373,.138,.394,.391,'708c81'),(1.492,.173,.413,1.127,'5b877f'),(1.658,.073,1.177,1.163,'75988b'),(1.693,.041,1.086,1.089,coat('599699',pond)),(1.729,.57,.299,.196,'887861'),(2.244,.152,.213,.668,'577a70'),(2.396,.077,.692,.661,'779989'),(2.461,.028,.614,.616,coat('59acaf',pond))]:
  cyl(0,y,0,r,h,c,R,48)
 for i in range(18):
  a=i*pi/9
  post((.571*sin(a),.686,.571*cos(a)),(.312*sin(a),1.391,.312*cos(a)),.039,'cabb99')
 cyl(0,2.471,0,.141,.31,'43685e',.05,n=17)
 attach('flight',0,2.919,0,-.142)
 for i in range(16):
  a=i*pi/8
  def stream(t):
   r=1.124+1.428*t
   return (sin(a)*r,1.733+1.196*t-2.469*t*t,r*cos(a))
  for j in range(18):
   post(stream(j/18),stream((j+1)/18),.018 if j>10 else .026,coat('98d8e1',sprayWater),n=5)
  for j in range(9):
   x,y,z=stream(.909+.113*j/9)
   ball(x+U(-.127,.124),y+U(-.046,.117),z+U(-.143,.161),.02,.038,.024,coat('aeddeb',sprayWater),6,3)
  X,Y,Z=stream(1)
  for j in range(2):ring(X,.461+.004*j,Z,.116+.149*j,.011,.011,coat('a6d4d3',sprayWater),16)
  def fall(t):
   r=.66+.33*t
   return (r*sin(a),2.457-.722*t*t,r*cos(a))
  for j in range(9):post(fall(j/9),fall((j+1)/9),.019,coat('bde2e2',sprayWater),n=5)
 for i in range(4):
  a=i*pi/2
  box(sin(a)*3.825,.267,cos(a)*3.825,.561,.227,.056,'416256',a=a)
  word('青庭の泉',3.862*sin(a),.271,3.862*cos(a),.472,.113,'dac697',a)
place('townFountain',91,.097,111)
with model('roseBank'):
 for s in [-1,1]:
  for j in range(14):
   x=(j-6.5)*.323
   box(x,.121,s*.702,.306,.237,.159,pick(['9c5e48','a76545','995d40','94533b']))
  box(2.196*s,.113,0,.201,.214,1.329,'96523c')
 flat(0,.141,0,4.313,1.299,'604932')
 for j in range(3):
  x=(j-1)*1.381
  clump(x,.383,0,.859,.487,.643,shrubTones[0],9,5,.773)
  for k in range(6):
   a=k*2.398
   attach('hydrangea'+str(2 if j!=1 else 3),x+.671*cos(a),U(.613,.843),.489*sin(a),a)
  attach('meadow1',x,.222,.467)
 solid(0,0,4.414,1.479,.039,.823)
for j in range(8):
 a=(j+.5)*pi/4
 X=91+9.887*sin(a);Z=111+9.887*cos(a)
 place('roseBank',X,.074,Z,a)
 if j==6:continue
 # The NW wedge is occupied by the pergola. The adjacent SW wedge
 # receives the paired trees, seat and lamp instead. Keep the outer
 # ring planting on its original bearings.
 bearing=3*pi-a if j==5 else a
 for k in range(pick([1,2])):
  t=bearing-.081+.171*k;r=U(13.584,14.713)
  x=91+r*sin(t);z=111+r*cos(t)
  place('tree'+str([0,3,1,0,1,3,0,1][j] if k==0 else (j+1)%4),x,.063,z,U(-pi,pi))
  place('meadow2',x-.449,.065,z-.876)
 place('bench',91+16.938*sin(bearing),.075,111+16.938*cos(bearing),bearing+pi)
 sconce=bearing+(-.158 if j==5 else .11)
 place('lamp',91+17.542*sin(sconce),.071,111+17.542*cos(sconce))
 if j in (0,1,4,5):place('hedge1',91+17.883*sin(bearing),.073,111+17.883*cos(bearing),bearing+pi)
 for i in range(3):
  t=a-.22+i*.231
  x=91+23.726*sin(t);z=111+23.726*cos(t)
  if z<87.49 or z>134.551:continue
  base=.015
  if (j,i)==(7,2):x,z,base=87.994,128.209,.057  # Leave the south gate open.
  place('meadow1',x,base,z+.112)
  if j%3!=i:place('tree'+str([1,0,2,0][(j+i)%4]),x,base+.005,z,U(-pi,pi))
# A vine-covered rest stop. Vary the sizes of hanging racemes to break repetition.
def fujiFlower(p,a,r,tone):
 # Local +z away from the stem. Fold the banner, two side wings and the
 # projecting keel on different planes. The yellow eye faces outwards.
 tangent=Vector((cos(a),0,-sin(a)))*r;out=Vector((sin(a),0,cos(a)))*r
 top=Vector((0,r,0))
 def at(x,y,z):return p+x*tangent+y*top+z*out
 P.geo([at(*u) for u in [(0,0,.08),(-.92,.42,.71),(-1.03,.989,.824),(-.564,1.387,.649),
         (0,1.201,.497),(.578,1.302,.775),(1.067,.842,.714),(.768,.265,.588),(0,.641,.404)]],
       [(8,j,(j+1)%8) for j in range(8)],coat(tone,blossom),.767)
 for sign in [-1,1]:
  P.geo([at(0,.12,.17),at(.699*sign,-.32,.81),at(.289*sign,-.761,1.464),
         at(.111*sign,-.543,.803),at(.365*sign,-.271,.917)],
        [(0,1,4),(1,2,4),(2,3,4),(3,0,4)],coat(tint(tone,.761),blossom))
 P.geo([at(0,.142,.18),at(-.27,-.263,.842),at(0,-.388,1.545),at(.253,-.311,.851),at(.017,-.13,.996)],
       [(0,1,4),(1,2,4),(2,3,4),(3,0,4)],coat('f7e6ff',blossom))
 P.geo([at(-.289,.471,.556),at(0,.173,.416),at(.319,.416,.562),at(0,.714,.531)],[(0,1,2,3)],coat('f8d761',blossom))
with model('wisteria'):
 mid=atRange()
 pal=['9c8ada','aea5e6','9075c5','c3b8e8','7159ae']
 for i in range(18):
  a=i*2.397
  x=.158*sin(a)*U(.446,1.672);z=.143*cos(a)*U(.417,1.416)
  tones=[color(pick(pal)) for _ in range(8)]
  start=twigMark()
  if i%2==0:
   # Pinnate leaves turn down around the frame.
   origin=Vector((x,-.003,z))
   u=Vector((.327*sin(a),-.231,.327*cos(a)))
   post(origin,origin+u,.0042,coat('739036',foliage),.0018,4)
   for j in range(5):
    for s in (-1,1):
     t=.165+.143*j
     b=a+s*(1.023-.26*t)
     pos=origin+u*(t+s*.025)
     ray=Vector((sin(b),-.21-.44*sin(i+j),cos(b)))*(.175-.056*t)
     side=Vector((cos(b),-.213,-sin(b)))*(.037-.009*t)
     leaf(pos,ray,side,coat(['558138','81a450','72a345','68943b','54793e'][j],foliage))
  else:
   # Each raceme winds independently and ends in small unopened buds.
   length=.34+.482*(.5+.5*sin(i*2.671+.452))**.726
   pairs=round(length/.031)
   def stalk(t):
    return Vector((x+.037*t*sin(4*t+a),.046-length*t,z+.031*t*cos(3*t+a)))
   for j in range(pairs):
    t=j/pairs
    p=stalk(t);q=stalk((j+1)/pairs)
    post(p,q,.0033-.002*t,coat('72903f',foliage),n=3)
    if j==0:continue
    b=a+j*2.4
    r=.042*(1-.403*t)*(.891+.174*sin(i*6.128+j))
    colorF=tint(tones[(i+j//3)%8],1.084-.278*t)
    if t<.846:
     fp=p+Vector((.847*sin(b)*r,-.021,.847*cos(b)*r))
     post(p,fp,.00198,coat('88a046',foliage),n=3)
     fujiFlower(fp,b,r,colorF)
    else:
     v=Vector((.7*sin(b),-.719,.7*cos(b)))
     post(p,p+r*v,r*.24,coat(colorF,blossom),r*.543,5)
     post(p+r*v,p+1.8*r*v,r*.545,coat('b79cde',blossom),.001,5)
  if i%3!=2:retainTwigs(mid,start)
with model('roadArbor'):
 box(0,.019,0,8.271,.037,4.262,coat('b79b77',paver))
 for s in [-1,1]:
  box(4.051*s,.034,0,.144,.009,4.223,'936d50')
  box(0,.034,2.046*s,8.048,.009,.142,'98765a')
 for i in range(21):
  for j in range(10):
   shade=['cfb693','ceb595','c8ae8c','ccb397'][(i*i+3*j+i*j)%4]
   box((i-10)*.381,.035,(j-4.5)*.394,.373,.01,.386,coat(shade,paver))
with model('arbor'):
 attach('roadArbor',0,0,0)
 for s in [-1,1]:
  for t in [-1,0,1]:
   x=3.446*t;z=1.564*s
   box(x,1.497,z,.177,2.994,.177,'926249',True)
   corner(x,.264,z,.327,.522,.317,'a39373')
   for k in [-1,1]:post((x,2.046,z),(x+k*.864,2.891,z),.053,'805438')
   post((x,2.194,z),(x,2.919,.637*s),.048,'86543c')
   for k in range(12):
    def vine(i):return (x+.134*cos(i*.871),.157+i*.236,z+.137*sin(i*.871))
    post(vine(k),vine(k+1),.035,'665235')
  box(0,2.885,1.581*s,8.163,.164,.194,'825237')
 for j in range(19):
  x=(j-9)*.432
  box(x,3.047,0,.107,.142,4.157,'93684b')
  for s in [-1,1]:
   z=1.631*s
   clump(x,3.175,z,.579,.279,.557,shrubTones[j%4],8,4)
   if j%3!=2:attach('wisteria',x+.11,3.159,z+.371*s,j*2.4+s)
 for k in range(5):
  z=(k-2)*.725
  box(0,3.116,z,7.772,.086,.089,'7b573f')
  for j in range(7):
   x=(j-3)*1.127
   clump(x,3.237,z,.776,.212,.627,shrubTones[(k+j)%4],9,5)
   if j%3==0:attach('wisteria',x+.199,3.133,z,j*2.4+k)
 for s in [-1,1]:
  attach('bench',1.769*s,.04,-1.144)
  attach('pot1',3.443*s,.04,1.029)
  attach('meadow1',3.547*s,0,-1.86)
place('arbor',77.176,.056,104.861,.193)
place('arbor',166.048,0,106.341,pi*.5)
with model('parkGate'):
 for s in [-1,1]:
  x=3.694*s
  corner(x,.851,0,.693,1.702,.689,'b9946f',.061,True)
  for k in range(8):box(x,k*.196+.104,.342,.619,.019,.026,'82674e')
  corner(x,1.763,0,.768,.141,.753,'e3cfac')
  cyl(x,1.833,0,.208,.441,'ffe8bb',.146)
  cyl(x,2.281,0,.296,.213,staff,.057)
  box(x,.957,.361,.518,.727,.066,staff)
  for k,c in enumerate('青庭'):word(c,x,1.109-.312*k,.407,.256,.254,letter)
 corner(6.788,.546,0,5.346,1.092,.529,wood,.064,True)
 board('青 庭 町 公 園',6.811,.619,.271,4.943,.927,'3c6552')
 for j in range(4):attach('streetPlanter',4.791+j*1.453,.006,.728)
 for x in [-7.053,-5.114]:attach('hedge2',x,.014,0)
 attach('townGuide',-8.896,.018,.211)
place('parkGate',91,0,134.706)
site('park',91,117);site('leisure',91,137)
read('riverGardens')
