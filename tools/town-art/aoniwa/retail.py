"""Paper, enamel and crimped foil. Four narrow shop fixtures with
different product silhouettes. Dimensions and shelf clearances in metres.
"""
def foilBag(x,y,z,col,h,k):
 # A flatter heat-sealed rim above the inflated sides.
 vs=[];faces=[]
 for j,(v,w,d) in enumerate([(0,.057,.023),(.193,.085,.039),(.763,.081,.039),(.931,.074,.006),(1,.077,.006)]):
  for u,f in [(-1,-1),(-1,1),(-.71,1.21),(.75,1.21),(1,1),(1,-1)]:
   vs.append((x+w*u,y+h*v,z+f*d))
  if j:
   for i in range(6):
    a=j*6+i;b=j*6+(i+1)%6
    faces.append((a-6,b-6,b,a))
 faces.append((24,25,26,27,28,29))
 P.geo(vs,faces,col,.781)
 box(x,y+h*.937,z+.009,.145,.008,.008,'d5b876')
 box(x,y+h*.625,z+.049,.119,.049,.006,'f3e4be')
 for j in range(3):box(x+(j-1)*.032,y+h*.632,z+.054,.018,.026 if j!=1 else .019,.005,'73513a')
 post((x,y+h*.302,z+.046),(x,y+h*.302,z+.058),.032,['f2c95a','cf7d46','6c873b','a45729'][k%4],n=10)
 for j in range(3):box(x+(j-1)*.017,y+h*.31,z+.061,.008,.009,.003,ivory)

def carton(x,y,z,col,h,k):
 box(x,y+.41*h,z,.103,.82*h,.115,ivory)
 box(x,y+.467*h,z+.059,.106,h*.464,.01,col)
 box(x,y+.117*h,z+.061,.093,.009,.009,col)
 for s in [-1,1]:
  box(x,y+h*.898,z+.034*s,.106,.077,.007,col,tilt=-s*.974)
 box(x,y+h*1.012,z,.107,.028,.007,'fff0ca')
 for j in range(2):box(x,y+.61*h-j*.021,z+.068,.061-j*.021,.011,.003,white)
 post((x,y+.366*h,z+.065),(x,y+.366*h,z+.069),.019,['e5b979',white,'faa13b','d36351'][k%4],n=8)

def lunchbox(x,y,z,k):
 for i in range(2):
  v=y+.083*i
  corner(x,v+.027,z,.289,.054,.182,['322e36','51282a','343334'][k%3],.016)
  box(x,v+.058,z,.268,.01,.168,red)
  box(x-.065,v+.065,z,.129,.015,.136,'efe7d2')
  ball(x-.065,v+.076,z,.016,.009,.017,'b9372d',7,4)
  for j in range(3):
   X=x+.033+.035*j
   box(X,v+.067,z+.031,.029,.023,.059,['dfa945','78a445','cb664c'][j])
   ball(X,v+.067,z-.033,.017,.012,.027,'955434',6,3)
  box(x+.078,v+.039,z+.094,.047,.075,.003,'dfb17c')
  box(x+.078,v+.079,z,.047,.004,.191,'f1d5a4')
  box(x+.078,v+.038,z+.096,.037,.016,.003,'7f361f')

def generalGoods(x,y,z,col,k):
 if k%3==2:
  for j in range(2):
   box(x,y+.052+.099*j,z,.171,.097,.189,col)
   box(x,y+.062+.099*j,z+.097,.123,.044,.005,'fcf5e3')
   box(x,y+.064+.099*j,z+.101,.071,.014,.004,teal)
 else:
  # Pump bottles of hand soap.
  corner(x,y+.079,z,.116,.158,.114,coat(col,porcelain),.028)
  cyl(x,y+.155,z,.037,.031,'eceadd',n=9)
  cyl(x,y+.186,z,.018,.026,teal,n=8)
  box(x-.023,y+.211,z,.087,.022,.031,teal)
  box(x,y+.086,z+.059,.078,.089,.007,'f9efd1')
  for j in range(3):box(x,y+.104-j*.015,z+.065,.047-j*.009,.006,.003,teal)

