"""Line of sight from the two outer road crossings. Local +Z faces town.
The bore stays clear of the single track, catenary and both cars."""
def arch(t,r=2.592,d=0):
 return (r*cos(t),3.842+r*sin(t),d)
def quadrant(a,b,r,R,d,D,c):
 # Dressed voussoir with a return into the tunnel.
 v=[arch(t,k,w) for w in [d,D] for k in [r,R] for t in [a,b]]
 P.geo(v,[(0,2,3,1),(4,5,7,6),(4,0,1,5),(2,6,7,3),(0,4,6,2),(1,3,7,5)],c)
with model('railTunnel'):
 # The far end is deep behind the landform, well beyond the visible bore.
 box(0,3.875,-42,6.1,8.08,.316,'121f27')
 box(0,-.139,-21,6.016,.259,42,'37322c')
 for s in [-1,1]:
  box(s*2.746,1.829,-21,.317,4.022,42,'393635')
  box(s*2.247,.003,-20.913,.971,.138,42.632,'645c53')
  # Maintenance walk, cable chase and low-power inspection lights.
  box(s*2.219,.063,-20.94,.559,.118,42.41,'7b746a')
  for j in range(7):
   z=-3.83-j*5.886
   box(s*2.517,2.516,z,.133,.287,.531,'454b4d')
   box(s*2.411,2.516,z,.096,.158,.407,coat('ffe0a3',fluorescent))
   for a in [-1,1]:box(s*2.411,2.516,z+a*.21,.103,.236,.034,'535352')
  for j in range(20):
   z=-1.11-j*2.101
   box(s*2.498,1.783,z,.116,2.825,.047,'3f413b')
   box(s*2.241,.122,z,.532,.02,.021,'514a45')
  box(s*2.971,1.839,.065,.817,3.969,.938,'a48f72')
  for j in range(15):
   x=s*(2.62+.291*j)
   end=-1.133-j*.191
   box(x,3.846,end,.321,8.044,1.743,'776d59')
   box(x,7.814,end,.324,.168,1.798,'a79e7c')
  for i in range(12):
   h=.148+i*.312
   box(s*2.957,h,.341,.709,.302,.427,pick(['947961','896e54','997963','a58361']))
  box(s*2.957,3.867,.297,.93,.18,.753,'d0c49d')
  box(s*5.776,3.952,-1.161,4.845,8.234,.799,'746859')
  for j in range(20):
   box(s*5.851,.152+j*.396,-.755,5.06,.021,.034,'a89775')
   for i in range(5):box(s*(3.48+i*1.052+.506*(j%2)),.351+j*.396,-.756,.021,.369,.041,'a39572')
  # Splayed retaining walls.
  for i in range(7):
   x=s*(8.74+i*1.152);h=7.886-.799*i;z=-.83-i*.902
   box(x,h*.5,z,1.462,h,.493,'847f6a',a=.659*s)
   box(x,h,z,1.482,.181,.611,'a49779',a=.659*s)
  for j in range(7):
   x=s*(2.631+.942*j);h=8.362
   box(x,h,-.282,.077,.916,.067,iron)
   if j<6:
    for dh in [.08,.411]:box(x+.47*s,h+dh,-.282,.947,.039,.067,iron)
 for j in range(28):
  a=pi*j/28;b=a+pi/28
  quadrant(a,b,2.59,2.887,-42,0,'363333')
  quadrant(a+.002,b-.002,2.587,3.398,-.223,.551,pick(['987960','ab927b','a18863','958064']))
  A=arch(a,3.38,-.83);B=arch(b,3.38,-.83)
  P.geo([A,B,(A[0],8.04,-.83),(B[0],8.04,-.83)],[(0,1,3,2)],'86745b')
 for d in [-.372,-3.715,-8.117,-13.469,-21.404]:
  for j in range(18):quadrant(j*pi/18,(j+1)*pi/18,2.531,2.68,d-.159,d+.158,'60594f')
  for q in [-1,1]:box(q*2.59,1.913,d,.137,3.91,.344,'6a6154')
 box(0,8.014,-.639,16.831,.304,1.226,'bca884')
 for y in [.677,1.971,3.137]:
  for s in [-1,1]:
   box(s*2.513,y,-18,.095,.081,36,'544f42')
 for h in [7.971,8.767]:box(0,h,0,5.39,.074,.058,iron)
 for x in range(-2,3):box(x,8.349,0,.074,.871,.074,iron)
 for j in range(36):
  x=-8.33+j*.452
  for r in range(4):
   y=7.94+r*.653-(.316+.384*cos(j*1.47))*sin(j*6.42)
   ball(x-.018*r,y,-.349-r*.601,.571,.589,.691,coat(pick(['588446','497143','466737']),foliage),8,5,.081)
 # Modelled ground cover over the bore. The arch is not a painted opening.
 for j in range(12):
  for s in [-1,1]:
   x=s*(j+.42)*1.097;z=-8.156-.5*j
   h=10.04-max(0,j-5)*1.232
   box(x,h-.523,z,1.536,2,12,'74904e')
   ball(x,h,z,2.134,2.08,7.221,coat(pick(['497b4e','506a4e','659053']),foliage),10,5,.147)
 box(0,7.486,.223,2.76,.926,.832,'aa8e6b')
 board('青庭隧道',0,7.502,.668,2.364,.618,'49564d')
