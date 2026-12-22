"""Turn the blind street ends into pedestrian approaches. The old
north-west wicket led directly into the high tennis enclosure; it now
opens onto the horticulture walk, one fence panel further north.
"""
sideSeed=random.getstate();random.seed(5519)
def laneEnds():
 pine='355851';amber='e0a843';bronzeC='70452e'
 with model('footEnd'):
  # Simple bent pipe hoops, with amber reflectors on both sides.
  for s in [-1,1]:
   post((0,.053,.647*s),(0,.713,.647*s),.049,pine,n=10)
   cyl(0,.01,.647*s,.116,.158,'7c7868',.098,10)
   for j in range(7):
    def bend(a):return (0,.711+.169*sin(a*pi/14),s*(.478+.169*cos(a*pi/14)))
    post(bend(j),bend(j+1),.049,pine,n=10)
   for k in range(2):cyl(0,.596+.066*k,.647*s,.051,.034,amber,n=10)
   post((-.049,.517,.646*s),(-.08,.517,.646*s),.051,'d17f34',n=10)
  for h in [.447,.877]:
   post((0,h,-.521),(0,h,.521),.049,pine,n=10)
   for q in [-1,1]:post((0,h,.242*q),(0,h,.453*q),.052,'e9e1bd',n=10)
  solid(0,0,.141,1.448,.034,.939)
 with model('schoolGuard'):
  cyl(0,.008,0,.044,2.728,'787c78',n=10)
  post((-.072,2.374,0),(.076,2.374,0),.331,'bdbfb6',n=32)
  post((-.091,2.374,0),(-.073,2.374,0),.324,'f7f1dd',n=32)
  post((-.109,2.374,0),(-.091,2.374,0),.292,'28639b',n=32)
  box(0,1.797,0,.122,.245,.687,'515f59')
  box(-.069,1.797,0,.031,.212,.657,'f3ebd9')
  word('歩行者専用',-.093,1.792,0,.568,.131,'323e41',-pi/2)
  # Cast silhouettes of an adult and child.
  for u,y,r,lean in [(-.091,2.204,1,-1),(.102,2.201,.712,1)]:
   def joint(k,h):return (-.123,y+h*r,u+k*r)
   post(joint(.01,.343),(-.132,y+.343*r,u+.01*r),.043*r,white,n=12)
   post(joint(.002,.147),joint(.008,.295),.044*r,white,.034*r,n=6)
   for q in [-1,1]:
    post(joint(.003,.158),joint(q*.068,-.003),.019*r,white,.016*r,n=6)
    post(joint(.004,.271),joint(.098*q,.184-lean*.039*q),.016*r,white,n=6)
  solid(0,0,.176,.297,0,2.64)
 for k,(gate,chars) in enumerate([(-77,'青庭高校　西門'),(-117,'部室門'),(-165,'園芸門')]):
  name='footStone'+str(k)
  with model(name):
   box(0,1.08,0,.337,1.839,.117,pine)
   frame(0,1.074,.067,.303,1.79,.017,.028,'d8b978')
   for j,ch in enumerate(chars):
    if ch!='　':word(ch,0,1.073+((len(chars)-1)*.5-j)*.221,.097,.199,.19,'f1e4bb')
   box(0,2.139,-.185,.269,.289,.241,'ffe5af')
   for s in [-1,1]:
    for q in [-1,1]:box(.132*s,2.158,-.185+.106*q,.032,.286,.033,pine)
   box(0,2.31,-.181,.389,.074,.397,pine)
   glow(0,2.103,.067,3.115,1.731,0)
  place(name,5.743,0,gate-1.786,-pi/2)
 for i,(x,z,entrance) in enumerate([(0,-76,-77),(0,-119,-117),(0,-162,-165),(17,88,88.671)]):
  with model('roadTerminal'+str(i)):
   # Continue the worn asphalt right into the gutter; the paving turns
   # tightly outside the mouth, rounded in three sections to the footway.
   flat(1.513,.018,0,3.034,10.297,'bdb59e')
   for side in [-1,1]:
    for j in range(5):
     v=3.154+(j+.5)*.394
     flat(.626,.034,side*v,1.263,.389,'b8b1a3')
   flat(.051,.036,0,.212,6.168,'675f50')
   for j in range(12):
    v=(j-5.5)*.514
    box(.052,.018,v,.218,.044,.498,'8b887d')
    if j in [1,10]:
     box(.052,.046,v,.213,.012,.47,'424846')
     for k in range(12):flat(.053,.054,v+(k-5.5)*.038,.194,.016,'a4a491')
   flat(-.453,.036,0,.137,5.348,coat('eeeacb',33))
   for m in [-1,1]:
    flat(-1.191,.034,m*2.627,2.261,.075,coat(white,33))
    for j in range(2):
     for k in range(5):
      p=-.159+j*.081;v=m*(2.821+.069*k)
      cyl(p,.021,v,.018,.015,amber,n=5)
   if i<3:
    # Gate paths are angled to match the gate piers, not the road grid.
    pts=[[1.918,0],[3.926,(entrance-z)*.827],[5.352,entrance-z]]
    weave(2.301,pts,.028)
    flat(1.826,.021,0,1.929,10.312,'b5ad9e')
   else:
    flat(1.257,.023,.16,2.583,9.487,'b2ab93')
    flat(2.782,.026,.625,2.294,3.195,'b5ad9e')
   # Drain covers hide gaps where the apron meets the park or gate tiles.
  place('roadTerminal'+str(i),x,0,z)
  if i<3:place('schoolGuard',x+.546,.017,z-3.49)
  for q in [-1,1]:
   place('footEnd',x+.312,.029,z+q*2.233)
   if i!=2 or q>0:place('streetPlanter',x+4.384,.015,z+q*3.653,-pi/2)
 # Mark the three public corridors across the apron and through the gate.
 with model('roadWickets'):
  links=[('西门通道',-76,-77,[[7.336,-77],[10.091,-77.114],[13.413,-77.23]]),
         ('社团门通道',-119,-117,[[7.636,-117],[9.999,-116.636]]),
         ('园艺门通道',-162,-165,[[7.359,-165.147],[8.473,-165.583],[9.329,-166.501],[9.341,-167.686]])]
  for title,z,gate,tail in links:
   line=[[-.642,z],[1.918,z],[3.926,z+(gate-z)*.827],[5.352,gate],[6.624,gate]]
   plan['alleys'].append([title,2.236,line+tail])
   weave(2.216,[line[-1]]+tail,.016)
  plan['alleys'].append(['河畔西口',2.653,[[16.074,88],[17.63,88],[19.513,88.587],[23.594,88.665]]])
  # The loop runs from the public path alongside the shrine to Shiori's street.
  line=[[-33.846,-186.407],[-28.217,-186.767],[-21.917,-186.092],[-16.707,-186.173],
        [-11.596,-187.071],[-6.171,-187.33],[-2.718,-186.718],[.324,-185.554],[1.799,-183.814],
        [2.337,-179.736],[2.364,-174.313],[1.771,-170.361],[1.901,-162],[1.993,-155.894],
        [2.691,-150.322],[2.614,-146.204],[1.981,-141.764],[1.739,-139.671],[1.594,-133.171],
        [2.071,-128.346],[2.338,-124.792],[1.918,-119],[1.435,-115.792],[.772,-112.376],
        [1.287,-106.287],[1.921,-102.004],[1.676,-96.654],[1.402,-91.802],[1.918,-83.146],
        [1.918,-76],[1.445,-72.168],[.923,-69.458],[1.187,-64.573],[2.194,-58.911],[2.238,-54.819],
        [1.427,-49.142],[1.514,-43.933],[2.226,-39.494],[2.322,-31.152]]
  weave(2.175,line,.039)
  plan['alleys'].append(['青庭高校西墙小路',2.175,line])
 place('roadWickets',0,0,0)
 # Recessed bicycle bays and low planting are outside the minimum width.
 for x,z,a in [(3.932,-97.719,.022),(3.939,-96.87,-.034),(3.931,-96.019,.008),
               (-1.341,-148.739,pi+.071),(-1.295,-147.712,pi-.031),
               (4.617,-129.812,.042),(4.493,-129.089,.08)]:
  place('cycleSky' if x>0 else 'cycleInk',x,.008,z,a)
 with model('sideRacks'):
  for q in [-1,1]:
   box(0,1.228,q*1.731,.117,2.456,.117,pine,True)
   for s in [-1,1]:post((0,1.712,q*1.724),(s*.728,2.341,q*1.724),.036,pine)
  box(0,2.414,0,2.479,.119,4.131,'637c78',roll=.094)
  for i in range(13):
   x=(i-6)*.194
   box(x,2.491+x*.094,0,.046,.043,4.182,'78938e')
  box(.126,2.319,.058,.118,.074,2.068,'fffcee')
  glow(0,2.21,0,2.716,1.126,1)
  box(0,.128,0,.086,.199,3.314,pine)
  solid(0,0,.117,3.364,.021,.197)
 place('sideRacks',4.861,0,-96.809)
 for j,z in enumerate([-39.917,-46.327,-57.843,-62.642,-68.456,-84.861,-90.771,-101.774,-107.823,-126.546,-135.473,-144.294,-153.027,-172.273,-178.082]):
  x=4.827 if j%3!=1 else -1.146
  if j%3==0:
   place('tree'+str(j%4),x,.007,z,.186*j)
   place('verge'+str(j%5),x-.31,.007,z+.931,pi*.5)
  elif j%2==1:
   place('hedge'+str(j%4),x,.007,z,pi*.5)
   place('petalBand'+str(j%3),x+(-.638 if x>0 else .658),.016,z-.122,pi*.5)
  else:
   place('railBench',x,.016,z,-pi*.5 if x<0 else pi*.5)
   place('gardenPathLight',x,.017,z+1.264)
  place('meadow'+str(j%4),x,.009,z+.161,pi*.5)
 for j,x in enumerate([-29.411,-23.736,-17.87,-12.715,-6.837,-2.395]):
  place('tree'+str((j+2)%4),x,.007,-189.942)
  place('meadow3',x+.176,.009,-189.438)
  if j%2==0:place('gardenPathLight',x+.721,.007,-189.482)
 for j in range(21):
  x=-31.282+j*1.485
  place('verge'+str(j%5),x,.006,-184.233)
  if j%3==1:place('petalBand'+str(j%3),x,.007,-184.286)
 # The town park has an entrance marker and cycle stands at its western end.
 with model('parkMarker'):
  corner(0,.494,0,1.798,.963,.468,'967560',.086,True)
  board('青 庭 川 公 園',0,.539,.243,1.746,.688,pine)
  for s in [-1,1]:
   box(s*.843,.673,.063,.111,1.336,.173,'604738')
   box(s*.843,1.327,.067,.158,.063,.202,pine)
 place('parkMarker',20.161,.014,85.861,-1.684)
 for z in [84.813,85.142,85.473,85.806,86.224]:
  place('hydrangea1',20.464,.023,z,-2.814*z)
 place('gardenPathLight',19.639,.032,84.694)
 for z in [94.112,94.952,95.916]:place('cycleInk',16.094,.004,z,-.031+(z-94)*.047)
laneEnds()
random.setstate(sideSeed)
