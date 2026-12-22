"""The same people seen behind the till from either side of the glass.
Positions exported here are work stations, not extra appointments. Open
hours and school duty come from ordinary.shifts in the game.
"""
def namecard(x,y,z,accent):
 corner(x,y,z,.081,.044,.006,'f4efde',.004)
 box(x-.027,y,z+.004,.014,.029,.003,accent)
 for j in range(4):box(x-.011+j*.011,y+.003,z+.004,.007,.012+.003*(j%2),.003,'524544')
 box(x+.004,y-.01,z+.004,.042,.002,.002,'746057')

def apron(c,hem,whiteShirt):
 with cutout(40):
  for q in (-1,1):
   a=[(.092*q,1.266,.127),(.106*q,1.335,.088),(.114*q,1.353,.012),(.114*q,1.319,-.089),(.13*q,1.027,-.084)]
   for u,v in zip(a,a[1:]):post(u,v,.015,c,n=7)
  corner(0,1.11,.131,.261,.344,.021,c,.013)
  taper([(.656,.217,.154,0),(.671,.216,.158,0),(.809,.205,.154,0),(.86,.204,.154,0),
   (.941,.179,.152,-.003),(.987,.186,.15,0)],c,22)
  taper([(.665,.221,.16,0),(.678,.22,.161,0)],hem,22)
  for q in (-1,1):
   post((q*.119,1.275,.145),(q*.119,.97,.144),.0019,hem,n=5)
   box(q*.061,1.315,.094,.096,.066,.029,whiteShirt,roll=q*.15)
  box(0,1.27,.142,.234,.008,.008,hem)
  box(0,.852,.151,.19,.141,.013,c)
  box(0,.916,.158,.187,.007,.007,hem)
  box(-.013,.851,.161,.003,.124,.004,hem)
  namecard(.053,1.18,.148,hem)
  for j in range(2):
   post((-.069+j*.017,.919,.159),(-.073+j*.024,.963,.155),.006,['336b6a','e4c180'][j],n=8)

def specs(col):
 with cutout(41):
  for q in (-1,1):
   pts=[]
   for i in range(21):
    a=2*pi*i/20
    pts.append((q*(.038+.032*cos(a)),1.487+.0227*sin(a),.113-.012*cos(a)))
   for u,v in zip(pts,pts[1:]):post(u,v,.00256,col,n=5)
   post(pts[0],(q*.094,1.489,.009),.00267,col,n=5)
  post((-.009,1.494,.124),(.009,1.494,.124),.00293,col,n=6)

def crew():
 # Shop, weekday classroom, and library duty. Subtle shifts in age, cut,
 # hair and the palette of each establishment; no labels over their heads.
 for tag,style,hairdo,skin,hair,eyes,shirt,pants,trim,bib in [
  ('cafe','crew',4,'f0b799','483136','835045','f3ecd9','5e4942','ce9b50','724434'),
  ('book','crew',6,'e5af97','686051','774233','73868d','3f4256','e3d6b3','344750'),
  ('market','crew',1,'f1b094','453639','83513e','fff1d3','444354','e5b86a','3f775d'),
  ('mart','parcel',2,'e5ac96','302e38','4e3a34','316674','353e55','efd7be',None),
  ('hall','office',1,'efb39c','453539','753e34','622f43','373547','c9954d',None),
  ('teacher','office',0,'eab898','392f33','47332d','596276','384455','7b3947',None),
  ('baker','crew',1,'dfaa83','594136','704938','fff4dc','415350','e9bd72','326361'),
  ('library','crew',3,'efb49e','332a37','844535','bf8676','42384e','b25a3f',None)
 ]:
  with model('duty_'+tag):
   onFoot(style,hairdo,skin,hair,eyes,shirt,pants,trim,onShift=True)
   if bib:apron(bib,trim,shirt)
   else:
    with cutout(40):
     if tag=='library':
      for q in (-1,1):
       post((q*.067,1.353,.074),(0,1.118,.137),.0057,'47506c',n=7)
      namecard(0,1.102,.144,trim)
     elif tag!='mart':namecard(.069,1.214,.122,trim)
   if tag in ('teacher','book','library'):specs('3b3030' if tag!='library' else '8f4e43')
   if tag=='cafe':
    with cutout(41):
     ball(-.019,1.513,-.112,.062,.068,.072,hair,15,9)
     post((.088,1.535,.084),(.109,1.493,.044),.005,'c19351',n=7)
     for q in (-1,1):ball(.104*q,1.426,.018,.009,.011,.009,'f5deb8',10,6)
   if tag=='baker':
    with cutout(41):
     cyl(0,1.562,.003,.129,.071,'efddba',.142,24)
     ball(0,1.633,-.012,.156,.077,.153,'fff7e6',23,10)
     cyl(0,1.567,.002,.133,.012,'c79544',.136,24)
     box(-.046,1.591,.131,.026,.023,.01,'47756a')
   if tag=='teacher':
    with cutout(49):
     corner(-.27,.729,.035,.052,.323,.243,'473a37',.012)
     box(-.296,.729,.035,.011,.296,.217,'d6cbb0')
     box(-.274,.887,.035,.051,.011,.211,'3c5a76')
     box(-.278,.694,.144,.027,.183,.009,'b46342')
   if tag=='hall':
    with cutout(40):
     for q in (-1,1):corner(.033*q,1.317,.123,.064,.043,.032,'db9d54',.012)
     ball(0,1.319,.13,.014,.016,.015,'ba7734',10,7)

crew()
plan['work']=[
 ['baker','bakery','duty_baker',bx-2.404,.118,bz+.62,pi,1.014],
 ['teacher','classroom','duty_teacher',49.641,3.635,-94.6,-pi/2,1.063],
 ['teacher','library','duty_teacher',26.1,3.635,-91.86,2.919,1.063],
 ['librarian','library','duty_library',31.196,3.635,-87.813,pi,.973],
 ['barista','cafe','duty_cafe',-24.361,.116,52.162,pi,.991],
 ['market-clerk','supermarket','duty_market',-82.956,.103,19.651,0,1.007],
 ['convenience-clerk','convenience','duty_mart',-54.79,.103,19.32,0,1.034],
 ['bookseller','bookstore','duty_book',-53.28,.116,52.174,pi,1.02],
 ['usher','cinema','duty_hall',86.869,.103,155.442,pi,1.04],
 ['canteen-clerk','canteen','lunchClerk',27.93,.035,-96.796,0,.977],
]
