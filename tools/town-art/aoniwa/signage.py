"""Small vertical markers read from a pedestrian's height."""
with model('crosswalkSign'):
 whiteSign=coat('edece2',enamel);blueSign=coat('205786',enamel)
 cyl(0,0,0,.042,2.699,'dddcd8',.033,12)
 cyl(0,.029,0,.063,.264,'7e817f',n=12)
 for h in [.576,.821]:cyl(0,h,0,.046,.115,'dd8e3f')
 # Extruded five-sided enamel sign with a white keyline and the figure
 # walking towards the stripes. Darker grey stamped rim on the reverse.
 def pent(r,d,shade):
  P.geo([(x*r,2.697+v*r,d) for x,v in [(-.974,-1),(.974,-1),(.974,.25),(0,1.016),(-.974,.25)]],[(0,1,2,3,4)],shade)
 pent(.368,.046,'969d99')
 pent(.36,.054,whiteSign)
 pent(.333,.06,blueSign)
 for h in [2.423,2.752]:box(0,h,.013,.508,.047,.061,iron)
 post((-.05,2.839,.065),(-.05,2.839,.078),.047,whiteSign,n=12)
 for x,y,X,Y,w in [(-.049,.061,.021,-.071,.089),(-.026,.037,-.126,-.037,.037),
    (-.12,-.03,-.139,-.102,.035),(.017,-.067,.117,-.177,.043),
    (-.006,-.092,-.093,-.176,.044),(.003,.016,.089,.002,.04),(.083,.005,.146,.064,.033)]:
  box((x+X)/2,2.697+(y+Y)/2,.071,math.hypot(y-Y,x-X)+.019,w,.012,whiteSign,roll=atan2(Y-y,X-x))
 for j in range(5):box((j-2)*.088,2.46,.073,.05,.067,.014,whiteSign,roll=.349)
 solid(0,0,.142,.142,0,2.978)
with model('roadRail'):
 for x in [-1.414,1.414]:
  cyl(x,.012,0,.059,.767,'d8d7c7',n=10)
  cyl(x,.746,0,.067,.036,'c5bfaf',n=10)
  for q in [-1,1]:post((x,.677,.027*q),(x,.677,.069*q),.047,'d99737',n=9)
 for h in [.439,.689]:post((-1.414,h,0),(1.414,h,0),.033,'e2ddcb',n=10)
 solid(0,0,2.92,.141,0,.774)
with model('schoolBanner'):
 post((0,.166,0),(0,2.633,0),.026,iron)
 post((-.421,2.46,0),(.046,2.46,0),.019,iron)
 cyl(0,0,0,.143,.194,'818379',n=9)
 solid(0,0,.284,.284,0,2.645)
 box(-.207,1.787,.001,.354,1.223,.017,coat('eef2bd',fabric))
 for q in (-1,1):
  box(-.209+.167*q,1.801,.013,.017,1.18,.01,'92ad49')
  box(-.207,1.783+.541*q,.015,.309,.039,.009,'70a75b')
 for j,s in enumerate('通学路'):
  word(s,-.209,2.093-.301*j,.019,.213,.218,'315d43')
  word(s,-.209,2.093-.301*j,-.018,.213,.218,'315d43',pi)
with model('districtPlate'):
 box(0,0,0,.523,.277,.06,'2e6d62')
 frame(0,0,.036,.492,.238,.016,.009,'e7edde')
 word('青庭二丁目',0,.035,.047,.409,.095,'f4fde6')
 word('AONIWA 2',0,-.066,.046,.241,.033,'e8ede4')
for X,Z in [(-39,-26),(-39,34),(56,-26),(56,34),(127,-26),(127,141),(-116,-76),(-116,34)]:
 for s in (-1,1):
  # Upstream of the zebra crossing on the left. The former south-east
  # post hid a following vehicle in the centre of the convex mirror.
  if Z==-26 and X>0 and s>0:
   place('crosswalkSign',X+9.131,.093,Z+3.614,pi/2)
  elif Z==-26 and s<0:
   # Outer edge on the station footway: do not plant the sign in
   # front of the pedestrian coming from the railway.
   place('crosswalkSign',X-4.944,.037,Z+7.386)
  else:place('crosswalkSign',X+s*3.614,.096,Z-s*9.136,pi if s>0 else 0)
for s in (-1,1):place('crosswalkSign',91+s*3.212,.093,141+s*3.614,s*pi/2)
for x,z,a in [(-42.331,-40.377,pi/2),(-42.331,-43.422,pi/2),(-35.699,-44.639,pi/2),
 (-24.5,-29.34,0),(-21.476,-29.34,0),(45.18,-29.36,0),(67.43,-29.354,0),(70.438,-29.35,0),
 (-11.2,30.63,0),(-8.156,30.63,0),(52.633,13.061,pi/2),(52.633,16.15,pi/2),(-42.33,14.713,pi/2)]:
 place('roadRail',x,.089,z,a)
for x,z,a in [(-17.48,-31.66,-.562),(13.33,-31.25,-.511),(47.172,-33.286,-.161),(62.014,-34.435,.135),(-31.26,-79.421,-.842)]:
 place('schoolBanner',x,.003,z,a)
for x in [-84,-62,-46,-23,-2]:place('districtPlate',x,1.951,-30.621)
