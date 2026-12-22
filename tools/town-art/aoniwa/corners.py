"""Secondary street elevations. Shop windows are deep, closed façades,
not destinations in the simulation. The plan keeps the same plot centres.
"""
cornersSeed=random.getstate();random.seed(81505)
# Setback measured to the front building line. The bay holds its own
# shop fittings, glazing, collision and a paved apron up to the sidewalk.
infill={}
plots={}
def serviceReturn(kind,w,d,H,c):
 # These elevations face the rice fields and the shared delivery lanes.
 # Turn individual eaves, scuppers and shutters along the side walls.
 kura=kind=='houseKura'
 farm=kind=='housePacking'
 modern=kind in ('housePost','houseBarber')
 finish='674836' if kura else '816145' if farm else '835f41' if kind=='houseBaker' else c
 panel='5a4938' if kura else 'aaa480' if farm else 'a8bdbe' if modern else '957051'
 X=w*.5;step=2.88
 # The farm shed has a pressed galvanised steel skin right up to its cap.
 if farm:
  for q in [-1,1]:
   for j in range(22):
    z=-.113-j*(d-.226)/21
    if abs(z+.34*d)>.771 and abs(z+.768*d)>.771:
     box(q*(X+.034),1.979,z,.081,H-.138,.057,'a0916b')
    else:box(q*(X+.034),3.071,z,.081,1.387,.057,'a0916b')
  for j in range(33):
   x=(j-16)*(w-.04)/32
   box(x,3.211,-d-.059,.06,1.284,.081,'b09c7b')
  box(0,3.241,-d-.154,3.461,.529,.103,'3e645e')
  word('青　庭　農　園',0,3.242,-d-.218,2.676,.266,'f4ddac',pi)
 if kura or kind=='houseSento':
  for j in range(32):
   x=(j-15.5)*(w-.165)/32
   box(x,.681,-d-.068,w/32-.013,.891,.093,coat('664639' if kura else '9b765d',grainY))
  for q in [-1,1]:
   for j in range(27):
    z=-(j+.5)*d/27
    box(q*(X+.054),.678,z,.076,.852,d/27-.012,coat('73543a' if kura else '9c7460',grainY))
   box(q*(X+.082),1.118,-d*.5,.147,.104,d+.036,finish)
  box(0,1.114,-d-.109,w+.131,.113,.163,finish)
 shade='616761' if kura else '9e875c' if farm else c
 for q in [-1,1]:
  for j in range(round(H/3)):
   lift=step*j
   x=q*.236*w
   for k in range(2):
    z=-d*(.34+.428*k)
    box(q*(X+.18),2.471+lift,z,.428,.089,1.772,shade,roll=-.131*q)
    box(q*(X+.098),1.229+lift,z,.196,.071,1.474,finish)
    for a in [-1,1]:
     box(q*(X+.081),1.756+lift,z+.693*a,.107,1.156,.118,finish)
    if kura or kind=='houseSento':
     for t in range(11):
      zt=z+(t-5)*.113
      box(q*(X+.146),lift+1.794,zt,.061,1.085,.046,finish)
    elif (j+k+(q>0))%3==1:
     for t in range(7):
      box(q*(X+.164),lift+2.248-.09*t,z,.088,.065,1.337,panel,roll=q*.211)
     for a in [-1,1]:box(q*(X+.214),lift+1.987,z+.496*a,.019,.567,.029,c)
   # A narrow cap and an inward-sloping sill catch different light even
   # on the unlit side. Upper windows have either grilles or shutters.
   box(x,2.497+lift,-d-.268,w*.338,.093,.577,shade,tilt=-.142)
   for a in [-1,1]:
    box(x+w*.134*a,2.394+lift,-d-.126,.081,.161,.236,finish)
   if kura:
    for t in range(19):
     box(x+w*.0144*(t-9),1.778+lift,-d-.139,.055,1.223,.091,'5d473e')
    for a in [-1,1]:box(x,1.76+.38*a+lift,-d-.181,w*.29,.073,.064,finish)
   elif j or (farm and q<0):
    for t in range(6+(3 if q<0 else 0)):
     box(x,2.289-.105*t+lift,-d-.162,w*.281,.092,.072,panel,tilt=-.19)
    for a in [-1,1]:box(x+.097*w*a,1.978+lift,-d-.217,.026,.812,.028,c)
   else:
    for t in range(9):box(x+.031*w*(t-4),1.387+lift,-d-.172,.034,.431,.051,c)
    box(x,1.576+lift,-d-.173,w*.284,.047,.076,c)
   if j:box(0,lift+.17,-d-.081,w+.113,.091,.116,finish)
  box(q*(X+.098),H-.114,-d*.5,.193,.194,d+.261,shade)
  box(q*(X-.129),H*.5,-d-.047,.192,H,.176,finish)
  post((q*(X-.245),.082,-d-.137),(q*(X-.245),H-.112,-d-.137),.051,'756e61',n=7)
  if not kura:box(q*(X-.541),.959,-d-.104,.443,.609,.162,'8b8f86')
 # Staff door and transom on the service lane side.
 wide=min(1.18,w*.139)
 box(0,1.172,-d-.135,wide,2.284,.093,finish)
 box(0,1.161,-d-.199,wide-.136,2.137,.061,panel)
 box(0,1.463,-d-.256,wide-.229,1.098,.068,coat('728788',glazing))
 for a in [-2,-1,0,1,2]:box((wide-.232)*a/5,1.474,-d-.297,.023,1.098,.028,finish)
 box(0,1.013,-d-.314,wide-.118,.068,.041,finish)
 box(.348,1.073,-d-.354,.049,.289,.046,'cfbb8c')
 box(0,2.479,-d-.383,wide+.437,.1,.782,shade,tilt=-.147)
 box(.37,2.369,-d-.227,.242,.112,.143,'eae1be')
