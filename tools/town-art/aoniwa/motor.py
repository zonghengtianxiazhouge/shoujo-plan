"""Left-hand local traffic. Keep every model within the simulation's
3.52 x 1.70 m envelope including bumpers. The nose points along local +Z.
"""
paint(metal,'293337','27323b','45515b','a2a896','a0a7a4','9ba8a5')
paint(glazing,'385865','426471','466575','52778c','334f5f','416574')
read('pressing')
def carwheel(s,z,steel,r=.297):
 start=len(P.tags)
 y=r-.011
 # Revolved section with separate contact patch, flank, hub and rolled rim.
 def section(t):
  a=2*pi*t
  return [(s*w,y+rr*cos(a),z+rr*sin(a)) for w,rr in [(.548,r*.669),(.564,r*.935),(.583,r*.991),(.601,r),(.729,r),(.748,r*.986),(.767,r*.931),(.778,r*.786),(.778,r*.699)]]
 pressing(section,32,coat('23272c',fabric))
 def edge(t):
  a=2*pi*t
  return [(s*w,y+r*rr*cos(a),z+r*rr*sin(a)) for w,rr in [(.776,.713),(.785,.696),(.791,.654),(.772,.618),(.751,.61)]]
 pressing(edge,32,coat(steel,metal))
 post((s*.562,y,z),(s*.746,y,z),r*.621,'2b3237',n=28)
 post((s*.746,y,z),(s*.753,y,z),r*.398,'505960',n=24)
 post((s*.746,y,z),(s*.79,y,z),r*.246,coat(steel,metal),n=17)
 for j in range(8):
  a=j*pi/4
  for sign in [-1,1]:
   def spoke(t):
    u=t*.412+.222;phi=a+sign*(.146+.114*t)
    return [(s*(.791-.013*t-.019*abs(k)),y+r*(u*cos(phi)+.047*k*sin(phi)),z+r*(u*sin(phi)-.047*k*cos(phi))) for k in [-1,0,1]]
   pressing(spoke,2,coat(steel,metal))
 for j in range(4):
  a=j*pi/2
  post((s*.79,y+.043*cos(a),z+.043*sin(a)),(s*.801,y+.043*cos(a),z+.043*sin(a)),.011,'414b56',n=6)
 post((s*.791,y,z),(s*.806,y,z),.023,'475864',n=12)
 P.tags[start:]=[tyre+r]*(len(P.tags)-start)
def plate(s,v):
 y=.489;z=s*1.731
 box(0,y,z,.343,.174,.02,'edc763' if v!=4 else ivory)
 word(['27-85','41-09','10-07','63-16','52-35','18-31','27-02','26-75'][v],0,y,z+s*.014,.267,.06,'262e2f',0 if s>0 else pi)
 for x in [-.079,.079]:box(x,y+.058,z+s*.017,.049,.014,.009,'52625a')
