"""Coachbuilding: the wheel cutouts, rocker, belt crease, window reveals,
deck and rolled roof are different sections of the same body in metres.
"""
def pressing(profile,n,c):
 # Open parametric strip from one section to the next.
 mesh=[]
 for k in range(n+1):mesh.extend(profile(k/n))
 d=len(mesh)//(n+1)
 P.geo(mesh,[(i,i+1,i+d+1,i+d) for i in range(n*d) if i%d!=d-1],c,.79)

def coachwork(c,h,f,b,F,B,H,r,v,truck):
 enamelC=coat(c,carPaint)
 dark=coat('1b2730',metal)
 edge=coat('77837e',metal)
 glassC=coat('476572',vehicleGlass)
 # Quarter panel: roll under at the sill, taper toward either bumper.
 def width(z):
  t=abs(z)
  return .781-.031*(t/1.674)**2-.112*(max(0,t-1.48)/.204)**2
 def beltline(z):
  if truck:
   q=min(1,max(0,(z-.172)/.084))
   return .707+q*(h-.707)-.115*(max(0,z-1.382)/.315)**2
  if z>f:
   return h-(h-.776)*((z-f)/(1.683-f))**1.398
  if z<b:
   return h-(h-.807)*((z-b)/(-1.683-b))**1.821
  return h
 def arch(z):
  u=abs(abs(z)-1.112)
  r0=r+.071
  if u>r0:return .216
  return r-.011+sqrt(max(0,r0*r0-u*u))
 inset=[(.0,-.061),(.072,-.031),(.138,-.024),(.223,-.009),(.438,0),(.766,-.004),(.804,-.017),(.862,-.01),(.967,-.019),(1.,-.035)]
 for s in (-1,1):
  def shape(t):
   z=t*3.366-1.683;top=beltline(z);lo=arch(z)
   return [(s*(width(z)+offset),lo+(top-lo)*u,z) for u,offset in inset]
  pressing(shape,112,enamelC)
  for z in [-1.112,1.112]:
   # Deep, dark inner arch. Separate painted lip, rubber trim and reveal.
   def edgeAt(t):
    a=pi*t
    return [(s*X,r-.011+R*sin(a),z+R*cos(a)) for X,R in [(.536,r+.041),(.774,r+.041),(.789,r+.058),(.787,r+.078)]]
   pressing(edgeAt,32,'222b32')
   def lipAt(t):
    a=pi*t
    return [(s*(width(z+R*cos(a))+X),r-.011+R*sin(a),z+R*cos(a)) for X,R in [(.003,r+.064),(.019,r+.083),(.011,r+.093),(-.012,r+.122)]]
   pressing(lipAt,32,enamelC)
   # Wheel well lining ends above the road, just below the rocker.
   def liningAt(t):
    a=pi*t;Z=z+(r+.066)*cos(a)
    return [(s*.536,.159,Z),(s*.536,r-.011+(r+.066)*sin(a),Z)]
   pressing(liningAt,32,'19232a')
  corner(s*.727,.221,0,.108,.089,1.527,dark,.025)
  post((s*.775,.255,-.741),(s*.775,.255,.741),.012,edge,n=5)
  # A door gap follows the side pressing around the rear wheel opening.
  if truck:seams=[.309,1.295]
  else:seams=[-.994,-.034,.982] if v not in (2,5) else [-1.109,-.161,.916]
  for l,Z in enumerate(seams):
   last=None
   for u,off in inset:
    z=Z
    if not truck and l!=1:z+=(-1 if l==2 else 1)*.345*(1-u)**1.9
    lo=arch(z);y=lo+u*(beltline(z)-lo)
    pt=(s*(width(z)+off+.003),y,z)
    if last:post(last,pt,.0068,'354047',n=5)
    last=pt
  for Z in seams[:-1]:
   z=Z+.164
   y=beltline(z)-.137
   if not truck and y<.754:y=.754
   ball(s*(width(z)-.006),y,z,.016,.046,.125,coat('384246',metal),12,6)
   corner(s*(width(z)+.004),y+.009,z,.038,.032,.176,aluminium if v in (0,1,3) else enamelC,.017)
  # Door glazing leans inward under the roof. One framed pane per bay.
  windows=[(b,B),(f,F)] if truck else [(b,B),(b*.693,B*.722),(-.039,-.064),(f,F)]
  for idx,((z,Z),(u,U1)) in enumerate(zip(windows,windows[1:])):
   p=[Vector((s*(width(z)-.059),h+.011,z)),Vector((s*(width(u)-.059),h+.011,u)),Vector((s*.617,H,U1)),Vector((s*.617,H,Z))]
   center=sum(p,Vector())*.25
   glass=[pt.lerp(center,.077)+Vector((.007*s,0,0)) for pt in p]
   P.geo(p,[(0,1,2,3)],dark)
   P.geo(glass,[(0,1,2,3)],glassC)
   for i in range(4):post(p[i],p[(i+1)%4],.027 if i%2 else .022,dark,n=8)
   post(p[0],p[1],.018,edge,n=5)
  for z,Z in [(f,F),(b,B)]:
   pt=(s*(width(z)-.054),h-.008,z)
   post(pt,(s*.619,H+.019,Z),.058,enamelC,.044,n=9)
  # Stem, pod, mirror lens and side repeater.
  post((s*.706,h+.101,f-.224),(s*.777,h+.117,f-.266),.026,dark)
  ball(s*.791,h+.144,f-.29,.082,.061,.071,enamelC,12,7)
  ball(s*.791,h+.144,f-.338,.084,.053,.017,edge,12,6)
  box(s*.881,h+.132,f-.282,.009,.012,.057,coat('da9047',indicatorL if s>0 else indicatorR))
 # Hip surface, hood and deck with crowned centres.
 def cover(t):
  z=t*3.366-1.683
  return [(u*(width(z)-.035),beltline(z)+.044*(1-abs(u)**3),z) for u in (-1,-.899,-.749,-.491,0,.491,.749,.899,1)]
 pressing(cover,112,enamelC)
 for s in [-1,1]:
  for z,Z in [(f,1.589),(b,-1.593)]:
   if z<0 and truck:continue
   last=None
   for i in range(9):
    q=z+(Z-z)*i/8
    p=(s*(width(q)-.035)*.866,beltline(q)+.016,q)
    if last:post(last,p,.006,dark,n=4)
    last=p
  z=s*1.683
  corner(0,.456,s*1.584,1.341,.427,.204,enamelC,.089)
  corner(0,.646,s*1.611,1.268,.277,.134,enamelC,.057)
  if truck and s==-1:continue
  def sealFace(t):
   y=beltline(z);k=t*2-1
   return [(k*(width(z)-.035),y+.044*(1-abs(k)**3),z),(k*width(z),.237,z)]
  pressing(sealFace,16,enamelC)
 corner(0,.286,0,1.194,.191,3.129,'232933',.073)
 # Raked glass, dark frame, separate wiper arms.
 for z,Z,sign in [(f,F,1),(b,B,-1)]:
  def pane(t):
   x=t*2-1
   w=.679-.056*x*x
   return [(w*x,h+.022,z+.025*sign*(1-x*x)),(.603*x,H+.014,Z+.031*sign*(1-x*x))]
  pressing(pane,16,glassC)
  for k in [0,1]:
   for j in range(8):post(pane(j/8)[k],pane((j+1)/8)[k],.027,dark,n=6)
  for u in [-.312,.311]:
   z0=z+(Z-z)*.114+.044*sign
   post((u-.224,h+.052,z+.034*sign),(u,h+.108,z0),.009,'202931',n=5)
   post((u-.176,h+.094,z0),(u+.188,h+.123,z0-.026*sign),.012,dark,n=6)
 # Rounded gutters and roof crown. The rear hinge reaches into a small spoiler.
 roof='f3eee1' if v in (1,5) else c
 def roofSection(t):
  z=(F+.058)*t+(B-.092)*(1-t)
  return [(.688*u,H+.094*(1-abs(u)**4)+.024*sin(t*pi),z) for u in (-1,-.95,-.869,-.741,-.542,0,.542,.741,.869,.95,1)]
 pressing(roofSection,12,coat(roof,carPaint))
 corner(0,H+.013,(F+B)*.5,1.34,.065,F-B+.162,coat(roof,carPaint),.063)
 for t in (0,1):
  pts=roofSection(t)
  for p,q in zip(pts,pts[1:]):
   P.geo([p,q,(q[0],H-.011,q[2]),(p[0],H-.011,p[2])],[(0,1,2,3)],coat(roof,carPaint))
 for s in [-1,1]:
  post((s*.676,H+.012,B-.086),(s*.676,H+.012,F+.051),.024,coat(roof,carPaint))
  if not truck:post((s*.659,H+.009,B-.106),(s*.651,H+.003,B-.164),.026,dark)
 if not truck:
  corner(0,H+.039,B-.136,1.315,.057,.127,coat(roof,carPaint),.034)
  box(0,H+.023,B-.204,.509,.029,.014,coat('993729',tailLamp))
  post((.071,H+.103,B+.244),(.071,H+.352,B-.024),.012,'21282e',.006,6)
