"""Hand-thrown porcelain service for the reading table. All units are metres."""
def wheel(profile,n=36):
 # radius, height, glaze of the strip BELOW. The rim turns in on itself
 # to give thin glass or porcelain a real interior and rolled lip.
 for (r,y,_),(s,h,c) in zip(profile,profile[1:]):
  v=[];f=[]
  for i in range(n):
   a=i*2*pi/n
   v.extend([(r*cos(a),y,r*sin(a)),(s*cos(a),h,s*sin(a))])
   j=i*2;k=(j+2)%(2*n)
   f.append((j,j+1,k+1,k))
  P.geo(v,f,coat(c,porcelain),.993)
def dressTable():
 glaze='ebe2c7';edge='b19158';line='32625d'
 with model('coffeeService'):
  wheel([(.034,0,''),(.036,.003,'a59378'),(.067,.006,glaze),(.083,.012,glaze),
   (.086,.014,edge),(.083,.016,glaze),(.081,.016,line),(.079,.015,line),
   (.076,.014,glaze),(.073,.013,edge),(.058,.009,glaze),(.029,.008,glaze),(.0003,.008,glaze)])
  wheel([(.028,.008,''),(.03,.011,'937c61'),(.031,.014,line),(.034,.016,glaze),
   (.038,.022,glaze),(.044,.036,glaze),(.047,.061,glaze),(.048,.072,line),
   (.0482,.074,edge),(.048,.077,line),(.047,.08,glaze),(.046,.081,edge),
   (.044,.08,glaze),(.043,.074,glaze),(.041,.046,glaze)])
  # Ears cast a little shadow on the saucer. The lower join is wider.
  for i in range(14):
   def ear(j):
    t=-1.683+j/14*3.267
    return (.046+.026*cos(t)+.005*sin(t),.047+.021*sin(t),0)
   post(ear(i),ear(i+1),.0047+.003*(i in (0,13)),coat(glaze,porcelain),.0049,10)
  # Seal the coffee just below the inside lip. Espresso crema, three
  # pale lobes swept through it, and a pull through the middle.
  cyl(0,.067,0,.043,.004,'a36639',n=40)
  cyl(0,.0705,0,.039,.001,'834220',n=40)
  for i in range(4):
   for s in [-1,1]:
    u=.011-i*.0018
    ball(s*u*.894,.07164,-.016+i*.0107,u*1.107,.00058,.009-i*.0011,'f2e0bb',14,4)
  post((0,.072,-.023),(0,.072,.028),.0027,glaze,.00057,10)
  # The concave teaspoon lies diagonally on the right of the cup.
  ball(-.033,.017,-.058,.012,.004,.016,coat('adb5ad',metal),18,6)
  post((-.029,.017,-.053),(.071,.018,-.042),.002,'b5b8af',.0032)
  post((.058,.018,-.043),(.089,.018,-.04),.004,'adb1a8',.0029)
 with model('spongeAndCream'):
  wheel([(.04,0,''),(.04,.004,'bda174'),(.072,.008,glaze),(.092,.014,'d6cdaa'),
   (.094,.017,line),(.092,.018,edge),(.088,.017,glaze),(.087,.017,line),(.085,.016,line),
   (.061,.011,glaze),(.003,.011,glaze)],42)
  def triangle(y,h,c,w=.042):
   sides=[(-.059,-w),(-.059,w),(.061,.002),(.061,-.002)]
   v=[(x,Y,z) for Y in (y,y+h) for x,z in sides]
   P.geo(v,[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],c,.92)
  for i in range(3):triangle(.011+i*.021,.012,'d99f54')
  for i in range(3):triangle(.023+i*.021,.009,'fff0d8',.0426)
  for k in [0,1]:
   for s in [1,-1]:
    for i in range(4):
     t=.083+i*.203+k*.051
     ball(-.059+.12*t,.0275+k*.021,s*(.0426-.0406*t),.006,.0045,.0026,'d75745',9,4)
  for i in range(7):
   a=pi*2*i/7
   ball(-.026+.014*cos(a),.079,.014*sin(a),.0103,.01,.0103,'fff6e7',12,6)
  # Strawberry, cream rosette and mint sprig
  ball(-.026,.092,0,.015,.0165,.014,'cd392d',20,14)
  for i in range(18):
   a=i*2.39;u=.27+.661*(i%7)/7
   r=.0144*sqrt(1-u*u)
   ball(-.026+1.05*r*cos(a),.092+u*.0165,r*sin(a),.00064,.0012,.00064,'ffc99b',5,3)
  for i in range(3):
   a=i*2.15
   leaf(Vector((-.023,.108,0)),Vector((cos(a),.26,sin(a)))*.017,Vector((-sin(a),0,cos(a)))*.0051,'608d4a')
  post((.024,.076,-.003),(.045,.076,-.003),.0034,'976039',.001)
  post((.017,.076,.003),(.032,.076,.003),.0028,'794027',.001)
