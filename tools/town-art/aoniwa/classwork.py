"""The writing on the three blackboards, and work pinned up by the students.
Local +Z points into the room. No pictures, decals or alpha cutouts.
"""
@lru_cache(None)
def printFace(s):
 # These are marks on a surface. Omit sides and the reverse of a cast shop sign.
 vs,fs=glyph(s)
 front=[j for j,(_,_,t) in enumerate(vs) if t>.49]
 lut={idx:j for j,idx in enumerate(front)}
 faces=[[lut[i] for i in face] for face in fs if all(i in lut for i in face)]
 assert faces,s
 return [vs[j][:2] for j in front],faces
def pressWord(s,x,y,z,w,h,c,slope=0):
 points,faces=printFace(s)
 P.geo([(x+w*u+slope*h*v,y+v*h,z) for u,v in points],faces,c,1)
def lessonNotes():
 chalk='f4f0d2';sun='f7d281';rose='faa89e';aqua='86d9dd';leaf='b8dd9e'
 rng=random.Random(234652);jitter=rng.uniform
 def say(s,x,y,h=.127,c=chalk,w=None):
  advance=w/len(s) if w else h*1.164
  for j,char in enumerate(s):
   if char==' ':continue
   X=x+(j-(len(s)-1)*.5)*advance;Y=y+jitter(-.044,.044)*h
   start=len(P.v)
   pressWord(char,X,Y,.094,advance*jitter(.774,.861),h*jitter(.895,1.019),coat(c,36),jitter(-.04,.119))
   turnCard(start,X,Y,jitter(-.089,.079))
 def line(pts,c=chalk,r=.0047):
  # Paired edges of a flat chalk stroke, slightly uneven and hand drawn.
  path=[pts[0]]
  for (u,v),(x,y) in zip(pts,pts[1:]):
   n=1+int(math.hypot(x-u,y-v)*17)
   for j in range(1,n+1):
    path.append((u+(x-u)*j/n+jitter(-.002,.002),v+(y-v)*j/n+jitter(-.0019,.0019)))
  V=[];F=[]
  for i,(x,y) in enumerate(path):
   u,v=path[max(0,i-1)];a,b=path[min(i+1,len(path)-1)]
   l=r*jitter(.84,1.24)/max(.0001,math.hypot(a-u,b-v))
   V.extend((x+s*l*(v-b),y+s*l*(a-u),.0944) for s in (-1,1))
   if i:F.append((2*i-2,2*i,2*i+1,2*i-1))
  P.geo(V,F,coat(c,36),1)
 def oval(x,y,w,h,c=chalk,r=.0046):
  line([(x+w*cos(j*pi/13),y+h*sin(j*pi/13)) for j in range(27)],c,r)
 def arrow(x,y,u,v,c=chalk):
  line([(x,y),(u,v)],c)
  a=atan2(v-y,u-x)
  line([(u-.063*cos(a+.46),v-.063*sin(a+.46)),(u,v),(u-.069*cos(a-.46),v-.069*sin(a-.46))],c)
 def header(course,title,offset):
  for x,s in [(2.842,'日直'),(-2.852,'連絡')]:
   for j,ch in enumerate(s):say(ch,x,2.32-.201*j,.144,sun)
  for j,ch in enumerate(['図書委員会','体育館集合','植物図鑑'][offset]):say(ch,-2.838,1.606-.145*j,.105,chalk)
  say(course,-2.155,2.289,.175,sun)
  say(title,-.298,2.269,.174)
  line([(-2.449,2.079),(-.832,2.098),(.028,2.086),(1.25,2.092)],sun,.0063)
 with model('chalkWords'):
  header('国語','町の風景を言葉で描こう',0)
  for j,(label,detail,hue) in enumerate([('音','踏切のベル',aqua),('光','川面のきらめき',sun),('匂い','雨上がりの土',rose)]):
   Y=1.842-j*.36
   say(label,-2.198,Y,.124,hue)
   oval(-2.201,Y,.228,.137,hue)
   arrow(-1.87,Y-.012,-1.571,Y+.012)
   say(detail,-1.348+.085*(len(detail)-1),Y,.145,chalk)
  # Sketch of the train going over the river, electrical gear included.
  line([(.329,1.203),(1.485,1.222),(2.444,1.215)],aqua,.009)
  line([(.369,1.13),(2.437,1.142)],aqua)
  for i in range(7):
   X=.443+i*.317
   line([(X,1.125),(X+.022,.987)],aqua)
   line([(X-.017,1.116),(X+.174,1.216)],aqua)
  for k in range(2):
   x=.572+k*.866
   line([(x,1.286),(x+.012,1.595),(x+.086,1.652),(x+.723,1.656),(x+.805,1.594),(x+.81,1.28),(x,1.286)],chalk,.0061)
   line([(x+.006,1.396),(x+.802,1.41)],leaf,.013)
   for j in range(5):
    u=x+.044+j*.151
    line([(u,1.46),(u,1.575),(u+.108,1.57),(u+.103,1.464),(u,1.46)])
   for u in [.158,.623]:oval(x+u,1.254,.047,.038)
  line([(.739,1.66),(.926,1.731),(.783,1.819),(.56,1.729),(.739,1.66)])
  for x in [.426,2.397]:
   line([(x,1.222),(x-.016,1.982)])
   line([(x-.082,1.887),(x+.078,1.884)])
  line([(.231,1.883),(.441,1.877),(.761,1.834),(1.686,1.801),(2.44,1.891)],chalk,.0033)
  say('青庭駅',1.913,2.31,.107,aqua)
  for j in range(5):line([(.543+j*.292,1.019-.025*(j%3)),(.794+j*.302,1.025-.026*(j%3))],aqua)
 with model('chalkWaves'):
  header('数学Ⅱ','三角関数のグラフ',1)
  for y,label,c in [(1.843,'y = sin x',aqua),(1.563,'y = cos x',rose)]:
   pressWord(label,-1.746,y,.094,.873,.149,coat(c,36),.116)
   line([(-2.18,y-.128),(-1.297,y-.123)],c,.009)
  say('周期',-2.075,1.174,.136,sun)
  pressWord('2π',-1.56,1.17,.094,.292,.151,coat(chalk,36),.091)
  base=1.535;left=-.694;width=2.876;amplitude=.398
  arrow(-1.016,base,2.459,base);arrow(left,.976,left,2.024)
  for j in range(5):
   x=left+width*j/4
   line([(x,base-.026),(x,base+.03)])
   pressWord(['O','π/2','π','3π/2','2π'][j],x-.03,base-.078,.094,[.051,.109,.058,.151,.091][j],.057,coat(chalk,36),.15)
  for s in (-1,1):
   Y=base+s*amplitude
   pressWord('-1' if s<0 else '1',-.862,Y,.094,.083 if s<0 else .034,.074,coat(chalk,36),.14)
   for i in range(33):line([(left+.089*i,Y),(left+.089*i+.043,Y)],chalk,.0025)
  for fn,c in [(sin,aqua),(cos,rose)]:
   line([(left+width*j/75,base+amplitude*fn(2*pi*j/75)) for j in range(76)],c,.0084)
 with model('chalkLeaves'):
  header('生物','葉のつくり',2)
  say('観察のポイント',-1.737,1.817,.128,sun)
  for j,wording in enumerate(['葉の形','葉脈の走り方','表と裏の違い']):
   Y=1.538-j*.228
   line([(-2.254,Y+.006),(-2.205,Y-.037),(-2.104,Y+.072)],rose,.007)
   say(wording,-1.962+.07*(len(wording)-1),Y,.118,chalk)
  def frond(t,side):
   extent=sin(t*pi)**.76
   return .15+1.482*t-.131*side*extent,1.183+.795*t+.295*side*extent
  for s in [-1,1]:line([frond(j/33,s) for j in range(34)],leaf,.0076)
  line([(-.253,.988),(.15,1.181),(1.622,1.978)],leaf,.009)
  for j in range(6):
   t=.041+j*.121
   for s in [-1,1]:
    a,b=frond(t,0);u,v=frond(t+.221,s)
    line([(a,b),(a+.447*(u-a),b+.604*(v-b)),(u,v)],leaf,.0045)
  for name,x,y,X,Y in [('葉柄',.649,1.015,-.017,1.09),('葉身',1.948,1.592,1.309,1.629),('葉脈',1.728,1.198,.775,1.496)]:
   say(name,x,y,.133,aqua)
   arrow(x-.206,y,X,Y)
