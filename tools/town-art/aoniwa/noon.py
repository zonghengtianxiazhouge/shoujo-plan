"""The pupils carry their colour and face through the corridor to lunch.
The other residents' visible work clothes are made here, not a screen decal.
"""
def takeTray(q,skin,shirt):
 # Both hands hold the wood tray. Their cuffs, palms and the tray move as
 # one with the torso. Neither hand swings through the food while walking.
 with cutout(40):
  clothFold([(.151*q,1.338,0,.051,.043,1.53),(.192*q,1.294,.019,.07,.073,1.39),
    (.206*q,1.231,.037,.061,.065,1.268),(.221*q,1.138,.065,.059,.057,1.271),
    (.237*q,1.065,.078,.057,.061,1.171),(.247*q,1.031,.105,.056,.062,.831),
    (.251*q,1.019,.147,.056,.056,.201),(.256*q,1.021,.196,.054,.058,-.013),
    (.243*q,1.024,.276,.047,.049,-.043),(.235*q,1.03,.312,.046,.042,-.05)],shirt,13)
  post((.235*q,1.028,.311),(.224*q,1.032,.349),.038,white,.03,10)
  ball(.221*q,1.037,.368,.039,.021,.051,skin,10,7)
  for i in range(4):
   w=.338+.016*i
   post((.221*q,1.037,w),(.186*q,1.034,w+.032),.0095,skin,.0078,7)
  post((.232*q,1.044,.364),(.194*q,1.073,.377),.0122,skin,.008,7)

def deskBento(idx):
 # Shallow lacquer box, divider, rice, ume, omelette, beans, lid and tea.
 c=['743c33','34584e','99534c','466179'][idx%4]
 corner(-.03,.31,.507,.289,.036,.20,c,.03)
 corner(-.03,.333,.507,.278,.028,.189,'573937',.026)
 box(-.027,.353,.507,.005,.026,.182,'e1b97b')
 corner(-.099,.351,.508,.126,.029,.177,'f9f2dd',.021)
 ball(-.106,.366,.51,.021,.016,.019,'b34636',13,7)
 for k in range(18):
  ball(-.094+.048*sin(k*7),.365,.51+.074*cos(k*4),.006,.002,.003,'fff6df',6,4)
 for k in range(3):
  corner(-.004+.042*k,.362,.557,.037,.046,.079,'f0b44a',.007)
  box(-.004+.042*k,.386,.557,.007,.001,.063,'f8d577')
 for k in range(4):
  ball(-.011+.028*k,.362,.482,.021,.021,.025,'789450' if k%2 else '436d3f',9,6)
  ball(.007+.029*k,.352,.44,.021,.018,.023,'bb5b33' if k%2 else 'ac7947',9,6)
 corner(-.036,.299,.671,.296,.019,.098,c,.009)
 post((-.168,.31,.666),(.097,.31,.666),.002,'ecb684',n=7)
 cyl(.196,.293,.467,.032,.087,'659580',.041,14)
 cyl(.196,.378,.467,.037,.003,'8f7b46',n=14)

def noonPeople(variants):
 for idx,look in enumerate(variants):
  variant,skin,hair,iris,shirt,trousers,trim=look
  with model('packed'+str(idx)):
   with cutout(40):
    deskBento(idx)
    schoolSlacks(idx,trousers,False)
    cardigan(idx,shirt,skin,trim)
   start=len(P.v)
   for q in [-1,1]:elbowPose(idx,q,skin,shirt,True)
   for j in range(start,len(P.v)):
    u,v,h=P.v[j];P.v[j]=(u,v,h+.034*max(0,min(1,(h-.528)/-.151)))
   studentFace(idx,variant,skin,hair,iris)
  for prefix in ['hall','tray']:
   with model(prefix+str(idx)):
    style=('brass' if idx in (3,7) else 'books') if idx%2 else 'office'
    onFoot(style,*look,schoolDay=True,carrying=prefix=='tray')
    if prefix=='tray':
     with cutout(40):
      start=len(P.v)
      schoolMeal(idx)
      for j in range(start,len(P.v)):
       u,v,h=P.v[j];P.v[j]=(u*.934,v-.154,h+.788)
 # Steel blue cap, apron seams, ticket stubs and a small embroidered pocket.
 with model('lunchClerk'):
  onFoot('crew',1,'e7ba9d','3e3233','47302d','edede3','4f5a61','6c958b')
  with cutout(41):
   taper([(1.584,.139,.163,0),(1.588,.153,.168,0),(1.645,.164,.16,-.014),
    (1.684,.128,.137,-.004),(1.702,.021,.043,0)],'e9e9df',25)
   taper([(1.567,.144,.162,.006),(1.594,.148,.175,.006)],'8faca5',27)
   ball(0,1.58,.119,.14,.016,.106,'cee4d7',20,5)
  with cutout(40):
   for q in (-1,1):
    post((q*.086,1.345,.053),(q*.105,1.189,.129),.016,'527a72',n=7)
   corner(0,1.101,.132,.277,.336,.023,'587e75',.016)
   taper([(.675,.221,.176,0),(.743,.22,.179,0),(.859,.219,.163,-.009),
      (.911,.217,.165,0),(1.031,.19,.15,0)],'587e75',25)
   box(.045,1.19,.145,.083,.031,.005,'f3eee3')
   for j in range(4):box(.021+.012*j,1.19,.149,.008,.014,.002,'415950')
   box(0,.867,.162,.219,.132,.017,'54746e')
   box(0,.925,.174,.214,.009,.005,'b1c5b3')