def shopfront(kind,w,d,H,plasterC,trimC,cap='flat',rear=0,skyline=None):
 infill[kind]=(w,d)
 with model('distantHome'+kind[5:]):
  box(0,H*.5,-d*.5,w,H,d,plasterC)
  if cap=='flat':box(0,H+.17,-d*.5,w+.198,.372,d+.219,trimC)
  elif cap=='hip':hip(w,d,H,trimC)
  else:
   span=w*.5+.441;pitch=min(.366,1.53/span)
   for q in [-1,1]:box(q*span*.5,H+.5*span*math.tan(pitch),-d*.5,span/cos(pitch),.194,d+1.08,trimC,roll=-q*pitch)
  if skyline:skyline()
  for j in range(round(H/3)):
   for q in [-1,1]:
    box(q*w*.232,1.66+j*2.86,.034,w*.346,1.313,.091,glass)
    box(q*w/2,1.66+j*2.86,-d*.5,.073,1.363,d*.654,glass)
 # Recessed shop windows are assembled in the front 0.9–1.3 m. The
 # building ends where the closed doors actually are.
 solid(0,-d*.5,w,d+.041,0,H)
 box(0,H*.5,-.5*(d+rear),w,H,d-rear,plasterC)
 box(0,.196,-.5*(d+rear),w+.101,.381,d-rear+.063,'8f8e82')
 for q in (-1,1):
  if rear:
   box(q*(w/2-.087),H*.5,-rear*.5,.179,H,rear+.062,plasterC)
   box(q*(w/2-.139),1.556,.07,.221,3.063,.153,trimC)
  box(q*w*.5,.187,-d*.5,.154,.373,d+.025,'938c82')
  for z in [-.347,-d+.17]:
   cyl(q*(w*.5+.064),.024,z,.052,H,'686e69')
   for j in range(3):cyl(q*(w*.5+.064),.539+j*1.926,z,.061,.047,iron)
  for j in range(round(H/3)):
   for k in range(2):windowSide(q*(w/2+.016),1.782+j*2.88,-d*(.34+.428*k),1.29,1.041,trimC)
   box(q*w*.236,1.766+j*2.88,-d-.031,w*.291,1.218,.053,glass)
   for k in (-1,0,1):
    box(q*w*.236+w*.144*k,1.766+j*2.88,-d-.074,.049,1.276,.064,trimC)
   for k in (-1,1):box(q*w*.236,1.766+j*2.88+.633*k,-d-.108,w*.304,.048,.236,trimC)
 serviceReturn(kind,w,d,H,trimC)
 box(0,H-.097,-d*.5,w+.061,.169,d+.163,trimC)
 if cap=='flat':flatRoof(w,d,H,plasterC)
 elif cap=='hip':hip(w,d,H,trimC)
 else:gable(w,d,H,trimC)
 if rear:
  box(0,1.563,-rear,w-.26,3.019,.033,'5f5441')
  box(0,.058,-rear*.5,w-.192,.119,rear+.387,'9c957e')
  box(0,3.031,-rear*.5,w-.203,.081,rear+.243,ivory)
  if H>3.24:box(0,(H+3.1)*.5,-rear*.5,w-.183,H-3.1,rear+.01,plasterC)
 attach('wallAc',w*.5+.22,.019,-d*.746,pi*.5)
 attach('airCabinet',-w*.5-.145,.578,-d*.313,-pi/2)