lessonNotes()

def studioWall():
 # Soft cork sheets, brass push-pins and the odd curling corner.
 def boardBase(c):
  solid(0,.022,2.674,.127,1.191,1.23)
  corner(0,1.811,0,2.646,1.184,.082,c)
  frame(0,1.811,.049,2.667,1.209,.056,.05,'977252')
  for s in (-1,1):
   for t in (-1,1):post((s*1.301,1.811+t*.572,.07),(s*1.301,1.811+t*.572,.085),.009,brass,n=7)
 def sheet(x,y,w,h,c='fbf1d8',z=.053):
  box(x,y,z,w,h,.006,c)
  # A folded corner and a tiny cast shadow behind it.
  p=x+w*.5;q=y-h*.5
  P.geo([(p-.062,q,z+.0036),(p,q+.071,z+.0037),(p-.035,q+.039,z+.021)],[(0,1,2)],'d3c8ab',.91)
 def printAt(text,x,y,w,h,c='314e56'):pressWord(text,x,y,.06,w,h,c)
 def pin(x,y,c='c75340',z=.058):
  post((x,y,z-.017),(x,y,z+.013),.006,brass)
  ball(x,y,z+.017,.015,.014,.013,c,7,5)
 def paragraph(x,y,w,n,c='777366'):
  for i in range(n):
   t=w*(.68+.286*abs(sin(i*3.68))) if i<n-1 else .58*w
   box(x-w*.5+t*.5,y-i*.021,.06,t,.005,.0009,c)
 def ruledSheet(title,x,y,rows,tilt,colour,accent):
  start=len(P.v);w=.464;h=.113*rows+.188
  sheet(x,y,w,h,colour)
  printAt(title,x,y+h*.5-.084,.257,.049,accent)
  for j in range(rows):
   u=y+h*.5-.173-.113*j
   box(x-w*.351,u,.06,.035,.036,.001,accent)
   paragraph(x+.046,u+.013,.274,3)
  pin(x,y+h*.5-.024,'dd9d48')
  turnCard(start,x,y,tilt)
 with model('schoolAgenda'):
  boardBase('3a635d')
  x=-.449;y=1.801
  sheet(x,y,1.486,.866)
  printAt('委員会だより',x,2.094,.505,.084)
  x0=x-.643;y0=1.454;w=.214;h=.107
  for i in range(6):
   if i:
    for j in range(4):
     tint=['dae7dc','f9dcc8','ebe3bf','c3dde4'][(i*5+j*7)%4]
     box(x0+(i+.5)*w,y0+(j+.5)*h,.0574,w-.007,h-.007,.001,tint)
     paragraph(x0+(i+.457)*w,y0+(j+.636)*h,.128,2)
    printAt('月火水木金'[i-1],x0+(i+.5)*w,y0+4.49*h,.048,.053)
   box(x0+(i+.5)*w,y0+4.5*h,.0574,w-.007,h-.004,.001,'b4d2c9')
  for i,topic in enumerate(['美化','放送','保健','図書']):
   printAt(topic,x0+.5*w,y0+(i+.5)*h,.102,.051)
  for j in range(7):box(x0+j*w,y0+2.5*h,.061,.0043,5*h,.0007,staff)
  for i in range(6):box(x0+3*w,y0+i*h,.061,6*w,.004,.0007,staff)
  for s in (-1,1):pin(x+.704*s,y+.395)
  ruledSheet('掃除当番',.648,1.834,5,.039,'e2eecf','43795f')
  for j,col in enumerate(['e1bbc3','f3dea9','b3d8d7']):
   x=1.09;y=2.125-j*.298;start=len(P.v)
   sheet(x,y,.237,.229,col)
   pin(x+.026,y+.09)
   paragraph(x,y+.022,.174,4)
   turnCard(start,x,y,.127*cos(j*2.4))
 with model('schoolClubs'):
  boardBase('88735a')
  start=len(P.v);sheet(-.818,1.811,.663,.871,'24475b')
  printAt('吹奏楽部',-.811,2.125,.451,.077,'f8e8c2')
  # Paper-cut musical notes on five stave lines.
  for j in range(5):box(-.814,1.677+.047*j,.058,.607,.0038,.0006,'cbbaa1',roll=.117)
  for j in range(4):
   X=-1.061+.136*j;Y=1.657+.127*abs(sin(1.061*j))+.021*j
   hue=['ffc56e','f5f2d8'][j%2]
   ball(X,Y,.062,.043,.028,.005,hue,10,5)
   box(X+.036,Y+.093,.063,.012,.191,.003,hue)
   if j%2==0:
    rise=.127*(abs(sin(1.061*(j+1)))-abs(sin(1.061*j)))+.021
    box(X+.104,Y+.187+rise*.5,.063,math.hypot(.136,rise)+.009,.019,.004,hue,roll=atan2(rise,.136))
  printAt('定期演奏会',-.804,1.486,.364,.055,'ffca74')
  pin(-.822,2.211);turnCard(start,-.818,1.811,.069)
  start=len(P.v);sheet(-.103,1.929,.576,.702,'f9dca4')
  printAt('園芸部',-.103,2.197,.324,.072)
  for j in range(3):
   pressed(-.298+.173*j,1.658,.059,.502-.071*abs(j-1),'4f885a',['cf5760','ec9a47','c05273'][j])
  pin(-.131,2.245);turnCard(start,-.103,1.929,-.058)
  sheet(-.074,1.421,.622,.137,'d9edd6')
  printAt('部員募集中',-.074,1.42,.423,.065,'af5442')
  for s in (-1,1):pin(-.075+s*.267,1.454)
  # A crescent moon with a little pendant of embossed stars.
  start=len(P.v);sheet(.767,1.808,.753,.871,'304465')
  for j in range(13):
   x=.755+.301*sin(j*6.742);y=1.865+.223*cos(j*4.12)
   for k in (0,1):box(x,y,.061,.007+j%2*.006,.051,.004,'f2d492',roll=k*pi/2)
  for X,Y,R,C in [(.732,1.835,.171,'fde4a2'),(.812,1.89,.147,'304465')]:
   post((X,Y,.06),(X,Y,.066+(X-.732)*.042),R,C,n=26)
  printAt('星を見る夜',.756,2.131,.512,.089,'f6eccd')
  printAt('天文部',.855,1.484,.248,.055,'e6e3d1')
  pin(.765,2.209,'f0ab57')
  turnCard(start,.764,1.81,-.019)
 with model('schoolPrints'):
  boardBase('566c65')
  sheet(-.88,1.801,.537,.729,'f4eacd')
  printAt('校内写真展',-.88,2.052,.409,.058)
  printAt('わたしの町',-.88,1.915,.381,.065,'a85144')
  paragraph(-.87,1.788,.385,6)
  printAt('写真部',-.757,1.554,.167,.041)
  pin(-.889,2.124)
  for i,j in enumerate([0,3,1,2]):
   x=-.329+.419*i;y=1.957+.032*sin(i*3.721)
   townPrint(x,y,.056,.36,.443,j,.087*cos(2.13*i))
   pin(x,y+.187,'f2c06a',.067)
  for j in range(3):
   x=-.266+j*.568
   start=len(P.v)
   sheet(x,1.514,.452,.241,['d2e4df','dfcfac','eecec6'][j])
   paragraph(x,1.571,.33,5)
   pin(x-.059,1.602)
   turnCard(start,x,1.514,.049*sin(j*.718+2))
 with model('schoolMeals'):
  boardBase('92674d')
  sheet(-.336,1.811,1.672,.879)
  printAt('学食のおすすめ',-.342,2.12,.777,.088)
  for j,(label,cost) in enumerate([('うどん','340'),('カレー','390'),('日替り','480')]):
   x=-.844+.507*j;y=1.812
   post((x,y,.058),(x,y,.063),.188,'729895',n=20)
   post((x,y,.063),(x,y,.0648),.174,'fff9e9',n=20)
   post((x,y,.064),(x,y,.066),.143,['cc9c66','8f512e','d5b166'][j],n=20)
   for i in range(11):
    X=x+.111*sin(i*2.562);Y=y+.073*cos(i*2.153)
    if j==0:box(X,Y,.068,.065,.012,.002,'fdf2c3',roll=i*.334)
    else:ball(X,Y,.069,.023,.027,.006,['de783c','8c9e48','f0c776'][i%3])
   if j==1:ball(x+.078,y,.07,.067,.112,.006,'fff2cd',10,5)
   printAt(label,x-.085,1.518,.194,.057)
   printAt(cost,x+.123,1.518,.128,.051,'bd5138')
  for s in (-1,1):pin(-.343+s*.776,2.209)
  ruledSheet('お知らせ',.879,1.858,5,-.045,'c0e1d5','335e5b')
studioWall()
