"""Loom-width bed linen; the folded edge follows the same surface as the cover.
Sleep and made-up poses share a frame. The under-sheet supports the pelvis at .42 m.
"""
def linen(x,z,palette,n):
 sea,cream,trim=palette
 corner(x,.186,z,1.13,.29,2.057,coat('946749',timber),.038,True)
 for s in (-1,1):
  for q in (-1,1):box(x+s*.502,.072,z+.926*q,.096,.144,.086,walnut)
  for j in range(2):
   corner(x+s*.559,.16,z+(j-.497)*.986,.026,.181,.958,coat('b88756',timber))
   box(x+s*.576,.216,z+(j-.5)*.981,.021,.016,.172,walnut)
  post((x+s*.528,.021,z-1.039),(x+s*.528,.936,z-1.039),.043,wood)
 for j in range(10):
  box(x-.461+j*.1023,.629,z-1.031,.077,.467,.039,'be8052')
 corner(x,.896,z-1.03,1.211,.095,.124,'a87a50')
 corner(x,.634,z-1.011,.969,.374,.071,coat('c7b390',fabric),.041)
 corner(x,.348,z,1.097,.136,2.032,coat(cream,fabric),.053)
 # Slightly drawn-in stitched pillow. Squared shoulders and a dimple in the middle.
 for q in (-1,1):
  top=[];faces=[]
  for i in range(25):
   v=i/12-1
   for j in range(39):
    u=j/19-1
    h=max(0,(1-v**4)*(1-u**4))**.479
    h+=h*(.09*sin(19*v)*abs(u)**2-.16*math.exp(-8*(u*u+v*v)))
    top.append((x+.393*u*(1+.047*v**6),.483+q*.077*h,z-.654+.21*v*(1+.083*u**6)))
    if i<24 and j<38:
     k=i*39+j;faces.append((k,k+39,k+40,k+1))
  P.geo(top,faces,coat('faf4e6',fabric),.874)
 for s in [-1,1]:post((x-.385,.485,z-.654+s*.213),(x+.385,.485,z-.654+s*.213),.0057,'d5b595')
 def down(name,sleep):
  with model(name):
   M,N=58,56
   def drape(i,j):
    u=2.*i/M-1;v=j/N
    edge=abs(u)
    Z=v*1.474-.331 if not sleep else v*1.221-.085
    Z=Z-(max(0,Z-.951)*.792)+.029*sin(u*5.62)*((1-v)**5+.232*v)
    X=.536*u+.081*math.tanh(u*5.71)+.014*sin(v*16+u*.7)*edge**3
    if sleep:
     # Measured on the dressed sleeping rig. The knees are lower than
     # the toes; let the cloth fall to the side of both, not in a ridge
     # stretching across the full width of the mattress.
     knots=[-.13,-.018,.126,.226,.345,.474,.562,.631,.726,.771,.854,.944,1.15]
     lift=[.758,.732,.728,.681,.626,.597,.591,.621,.671,.663,.581,.516,.476]
     level=sum(float(np.interp(Z+d,knots,lift)) for d in [-.04,-.02,0,.02,.04])*.2
     scale=.411-.128*min(1.,max(0.,(Z+.07)*1.293))
     H=.489+(level-.489)*math.exp(-1.12*(abs(X)/scale)**2.74)
     H+=.019*sin(X*18.7+10*Z)*math.exp(-18*(abs(X)-.303)**2-21*(Z-.53)**2)
     H-=.014*math.exp(-123*X*X-34*(Z-.467)**2)
    else:H=.494+.017*math.cos(u*5+v*6)+.02*math.exp(-64*(v-.13)**2)
    band=math.exp(-((v-.06)/.061)**2)
    ripple=(.008*sin(14*u+20*v)+.004*sin(47*u-32*v)+.005*sin(66*u+8*v))
    H=.454+(H-.454)*(1-.843*u*u)-.212*edge**10-.203*v**21
    H+=.032*band+.007*sin(12.77*v-3*u)+ripple*(.513+edge*.619)
    H+=.026*math.exp(-(u*3.819+v*7-.576)**2)-.014*math.exp(-(u*3.819+v*7-.931)**2)
    H+=.009*math.sin(v*32+u*4)*v*v
    # Loft between the stitched channels, tapering towards the long seams.
    cell=(.5-.5*cos(24*u+28*v))*(.5-.5*cos(24*u-28*v))
    H+=cell*.0095*min(1.,(1-edge)*4.)
    if .717<v<.912:H+=.006*sin(97*v+u*3)
    if not sleep:H+=.021*math.exp(-54*(u+v*.73-.1)**2-8*(v-.41)**2)
    return (X,H,Z)
   grid=[[drape(i,j) for i in range(M+1)] for j in range(N+1)]
   for j in range(N):
    c=cream if j<6 or j in (7,40,42,49,51) else trim if 41<=j<=50 else sea
    vs=grid[j]+grid[j+1];fs=[(k,k+M+1,k+M+2,k+1) for k in range(M)]
    P.geo(vs,fs,coat(c,fabric),.587)
   for row in (0,6,40,51,N):
    for i in range(M):
     post(grid[row][i],grid[row][i+1],.005 if row==0 else .0029,cream,n=5)
   # Two folded-back bands and an edge roll give the cover thickness.
   for j in range(4):
    u=grid[0]
    def folded(k):
     t=pi*k/4
     return [(x,y-.009*(1.-cos(t)),z-.01*sin(t)) for x,y,z in u]
    P.geo(folded(j)+folded(j+1),[(i,i+1,i+M+2,i+M+1) for i in range(M)],coat(cream,fabric),.925)
   # Scalloped running stitch laid along the ochre hem.
   for k in range(2,M-2):
    lo=45 if k%4==1 else 48 if k%4==3 else 46
    hi=45 if (k+1)%4==1 else 48 if (k+1)%4==3 else 46
    for j in range(3):
     def lerp(t):
      f=t/3
      low=Vector(grid[lo][k]);high=Vector(grid[hi][k+1])
      p=low.lerp(high,f)
      return (p.x,p.y+.003,p.z+.0016)
     post(lerp(j),lerp(j+.696),.0014,cream,n=4)
   # Warp threads curve around the two long hems; no flat rectangle above a wavy mesh.
   for i in [1,2,M-1,M-2]:
    for j in range(N):post(grid[j][i],grid[j+1][i],.0025,trim,n=5)
 down('linen'+str(n),False);down('asleep'+str(n),True)
 attach('linen'+str(n),x,0,z)
