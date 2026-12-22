# Shared joinery; individual spaces have their own plan and displays.
def shelf(x,z,w,h=1.88,c=wood,stock='books'):
 box(x,h/2,z-.142,w,h,.048,c,True)
 for s in [-1,1]:box(x+s*(w-.045)*.5,h/2,z,.045,h,.394,c)
 solid(x,z,w,.404,0,h)
 for j in range(6):
  Y=.05+(h-.082)*j/5
  box(x,Y,z,w,.039,.41,c)
  if j==5:continue
  n=round((w-.121)/(.075 if stock=='books' else .155))
  for k in range(n):
   X=x+(k-(n-1)/2)*(w-.114)/n;W=(w-.133)/n
   t=U(.174,.284);col=pick([jade,white,red,gold,sea,'c9b481','829284','e7a788','49778d',ivory,'4b5178'])
   if stock=='bottle':
    cyl(X,Y+.019,z+.102,.052,t,col,n=7);cyl(X,Y+t+.019,z+.102,.03,.035,white,n=7)
    cyl(X,Y+.066,z+.102,.053,.074,ivory,n=7)
   else:
    box(X,Y+.02+t/2,z+.056,W*.926,t,.227,col)
    box(X,Y+.012+t*.68,z+.173,W*.714,.045,.006,ivory)
    box(X,Y+.063,z+.173,W*.936,.013,.005,walnut)
def table(x,z,w,d,h=.724):
 box(x,h-.034,z,w,.068,d,oak)
 for s in [-1,1]:
  for q in [-1,1]:box(x+s*(w/2-.077),h*.476,z+q*(d/2-.078),.064,h*.948,.064,walnut)
 solid(x,z,w,d,0,h)
def chair(x,z,c=jade,s=1):
 box(x,.418,z,.447,.078,.446,c);box(x,.721,z+.197*s,.442,.268,.058,c)
 for a in [-1,1]:
  for b in [-1,1]:
   h=.8 if s==b else .411
   box(x+a*.175,h*.5,z+b*.178,.036,h,.036,walnut)
 solid(x,z,.493,.482,0,.847)
def cup(x,y,z):attach('coffeeService',x,y,z)
def awning(x,y,z,w,c):
 n=round(w/.246)
 for j in range(n):
  a=x-w/2+(j+.5)*w/n;col=c if j%4<2 else ivory
  box(a,y,z+.554,w/n+.002,.05,1.288,col,tilt=.285)
  box(a,y-.262,z+1.16,w/n,.163,.046,col)
  post((a,y-.328,z+1.14),(a,y-.328,z+1.185),w/n*.496,col,n=10)
def panes(x,y,z,w,h,c=walnut,frost=False):
 if frost:box(x,y,z,w,h,.036,glass)
 else:attach(pane(w-.08,h-.08),x,y,z)
 frame(x,y,z,w,h,.067,.133,c)
 for k in range(1,math.ceil(w/1.12)):box(x-w*.5+w*k/math.ceil(w/1.12),y,z,.035,h,.07,c)
 box(x,y+h*.291,z,w,.041,.084,c)
 box(x,y-h*.511,z,w+.15,.098,.252,c)
