"""A hand-sewn wall hanging by the bed. A white egret on the Aoniwa.
The cloth droops between the two hanging points. Every motif conforms
to its folds; there is no image, UV projection or billboard."""
def egretCloth():
 def plane(x,y,h=0):
  s=.0031*sin(18.37*x+1.258*y)+.0023*cos(54*x-1.462*y)+.0011*sin(83*x+4*y)
  return (x,y+.007*(x/.211)**2,.012+h+(.301-y)*s*2.18)
 indigo='547789';bone='eae6cc';flax='be9b72'
 for j in range(45):
  line=[]
  y=.274-.012*j
  for i in range(45):
   x=(i-22)*.00956
   line.extend([plane(x,y),plane(x,y-.012)])
  tone='c0bd9c' if j in [1,43] else '3c606e' if j in [0,44] else indigo if j<30 else '3f6875'
  P.geo(line,[(k,k+1,k+3,k+2) for k in range(0,88,2)],coat(tone,fabric),.954)
 for q in [-1,1]:
  for j in range(20):
   y=.262-.0256*j
   for x in [.199,.206]:
    post(plane(q*x,y,.002),plane(q*x,y-.0256,.002),.0016,flax,n=4)
 for y in [.28,-.274]:
  post((-.23,y,.004),(.23,y,.004),.009,wood,n=11)
  for i in range(5):
   x=(i-2)*.096
   box(x,y-.005 if y>0 else y+.008,.012,.026,.036,.008,coat('496e80',fabric))
 for s in [-1,1]:
  post((s*.216,.284,.004),(0,.353,.003),.0022,'855733',n=5)
 post((0,.35,-.019),(0,.35,.011),.008,gold,n=10)
 def chip(x,y,w,h,level,tone,rotate=0):
  v=[plane(x,y,level)]
  for j in range(36):
   a=j*pi/18
   u=w*cos(a);r=h*sin(a)
   v.append(plane(x+u*cos(rotate)-r*sin(rotate),y+r*cos(rotate)+u*sin(rotate),level))
  P.geo(v,[(0,j+1,(j+1)%36+1) for j in range(36)],tone,.992)
 def paintline(points,level,c):
  # Smooth, tapered brush strokes on the hanging.
  a=np.array(points)
  for j in range(3):
   b=[a[0]]
   for p,q in zip(a,a[1:]):b.extend([.751*p+.249*q,.249*p+.751*q])
   a=np.array(b+[a[-1]])
  v=[]
  for j,(x,y,r) in enumerate(a):
   u,t,w=a[min(j+1,len(a)-1)]-a[max(j-1,0)]
   d=math.hypot(u,t)
   if d<.000001:continue
   v.extend([plane(x+r*q*t/d,y-r*q*u/d,level) for q in [-1,1]])
  P.geo(v,[(i,i+1,i+3,i+2) for i in range(0,len(v)-2,2)],c,.997)
 # The sun catches in short horizontal ripples.
 chip(.046,.102,.094,.094,.006,'d5a569')
 for j in range(13):
  y=-.096-j*.012
  x=.043+.037*sin(3.442*j)
  w=.029+.044*(1.-j*.064)
  paintline([(x-w,y,.0003),(x,y+.002,.0034),(x+w,y,.0004)],.004,'c3a370' if j%3 else '78a299')
 for j in range(5):
  x=-.149+j*.018
  paintline([(x,-.205+.003*j,.0032),(x+.007,-.111,.0022),(x-.028,-.008-.021*sin(j),.0006)],.003,'adac80')
  paintline([(x-.026,-.012-.021*sin(j),.0038),(x-.031,.017-.021*sin(j),.0031)],.004,'cfb176')
 for d in [-.027,.01]:
  paintline([(.025+d,-.037,.0038),(.024+d,-.132,.003),(.012+d,-.175,.0021)],.008,'263e4b')
  chip(.024+d,-.18,.046,.0018,.009,'93b7b7')
 # Downturned beak, swept neck, white plumes and a charcoal eye.
 paintline([(.028,-.02,.029),(-.05,.012,.021),(-.076,.055,.013),(-.034,.106,.011),(-.053,.142,.014)],.009,bone)
 chip(-.054,.139,.027,.016,.012,bone,-.118)
 chip(.037,-.015,.089,.047,.013,bone,-.176)
 paintline([(-.066,.138,.006),(-.172,.108,.0005)],.016,'d9b06e')
 paintline([(-.04,.148,.004),(.009,.134,.0021),(.022,.115,.0004)],.014,bone)
 chip(-.061,.143,.0034,.0039,.018,'323f3c')
 for j in range(5):
  c='f1e8c8' if not j%2 else 'cecdb2'
  y=.018-j*.013
  paintline([(.015,y,.009),(.083,y+.002,.02),(.15-j*.004,y-.038,.0008)],.015+j*.0007,c)
 for j in range(3):chip(-.119,.172+.018*j,.053-.011*j,.0016,.004,'a4bfbd')
 box(.148,-.197,.019,.032,.049,.001,'974e40')
 inkOnPaper('庭',.148,-.197,.021,.023,.029,'efc692')
with model('egret'):egretCloth()