dressTable()

def gardenDaisies():
 with model('littleDaisies'):
  wheel([(.035,.001,''),(.042,.003,'5c5946'),(.045,.008,'bf995a'),(.048,.011,'2f5b5c'),
   (.052,.029,'396863'),(.058,.075,'3a7074'),(.057,.093,'407779'),(.053,.109,'497f80'),
   (.043,.126,'518387'),(.034,.135,'58898d'),(.029,.144,'527b7d'),(.029,.147,'987045'),
   (.032,.15,'e6be77'),(.032,.153,'c39a56'),(.027,.153,'a9d2c8'),(.025,.145,'39635e'),
   (.023,.127,'1b4140')])
  cyl(0,.13,0,.026,.003,'29403c',n=24)
  for j in range(9):
   a=j*2.399
   h=[.247,.349,.297,.263,.337,.292,.356,.277,.306][j]+U(-.009,.009)
   reach=[.107,.07,.117,.079,.088,.103,.018,.082,.049][j]
   out=Vector((cos(a),0,sin(a)))
   o=out*reach+Vector((0,h,0))
   p=out*.01+Vector((0,.133,0))
   prev=p
   for k in range(7):
    t=(k+1)/7
    q=p.lerp(o,t)
    q.y+=.026*sin(pi*t)
    post(prev,q,.0022,'55733e',.00194,6);prev=q
    if k in (1,3):
     u=a+(1.27 if k==1 else -.94)
     leaf(q,Vector((cos(u),.438,sin(u)))*.061,Vector((-sin(u),.09,cos(u)))*.011,'639049' if k==1 else '4c723d',.133)
   if j>=7:
    ball(*o,.009,.012,.009,'7f935a',9,4)
    ball(*(o+Vector((0,.008,0))),.007,.008,.007,white,9,4)
    continue
   n=(out+Vector((0,[.3,.75,.46,1.46,.61,.38,.51][j],0))).normalized()
   side=Vector((-sin(a),0,cos(a)));up=side.cross(n)
   m=o+n*.0024
   for k in range(22):
    a=k*2*pi/22
    u=up*cos(a)+side*sin(a);v=up*sin(a)-side*cos(a)
    r=.032+.004*sin(2.197*k)
    verts=[];faces=[]
    for l,(t,w,y) in enumerate([(.014,.053,.0),(.54,.127,.098),(.91,.132,.244),(.995,.093,.226),(1.03,.021,.208)]):
     focus=o+r*(u*t+n*(y+(.114 if k%2 else .0)*t))
     verts.extend([focus-r*v*w,focus+n*.0011,focus+r*v*w])
     if l:
      a0=l*3
      faces.extend([(a0-3,a0,a0+1,a0-2),(a0-2,a0+1,a0+2,a0-1)])
    P.geo(verts,faces,'f9ead6' if k%2 else 'fff5e5',.91)
   ball(*m,.0093,.0093,.0093,'d69433',11,6)
   for k in range(34):
    t=(k+.5)/34;v=sqrt(1-t*t)
    r=m+.0091*(n*t+(cos(k*2.399)*up+sin(k*2.399)*side)*v)
    ball(*r,.00151,.00139,.00151,'f4c24b' if k%3 else 'e5a335',5,3)
gardenDaisies()