def shell(w,d,paint,clad,tone,style):
 # 3.45 m shop ceiling (raised back of house at cinema). No solid board
 # behind shop windows: from the pavement you see the room, and vice versa.
 H=3.451;V=6.461 if style=='cinema' else H
 pad(0,-d/2,w,d,.114)
 pad(0,.356,2.29,.83,.081)
 box(0,.038,-d/2,w,.139,d,walnut)
 if style in ('supermarket','convenience','flower','cinema'):
  box(0,.103,-d/2,w-.138,.021,d-.014,coat('815855' if style=='cinema' else 'eae6d6',fabric if style=='cinema' else paver))
  if style!='cinema':
   for j in range(round(w/.579)):box(-w/2+j*.578,.114,-d/2,.008,.001,d,'bcb6ab')
   for j in range(round(d/.579)):box(0,.114,-j*.578,w,.001,.008,'bcb6ab')
 else:
  for i in range(round(d/.174)):
   f=d/round(d/.174)
   box(0,.104,-(i+.5)*f,w-.137,.021,f-.003,coat(pick(['a46e4e','976544','b47f58','ac7752']),timber))
 box(0,V,-d/2,w+.31,.198,d+.28,'503c3d' if style=='cinema' else 'ede6d7')
 box(0,V*.5,-d,w,V,.168,paint,True)
 for s in [-1,1]:
  if s>0 and style=='convenience':
   # Opening over the eat-in bar toward the level crossing.
   X=w/2-.079;Z=-6.39
   for t,end in [(-1,-d),(1,0)]:
    start=Z+t*1.589
    box(X,V*.5,(start+end)*.5,.158,V,abs(end-start),paint)
   box(X,.483,Z,.158,.966,3.178,paint)
   box(X,(2.196+V)*.5,Z,.158,V-2.196,3.178,paint)
   solid(X,-d/2,.158,d,0,V)
   with model('lunchWindow'):panes(0,0,0,3.301,1.324,'4a6669')
   attach('lunchWindow',X,1.581,Z,pi/2)
   glow(X-.107,1.559,Z,2.763,.434,2)
  else:box(s*(w/2-.079),V*.5,-d/2,.158,V,d,paint,True)
  for y in [.183,.264,H-.213]:box(s*(w/2-.166),y,-d/2,.099,.108,d,clad)
  B=w*.5-1.04;X=s*(1.04+B*.5)
  box(X,.269,0,B,.538,.23,clad)
  box(X,H-.356,0,B,.742,.215,paint)
  solid(X,0,B,.219,0,H)
  panes(X,1.638,0,B-.137,2.191,tone)
  glow(X,1.873,-.337,4.019,.461,1)
  box(s*1.012,H/2,.082,.155,H,.284,tone,True)
  box(s*(w*.5-.093),H*.5,.061,.222,H,.306,tone)
  box(s*(w*.5-.293),H*.5,.126,.074,H,.081,'748185')
  for j in range(5):box(X,.131+.066*j,.121,B,.019,.034,tone)
  box(X,.489,.126,B+.054,.064,.379,wood)
  box(X,.436,-.137,B-.083,.117,.241,clad)
  for i in range(round(d/2)):
   box(s*(w/2-.195),1.74,-.498-i*1.966,.097,H-.17,.166,tone)
 box(0,H-.389,0,2.11,.762,.227,clad)
 box(0,2.318,0,2.081,.14,.215,tone)
 panes(0,2.569,.01,1.899,.382,tone)
 corner(0,.04,.306,2.279,.087,1.087,'aba595')
 for j in range(7):box(0,.087,.159+j*.069,1.713,.012,.052,tile)
 for s in [-1,1]:
  a=0 if s>0 else pi
  door('shopSlider',s*.468,.114,.088,.901,a)
  door(pane(.886,1.594),s*.468,1.446,.086,.901,a)
 if style!='cinema':
  for j in range(4):
   z=-.739-(d-1.507)*j/3
   box(0,3.28,z,w-.18,.123,.176,tone)
  for j in range(2):
   for s in [-1,1]:
    x=w*.318*s
    if style in ('cafe','bookstore','studio','tea','flower'):light(x,3.343,-1.161-j*(d-2.343))
 # Continue the facade around each side and the service alley. Separate
 # commercial louvres and timber weatherboards; continuous rainwater pipes.
 commercial=style in ('supermarket','convenience','cinema')
 for s in [-1,1]:
  x=s*(w/2+.018)
  for h in [.197,.842,3.246]:
   box(x,h,-d*.5,.058,.099,d,'8a9189' if commercial else tone)
  for j in range(9):
   box(x,.149+.081*j,-d*.501,.047,.066,d-.046,'959791' if commercial else '926249')
  for t in [-.868,-d+.204]:
   post((x,.091,t),(x,V-.063,t),.074,'838b81')
  for k in range(3):
   z=-d*(k+.483)/3
   windowSide(x,1.947,z,1.389,1.206,tone)
   if (k+s)%2==0:
    for j in range(8):box(x+s*.061,1.913,z+(j-3.5)*.173,.088,1.341,.041,'78867a')
   box(x,2.651,z,.439,.068,1.739,tone)
   if k==0:attach('gardenLight',x,2.018,z+.825,s*pi/2)
  attach('airCabinet',x+s*.124,.412,-d*.666,s*pi/2)
  box(s*w*.287,1.899,-d-.079,w*.217,1.169,.05,glass)
  for k in range(5):box(s*w*.287+w*.043*(k-2),1.902,-d-.163,.038,1.216,.053,tone)
  for h in [1.292,2.515]:box(s*w*.287,h,-d-.173,w*.232,.09,.241,tone)
  attach('wallAc',s*w*.291,.007,-d-.387,pi)
 box(0,1.077,-d-.108,1.086,2.139,.139,'8e8370')
 for i in range(6):box(0,1.331+i*.12,-d-.184,.849,.062,.039,iron)
 box(.358,.905,-d-.226,.058,.173,.061,brass)
 box(0,2.281,-d-.403,1.648,.088,.813,'6b7674',tilt=-.135)
 if commercial:return
 # Upper dwelling. Deep sills catch shadows; every roof is a built volume.
 X=3.483
 box(0,X+1.397,-d*.5,w-.066,2.817,d-.051,paint)
 for s in [-1,1]:
  x=s*w*.234
  panes(x,X+1.53,.071,w*.325,1.687,tone,True)
  for j in range(7):box(x,X+2.247-j*.062,.11,w*.324,.026,.018,'889da2')
  box(x,X+2.454,.192,w*.382,.078,.601,tone,tilt=.067)
  box(s*w*.245,X+1.571,-d-.024,w*.278,1.368,.117,glass)
  for j in [-1,0,1]:box(s*w*.245+j*w*.137,X+1.569,-d-.099,.067,1.469,.063,tone)
  for h in [.846,2.309]:box(s*w*.245,X+h,-d-.128,w*.318,.11,.248,tone)
  for k in range(3):windowSide(s*w/2,X+1.379,-d*(k+.5)/3,1.563,1.368,tone)
  post((s*(w*.5-.151),.071,.226),(s*(w*.5-.149),6.373,.222),.057,'728080')
  box(s*(w*.5-.097),4.727,.046,.124,3.094,.167,tone)
  attach('wallAc',s*(w*.5+.211),.004,-d+.799,s*pi*.5)
 if style=='cafe' or style=='bookstore':
  veranda(0,3.861,0,w-.481,tone,style=='cafe' and 5 or 4)
 else:
  for s in [-1,1]:
   x=s*w*.234
   box(x,4.136,.313,w*.353,.12,.731,'d1c5a8')
   rail(x,4.187,.648,w*.353,.621,tone)
   attach('terraceHerbs',x,4.207,.396)
 box(0,6.339,-d/2,w+.489,.169,d+.317,tone)
 if style in ('tea','bookstore','flower'):gable(w,d,6.421,'455666' if style!='flower' else '8d5648')
 else:
  box(0,6.491,-d/2,w+.394,.138,d+.446,ivory)
  for s in [-1,1]:box(0,6.773,-d*.5+s*(d*.5-.169),w+.104,.39,.141,tone)
  box(w*.291,6.964,-d*.716,1.341,.844,1.173,'c0c6c1')
  attach('tvMast',-1.59,6.557,-3.7)
