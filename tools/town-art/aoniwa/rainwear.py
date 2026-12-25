"""A shop-bought eight-gore clear umbrella. Origin at the centre of the grip.
The stretchers, tips and folded profile share the same crown as the vinyl.
"""
def rainPoint(a,t,scallop=0):
 r=t*.598
 bulge=scallop*sin(pi*t)*.014
 return (cos(a)*r,.923-.118*t*t-.159*t**3+bulge,sin(a)*r)
def gutter(r0,r1,mat,offset):
 v=[];f=[]
 for k in range(8):
  for i in range(7):
   a=(k+i/6)*pi/4
   for t in (r0,r1):
    p=rainPoint(a,t,sin(i*pi/6))
    v.append((p[0],p[1]+offset,p[2]))
   j=len(v)-4
   if i:f.append((j,j+1,j+3,j+2))
 P.geo(v,f,mat,.926)
with model('RainFrame'):
 # Shaft, runner collar, spring and hook.
 grip=coat('4f8e9a',enamel);trim=coat('c5deea',porcelain)
 cyl(0,.063,0,.0074,.876,aluminium,n=10)
 cyl(0,.05,0,.013,.031,gold)
 cyl(0,-.124,0,.0187,.184,grip,n=14)
 for h in [-.043,.039]:cyl(0,h,0,.0195,.006,trim)
 def hook(t):return (.046-.046*cos(t),-.124-.046*sin(t),0)
 def handle(t):
  a=pi*t
  return [Vector(hook(a))+Vector((cos(a)*cos(k*pi/6),sin(a)*cos(k*pi/6),sin(k*pi/6)))*.0164 for k in range(13)]
 pressing(handle,20,grip)
 ball(.092,-.124,0,.0166,.017,.0164,grip)
 cyl(0,.618,0,.014,.055,trim)
 cyl(0,.653,0,.021,.019,grip)
 cyl(0,.89,0,.023,.046,'dae3eb')
 cyl(0,.935,0,.012,.031,grip,.0097)
 for j in range(8):
  a=j*pi/4
  for k in range(15):post(rainPoint(a,k/15),rainPoint(a,(k+1)/15),.0036,'456073',n=5)
  post((0,.657,0),rainPoint(a,.494),.0039,'688194',n=6)
  p=rainPoint(a,1.006)
  ball(*p,.008,.011,.008,trim)
  post(rainPoint(a,.993),rainPoint(a,1.016),.0062,grip)
 gutter(.953,1,grip,.0018)
 gutter(.946,.954,trim,.0021)
 gutter(.913,.923,'789fab',.0021)
 gutter(0,.091,grip,.0041)
with model('RainFilm'):
 for j in range(14):gutter(j*.947/14,(j+1)*.947/14,'a1ced9',0)
# Primary sheltered volumes not already represented by lots. The exterior
# promenades and the roof terrace remain outdoors above the classrooms.
plan['shelter']=[
 [x,z,w,d,0,9.71 if name=='inaho' else 3] for name,x,z,w,d in plan['blocks'] if not name.startswith('house')
]+[
 [-32.477,-209.411,3.01,2.12,3.2,5.68],[-110.118,-185.671,3.831,2.333,0,2.27],
 [56,-91,80,14,0,7.17],[87,-91.14,4.18,9.56,7,10.3],
 [77.25,-141.5,46.5,31.75,0,13],[86.048,-111.77,4.42,27.54,0,3.14],
 [-5,10.81,19.4,9.4,0,4.79],[-5,3.88,37.87,4.609,0,4.34],
]+[[23.885+6.218*j,-182.162,4.39,11.94,0,2.98] for j in range(4)]
