"""Three distinct crossings on aligned left-hand roads. Each has the same
vehicle and pedestrian clearance but different materials, structure and name."""
paint(metal,'4f777d','6b8587','63716e','426673','5d8793','607878')
paint(enamel,'b34832','ac4431','803a2a','cb5338','385964')
with model('bridgeLantern'):
 corner(0,.393,0,.491,.781,.501,'9e8c78',.079,True)
 corner(0,.841,0,.579,.146,.578,'7b7466')
 cyl(0,.886,0,.099,1.476,'40575b',.072)
 cyl(0,1.101,0,.122,.301,'43645d',.087)
 cyl(0,2.234,0,.247,.113,'344d4f',.149)
 cyl(0,2.342,0,.226,.414,'fff2c4',.183,8)
 for j in range(4):
  a=j*pi/2+pi/4
  post((.22*cos(a),2.281,.22*sin(a)),(.2*cos(a),2.812,.2*sin(a)),.019,staff,n=6)
 cyl(0,2.759,0,.333,.191,'3f6767',.041,8)
 cyl(0,2.929,0,.047,.101,'b7854d')
 solid(0,0,.395,.405,0,2.93)
with model('bridgeShoe'):
 box(0,-.28,0,10.619,.537,26.624,'655d53')
 for j in range(16):
  z=(j-7.5)*1.631
  box(0,-.647,z,10.641,.26,.144,'56716f')
  for s in [-1,1]:box(5.317*s,-.29,z,.123,.6,.278,'688380')
 for s in [-1,1]:
  flat(s*4.176,.063,0,2.113,26,'c7b8a5')
  box(s*3.182,.067,0,.179,.129,26,'d6d1c1')
  box(s*5.093,.109,0,.241,.219,26,'a6a99d')
  box(s*5.217,-.397,0,.293,.178,26.351,'586b70')
  flat(s*2.839,.025,0,.096,26,'eae9da')
  for k in range(12):
   z=-11.912+2.174*k
   flat(s*4.169,.067,z,2.068,.038,'967d69')
   flat(s*4.877,.067,z,.079,2.067,'9a7853')
  for t in [-1,1]:
   box(s*3.289,-1.479,12.571*t,3.866,2.942,.893,'908b7d')
   box(s*3.289,-.918,12.517*t,4.127,.331,1.771,'998f7f')
   attach('bridgeLantern',5.157*s,.045,12.967*t)
   flat(0,.028,12.677*t,6.189,.128,'3b413d')
   flat(0,.03,12.677*t,6.189,.019,'b5af95')
  solid(s*5.159,0,.127,26,.026,1.307)
 for j in range(7):flat(0,.024,(j-3)*3.644,.097,1.912,'ede9d8')
 pad(4.07,0,1.847,26,.071);pad(-4.07,0,1.847,26,.071)
for typ,paintCode in enumerate(['774e35','b34832','4f777d']):
 with model('crossing'+str(typ)):
  attach('bridgeShoe',0,0,0)
  for s in [-1,1]:
   c=paintCode
   count=[18,26,22][typ]
   for j in range(count+1):
    z=25.1*(j/count-.5)
    box(s*5.131,.662,z,.117,1.142,.117,c)
    if typ==0 and not j%3:
     corner(s*5.13,.633,z,.357,1.221,.387,'b5ab95',.036)
     corner(s*5.13,1.26,z,.456,.13,.466,'cbc4ab')
     corner(s*5.13,1.374,z,.295,.12,.313,'8c897a')
    if typ==2 and j<count:
     post((s*5.131,.287,z),(s*5.131,.966,z+25.1/count),.026,c,n=6)
   for y,w,d in [(.311,.061,.071),(.906,.043,.081),(1.154,.088,.109)]:
    box(s*5.12,y,0,d,w,25.471,c)
   box(s*5.12,1.208,0,.151,.053,25.629,['a16c43','d05942','84a9ab'][typ])
   if typ==0:
    for t in [-1,1]:attach('bridgeLantern',5.142*s,.056,4.184*t)
    for j in range(39):
     z=(j-19)*.64
     box(s*4.139,.077,z,1.807,.021,.629,coat(pick(['b58760','b78c61','ab7d58','b78c63']),timber))
     for t in [-1,1]:cyl(s*4.139+t*.716,.089,z,.019,.008,'57473e',n=7)
    for j in range(48):
     def arch(n):
      t=n/48*2-1
      return (s*5.144,-.611-1.57*t*t,t*12.14)
     post(arch(j),arch(j+1),.241,'baa98e',n=8)
     if j%2==0:post(arch(j),(s*5.144,-.361,arch(j)[2]),.104,'9f9380',n=6)
   if typ==1:
    # Local landmark: paired vermilion bows with a raised double flange.
    def arch(n,u=0):
     t=n/48*2-1
     return (s*5.294,.198+4.574*(1-t*t)+u,t*12.284)
    for j in range(48):
     post(arch(j),arch(j+1),.181,'ac4431',n=8)
     post(arch(j,.139),arch(j+1,.139),.113,'cb5338',n=7)
     if j%3==1:
      x,y,z=arch(j)
      post((x,-.493,z),arch(j),.039,'803a2a')
      cyl(x,-.021,z,.086,.2,'813728')
      cyl(x,y-.282,z,.077,.2,'913825')
    for t in [-1,1]:
     box(s*5.274,.124,t*12.169,.586,.661,.969,'923f31')
     for u in [-1,1]:box(s*5.296,.486,12.186*t+u*.275,.554,.066,.271,'792f22')
   if typ==2:
    for j in range(9):
     z=(j-4)*3.054
     box(s*5.232,2.206,z,.188,4.414,.153,'426673')
     if j<8:
      post((s*5.24,4.32 if j%2 else .211,z),(s*5.24,.211 if j%2 else 4.32,z+3.054),.111,'537b85',n=6)
     for H in [.327,4.283]:
      box(s*5.228,H,z,.231,.521,.414,'41616b')
      for k in [-1,1]:post((s*5.112,H+.147*k,z),(s*5.076,H+.147*k,z),.041,'809998')
     if s==1 and j%2==0:box(0,4.32,z,10.544,.172,.22,'547983')
    box(s*5.226,4.314,0,.218,.247,24.779,'426673')
   for t in [-1,1]:
    z=12.203*t;X=s*5.056
    box(X,.727,z,.127,.407,.946,c)
    word(['小川橋','青庭橋','潮見橋'][typ],X-.082*s,.728,z,.714,.221,letter,-s*pi/2)
 place('crossing'+str(typ),[56,127,223][typ],0,70)
