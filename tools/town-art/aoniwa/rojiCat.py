"""Three cats that share a bench height, a rig and an ordinary day in town.
X across the bench, Y up, +Z faces the person coming along the pavement.
All markings, including the eyes, paw toes and inner ears, are geometry.
"""
def catCoat(kind):
 return [
  ('d58d47','934527','f9e6bd','8a9a50','ba492f'),
  ('353845','212431','e9e4da','e6ad53','568386'),
  ('cf8b53','4c3a37','fff1d4','7c9a79','855465')][kind]

def catBody(kind):
 base,mask,milk,iris,collar=catCoat(kind)
 with cutout(40):
  # Hunched back, tapered chest, haunches and separate front legs.
  start=len(P.v)
  taper([(.001,.062,.101,-.058),(.022,.083,.119,-.058),(.051,.093,.136,-.049),
         (.11,.094,.13,-.041),(.148,.082,.119,-.032),(.194,.077,.093,.002),
         (.221,.063,.078,.027),(.244,.044,.053,.051)],base,28)
  for i in range(start,len(P.v)):
   x,z,y=P.v[i];z=-z
   if z>.073 or (kind==2 and x<-.027 and y>.073) or (kind==1 and z>.027 and x>0):
    P.c[i]=tint(color(milk),.849+.492*y)
   if kind==2 and z<-.081 and y<.142:P.c[i]=tint(color(mask),.88)
  for s in (-1,1):
   tone=milk if kind==1 or (kind==2 and s<0) else base
   ball(.061*s,.072,-.071,.051,.073,.101,tone,22,12)
   ball(.067*s,.022,.012,.038,.02,.059,milk,16,9)
   start=len(P.v)
   taper([(.016,.021,.022,.092),(.028,.023,.025,.088),(.05,.024,.024,.079),
          (.067,.024,.025,.077),(.084,.024,.026,.071),(.107,.024,.029,.068),
          (.135,.031,.034,.054),(.154,.031,.034,.044),(.175,.024,.027,.036),
          (.188,.011,.013,.029)],tone,24)
   for i in range(start,len(P.v)):
    x,d,y=P.v[i]
    P.v[i]=(x+s*(.043+.011*sin(y*16)),d,y)
    if y<.067:P.c[i]=tint(color(milk),.853+1.24*y)
   ball(.043*s,.017,.101,.027,.016,.034,milk,16,8)
   for j in [-1,0,1]:
    ball(.043*s+j*.014,.012,.126-abs(j)*.004,.009,.011,.013,milk,10,6)
   if kind!=1:
    for j in range(3):
     stripe=[]
     for k in range(11):
      a=k*.099
      h=.116-a*.062
      for u in [-1,1]:
       z=-.086+(j-1)*.026+.014*a+.003*sin(6*a)+.006*u*(1.-a)
       x=.061+.051*sqrt(1-((h-.072)/.073)**2-((z+.071)/.101)**2)
       stripe.append((s*x,h,z))
     P.geo(stripe,[(i,i+1,i+3,i+2) for i in range(0,20,2)],mask)
  # Chest ruff and woven, brass-belled collar.
  ball(0,.159,.066,.054,.068,.041,milk,32,20)
  taper([(.193,.078,.101,.002),(.195,.079,.101,.003),(.207,.076,.091,.016),
         (.211,.074,.086,.021)],collar,36)
  box(0,.202,.108,.019,.009,.012,'8a673e')
  ball(0,.189,.114,.011,.012,.012,'e1ae54',14,8)
  box(0,.186,.126,.01,.0015,.001,'533629')
 # The tail is a single bent tube; no intersecting beads at the joints.
 knots=[(.006,.028,-.134),(.087,.029,-.162),(.131,.029,-.119),(.137,.03,-.003),
   (.138,.036,.084),(.127,.039,.133),(.083,.039,.162),(.046,.038,.16)]
 ring=14
 vs=[];faces=[];bands=[]
 def at(j):return Vector(knots[max(0,min(j,len(knots)-1))])
 for j in range(len(knots)-1):
  a,b,c,d=at(j-1),at(j),at(j+1),at(j+2)
  for k in range(6):
   t=k/6.
   o=.5*(2*b+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t*t*t)
   axis=.5*((-a+c)+2*(2*a-5*b+4*c-d)*t+3*(-a+3*b-3*c+d)*t*t)
   up=Vector((0,1,0));side=up.cross(axis).normalized()
   q=j*6+k
   R=.023+.004*sin(pi*q/42) if q<37 else .023*sqrt(1.-((q-37)/5)**2)
   for r in range(ring):
    theta=2*pi*r/ring
    vs.append(o+R*(cos(theta)*up+sin(theta)*side))
    if q>0:
     i=q*ring+r;l=q*ring+(r+1)%ring
     faces.append((i-ring,l-ring,l,i))
   bands.extend([min(2.9999,max(0,(q-11)/10))]*ring)
 faces.append(tuple(range(len(vs)-ring,len(vs))))
 begin=len(P.v)
 P.geo(vs,faces,base)
 for i,weight in enumerate(bands):
  q=i//ring
  P.tags[begin+i]=45+weight
  if q>36 or q//4%2==1:P.c[begin+i]=tint(color(milk if q>36 else mask),.916)