def gable(w,d,h,c):
 # Tiles run down both roof pitches; the ends close the real roof volume.
 span=w/2+.441
 pitch=min(.366,1.53/span);rise=span*math.tan(pitch)
 for j in [-1,1]:
  box(j*span*.5,h+.5*rise,-d*.5,span/cos(pitch)+.069,.127,d+1.023,coat(c,slate),roll=-j*pitch)
  for i in range(round((d+.94)/.27)):
   box(j*span*.5,h+.081+.5*rise,.47-(i+.5)*(d+.94)/round((d+.94)/.27),span/cos(pitch)+.053,.051,.061,coat(c,slate),roll=-j*pitch)
  for s in [-1,1]:
   box(j*span*.5,h-.046+.5*rise,-d*.5+s*(d*.5+.489),span/cos(pitch)+.074,.176,.075,'465462',roll=-j*pitch)
  box(j*span,h-.095,-d*.5,.136,.148,d+.982,'4c595c')
  z=.077 if j==1 else -d-.077
  P.geo([(-w*.5,h-.02,z),(w*.5,h-.02,z),(0,h+rise,z)],[(0,1,2)],'c4b293')
  box(0,h+rise*.424,z,.113,rise*.9,.078,walnut)
  box(0,h+rise*.289,z,w*.63,.063,.09,wood)
 box(0,h+rise+.074,-d*.5,.236,.193,d+1.172,c)
