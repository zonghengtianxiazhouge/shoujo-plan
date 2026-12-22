# Estuary promenade. Pile wall, granite cap, creepers, willow and boardwalk.
riverRandom=random.getstate();random.seed(762156)
plan['water']=[20,257,57,83]
with model('canal'):
 for s in [-1,1]:
  box(178,-1.872,70+s*13.02,316,3.722,.61,'7f8986')
  box(178,-.069,70+s*15.161,316,.161,4.401,'c2b39a')
  for j in range(8):
   box(178,-.2-.346*j,70+s*12.711,316,.033,.046,'5e736c')
   for i in range(202):
    x=20.861+i*1.562+j%2*.781
    if any(abs(x-X)<4.78 for X in [56,127,223]):continue
    box(x,-.036-.346*j,70+s*12.689,1.545,.319,.108,coat(pick(['929588','948e7c','7e8c87','849192','868f8a'] if j<6 else ['45564e','53685d','65806b']),plaster))
 box(20,-1.876,70,.58,3.741,26,'7f8986')
place('canal',0,0,0)
with model('riverWater'):
 N=219;M=32
 for j in range(N+1):
  for i in range(M+1):
   x=20+j*1.44;z=57+i*26/M
   P.v.append(C((x,-2.48+.043*cos(z*2.17+.327*x)+.034*sin(.92*x-.914*z),z)))
   P.tags.append(0);P.c.append(color(pick(['499099','489599','49909c','488d9b'])))
   if i<M and j<N:
    k=j*(M+1)+i;P.f.append((k,k+1,k+M+2,k+M+1))
place('riverWater',0,0,0)

read('crossings')
read('mooring')
with model('riverRail'):
 box(0,.078,0,1.991,.153,.477,'c6b79d')
 box(0,.237,0,1.989,.128,.217,'b49f81')
 for h in [.348,.99]:box(0,h,0,2.038,.041,.052,'304e51')
 box(0,1.048,0,2.01,.087,.098,'55736c')
 for j in range(10):box(.1+(j-5)*.2,.678,0,.019,.671,.024,'3b5852')
 box(-.968,.687,0,.118,.987,.138,'42605e')
 corner(-.969,1.159,0,.159,.109,.17,'62867b')
 solid(0,0,1.999,.253,.011,1.214)
with model('quayLight'):
 corner(0,.349,0,.396,.679,.387,'958473',.049)
 cyl(0,.689,0,.131,1.287,'55716a',.076)
 cyl(0,1.953,0,.229,.111,'324e50',.196)
 cyl(0,2.056,0,.192,.397,coat('ffdfa8',bulb),.243,8)
 glow(0,2.193,0,6.72,2.37,3)
 for s in [-1,1]:
  for q in [-1,1]:post((.13*s,2.056,.127*q),(.162*s,2.452,.159*q),.015,staff,n=6)
 cyl(0,2.444,0,.349,.204,staff,.034,10)
 solid(0,0,.383,.388,.001,2.577)
with model('moss'):
 for j in range(17):
  x=U(-.94,.961);Z=U(.01,.116);h=U(.311,2.289)
  stem=Vector((x,.021,Z))
  for i in range(1+round(h/.141)):
   q=Vector((x+.089*sin(j+1.2*i),.044-i*.151,Z+.044*cos(i)))
   post(stem,q,.009,'446041',n=4)
   stem=q
   for s in [-1,1]:
    a=i*.957+j
    leaf(q,Vector((s*U(.106,.204),-.123,.104*sin(a))),Vector((.022,.046,.044)),coat(pick(shrubTones[j%4]),foliage))
