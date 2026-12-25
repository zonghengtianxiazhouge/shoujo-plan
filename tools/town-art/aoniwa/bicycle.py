def cityCycle(paintC,saddle):
 # 26-inch utility bicycle with hub dynamo, full mudguards, skirt guard,
 # folded-wire basket, cable brakes, centre stand and small rear carrier.
 rubber='322c2b';steel=coat('a2a7a1',metal);frameC=coat(paintC,enamel)
 def tube(*points,r=.012,c=frameC,n=6):
  for a,b in zip(points,points[1:]):post(a,b,r,c,n=n)
 def circle(x,y,z,r,a=0,b=2*pi,N=34):
  return [(x+r*cos(a+(b-a)*j/N),y+r*sin(a+(b-a)*j/N),z) for j in range(N+1)]
 for x in [-.534,.534]:
  tube(*circle(x,.327,0,.305),r=.021,c=rubber)
  tube(*circle(x,.327,0,.277),r=.012,c=steel,n=5)
  post((x,.327,-.059),(x,.327,.059),.031,steel,.028,10)
  for j in range(22):
   a=pi*j/11
   post((x,.327,.024*(-1)**j),(x+.277*cos(a),.327+.277*sin(a),0),.0027,'a7a89b',n=3)
  for s in [-1,1]:
   post((x,.327,s*.052),(x,.327,s*.083),.017,iron,n=6)
   tube((x,.327,.026*s),(x+.317*s,.409,.027*s),r=.005,c=steel,n=4)
  # A full-width folded strip following the wheel rather than a thick tube.
  a,b=(-.192,2.718) if x>0 else (.12,3.595)
  rail=circle(x,.327,0,.345,a,b,24)
  v=[(u,y,t) for u,y,_ in rail for t in [-.034,.034]]
  P.geo(v,[(j,j+2,j+3,j+1) for j in range(0,48,2)],frameC)
  tube(*rail,r=.009,c=frameC,n=4)
  post((x+.228,.431,-.006),(x+.228,.431,.006),.024,'e9a145',n=9)
 # Low double down tube and crank.
 tube((-.191,.773,0),(-.124,.329,0),r=.019)
 tube((-.124,.329,0),(.044,.35,0),(.15,.407,0),(.223,.484,0),(.329,.702,0),r=.024)
 tube((-.17,.529,0),(.075,.473,0),(.201,.528,0),(.304,.734,0),r=.012)
 tube((.277,.859,0),(.38,.578,0),r=.022)
 for s in [-1,1]:
  tube((.37,.628,0),(.421,.439,.052*s),(.534,.327,.054*s),r=.014)
  tube((-.124,.329,0),(-.534,.327,.051*s),(-.185,.697,.027*s),r=.011)
  tube((-.534,.327,.061*s),(-.651,.739,.069*s),r=.009,c=iron)
  tube((-.794,.73,.073*s),(-.196,.727,.073*s),(-.187,.69,.036*s),r=.009,c=steel)
  tube((-.538,.308,.074*s),(-.658,.013,.157*s),r=.012,c=iron)
  post((-.123,.315,.065*s),(-.061*s-.123,.315+.132*s,.081*s),.013,iron,n=6)
  box(-.061*s-.123,.315+.132*s,.125*s,.077,.023,.091,'453b34')
  box(-.061*s-.123,.315+.132*s,.174*s,.057,.008,.007,'e0a33d')
 post((-.123,.315,-.074),(-.123,.315,.074),.042,iron,n=9)
 post((-.123,.315,.034),(-.123,.315,.057),.108,frameC,n=18)
 box(-.341,.349,.064,.477,.094,.026,frameC)
 box(-.341,.374,.083,.443,.009,.007,'e7bd80')
 # Boot rack, saddle, bell and brake levers.
 for j in range(8):box(-.756+j*.058,.729,0,.012,.011,.164,steel)
 corner(-.874,.416,.001,.041,.079,.061,'ac3629')
 cyl(-.197,.726,0,.019,.118,steel)
 ball(-.229,.839,0,.126,.039,.087,saddle,13,5)
 ball(-.13,.834,0,.08,.025,.041,saddle,11,4)
 tube((.278,.829,0),(.261,.969,0),(.33,.991,0),c=steel,r=.019)
 for s in [-1,1]:
  tube((.329,.997,0),(.328,1.002,.122*s),(.263,1.063,.224*s),(.091,1.071,.264*s),c=steel,r=.012)
  post((.215,1.065,.236*s),(.099,1.073,.266*s),.018,saddle)
  tube((.224,1.066,.232*s),(.217,1.013,.245*s),(.104,1.015,.264*s),c=iron,r=.008)
  tube((.23,1.022,.241*s),(.381,.972,.191*s),(.387,.744,.091*s),(.353,.706,0),c=rubber,r=.004,n=4)
  tube((.534,.334,.066*s),(.681,.709,.129*s),r=.009,c=steel)
 ball(.254,1.104,.202,.035,.029,.035,steel)
 post((.656,.624,0),(.751,.624,0),.052,iron,.061,n=12)
 post((.752,.624,0),(.761,.624,0),.049,ivory,n=12)
 # The cradle tapers toward the bottom.
 for j in range(6):
  t=j/5;y=.697+.242*t;w=.13+.058*t;d=.117+.071*t
  for s in [-1,1]:
   box(.592,y,d*s,w*2,.009 if j==5 else .005,.008,iron)
   box(.592+s*w,y,0,.008,.009,d*2,iron)
 for s in [-1,1]:
  for j in range(-5,6):
   post((.592+.026*j,.695,s*.117),(.592+.0376*j,.941,s*.188),.0037,iron,n=4)
   post((.592+.13*s,.695,.0234*j),(.592+.188*s,.941,.0376*j),.0037,iron,n=4)
 box(.591,.696,0,.265,.011,.241,tile)
 box(.592,.767,.156,.103,.053,.019,'e9dfc0')
 solid(0,0,1.75,.438,0,1.117)
with model('cycle'):cityCycle('b34133','46302a')
with model('cycleSky'):cityCycle('6bacae','865a39')
with model('cycleInk'):cityCycle('364952','382923')