with model('readingLight'):
 corner(0,.21,0,.437,.412,.476,coat('a77950',timber),.021,True)
 for j in range(2):
  box(0,.111+.181*j,.24,.393,.163,.023,'be8052')
  post((0,.118+.18*j,.253),(0,.118+.18*j,.276),.016,gold)
 attach('smallLamp',-.048,.416,-.031)
 clockCase=coat('38616c',enamel)
 post((.034,.513,.106),(.034,.513,.173),.077,clockCase,n=29)
 post((.034,.513,.172),(.034,.513,.176),.065,'ffebc2',n=24)
 for q in (-1,1):
  post((.034+q*.051,.417,.138),(.034+q*.03,.474,.146),.007,gold)
  ball(.034+q*.054,.575,.14,.031,.017,.022,'936644')
 for n in range(12):
  x=.034+.054*sin(n*pi/6);y=.513+.054*cos(n*pi/6)
  post((x,y,.177),(x,y,.179),.0038,iron,n=5)
 attach('shortHandBed',.034,.513,.181)
 attach('longHandBed',.034,.513,.187)
 glow(-.048,.762,-.031,1.778,.787)
with model('shortHandBed'):post((0,-.009,0),(0,.039,0),.003,iron,n=6)
with model('longHandBed'):post((0,-.011,0),(0,.052,0),.002,red,n=6)
