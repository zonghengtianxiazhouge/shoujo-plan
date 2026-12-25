"""At the bend: a timber honesty stall, the neighbours' little plots and a
covered noticeboard. No sales or invented activities in the life simulation.
"""
standSeed=random.getstate();random.seed(91221)

def priceCard(x,y,z,s):
 box(x,y,z,.271,.107,.013,'ebe3bf')
 word(s,x,y+.003,z+.012,.219,.056,'4c4936')

def crate(x,y,z):
 # Slotted, stackable blue vegetable trays with a turned-out lip.
 c='417e8e'
 box(x,y+.012,z,.553,.024,.412,c)
 for q in [-1,1]:
  box(x+q*.277,y+.084,z,.014,.158,.416,c)
  box(x+q*.281,y+.159,z,.032,.02,.447,c)
  for h in [.041,.119,.158]:box(x,y+h,z+q*.202,.568,.019,.024,c)
  for j in range(13):box(x+(j-6)*.044,y+.093,z+q*.204,.021,.124,.015,c)
  for s in [-1,1]:box(x+q*.255,y+.086,z+s*.204,.031,.153,.03,'5893a2')

def harvest(x,y,z,k):
 crate(x,y,z)
 if k==0:
  for j in range(18):
   u=x+(j%5-2)*.093+U(-.013,.01)
   t=z+((j//5)%3-1)*.094
   h=y+.101+j//15*.079
   ball(u,h,t,.052,.044,.055,coat(pick(['ce4429','da5530','eb7644']),enamel),10,6)
   for i in range(4):box(u,h+.043,t,.011,.005,.047,'45613b',a=(i+j)*.782)
   cyl(u,h+.042,t,.005,.013,'496854',n=4)
 elif k==1:
  for j in range(9):
   u=x+(j%4-1.5)*.111;t=z-.069
   h=y+.071+j//4*.064
   post((u,h,t-.074),(u+.027,h+.021,t+.21),.038,'e3dfbf',.018,10)
   whorl(Vector((u,h,t-.062)),j*2.63,.085,shrubTones[j%3])
   post((u+.027,h+.022,t+.21),(u+.029,h+.024,t+.232),.013,'e1dab6',.003,6)
 elif k==2:
  for j in range(12):
   u=x+(j%4-1.5)*.108;t=z-.081+.166*((j//4)%2)
   h=y+.085+j//8*.072
   ball(u,h,t,.034,.036,.084,coat('463555',enamel),9,6)
   ball(u,h+.015,t-.064,.029,.03,.032,'464a34',8,4)
   post((u,h+.024,t-.062),(u+.036,h+.065,t-.101),.008,'41493b',n=5)
 else:
  for q in [-1,1]:
   for j in range(4):
    u=x+q*.133+U(-.052,.049);t=z+j*.054-.02
    post((u,y+.066,t),(u-.054,y+.169,t-.188),.013,'bdcb7c',.009)
    whorl(Vector((u-.054,y+.17,t-.199)),j*.931,.209,shrubTones[j],1.27)
   box(x+q*.133,y+.093,z+.012,.14,.054,.052,'be5650')

with model('aobaStand'):
 for s in [-1,1]:
  for t in [-1,1]:
   x=s*1.268;z=t*.536
   box(x,1.171,z,.084,2.342,.096,'805839')
   box(x,.112,z,.158,.224,.187,'908778')
   post((x,1.781,z),(x-s*.46,2.209,z),.033,walnut,n=6)
  box(0,2.185,s*.527,2.773,.149,.096,'916346')
  box(1.248*s,2.315,0,.094,.108,1.674,'946039',tilt=.093)
  for j in range(5):box(1.275*s,.478+.167*j,-.132,.041,.115,.828,coat('ac7b49',timber))
 for j in range(17):
  X=(j-8)*.15
  box(X,.947,-.548,.139,1.809,.048,coat(pick(['a17047','a7764d','9b6c44']),grainY))
 for j in range(8):box(0,.451+j*.159,-.443,2.719,.087,.027,'785238')
 # Corrugated painted roof and cream scalloped shop valance.
 box(0,2.361,.088,3.058,.057,1.853,'366361',tilt=.099)
 for j in range(28):box((j-13.5)*.111,2.399,.077,.021,.032,1.862,'56827e',tilt=.099)
 box(0,2.262,1.023,3.089,.076,.053,'57847c')
 for j in range(12):
  X=(j-5.5)*.248;c=coat('f7e6ba' if j%2 else '688960',fabric)
  box(X,2.148,.982,.248,.174,.018,c)
  post((X,2.078,.971),(X,2.078,.989),.123,c,n=18)
 box(0,1.901,.617,1.957,.338,.063,'403e2b')
 frame(0,1.901,.656,1.923,.303,.016,.017,'bd935f')
 word('朝採れ 野菜',0,1.891,.669,1.358,.213,'ffefc3')
 for s in [-1,1]:post((s*.717,1.975,.626),(s*.717,2.272,.626),.009,gold,n=5)
 # Two tiers. The lower crates sit forward for a shopper looking down.
 for j in range(2):
  h=.774+j*.286;z=.393-j*.458
  box(0,h-.045,z,2.454,.089,.459,wood)
  for s in [-1,1]:box(s*.704,h/2,z,.091,h,.358,walnut)
  for k in range(3):
   x=-.846+.619*k;n=(k+j*2)%4
   harvest(x,h,z,n)
   priceCard(x,h+.055,z+.226,['トマト','大根','なす','小松菜'][n])
 # A steel coin box with a small lock and a stack of paper bags.
 corner(.921,.993,.396,.355,.424,.341,coat('8c3c2d',enamel))
 frame(.921,1.02,.573,.283,.318,.013,.02,'dda960')
 box(.921,1.101,.579,.163,.024,.017,'322623')
 word('料金箱',.919,1.012,.59,.179,.047,ivory)
 cyl(1.023,.947,.588,.024,.017,gold)
 word('￥100',.878,1.397,.235,.491,.164,'fff4db')
 box(.878,1.393,.207,.673,.271,.035,'be5135')
 box(.88,1.215,.123,.046,.316,.043,'805139')
 for j in range(6):box(.966,1.074+j*.018,-.044,.399,.014,.316,'d3ac7b',a=.031*j)
 for s in [-1,1]:
  post((s*1.08,1.842,.106),(s*1.08,2.327,.106),.014,iron)
  cyl(s*1.08,1.727,.106,.074,.115,'ffeebd',.046,16)
  cyl(s*1.08,1.789,.106,.139,.096,'38775e',.041,15)
  glow(s*.868,1.569,.721,2.071,.921)
 solid(0,.031,2.698,1.294,0,2.419)

with model('kairan'):
 for s in [-1,1]:
  box(s*1.14,1.012,0,.079,2.01,.084,'51726d')
  box(s*1.14,.141,0,.164,.282,.138,'988779')
 box(0,1.313,0,2.389,1.16,.101,'744f36')
 box(0,1.302,.059,2.238,1.061,.021,'be996e')
 frame(0,1.313,.037,2.362,1.129,.06,.107,'42645f')
 box(0,1.972,0,2.63,.053,.617,'536b69',tilt=.068)
 box(0,1.643,.102,1.634,.183,.029,'2f5753')
 word('青庭町  回覧板',0,1.652,.126,1.052,.108,ivory)
 for i in range(5):
  X=(i-2)*.419;H=.416+.16*abs(sin(5*i))
  box(X,1.486-H*.5,.104,.383,H,.012,pick(['fff1d5','d3ded9','efd3c2','e6d599']))
  word(['夏祭り','防災','学校','花火','清掃'][i],X,1.383,.118,.257,.075,'a54832' if i%2 else '295778')
  for j in range(5):box(X,1.298-j*.039,.116,.292-.037*(j%2),.009,.007,'7b7064')
  for s in (-1,1):post((X+.146*s,1.459,.114),(X+.146*s,1.459,.128),.011,'b45236')
 solid(0,0,2.316,.208,0,2.004)
place('aobaStand',-31.948,0,-34.018,-.127)
place('greenPlot',-31.911,0,-38.24)
place('greenPlot',-31.903,0,-44.773)
for j in range(7):place('meadow'+str(j%4),-33.521,0,-36.111-j*1.621,pi*.5)
place('pot0',-33.36,0,-33.11)
place('pot3',-30.517,0,-32.996)
place('kairan',-46.243,0,-36.921,pi/2)
place('stallBins',-45.617,0,-32.361,-.249)
visit('farmstand',-32.159,-31.987,0,.105)
random.setstate(standSeed)