# Narrow leaf sprays and open sky above each stem. The arched tips
# connect the inner stems to their hanging lengths. Keep a sparse
# version of each spray for the opposite bank.
def sallow(o,pal,r,scale,mid):
 save=random.getstate();random.seed(round(18832*o[1]+994*o[0]))
 for k in range(13):
  a=k*2.4+o[1]
  n=Vector((cos(a),U(-.89,.7),sin(a))).normalized()
  tip=o+n*U(.474,.878)*r
  m=(tip+o)*.5+Vector((0,.136,0))
  mark=twigMark()
  post(o,m,.018,'6a5337',.009,4)
  post(m,tip,.011,'6a5b3a',.004,4)
  for l in range(3):
   b=a+l*2.188
   v=tip+Vector((cos(b)*.13,U(-.079,.122),sin(b)*.12))
   whorl(v,b,.223,pal,scale*U(.941,1.175))
  if k%3==0:retainTwigs(mid,mark)
  tip0=tip.copy()
  for j in range(5):
   b=a+j*1.849
   u=j/5
   end=tip+Vector((cos(a)*.191*u,-.398*u,sin(a)*.193*u))
   if j:post(tip0,end,.005,'7c7843',n=3)
   leaf(end,Vector((cos(b),U(-1.322,-.753),sin(b)))*.154,Vector((-sin(b),.129,cos(b)))*.029,
        coat(tint(color(pick(pal)),scale*U(.951,1.126)),foliage))
   tip0=end
 random.setstate(save)
with model('willow'):
 lower=atRange();mark=twigMark()
 # Graceful low branch over the water. The near leaves are individual tapered blades.
 st=(0,.001,0)
 post(st,(.094,2.371,.146),.246,'705847',.169,10)
 post((.094,2.34,.146),(.169,4.139,.165),.181,'705847',.094,8)
 retainTwigs(lower,mark)
 for j in range(9):
  mark=twigMark()
  a=j*2.397
  mid=(1.05*sin(a),U(3.742,4.427),1.279*cos(a)+.397)
  u=(2.17*sin(a),U(4.616,5.731),2.23*cos(a)+.631)
  sticks((.094,2.193,.146),mid,.119,'674d39',7)
  sticks(mid,u,.083,'574a3d')
  retainTwigs(lower,mark)
  for l in range(5):
   t=l*2.399
   X=u[0]+.731*cos(t);Y=u[1]+U(-.17,.61);Z=u[2]+.678*sin(t)
   mark=twigMark()
   post(u,(X,Y,Z),.037,'6e5943',.015,6)
   clump(X,Y,Z,.461,.398,.417,shrubTones[j%2],9,5,1.155)
   retainTwigs(lower,mark)
   sallow(Vector((X,Y,Z)),shrubTones[j%2],.861,1.078,lower)
   for k in range(9):
    b=k*2.39
    whorl(Vector((X+.631*cos(b),Y+U(-.44,.51),Z+.719*sin(b))),b,.341,shrubTones[j%2],.962)
  mark=twigMark()
  clump(*mid,.576,.487,.562,shrubTones[j%3],9,5,.876)
  retainTwigs(lower,mark)
  sallow(Vector(mid),shrubTones[j%3],1.193,.978,lower)
  for k in range(16):
   b=k*2.399;x=u[0]+sin(b)*.928;y=u[1]+.258*cos(b);z=u[2]+cos(b)*.928
   h=U(1.168,2.411)
   o=Vector((x,y,z));mark=twigMark()
   post(u,o,.016,'7e7639',.009,4)
   for q in range(15):
    t=(q+1)/15
    end=Vector((x+sin(b)*.193*t+.082*sin(t*6.3+b),y-h*t,z+.163*t*cos(b)+.138*sin(t*3.2)))
    P.geo([o,o+Vector((.013,0,0)),end+Vector((.013,0,0)),end],[(0,1,2,3)],'677131')
    for s in [-1,1]:
     v=Vector((.097*s*cos(t*8),U(-.159,-.083),.092*s*sin(t*8)))
     r=Vector((.026*sin(t*8),.009,-.026*cos(t*8)))
     P.geo([end,end+v*.431+r,end+v,end+v*.463-r],[(0,1,2,3)],coat(pick(['8ca445','739241','668740','92b148','9eb85f','749443']),foliage),.681)
    o=end
   if k%2==0:retainTwigs(lower,mark)
 solid(0,0,.434,.481,0,4.194)
with model('reed'):
 for k in range(89):
  x=U(-.938,.931);z=U(-.331,.321);o=Vector((x,0,z));a=U(-pi,pi)
  for j in range(7):
   b=a+j*2.399;t=U(.117,.649)
   leaf(o,Vector((t*.419*cos(b),t,t*.411*sin(b))),Vector((-sin(b)*.019,0,cos(b)*.019)),coat(pick(['737d43','869845','96944b','afba69','a3a65d']),foliage))
  if k%6==0:
   h=U(.687,.921)
   post((x,0,z),(x+.074,h,z),.006,'847244',n=4)
   post((x+.067,h-.124,z),(x+.074,h,z),.02,'6d4d28',n=6)
