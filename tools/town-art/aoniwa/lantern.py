"""The chimney and the little karahafu entrance are the two landmarks
of the old western bathing street. No public interior or gameplay action.
"""
def bathStack(X,Z,far=False):
 brick=coat('ae7357',plaster)
 cyl(X,2.663,Z,1.062,15.117,brick,.682,24)
 for y,r,h,c in [(14.88,.793,.116,iron),(15.007,.792,2.381,'e5d3ba'),(17.39,.769,.081,'73685d'),(17.469,.791,.319,'b07654'),(17.791,.851,.149,'744c38'),(17.941,.812,.083,'8f6953')]:
  cyl(X,y,Z,r,h,c,r-.021,24)
 if far:return
 for j in range(39):
  y=6.484+j*.218;r=1.074-.0251*(y-2.663)
  cyl(X,y,Z,r,.024,'865949',n=24)
  if j%10==4:cyl(X,y+.024,Z,r+.019,.081,'5a4c40',n=26)
 # Wrap the writing onto the cylinder rather than hovering two plaques
 # beside one another in the oblique view from the next intersection.
 for k,l in enumerate('桜湯'):
  v,f=glyph(l)
  P.geo([(X+(.814+.014*r)*sin(1.247*u),16.739-1.076*k+.916*y,Z+(.814+.014*r)*cos(1.247*u)) for u,y,r in v],f,'253e57',1)
 for j in range(37):
  y=6.331+.311*j;r=1.191-.023*(y-2.991)
  post((X-.273,y,Z-r),(X+.273,y,Z-r),.018,'4b4e49',n=5)
 for t in (-1,1):post((X+.244*t,5.978,Z-1.124),(X+.244*t,17.677,Z-.834),.023,'685a51')
def bathLantern(x,y,z):
 cyl(x,y+.462,z,.012,.34,'343a3a')
 for h in [-.449,.423]:cyl(x,y+h,z,.146,.067,'26353f',n=18)
 cyl(x,y-.398,z,.232,.821,'be4235',n=24)
 for j in range(16):cyl(x,y-.371+j*.049,z,.237,.007,'a03930',n=24)
 for h in [-.349,.321]:cyl(x,y+h,z,.241,.028,'4c3831',n=24)
 word('ゆ',x,y,z+.262,.297,.322,'fff6ce')
 glow(x,y-.098,z+.315,2.719,.916,3)
with model('houseSento'):
 w,d,H=10.672,7.837,5.77
 indigo='324c67';dawnC='e8d5aa';charcoal='494e50'
 shopfront(P.name,w,d,H,dawnC,charcoal,'hip',skyline=lambda:bathStack(-3.884,-6.25,True))
 bathStack(-3.884,-6.25)
 for q in (-1,1):
  # Glazed tile dado in muted sea greens and opaque glass blocks.
  for k in range(13):
   x=q*(2.159+.246*k)
   for j in range(5):
    box(x,.112+j*.22,.093,.239,.214,.099,coat(pick(['568985','609394','679896','6a8a7e','5a7875']),porcelain))
   for j in range(5):
    c=pick(['8bafb6','799499','739a9c','6d888e','779294'])
    box(x,1.28+j*.231,.117,.233,.221,.079,coat(c,enamel))
    frame(x,1.28+j*.231,.164,.222,.207,.015,.019,'aac5be')
  for y in [1.104,2.354]:box(q*3.644,y,.153,3.303,.088,.221,walnut)
  for x in [2.025,3.624,5.183]:box(x*q,2.779,.104,.168,5.589,.212,'6e442d')
  panes(3.576*q,4.62,.128,2.767,1.226,walnut,True)
  slats(3.576*q,4.589,.234,2.763,1.171,16,'6c4731')
  box(q*3.676,2.97,.543,3.681,.211,1.287,charcoal,tilt=.154)
  for j in range(16):
   x=q*(1.882+.237*j)
   post((x,3.152,.018),(x,2.952,1.155),.054,'555e5f',n=7)
  box(3.678*q,2.791,1.154,3.706,.147,.123,'75533e')
 # Blue split curtains and vertical slat sliding doors. Recessed porch.
 box(0,.096,1.052,3.767,.178,2.127,'a6a08c')
 pad(0,1.061,3.751,2.087,.186)
 for x in [-.896,.896]:
  panes(x,1.377,.093,1.738,2.366,walnut,True)
  slats(x,1.374,.201,1.713,2.294,15,'805536')
  for y in [.33,.784]:box(x,y,.235,1.717,.092,.081,walnut)
  cyl(x*1.932,.163,1.761,.128,.36,'837566')
  cyl(x*1.932,.47,1.761,.091,2.432,walnut,n=12)
  solid(x*1.932,1.761,.252,.234,0,3.11)
  box(x*1.932,2.68,1.761,.446,.147,.36,'946840')
  box(x*1.932,2.781,1.761,.656,.129,.44,walnut)
  bathLantern(x*2.736,1.982,.83)
  attach('bench',x*3.943,.022,1.209)
  attach('pot2',x*5.474,.026,1.967)
 box(0,2.901,1.763,4.537,.253,.244,'754a30')
 box(0,2.893,1.867,4.633,.041,.074,oak)
 post((-1.78,2.391,1.779),(1.78,2.391,1.779),.035,'cca96d')
 for j in range(4):
  x=(j-1.5)*.771
  box(x,1.894,1.876,.755,.969,.047,coat(indigo,fabric))
  for k in range(3):box(x+(k-1)*.222,2.367,1.828,.069,.134,.137,indigo)
  for y in [1.451,1.518,2.304]:box(x,y,1.907,.749,.018,.009,'e4e5c6')
  word('ゆ' if j in (1,2) else '♨',x,1.935,1.915,.427,.418,'f4eccd')
 solid(0,1.875,3.17,.073,1.409,.993)
 solid(0,1.844,3.548,.127,0,1.539)
 # The curved bargeboard spans a 4.8 m porch rather than a triangular gable.
 def waveAt(t):
  k=abs(t)
  return 3.172+1.21*math.exp(-4.84*k*k)+.215*k**7
 for j in range(36):
  a,b=j/18-1,(j+1)/18-1
  x,X=2.441*a,2.441*b;y,Y=waveAt(a),waveAt(b)
  P.geo([(x,y,.016),(x,y,2.254),(X,Y,2.254),(X,Y,.016)],[(0,1,2,3)],charcoal)
  P.geo([(x,y,1.89),(x,2.99,1.89),(X,2.99,1.89),(X,Y,1.89)],[(0,1,2,3)],'d8b878')
  post((x,y,.01),(x,y,2.287),.051,'455156',n=8)
  for h,r,c in [(0,.113,'455356'),(-.116,.081,'6e452d'),(-.199,.032,'d6a859')]:
   post((x,y+h,2.221),(X,Y+h,2.221),r,c,n=10)
 board('桜 湯',0,3.342,2.021,1.742,.564,'73492e')
 for q in [-1,1]:
  box(q*.973,4.739,.165,.197,1.655,.218,'77462f')
  box(q*1.629,5.42,.112,3.482,.143,.306,walnut)
  glow(q*.818,2.626,1.174,4.196,1.352,3)
 board('大 人   ５００ 円',-3.622,2.619,.266,1.859,.369,'e7dab9','423533')
 board('銭 湯',3.62,2.623,.228,1.019,.366,'774632')
 attach('cycleSky',-3.689,.02,3.766,-.239)
 attach('cycleInk',3.304,.02,3.637,.219)
plots[-74,101]='houseSento'
