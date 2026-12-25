"""Cast town map and a pair of platform indicators. The boards in the hall
and on the platform change together with the actual train, never with a timer.
All of the labels, streets, embossing and glazing are geometry."""
with model('stationGuide'):
 box(0,0,0,1.635,1.261,.089,'546a63')
 frame(0,0,.048,1.599,1.227,.053,.036,'6c7e73')
 box(0,-.102,.058,1.515,.928,.023,'f0e9cf')
 word('青 庭 駅　周 辺 案 内',-.184,.456,.076,.979,.106,ivory)
 word('AONIWA',.535,.456,.076,.282,.061,'dbcea9')
 # North is up. A cast line map of these actual streets and bridges.
 def mp(x,z,h=.093):return ((x-13)*.00286,-.146-z*.002077,h)
 def bed(x,z,w,d,c,y=.072):
  X,Y,_=mp(x,z)
  box(X,Y,y,.00286*w,.002077*d,.003,c)
 bed(85,-118,147,145,'b1c999')
 bed(102,135,88,79,'afc79a')
 bed(-98,-196,143,37,'c1cd99')
 bed(19,70,475,25,'83bfc4',.075)
 for i in range(9):
  for j in range(4):
   X=-144+40*i;Z=24+39*j
   if j!=1 and not (55<X<144 and Z>92):
    bed(X,Z,29,29,'e7dbc0',.075)
 for X,Z,A,B in plan['streets']:
  for y,t,c in [(.078,.008,'c6ad8f'),(.082,.005,'fff6df')]:
   post(mp(X,Z,y),mp(A,B,y),t,c,n=6)
 post(mp(-173,0,.088),mp(236,0,.088),.009,'42635a',n=6)
 for j in range(28):
  x=-168+14.6*j
  post(mp(x,0,.094),mp(x+7.7,0,.094),.004,'ffefcc',n=5)
 for x in plan['tracks']:
  for j in [-1,1]:
   post(mp(x+j*3,-5,.097),mp(x+j*3,5,.097),.003,'936743',n=5)
 # Raised callouts on short leaders leave the map legible at shoulder height.
 for label,x,z,a,b,c in [
  ('稲穂神社',-39,-206,-.356,.221,'93433a'),('青庭高校',56,-90,.299,.197,'305448'),
  ('青庭川',185,70,.495,-.247,'235d67'),('公園',91,117,.364,-.454,'34563e'),
  ('写真館',-10,47,-.282,-.371,'584733'),('青庭駅',-5,4,-.036,-.063,'b64532')]:
  X,Y,_=mp(x,z)
  post((X,Y,.097),(a,b,.101),.004,c,n=6)
  post((X,Y,.094),(X,Y,.106),.018,c,n=15)
  post((X,Y,.104),(X,Y,.109),.009,ivory,n=12)
  w=len(label)*.044+.039
  corner(a,b,.107,w,.069,.009,c,.011)
  inkOnPaper(label,a,b,.114,w-.033,.04,'fff8e3')
 inkOnPaper('北',-.647,.222,.102,.046,.047,'384e47')
 P.geo([(-.648,.187,.097),(-.622,.104,.097),(-.648,.123,.097),(-.674,.104,.097)],[(0,1,2),(2,3,0)],'335a55')
 box(-.543,-.505,.096,.286,.007,.004,staff)
 for k in range(3):box(-.686+.143*k,-.505,.097,.006,.021,.005,staff)
 inkOnPaper('100 m',-.541,-.467,.106,.163,.037,staff)
 for x in [-.779,.779]:
  for y in [-.594,.594]:post((x,y,.052),(x,y,.078),.013,'bea16f',n=8)

for name,message,w,c in [
 ('Approach','電車がまいります',1.683,'ffb654'),
 ('Stop','停 車 中',.901,'bcf1c1'),
 ('Leave','発車いたします',1.492,'ffbf69'),
 ('Rest','普通　青庭線',1.327,'e0ebbd')]:
 with model('railNote'+name):
  word(message,.178,0,.121,w,.169,coat(c,fluorescent))
with model('stationDisplay'):
 corner(0,0,0,2.274,.473,.19,'2c3b3c',.043)
 for s in [-1,1]:
  box(s*.889,.451,0,.041,.507,.043,'5e6861')
  box(s*.889,.691,0,.135,.041,.115,iron)
  box(0,0,s*.088,2.169,.373,.039,'132825')
  box(-.89*s,0,s*.108,.266,.29,.013,'1e695c')
  word('1',-.89*s,0,s*.121,.105,.195,coat('eceac6',fluorescent),0 if s>0 else pi)
  box(-.697*s,0,s*.11,.011,.243,.011,'b7bfa8')
  for y in [-.191,.191]:box(0,y,s*.079,2.206,.017,.067,'73807a')
  attach('railNoteApproach',0,0,0,0 if s>0 else pi)
# Use the town clock rather than engraving a permanent time on the facade.
for name,l,r,c in [('shortHand',.264,.016,iron),('longHand',.369,.012,iron),('sweepHand',.396,.006,'ae4f39')]:
 with model(name+'Station'):post((0,-.056,0),(0,l,0),r,c,n=7)