def catHead(kind):
 base,mask,milk,iris,collar=catCoat(kind)
 ink='272125'
 with cutout(41):
  first=len(P.v)
  levels=[(.214,.028,.029,.075),(.225,.056,.05,.08),(.241,.078,.065,.081),
      (.254,.09,.074,.079),(.269,.098,.079,.073),(.281,.098,.081,.071),
      (.299,.093,.078,.065),(.319,.086,.072,.059),(.337,.072,.057,.056),
      (.348,.049,.041,.05),(.354,.011,.013,.044)]
  taper(levels,base,56)
  def skin(x,y):
   for (h,a,b,u),(H,A,B,U) in zip(levels,levels[1:]):
    if h<=y<=H:
     t=(y-h)/(H-h);w=a+t*(A-a)
     return u+t*(U-u)+(b+t*(B-b))*sqrt(max(0,1-(x/w)**2))
  for i in range(first,len(P.v)):
   x,z,y=P.v[i];z=-z
   light=y<.247 or (z>.119 and abs(x)<(.071-.921*(y-.229)))
   t=(y-.2)*1.39+.812
   if kind==2 and x<-.018 and not light:P.c[i]=tint(color(mask),t)
   if light:P.c[i]=tint(color(milk),t)
  # Cream cheeks, dark nose, whiskers and the little M at the eye line.
  for s in [-1,1]:
   ball(.017*s,.249,.145,.024,.016,.016,milk,16,10)
   for j in range(3):
    y=.249+j*.007
    a=(.027*s,y,.157)
    b=((.061+.007*j)*s,y+.007,.166)
    c=((.11+.013*sin(j*1.31))*s,y-.015+.01*j,.172)
    ball(*a,.0016,.0016,.0023,'624035',8,5)
    post(a,b,.00083,'e6dcc4',.00066,5)
    post(b,c,.00067,'f8efdb',.00017,4)
   for i in range(7):
    def smile(k):
     return (.019*s*k/7,.249-.004*sin(k*pi/7)+.001*k/7,.161-.002*abs(k-5)/5)
    post(smile(i),smile(i+1),.00112,'503632',n=6)
   for j in range(2):
    # Follow the brow and cheek in fine strips rather than using posts.
    brow=[];cheek=[]
    for k in range(14):
     t=k/13
     for q in [-1,1]:
      y=.345-.039*t-.003*j
      x=s*((.016+.018*j)*(1-.473*t)+q*.006*(1-.957*t*t))
      brow.append((x,y,skin(x,y)+.00119))
      x=s*(.087-.022*t)
      y=.266+.014*j-.003*t+q*.004*(1-.973*t)
      cheek.append((x,y,skin(x,y)+.00142))
    faces=[(u,u+1,u+3,u+2) for u in range(0,26,2)]
    P.geo(brow,faces,mask);P.geo(cheek,faces,mask)
  post((0,.248,.158),(0,.261,.16),.0012,'4a3831',n=6)
  P.geo([(-.011,.263,.161),(.011,.263,.161),(0,.253,.162),(0,.26,.165)],
       [(0,1,3),(1,2,3),(2,0,3)],'ab6860')
 for i,s in enumerate([-1,1]):
  with cutout(43+i):
   ear=base if kind==0 or kind==2 and i==1 else mask
   vs=[(.024*s,.325,.089),(.089*s,.307,.05),(.092*s,.389,.022),
       (.073*s,.322,.009),(.056*s,.347,.072),(.095*s,.353,.034)]
   P.geo(vs,[(0,1,4),(4,1,5),(4,5,2),(4,2,0),(5,3,2),(3,5,1),(3,1,0),(3,0,2)],ear)
   tip=Vector((.088*s,.373,.042));corner=Vector((.047*s,.33,.086))
   P.geo([corner,tip,(.089*s,.322,.064),(.073*s,.34,.069)],[(0,1,3),(1,2,3),(2,0,3)],'ca8980')
   for j in range(4):
    X=s*(.055+.009*j)
    post((X,.319,.076-.005*j),(X+.004*s,.336+.004*sin(j),.082-.006*j),.003,milk,.0002,5)
  with cutout(42):
   # Rounded almond, slightly higher at the outer corner.
   def oval(u,v,d):
    x=.038+.021*u
    return (s*x,.28+.002*u+.018*v,skin(x,.28)+.0021-.0016*v*v+d)
   for A,B,depth,tone in [(1,.92,.0,ink),(.892,.795,.0009,iris),(.501,.775,.0017,'23232a')]:
    vv=[oval(0,0,depth+.0013)]
    for j in range(24):
     a=pi*j/12
     vv.append(oval(cos(a)*A,sin(a)*B*(1-.167*abs(cos(a))),depth))
    P.geo(vv,[(0,j+1,(j+1)%24+1) for j in range(24)],tone)
   ball(*oval(-.271*s,.396,.0037),.0044,.0043,.0014,'fff4df',9,7)
   ball(*oval(.201*s,-.35,.0038),.0019,.0018,.0011,'fff8eb',7,6)
   for j in range(9):
    def lash(k):return oval(cos(pi*k/9)*1.025,sin(pi*k/9)*.887,.001)
    post(lash(j),lash(j+1),.0018,ink,n=6)

plan['cats']=[]
def perch(kind,X,Z,along):
 match=[p for p in plan['items'] if p[0]=='bench' and math.hypot(X-p[1],Z-p[3])<.008]
 assert len(match)==1,(X,Z)
 _,x,y,z,a=match[0]
 name='rojiCat'+str(kind)
 with model(name):
  catBody(kind)
  catHead(kind)
 # The bench seat is made of five slats at 438.5 mm. +Z is the front.
 plan['cats'].append([name,x+along*cos(a)+.014*sin(a),y+.4385,z-along*sin(a)+.014*cos(a),a])
perch(0,-12.567,43.357,.534)
perch(1,-51.262,-211.626,-.428)
perch(2,234.654,110.227,-.496)