colors=['e9e5d6','84b3ab','bd543f','345575','babfb6','ebc659','afdcdf','d5e2db']
paint(enamel,*colors)
for i,c in enumerate(colors):
 with model('car'+str(i)):
  truck=i in (4,6,7)
  tall=i in (0,1,3)
  r=.29 if truck else (.301 if tall else .281)
  if i==0:     # cream delivery wagon
   h=.963;F=.927;B=-1.527;H=1.773;f=1.401;b=-1.604
  elif i==1:   # round, mint commuter
   h=.9;F=.541;B=-1.306;H=1.487;f=1.112;b=-1.593
  elif i==3:   # dark tall family kei
   h=1.024;F=.689;B=-1.421;H=1.658;f=1.174;b=-1.601
  elif truck:
   h=1.016;F=1.338;B=.284;H=1.641;f=1.581;b=.222
  else:
   h=.88;F=.438;B=-.887;H=1.355;f=1.083;b=-1.364
  coachwork(c,h,f,b,F,B,H,r,i,truck)
  if truck:
   corner(0,.598,-.733,1.506,.151,1.942,'9eaba6')
   for s in [-1,1]:
    box(.727*s,.798,-.728,.064,.314,1.941,c)
    for k in range(5):box(.763*s,.823,-1.54+.399*k,.018,.22,.046,'9ca9a6')
    box(.762*s,.681,-.718,.028,.031,1.868,iron)
    box(s*.577,1.312,.218,.036,.827,.046,iron)
   box(0,.808,-1.661,1.507,.333,.069,c)
   for j in range(4):box(0,1.094+j*.18,.207,1.189,.035,.037,'56676c')
   if i==4:
    for j in range(5):
     x=(j%2-.5)*.664;z=-.214-.54*(j//2)
     box(x,.821,z,.617,.299,.476,'ad8752')
     for k in range(4):box(x,.755+k*.061,z-.24,.621,.035,.016,'e0b775')
     for s in [-1,1]:
      for t in range(3):ball(x-.196+.201*t,.979,z+s*.107,.093,.081,.088,'e2882a',8,5)
   elif i==7:
    for j in range(6):
     for k in range(7):
      box((k-3)*.169,.739+j*.122,-.723,.163,.116,1.736,coat('cd9257' if (j+k)%4==0 else 'd8aa71',timber))
    for z in [-1.336,-.167]:
     for s in [-1,1]:post((.674*s,.914,z),(.584*s,1.437,z),.015,'266256',n=6)
     post((-.588,1.436,z),(.588,1.436,z),.014,'226252',n=6)
    for s in [-1,1]:word('杉本製材',.795*s,.812,.91,.452,.102,'285752',s*pi/2)
   else:
    corner(0,1.376,-.789,1.474,1.394,1.852,'edeee6',.083)
    for s in [-1,1]:
     box(.74*s,1.407,-.796,.017,.416,1.846,teal)
     word('青庭便',.762*s,1.423,-.796,.889,.217,ivory,s*pi/2)
    box(0,1.348,-1.711,.042,1.251,.026,'6c8580')
    for x in [-.669,.669]:box(x,1.391,-1.724,.034,1.314,.022,'668784')
  else:
   if i==0:
    for s in [-1,1]:
     box(.783*s,.769,-.035,.013,.187,2.997,'4a847c')
     word('青庭牛乳', .794*s,.771,-.599,.686,.128,white,s*pi/2)
   if i in (0,3):
    for s in [-1,1]:
     for z in [-1.119,.433]:box(s*.477,H+.107,z,.056,.111,.176,iron)
     box(s*.477,H+.168,-.341,.071,.043,1.769,'829696')
  for s in [-1,1]:
   for j in [-1,1]:carwheel(s,1.112*j,'d6dacf' if i in [1,5,6] else '94a5b1',r)
   corner(0,.373,s*1.627,1.393,.198,.181,'293739' if i in (0,4,6) else coat(c,carPaint),.064)
   corner(0,.328,s*1.651,1.354,.059,.151,'34424a')
   plate(s,i)
   indicate=indicatorL if s>0 else indicatorR
   box(s*.521,.711,-1.664,.253,.178,.081,coat('953425',tailLamp))
   box(s*.523,.768,-1.707,.241,.049,.019,coat('e9ad51',indicate))
   box(s*.523,.688,-1.71,.123,.047,.017,coat('c85446',tailLamp))
   if i in (1,5):
    for z,R,col in [(1.672,.163,'31404a'),(1.697,.148,'9caaab'),(1.707,.123,'f7f2d8'),(1.717,.084,coat('fffcee',headLamp))]:
     post((.522*s,.726,z-.056),(.522*s,.726,z),R,col,n=21)
    box(.688*s,.699,1.681,.083,.053,.047,coat('ecb866',indicate))
   else:
    corner(.52*s,.728,1.657,.338,.187,.113,iron,.051)
    corner(.52*s,.735,1.696,.292,.145,.048,'f2eace')
    box(.61*s,.702,1.727,.076,.059,.012,coat('e0a34a',indicate))
    box(.473*s,.757,1.729,.147,.048,.021,coat('fffbe9',headLamp))
   if i in (0,3):
    box(s*.654,1.087,-1.639,.093,.462,.036,coat('a93831',tailLamp))
    box(s*.663,1.098,-1.666,.071,.102,.038,'f4dcc1')
  corner(0,.706,1.676,.696,.23,.054,seal,.051)
  for k in range(4):box(0,.628+k*.05,1.718,.592,.022,.018,'728083')
  post((0,.703,1.713),(0,.703,1.737),.051,'c9d3ca',n=12)
  box(0,.722,-1.692,.348,.028,.025,'9eaba6')
  corner(0,.297,1.701,.612,.117,.048,'27343a',.028)
  for s in [-1,1]:
   corner(.491*s,.36,1.716,.207,.079,.022,'34434b')
   post((.49*s,.361,1.722),(.49*s,.36,1.741),.033,'d3dccd',n=16)
   box(.487*s,.331,-1.733,.174,.042,.017,'a23329')