for s in [-1,1]:
 x=274.66 if s>0 else -201.133
 a=-s*pi/2
 place('railTunnel',x,0,0,a)
 for j in range(-8,9):
  if j%2==0:outerGreen.append(('sugi'+str(pick([0,1])),x+s*U(5.441,9.123),8.937-max(0,abs(j)-4)*1.382,1.729*j,U(-pi,pi)))
 for j in [-1,1]:
  for i in range(4):
   place('tree'+str(pick([0,1,3])),x-s*(1.342+4.831*i),0,j*U(5.912,7.936),U(-pi,pi))

# The water runs under the flood gates at the far bend. Let the eye see
# through the railings and under the low span to the forest bank behind it.
with model('floodgate'):
 beam='66887d';ironwork='326460';chalk='dfdec6'
 for x in [-12.213,-4.071,4.071,12.213]:
  box(x,-.925,0,1.427,4.583,4.911,'8d8b7d')
  box(x,2.029,0,1.121,4.344,3.551,'c9c6af')
  for s in [-1,1]:
   box(x+s*.472,1.986,1.831,.144,4.402,.23,'848a77')
   box(x+s*.506,2.318,-1.761,.191,4.641,.418,'737e71')
  box(x,4.257,0,2.048,.377,4.274,'948e7a')
  box(x,5.349,0,2.239,2.041,3.556,chalk)
  box(x,5.352,1.817,1.229,1.061,.078,ironwork)
  for q in [-1,1]:
   box(x+q*.278,5.356,1.863,.507,.888,.037,glass)
   box(x+q*1.121,5.371,0,.059,1.059,1.776,glass)
  box(x,6.483,0,2.784,.321,3.995,ironwork)
  box(x,6.292,0,2.644,.136,3.799,beam)
  box(x,4.369,1.959,3.104,.169,.649,staff)
  box(x,3.422,1.798,.564,.266,.105,'303f35')
  box(x,3.445,1.876,.433,.111,.079,'ba7641')
 for x in (-8.142,0,8.142):
  box(x,.217,.136,7.159,2.187,.591,beam)
  for i in range(5):box(x,-.792+.523*i,.539,7.231,.13,.249,ironwork)
  for j in range(12):box(x+(j-5.5)*.554,.192,.464,.074,2.173,.153,'4d7167')
  for q in [-1,1]:
   post((x+q*3.359,.149,.686),(x+q*3.359,4.021,.686),.069,staff,n=6)
  box(x,3.961,0,7.116,.472,2.279,ironwork)
  box(x,4.185,0,7.143,.103,2.387,beam)
  for i in range(9):box(x+(i-4)*.784,4.648,1.083,.058,.914,.071,staff)
  for h in [4.742,5.099]:box(x,h,1.09,6.661,.071,.062,'dbdbc8')
 board('青 庭 川 水 門',0,3.932,1.418,5.316,.71,'304d49')
 for s in [-1,1]:
  for j in range(8):
   x=s*(14.252+j*1.441)
   box(x,1.523,0,1.46,max(.411,6.144-.791*j),3.297,'98978b')
   for k in range(6):box(x,.101+k*.412,1.665,1.453,.021,.03,'63685f')
  for j in range(4):
   attach('tree'+str(j%2),s*(17.41+j*4.219),0,-.428)
place('floodgate',275.677,0,70,-pi/2)
# A slender steel relay tower on the actual north ridge. Narrow landings,
# a pair of dishes and a ladder keep its profile readable from the roof.
with model('radioMast'):
 def radius(i):return max(.56,3.187-.283*i)
 def at(i,j):return (radius(i)*sin(j*pi*.5+.48),3.62*i,radius(i)*cos(j*pi*.5+.48))
 for k in range(11):
  c='c44935' if k//2%2 else 'e6e0cc'
  for j in range(4):
   post(at(k,j),at(k+1,j),.127,c,.098,n=6)
   post(at(k,j),at(k,j+1),.079,c,n=5)
   post(at(k,j),at(k+1,j+1),.058,c,n=5)
   post(at(k,j+1),at(k+1,j),.058,c,n=5)
   if not k:
    x,y,z=at(k,j)
    box(x,-2.042,z,1.329,5.359,1.329,'878679')
  if k in (5,8,10):
   R=radius(k)+.692
   cyl(0,k*3.62,0,R,.26,c,n=12)
   for j in range(12):
    a=j*pi/6
    post((R*cos(a),k*3.62,R*sin(a)),(R*cos(a),k*3.62+1,R*sin(a)),.052,c,n=4)
   cyl(0,k*3.62+1.,0,R,.07,c,n=12)
 for s,h in [(-1,25.1),(1,20.414)]:
  post((0,h,0),(s*2.617,h,1.483),.168,'727f81')
  post((s*2.617,h,1.484),(s*2.91,h,1.631),1.284,'c7c7b6',1.328,18)
  post((s*2.91,h,1.631),(s*2.955,h,1.662),1.154,'f0edda',1.163,16)
 post((0,38.513,0),(0,45.278,0),.236,'c14b3d',.149,10)
 cyl(0,43.767,0,.174,1.724,'dfddd4')
 ball(0,45.471,0,.257,.271,.258,coat('ec4c35',bulb))
place('radioMast',*plan.pop('relayAt'),.34)