def department(i,title):
 col=['b6432c','2b7359','77863d','3b6785','b3753c'][i]
 box(0,.801,-.161,2.242,1.524,.063,'cccabc')
 for s in [-1,1]:
  X=s*1.112
  box(X,.77,0,.044,1.534,.393,'eeeade')
  box(X,.804,.204,.024,1.582,.058,'acb0a9')
  for j in range(15):box(X,.12+j*.094,.235,.009,.062,.006,'84877e')
 solid(0,0,2.264,.417,0,1.663)
 corner(0,1.591,0,2.307,.162,.464,col,.019)
 for z in [-1,1]:word(title,0,1.593,z*.244,.601,.097,white,0 if z>0 else pi)
 for j in range(6):
  h=.082+j*.287
  box(0,h,0,2.261,.029,.413,'e5dece')
  box(0,h-.001,.212,2.211,.036,.014,'aba28c')
  if j==5:continue
  Y=h+.016
  variety=(j*3+i)%4
  count=11 if i==0 else 16 if i==1 else 7 if i==2 else 11
  for k in range(count):
   x=(k-(count-1)/2)*2.12/count
   price=(k*4//count+j)%4
   hue=[['b94b35','e0a73a','829742','407894'],['337e77','5e84aa','c4753b','a73e48'],
        ['6f6251','c68a35','803f32','294366'],['a5c1bb','87b2be','d69c92','b4ae85'],['cbb676','b46a32','386361','b05035']][i][price]
   Z=.074+.009*cos(k*1.941+j*4.831)
   if i==0:foilBag(x,Y,Z+.02,hue,.224+sin(k*.588+j)*.014,price)
   elif i==1:
    if j%2:
     carton(x,Y,Z,hue,.218,price)
    else:tin(x,Y,Z,hue,k%2+1)
   elif i==2:lunchbox(x,Y,Z,k)
   elif i==4:foilBag(x,Y,Z+.02,hue,.237,price)
   else:generalGoods(x,Y,Z,hue,k)
  for k in range(4):
   x=(k-1.5)*.523
   box(x,h,.224,.272,.047,.011,'fff2d8')
   box(x-.074,h+.004,.231,.081,.043,.012,col)
   for q in range(3):box(x+.024*q,h,.232,.015,.021-.005*(q%2),.011,'775442')
  if j==3:
   corner(.558,h-.026,.248,.422,.133,.021,'f3c453',.017)
   word(['おすすめ　98','新発売　128','日替わり　380','特売　248','新米　450'][i],.561,h-.026,.264,.343,.052,'983127')

with model('cashWrap'):
 # Bags, a receipt jutting from the printer, and change in the green tray.
 corner(0,.021,0,.217,.041,.151,teal)
 corner(0,.042,0,.188,.004,.126,'284547')
 for j in range(3):
  cyl(.051*(j-1),.045,.027*cos(j*3),.021,.005,'b09871' if j else 'c8bdb3',n=10)
 for j in range(2):
  z=-.078+j*.033
  box(-.347,.169,z,.237,.331,.032,'bd9359')
  for s in [-1,1]:post((-.347+s*.05,.281,z),(-.347+s*.05,.383,z),.004,'78513c')
  post((-.397,.383,z),(-.297,.383,z),.004,'78513c')
 box(-.347,.162,-.027,.164,.151,.004,'b27a42')
 word('青庭',-.347,.166,-.018,.134,.059,ivory)
 corner(.281,.059,.012,.21,.118,.186,'f6ecda')
 box(.281,.118,.031,.151,.011,.024,'404346')
 box(.281,.164,.039,.112,.103,.005,ivory,tilt=.126)
 for j in range(4):box(.281,.181-.011*j,.048-.002*j,.079-.027*(j%2),.004,.003,'847565')
with model('halfCurtain'):
 box(0,0,0,1.734,.043,.053,'81523e')
 for j,char in enumerate('お弁当'):
  x=(j-1)*.524
  box(x,-.198,0,.512,.381,.021,coat('9d4835',fabric))
  word(char,x,-.179,.026,.173,.161,ivory)
  box(x,-.332,.026,.476,.011,.004,ivory)

for j in range(2):
 with model('localWall'+str(j)):
  for i in range(3):
   X=(i-1)*.788
   bg=['ad5c39','528475','43697d','a95148'][j+i]
   box(X,1.574,0,.659,.876,.032,'ede1c3')
   box(X,1.59,.017,.615,.797,.014,bg)
   word(['焼きたて','地元野菜','青庭牛乳','旬の果実'][j+i],X,1.839,.042,.462,.104,'fff6da')
   post((X,1.476,.019),(X,1.476,.028),.207,ivory,n=26)
   for k in range(3):
    x=X+(k-1)*.099
    if j+i==2:carton(x,1.367,.063,'6898bd',.207,k)
    else:
     ball(x,1.477+.036*cos(k*5),.067,.07,.071,.04,['b48145','659848','b94f33','d84939'][j+i],10,5,.047)
     if j+i>0:box(x+.012,1.544+.036*cos(k*5),.068,.044,.024,.024,'396044',roll=.386)