def shopDoor(x,w,sill,c,woodwork,opaque=False):
 box(x,1.424,-.156,w+.017,2.619,.21,c)
 for y,h in [(1.367,1.43),(2.388,.325)]:
  box(x,y,-.033,w-.137,h,.045,'46606b' if opaque else coat('5a7372',vehicleGlass))
  frame(x,y,.003,w-.081,h+.083,.048,.077,woodwork)
 for t in [-1,1]:
  box(x+t*w/2,1.368,.036,.103,2.631,.132,woodwork)
  box(x+t*w*.224,.36,.047,w*.414,.371,.069,woodwork)
 if opaque:
  for j in range(6):box(x+(j-2.5)*.132,1.371,.041,.018,1.392,.021,woodwork)
 box(x,.086,.174,w+.198,.096,.602,sill)
 pad(x,.174,w+.198,.602,.138)
 for y in [.836,1.311]:post((x+w*.318,y,.001),(x+w*.318,y,.109),.015,gold)
 post((x+w*.318,.836,.109),(x+w*.318,1.311,.109),.017,gold)
def browse(x,y,w,h,caseC,trimC,n=2):
 for q in [-1,1]:box(x+q*w*.5,1.49,-.486,.143,2.911,1.147,caseC)
 box(x,(y-h*.5)*.5,.008,w,y-h*.5,.211,caseC)
 box(x,1.51+(y+h*.5)*.5,.006,w,3.03-y-h*.5,.214,caseC)
 box(x,y-h*.5+.01,-.518,w,.091,1.447,trimC)
 frame(x,y,.091,w+.05,h,.081,.129,trimC)
 for j in range(1,n):box(x-w*.5+j*w/n,y,.056,.051,h,.064,trimC)
 attach(pane(w-.038,h-.063),x,y,.068)
 glow(x,2.383,-.191,2.883,1.13,0)
def apronStone(x,z,w,d,s):
 dep=min(abs(v-z) for u,v,a,b in plan['streets'] if v==b and u<x<a and (v-z)*s>0)-5.146
 assert dep>4.89 or z>0
 rows=round(dep/.839);cols=round((w+.634)/.841);step=(w+.634)/cols
 flat(x,.009,z+s*dep*.5,w+.634,dep,'817e70')
 for j in range(rows):
  for i in range(cols):
   flat(x+step*(i-(cols-1)/2),.019,z+s*(j+.5)*dep/rows,step-.009,dep/rows-.008,pick(['bfbaa5','b2ab93','b4ad9f','b8b1a3']))
 for q in [-1,1]:flat(x+q*(w*.5+.341),.022,z+s*dep*.5,.18,dep,'848575')
read('provisions')
read('lantern')
read('storehouse')
read('eastside')
random.setstate(cornersSeed)