with model('riprap'):
 for k in range(7):
  a=U(.219,.513)
  ball(U(-1.39,1.212),U(-.12,.127),U(-.313,.494),a,U(.147,.344),a*1.12,pick(['687170','777864','727772','64695e','7d7862']),9,5,.14)
 attach('reed',.098,.073,.028)
with model('lookoutRail'):
 for s in [-1,1]:box(s*1.543,.694,.003,.089,1.399,.099,'794833',True)
 box(0,1.379,0,3.283,.076,.127,'8d664c')
 board('川沿いの散歩道',0,1.087,.029,2.036,.381,'467062')
 solid(0,0,3.126,.129,.012,1.383)
for x in range(21,274,2):
 for s in [-1,1]:
  dx=min(abs(x-k) for k in (56,127,223))
  if dx<=5.551:continue
  a=pi if s>0 else 0
  place('riverRail',x,.01,70+13.221*s,a)
  if x%16==1 and dx>8:place('quayLight',x+.814,.023,70+13.672*s,a)
  if x%12 in [1,3] and dx>7.137:place('moss',x,.035,70+12.593*s,a)
  if x%10==1 and dx>7 and abs(x-31)>5 and abs(x-163)>5 and abs(x-195)>5:
   place('riprap',x+U(-1.312,1.262),-2.387,70+12.163*s,a)
for z in range(58,84,2):place('riverRail',19.882,0,z,pi/2)
for x in [29.65,43.144,67.391,104.343,117.063,146.447,177.335,190.475,211.19,232.381]:
 place('willow',x,.01,83.947,pi)
 place('meadow1',x+.813,.014,84.018)
for x in [36,74.45,81.37,98.841,111.818,139.274,157.219,171.639,198.741,207.357,239.189]:
 place('bench',x,.027,86.902,pi)
 place('hedge1',x,.021,87.668,pi)
for x in [80,151,202]:
 place('cycle',x,.012,84.229,-.042)
place('lookoutRail',114.671,0,87.413,pi)
# Houses on the north embankment face the shopping street. Individual rear
# verandas, rainwater pipes, potting benches and trellises face the towpath.
with model('verandaBack'):
 box(0,3.164,.544,4.641,.179,1.14,'76543f')
 rail(0,3.23,1.041,4.593,1.128,'734a35')
 for s in [-1,1]:
  box(s*2.231,3.831,.563,.061,1.171,1.091,'86583e')
  box(s*2.247,2.017,.951,.11,3.914,.11,'724833')
  solid(s*2.247,.951,.119,.116,0,3.864)
  box(s*2.208,5.032,.026,.096,2.007,.093,wood)
  post((s*2.194,4.904,.13),(s*2.194,5.627,1.169),.037,'785743')
 box(0,5.801,.633,4.818,.112,1.401,'4b6b72',tilt=.157)
 for j in range(24):box(-2.311+j*.2,5.872,.634,.033,.041,1.414,'59777b',tilt=.157)
 attach('towels',0,4.956,.641)
 attach('pot1',1.911,3.264,.391)
 attach('pot1',-1.254,.015,.391)
for j,(name,x,z,w,d) in enumerate(plan['blocks']):
 if name in infill or not name.startswith('house') or not (x>20 and 46<z<51):continue
 rear=z+d/2
 if lots[int(name[5:])][2]>=2 and j%3:
  place('verandaBack',x-w*.161,0,rear+.038)
 else:
  place('climber',x-w*.285,0,rear+.136)
  place('pot2',x-w*.282,.011,rear+.466)
 place('airCabinet',x+w*.179,.514,rear+.291)
 if j%2==0:place('cycle',x+w*.291,.014,rear+.673,-.093)
 place('streetPlanter',x+w*.248,.012,rear+1.029)
 place('rainTank',x+w*.448,0,rear+.479)
 place('tree'+str([0,1,2,3][j%4]),x-w*.626,0,rear-.635,U(-pi,pi))
 place('hedge'+str(1+j%2),x-w*.61,.016,rear+.299)
 if j%3==2:place('bench',x-w*.289,.011,rear+1.214)
site('river',113.53,85.224,0,.537)
read('riversidePark')
random.setstate(riverRandom)
