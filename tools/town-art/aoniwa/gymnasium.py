"""Gymnasium behind the main building, 46.50 x 31.75 m.
The court is 28 x 15 m. Hoops 3.05 m above the sprung floor."""
paint(timber,'c38751','d6a674','ce9a60','d4a46f','d4a16c','ce975e','cb9769','c68e5b')
paint(grainY,'bc8354','b2774f','b37447','c58757')
paint(metal,'477477','6e9189','537976','56756f')
def arcLine(x,y,z,r,start,end,width,c,n=54):
 vs=[]
 for j in range(n+1):
  a=start+(end-start)*j/n
  for R in [r-width/2,r+width/2]:vs.append((x+R*cos(a),y,z+R*sin(a)))
 P.geo(vs,[(j*2,j*2+1,j*2+3,j*2+2) for j in range(n)],c,1)
with model('hoop'):
 # Home orientation: facing x+, the bracket and supports rise to the ceiling.
 box(0,3.527,0,.071,1.054,1.81,'f9f5e4')
 for s in [-1,1]:
  box(.047,3.325,.291*s,.012,.428,.049,'9a4533')
  box(.047,3.325+.197*s,0,.012,.042,.631,'9a4533')
  box(-.061,3.498,s*.756,.106,1.092,.071,'608785')
  post((-.13,3.634,s*.673),(-.13,9.736,s*.673),.051,'729490')
  post((-.134,4.021,s*.671),(-1.975,6.414,s*.943),.048,'739693')
  post((-1.974,6.414,s*.943),(-1.92,9.728,s*.941),.049,'698886')
 for y in [3.079,3.954,6.379,8.512]:box(-.111,y,0,.083,.077,1.631,'729490')
 box(-.003,2.992,0,.162,.095,1.859,'426664')
 box(.121,3.046,0,.235,.049,.148,red)
 def ring(k,j):
  a=2*pi*k/16+j*.187;r=.229-.027*j
  return (.383+r*cos(a),3.05-.14*j,r*sin(a))
 for k in range(16):
  post(ring(k,0),ring(k+1,0),.012,'bd4027')
  for j in range(3):
   for n in [k-1,k]:post(ring(k,j),ring(n,j+1),.004,white,n=4)
with model('scoreboard'):
 corner(0,0,0,5.751,2.253,.222,'27424b',.032)
 frame(0,0,.109,5.623,2.161,.036,.061,'8b968a')
 for j,q in enumerate(['青 庭','TIME','来 校']):
  x=(j-1)*1.682
  word(q,x,.682,.147,1.096,.324)
  box(x,-.146,.114,1.522,.842,.042,'152530')
  word('  0 ' if j!=1 else '10:00',x,-.147,.148,1.176 if j==1 else .297,.458,'fed376')
  for k in range(4):post((x-.27+k*.18,-.817,.112),(x-.27+k*.18,-.817,.161),.034,'a98959')
with model('gymTruss'):
 # Shallow pitched steel truss with alternating diagonals and slatted infill.
 for s in [-1,1]:
  box(0,4.686,15.474*s,.31,9.372,.287,'94a69c')
  box(0,.736,15.422*s,.511,1.461,.378,'48736e')
  post((0,8.371,15.47*s),(0,9.417,13.04*s),.094,staff)
  for h,r in [(9.232,.081),(10.174,.107)]:
   post((0,h,0),(0,h-1.136,15.663*s),r,'537976')
  for j in range(10):
   z=j*1.566;H=9.232-.07254*z
   post((0,H,z*s),(0,H+.945,z*s),.036,'537976')
   post((0,H+.91*(j%2),z*s),(0,H-.11+.91*(1-j%2),(z+1.566)*s),.049,'537976')
with model('sportsLight'):
 cyl(0,-.079,0,.083,.713,'90a79b')
 cyl(0,-.211,0,.326,.223,'71908b',.118,19)
 cyl(0,-.237,0,.299,.028,'ffffee',n=21)
 glow(0,-.436,0,13.511,1.043,1)