def picture(x,y,z,w,h,seed):
 # Inlaid reliefs rather than reproductions of paintings.
 frame(x,y,z,w,h,.039,.076,wood)
 box(x,y,z,w-.04,h-.04,.021,pick(['efd8a2','85b6b7','e69a71','416f86']))
 post((x+.19*w,y+.187*h,z+.014),(x+.19*w,y+.187*h,z+.023),w*.156,ivory,n=20)
 for j in range(4):
  x0=x-.45*w+j*w*.181
  P.geo([(x0,y-h*.373,z+.024+j*.006),(x0+w*.346,y-h*.373,z+.024+j*.006),(x0+w*.197,y+h*(.123+.173*sin(j+seed)),z+.024+j*.006)],[(0,1,2)],pick([jade,sea,'618578',walnut]))
def desk(x,z):
 table(x,z,1.667,.724)
 box(x,.747,z,.578,.042,.294,'e8dbbd')
 for s in [-1,1]:
  box(x+.137*s,.775,z,.253,.016,.273,white)
  for j in range(8):box(x+.137*s,.785,z-.096+j*.025,.18,.003,.003,'8d7874')
 cyl(x-.569,.725,z,.115,.04,jade)
 post((x-.569,.74,z),(x-.681,1.228,z),.017,jade)
 post((x-.681,1.228,z),(x-.393,1.33,z),.018,jade)
 cyl(x-.393,1.184,z,.146,.156,jade,.059)
 for j in range(5):box(x+.572,.749+.046*j,z,.31,.043,.252,pick([red,ivory,jade,gold]),a=U(-.16,.16))
 chair(x,z+.641)
def bedding(x,z,c):
 box(x,.237,z,1.284,.338,2.178,wood,True)
 box(x,.666,z-1.01,1.28,.697,.092,walnut)
 box(x,.431,z,1.241,.199,2.12,ivory)
 ball(x,.556,z-.734,.484,.107,.28,white,16,7)
 # Draped quilt with a stitched lower edge.
 v=[];faces=[]
 for j in range(23):
  for i in range(33):
   t=i/16-1;u=j/22
   y=.55+.094*(1-t*t)-.318*abs(t)**11-.34*u**24+.016*sin(t*23+u*5)+.013*sin(27*u+t*12)
   v.append((x+t*.704,y,z-.382+u*1.563+.027*sin(t*9)))
   if i<32 and j<22:
    k=j*33+i;faces.append((k,k+33,k+34,k+1))
 P.geo(v,faces,c,.52)
read('homes')
# Materials, architecture and shop-specific stock are separate from the street survey.
storefronts={
 'cafe':('喫茶　みなと','f0e0c3','286461','6a4233',10,9),
 'studio':('青庭写真館','d0ab84','213c4c','483931',9.48,8.81),
 'bookstore':('青 空 書 房','e4d8b5','304963','704932',10,9),
 'tea':('御菓子　澤','eee3c9','844c32','583b31',8.63,7.97),
 'flower':('花 だ よ り','d5ddc9','477554','55735e',8.41,7.76),
 'convenience':('まちのストア','e4e5d7','147f81','3b4f54',11,9),
 'supermarket':('青庭マート','eee3ce','b75441','464c4d',18,14),
 'cinema':('青 庭 キ ネ マ','c4ad92','88293a','50383a',16,17)}