with model('gymHall'):
 # Parquet laid in strips. Fine lengthwise joints use the true colour of the board.
 tones=['d6a674','ce9a60','d4a46f','d4a16c','ce975e','cb9769','c68e5b']
 box(0,-.031,0,46.5,.112,31.75,wood)
 for j in range(147):
  z=-15.403+j*.211
  x=-22.983
  while x<22.98:
   end=min(22.985,x+U(2.738,4.878))
   flat((x+end)*.5,.028,z,end-x-.006,.207,pick(tones))
   x=end
 pad(0,0,46.5,31.75,.037)
 for s in [-1,1]:
  flat(14*s,.037,0,.052,15.056,white)
  flat(0,.037,7.5*s,28,.052,white)
  flat(8.21*s,.037,0,.054,4.921,white)
  arcLine(s*8.21,.037,0,1.799,0,2*pi,.051,white)
  arcLine(s*12.43,.037,0,1.239,pi*.5*s,pi*1.5*s,.052,white)
  a=math.asin(6.6/6.75)
  arcLine(12.425*s,.037,0,6.75,pi-a if s==1 else -a,pi+a if s==1 else a,.055,white)
  for t in [-1,1]:
   flat(11.113*s,.037,2.441*t,5.798,.054,white)
   flat(12.527*s,.038,6.597*t,2.967,.056,white)
   for j in range(5):flat((9.414+j*.559)*s,.039,2.545*t,.05,.18,white)
  attach('hoop',12.799*s,.031,0,pi if s>0 else 0)
  for z in [3.804,4.491]:flat(0,.035,z*s,18,.043,'50776b')
  for x in [3.01,8.99]:flat(x*s,.035,0,.043,8.992,'50776b')
 arcLine(0,.037,0,1.8,0,2*pi,.051,white)
 flat(0,.039,0,.055,15,white)
 for j in range(11):
  x=-22.87+4.574*j
  attach('gymTruss',x,0,0)
  if j in [1,3,5,7,9]:
   for z in [-10.173,-4.37,4.37,10.173]:attach('sportsLight',x,8.878-.07254*abs(z),z)
 for s in [-1,1]:
  box(0,9.669,s*7.976,47.88,.164,16.069,'537976',tilt=s*.0724)
  for j in range(49):box(-23.564+j*.982,9.804,s*7.973,.064,.119,16.09,'79968e',tilt=s*.0724)
  box(0,9.077,s*15.973,47.971,.48,.189,'3b6465')
  for k in range(9):box(0,10.061-.134*k,s*(.97+1.835*k),46.357,.114,.138,'6b8381')
  box(0,7.737,s*15.746,46.504,2.626,.253,'deded3')
  box(0,3.841,s*15.734,46.521,.328,.441,'a6afa7')
  box(0,6.471,s*15.736,46.52,.164,.446,'98ada8')
  box(0,8.711,s*15.762,46.62,.153,.561,staff)
  box(0,6.19,s*15.307,46.32,.097,.815,'a9b6aa')
  for k in range(3):box(0,6.289+.392*k,s*14.975,46.181,.048,.046,staff)
  for j in range(11):box(-22.87+4.574*j,6.633,s*14.973,.049,.939,.05,staff)
  for j in range(10):
   x=-20.583+4.574*j
   panes(x,5.18,s*15.713,4.578,2.479,'688985')
   glow(x,5.232,s*15.324,8.079,.681,1)
   # High hanging curtains, gathered by the columns.
   for side in [-1,1]:
    for k in range(5):box(x+side*(2.08-k*.068),5.14,s*(15.293+.036*(k%2)),.081,2.494,.093,coat('547567' if k%2 else '678875',fabric))
   if s==1 and j==6:continue
   box(x,1.862,s*15.711,4.574,3.724,.297,'d8d8cb')
   box(x,1.136,s*15.539,4.542,2.268,.068,'b37447')
   for k in range(24):
    box(x-2.185+k*.19,1.171,s*15.508,.181,2.182,.049,coat(pick(['bc8354','b2774f','b37447','c58757']),grainY))
   for h in [.123,2.278]:box(x,h,s*15.471,4.574,.094,.089,wood)
   solid(x,s*15.645,4.574,.431,0,9.038)
  for k in range(9):
   x=-23.09+5.131*k
   if s>0 and abs(x-6.86)<4.921:continue
   box(x,1.872,s*15.924,.303,3.744,.421,'a09883')
   for j in range(17):
    box(x+2.57, .137+j*.211,s*15.876,4.854,.033,.041,'b9b7a7')
  for h in [.138,3.483,3.737]:
   for u,w in [(-9,27.961),(16.063,13.956)]:
    box(u,h,s*15.929,w,.092,.167,'64857f')
  box(23.09*s,4.51,0,.289,9.045,31.744,'d1cfbe',True)
  box(23.09*s,1.435,0,.352,2.907,31.61,'b37447')
  P.geo([(23.09*s,8.996,-15.866),(23.09*s,10.299,0),(23.09*s,8.996,15.866)],[(0,1,2)],'c1c4b7')
  for k in range(18):
   box(22.836*s,4.611,-14.329+k*1.686,.184,8.98,.101,'9eaea6')
 # School entrance axis: x=84.111, opening in sixth bay.
 x=6.861
 box(x,3.126,15.711,4.574,1.412,.298,'dcdcca')
 for s in [-1,1]:
  box(x+1.723*s,1.24,15.712,1.134,2.476,.297,'477477',True)
  box(x+1.735*s,1.482,15.555,.87,1.227,.038,'537976')
  box(x+1.147*s,1.212,15.695,.093,2.436,.447,staff)
  door('classSlider',x+s*.544,.028,15.715,1.073,0 if s>0 else pi)
  door(pane(.984,1.097),x+s*.544,1.702,15.719,1.073,0 if s>0 else pi)
 box(x,2.302,15.697,2.276,.249,.316,staff)
 board('体 育 館',x,2.818,15.93,2.788,.648,staff)
 box(x,2.79,15.471,1.013,.392,.05,'458871')
 word('出口',x,2.792,15.417,.719,.241,white,pi)
 # Timber stage and concert curtains at the east end.
 box(20.479,.487,0,4.906,.951,19.764,'835535',True)
 box(20.417,1.004,0,4.976,.088,19.861,cedar)
 for j in range(10):box(17.993,.494,-8.611+j*1.914,.055,.711,1.891,'563d2e')
 for s in [-1,1]:
  for j in range(4):
   box(18.994,.119*(j+1),s*(11.041-.294*j),1.747,.232*(j+1),.3,wood,True)
  for j in range(12):
   box(18.263+.103*sin(1.71*j),4.414,s*(7.671+.191*j),.363,6.963,.204,coat('843b37' if j%2 else 'a84745',fabric))
  box(19.121,4.706,s*10.121,2.687,7.21,.306,walnut,True)
 for j in range(26):
  z=(j-12.5)*.762
  box(18.205,7.491,z,.309,1.21,.774,coat('8d4140',fabric))
  ball(18.045,6.995,z,.113,.241,.401,coat('9f4c42',fabric))
  box(17.951,6.988,z,.029,.044,.755,gold)
 for j in range(83):box(22.473,4.422,(j-41)*.231,.106,7.942,.19,'986047')
 box(21.823,5.641,0,.071,1.854,2.81,ivory)
 post((21.783,5.637,0),(21.734,5.637,0),.515,'ba3934',n=42)
 corner(19.218,1.622,0,.651,1.136,1.564,walnut,.042)
 corner(19.106,2.211,0,.785,.131,1.661,cedar,.032)
 post((19.004,2.289,-.559),(19.078,2.511,-.451),.016,iron)
 # Scoring, seating, equipment, shoes and after-school bags.
 attach('scoreboard',-22.504,5.598,0,pi/2)
 attach('roundClock',-22.581,3.933,3.791,pi/2)
 for j in range(6):
  for t in range(4):
   X=-20.257+j*6.964
   box(X,.169+.306*t,-12.062-.793*t,6.927,.326+.612*t,.807,wood)
   box(X,.348+.607*t,-12.063-.79*t,6.934,.084,.851,cedar)
  solid(X,-13.254,6.914,3.351,0,2.344)
 for k in range(4):
  x=-17.72+k*4.263
  attach('bench',x,.053,13.931,pi)
  attach('satchel',x+.815,.054,13.864,-.139)
  attach('bottle',x-.432,.501,13.926)
  if k%2:attach('backpack',x+.14,.495,13.94)
 for j in range(9):
  x=12.712+.455*(j%3);z=13.564+.37*(j//3)
  ball(x,.234,z,.127,.127,.127,'bd6434',17,11)
  for a in [.022,pi/2]:
   for i in range(18):
    def hoopLine(i):
     t=i*pi/9;return (x+.129*cos(t)*cos(a),.234+.129*sin(t),z+.129*cos(t)*sin(a))
    post(hoopLine(i),hoopLine(i+1),.003,walnut,n=4)
 for s in [-1,1]:
  box(13.171,.425,13.946+s*.605,1.531,.043,.051,staff)
  for t in range(7):box(12.416+t*.253,.245,13.943+s*.604,.024,.473,.027,iron)
  for t in range(6):box(13.171+s*.767,.24,13.378+.229*t,.029,.482,.026,iron)
 box(13.171,.079,13.941,1.578,.075,1.237,'7d9691',True)
 solid(13.171,13.946,1.573,1.261,0,.487)
place('gymHall',77.25,0,-141.5)
