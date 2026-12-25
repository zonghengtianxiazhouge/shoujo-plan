# 澪的房间 · 汐風
col('01 | 推拉窗与木作')
city()
wall=mat('f3e3c8','plaster')
pale=wood('edd7af')
wash=wood('386266')
peacock=mat('347575','fabric')
sheer=mat('fff1d7','Voile',alpha=.397)
def rail(name,a,b,y,z,h,d,m):box(name,(a+b)/2,y,z,b-a,h,d,m)
# Exterior wall & a much deeper sash. Thin timber, pale oak, dark painted iron.
rail('过梁',-2.51,2.51,2.572,-3.063,.314,.152,wall)
rail('窗下墙',-2.5,-.016,.347,-3.063,.714,.15,wall)
rail('枕边墙',.91,2.51,1.233,-3.063,2.496,.15,wall)
for x in [-2.46,.954]:
 box('通柱',x,1.265,-3.047,.118,2.553,.161,honey)
for s in [-1,1]:
 box('内墙',s*2.552,1.355,-1.64,.11,2.75,2.902,wall)
 box('檐线',s*2.476,2.636,-1.639,.071,.116,2.85,cedar)
 box('踢脚',s*2.477,.053,-1.65,.062,.108,2.818,cedar)
for i in range(14):
 x=-2.345+i*.17;box('细木护墙',x,.341,-2.966,.165,.683,.047,wash,.002)
rail('窗台',-2.43,-.032,.718,-2.878,.056,.333,maple)
rail('厚边',-2.431,-.03,.681,-2.736,.046,.052,cedar)
for x in [-2.4,-1.205,-.019,.903]:
 box('窗立梃',x,1.572,-2.975,.049,1.747,.097,smoke,.004)
 box('油蜡木',x-.013,1.571,-2.917,.022,1.72,.014,honey)
for y in [.769,2.038,2.389]:
 rail('窗横档',-2.417,-.016,y,-2.968,.034,.083,smoke)
 rail('亮边',-2.417,-.016,y+.013,-2.923,.008,.011,maple)
frame('阳台框',.441,1.212,-3.027,.914,2.424,.05,.119,smoke)
box('阳台扇',.43,.243,-3.005,.814,.394,.054,wash)
rod((.79,.889,-2.887),(.79,1.124,-2.887),.012,brass)
for y in [.889,1.124]:rod((.79,y,-2.984),(.79,y,-2.887),.012,brass)
for x in [-1.833,-.639,.435]:box('上亮竖条',x,2.226,-2.969,.021,.348,.081,smoke)
# Liftable transom is held by two small stays.
rail('轨道',-2.46,1.02,2.504,-2.798,.058,.083,cedar)
rod((-2.437,2.47,-2.728),(1.04,2.47,-2.728),.014,brass)
col('02 | 布帘 · 纱与棉麻')
def drape(x,s,w,tau,h,material,depth):
 def point(u,t):
  # Gather at the tiebacks before opening out towards the floor.
  q=1-.47*math.exp(-((t-.6)/.14)**2)
  wave=sin((u*tau+.054*sin(t*4))*2*pi)
  return (x+s*(u*w*q+.044*sin(5*t)+.024*wave*t),2.458-h*t+.025*wave*t,depth+.054*wave*(.72+.55*t)+.06*sin(t*2.7))
 cloth('棉布褶',64,24,point,material)
 for v in [.94,.96,.99]:
  wire([point(i/44,v) for i in range(45)],'ded4b9',.0026)
 for j in range(7):
  a=point(j/6,0)
  rod((a[0],2.429,a[2]),(a[0],2.482,-2.734),.006,brass)
 x0,y,z=point(.5,.605)
 lathe('扎带',x0,y,z,[(-.022,w*.343),(.022,w*.343)],brass)
 wire([(x0,y,z+.05),(x0+s*.049,y-.075,z+.148),(x0+s*.029,y-.232,z+.114)],'be8b47',.005)
 lathe('流苏',x0+s*.029,y-.292,z+.114,[(0,.024),(.054,.012),(.061,.016),(.07,.011)],'e6ac55')
for x,s,w in [(-2.403,1,.347),(.898,-1,.341)]:
 drape(x,s,w,5,2.343,peacock,-2.657)
 cloth('纱帘',70,30,lambda u,t:(x+s*((w+.236)*u+.127*sin(6*t)+.089*t*t),2.399-t*(1.372 if s>0 else 2.256)+t*.021*sin(29*u),-2.818+.041*cos(u*41+2*t)+.125*t**3),sheer)
blinds(-1.212,2.379,-2.867,2.355,.32,9)
# Cloth moisture, loose paper and small observations along the window.
col('03 | 窗台与风铃')
drops(-2.255,2.039,-2.847,12,2.978)
wire([(-2.263,1.997,-2.84),(-1.72,1.834,-2.829),(-1.213,1.761,-2.812),(-.714,1.821,-2.836),(-.09,2.014,-2.83)],dark,.002)
for x,y,k,a in [(-1.955,1.897,5,-.167),(-1.704,1.823,1,-.088),(-1.515,1.781,3,-.036),(-.783,1.804,1,.094)]:
 postcard(x,y-.07,-2.817,.129,k,.092,-.073,a)
 box('木夹',x,y-.009,-2.8,.014,.045,.016,honey)
for x,b,k,c in [(-1.984,.096,True,'9b4f38'),(-1.816,.064,False,'d9d7c0'),(-.327,.079,False,'637e87')]:
 pot(x,.749,-2.855,b,2*b,k,c)
sunflowers(-.635,.748,-2.828,1.29)
postcard(-1.645,.851,-2.837,.164,3,.359,-.156,.01,True)
stack(-1.318,.747,-2.852,2)
for i in range(2):
 rod((-1.167+i*.033,.804,-2.849),(-1.167+i*.033,.864,-2.849),.012,brass)
def chime(x,y,z):
 wire([(x,2.372,z),(x,y,z)],brass,.0016)
 lathe('风铃',x,y-.06,z,[(0,.053),(.004,.055),(.042,.045),(.073,.018),(.076,.009)],aqua)
 lathe('铃缘',x,y-.06,z,[(0,.055),(.005,.056)],brass)
 rod((x,y-.05,z),(x,y-.172,z),.0018,brass)
 cloth('愿笺',3,12,lambda u,t:(x+(u-.5)*.045+.025*sin(t*3.1),y-.172-.167*t,z+.031*t*t),mat('e6aa59','fabric'))
chime(-.228,1.755,-2.773)
col('04 | 阳台与街树')
box('阳台',-.48,-.088,-3.743,4.045,.128,1.508,stone('9a8880'))
railing(-.495,-.026,-4.43,3.984)
for s in [-1,1]:
 with part(s*1.936-.48,-.026,-3.755,pi/2):railing(0,0,0,1.365)
for x in [-2.11,-1.78,1.153]:
 pot(x,-.022,-4.07,.185,.453,True,'a45436')
for y in [1.62,1.684]:rod((-2.27,y,-4.157),(1.284,y,-4.157),.006,iron)
for x,colour in [(-2.036,'f9f6dd'),(-1.663,'84b3c6')]:
 cloth('晾晒毛巾',24,12,lambda u,t:(x+.319*(u-.5),1.687-.492*t+.019*t*sin(4*u),-4.153+.016*sin(u*13)+.091*t*t),mat(colour,'fabric'))
 for s in [-1,1]:box('夹子',x+.159*s,1.686,-4.151,.022,.047,.028,honey)
for x,z,h in [(-4.19,-6.36,3.412),(4.167,-7.65,3.608)]:
 with part(x,-.852,z):tree(0,0,h,1,False)
for k in range(3):wire([(-19,1.61+k*.34,-8.54),(2,1.127+k*.41,-10.3),(18,2.92+k*.38,-12.65)],iron,.009)
for x in [-5.81,5.47]:
 lathe('电柱',x,-5,-10.43,[(0,.144),(8.416,.074)],stone('706056'),14)
 for h in [2.91,3.186]:
  box('横担',x,h,-10.43,1.524,.083,.092,iron)
  for j in [-.583,-.39,.39,.583]:lathe('瓷头',x+j,h,-10.43,[(0,.029),(.089,.038),(.116,.068),(.129,.044)],creamware)

col('05 | 橡木写字台')
with part(-2.476,.72,-1.65,pi/2):
 for j in range(4):
  box('桌板',0,-.024,.102+j*.174,1.645,.048,.174,wood(['b2774b','ac7046','b67b4e','aa714a'][j]),.0035)
 box('前缘',0,-.024,.714,1.646,.049,.026,honey,.006)
 box('铜嵌线',0,-.027,.729,1.603,.003,.003,brass,0)
 box('横枨',0,-.29,.074,1.43,.178,.044,cedar)
 for u in [-.752,.752]:
  for v in [.095,.655]:
   rod((u,-.709,v),(u,-.045,v),.025,cedar,.039,n=16)
   lathe('脚套',u,-.719,v,[(0,.026),(.048,.027)],brass)
 for i in range(3):
  x=(i-1)*.481
  box('斗',x,-.091,.381,.47,.081,.604,honey,.005)
  box('抽面',x,-.091,.683,.463,.076,.031,maple,.006)
  rod((x,-.092,.694),(x,-.092,.719),.009,brass)
  rod((x,-.092,.717),(x,-.092,.726),.016,brass)
 # Flat panel, cream mechanical keyboard and tiny indicator lights.
 with part(-.055,0,.128,-.131):
  box('屏足',0,.008,0,.207,.016,.154,iron,.005)
  box('屏颈',0,.109,-.017,.041,.196,.034,zinc)
  box('显示器',0,.282,0,.503,.321,.032,iron,.008)
  printface('letters',0,.284,.017,.478,.286,.485)
  box('状态灯',.22,.131,.017,.012,.003,.001,lit,0)
  wire([(0,.19,-.024),(.042,.024,-.088),(.321,.008,-.064),(.382,.008,-.129)],iron,.0027)
 with part(-.014,.01,.323,-.046):
  box('键盘',0,.001,0,.33,.013,.109,creamware,.004)
  for j in range(5):
   for i in range(15):
    if j==4 and 4<i<=9:continue
    span=6 if j==4 and i==4 else 1
    m=pick(['ded8c8','f9efdc','e8ded1']) if i>0 and i<14 else '719498'
    box('轴键',-.148+.021*i+.0105*(span-1),.011,-.041+.021*j,.021*span-.002,.011,.018,m,.002)
 box('鼠标垫',.29,.002,.326,.177,.004,.216,mat('305254','fabric'))
 lathe('鼠标',.29,.004,.321,[(0,.038),(.011,.041),(.027,.031),(.032,.018)],creamware)
 wire([(.29,.019,.288),(.272,.005,.237),(.19,.004,.197),(.108,.005,.061)],iron,.0017)
 # Long-arm lamp, pivot knobs, flex cable and bulb.
 lathe('座灯',.628,0,.123,[(0,.079),(.011,.083),(.026,.071),(.035,.032),(.06,.024)],aqua,36)
 for a in [-.017,.017]:
  rod((.628+a,.052,.125),(.657+a,.433,.087),.006,brass)
  rod((.657+a,.433,.087),(.497+a,.592,.362),.006,brass)
 wire([(.581,.004,0),(.611,.061,.111),(.657,.446,.076),(.498,.589,.361)],iron,.002)
 for i,j,k in [(.628,.052,.125),(.657,.433,.087),(.497,.592,.362)]:
  rod((i-.031,j,k),(i+.031,j,k),.016,brass)
  rod((i-.032,j,k),(i-.034,j,k),.009,iron)
 with part(.495,.59,.366,tilt=-.522,lean=-.227):
  lathe('珐琅罩',0,0,0,[(-.138,.111),(-.129,.111),(-.053,.065),(-.04,.034),(-.01,.031),(0,.019)],aqua,36)
  lathe('铜包边',0,-.139,0,[(0,.111),(.004,.112)],brass,36)
  lathe('磨砂灯芯',0,-.14,0,[(-.008,.038),(0,.107)],lit,36)
 # Editions stacked next to the light, a scratch pad and pens.
 books(.279,0,.093,7)
 stack(-.597,0,.112,3)
 sunflowers(-.6,.104,.104,.664)
 lathe('筷笼',.734,0,.295,[(0,.043),(.126,.048),(.132,.045),(.133,.042)],creamware,28)
 for j in range(10):
  a=j*2.39
  rod((.734,.026,.298),(.734+.055*cos(a),.205+.017*sin(j),.298+.049*sin(a)),.004,pick([dark,teal,oak,'bc6044','edab57']),n=6)
 lathe('软木垫',-.367,.001,.445,[(0,.065),(.005,.065)],cedar)
 mug(-.367,.007,.445)
 with part(-.606,.015,.493,-.238):
  box('笔记',0,0,0,.21,.023,.286,teal,.003)
  box('书芯',0,.004,0,.206,.018,.278,paper,.002)
  with part(0,.014,0,tilt=-pi/2):printface('folio',0,0,0,.201,.273,.047)
  rod((-.069,.022,-.091),(.055,.022,.067),.004,iron)
  rod((.055,.022,.067),(.065,.022,.08),.004,brass,.0008)
  box('书签',.054,.011,.137,.019,.001,.077,'b43829')
 for i in range(3):
  rod((-.273+i*.012,.005,.565),(-.28+i*.01,.005,.711),.004,[brass,iron,teal][i],n=6)
 # Slatted shelves and a pin-board with two festival prints, postcards and notes.
 for h,w in [(.864,1.71),(1.438,1.54)]:
  shelf(-.018,h,.125,w,cedar)
  box('压边',-.018,h,.24,w,.016,.016,maple)
 books(-.767,.881,.128,9);books(-.393,.881,.126,5)
 stack(-.039,.881,.141,4)
 postcard(.224,1.02,.096,.221,1,-.096,-.147,.01,True)
 pot(.606,.885,.146,.115,.204,False,'a66a49')
 vine(.624,.984,.245,.317,5,22)
 books(.168,1.456,.145,15)
 pot(-.568,1.459,.122,.115,.141,True,'548e83');stack(-.223,1.459,.126,3)
 frame('软木板',-.412,.59,.046,.723,.387,.023,.038,honey)
 box('软木',-.412,.59,.03,.694,.354,.028,stone('b58258'))
 for j,k in enumerate([5,1,3]):
  u=-.631+j*.195;v=.601+.019*sin(j*3.9)
  postcard(u,v,.055,.148,k,lean=r(-.167,.167))
  rod((u,v+.075,.054),(u,v+.075,.075),.007,brass)
 drops(-.811,.817,.245,11,1.546)
# Bentwood task chair, pivot and legs. Preserve seated height.
col('06 | 曲木椅')
with part(-1.343,0,-1.656,-1.43):
 box('坐面',0,.39,0,.475,.057,.448,mat('598689','fabric'),.023)
 box('座芯',0,.354,0,.462,.036,.432,cedar,.012)
 for a in [-1,1]:
  for s in [-1,1]:
   rod((a*.223,.008,.216*s),(a*.18,.355,.169*s),.016,honey,.026)
   lathe('防滑脚',a*.223,.002,.216*s,[(0,.018),(.027,.018)],brass)
  wire([(a*.205,.35,-.172),(a*.218,.568,-.237),(a*.212,.851,-.27)],honey,.019)
 for j in range(2):
  box('椅背',0,.783+.121*j,-.265,.461,.101,.042,honey,.01)
  for s in [-1,1]:rod((s*.194,.783+.121*j,-.295),(s*.194,.783+.121*j,-.234),.006,brass)
 for i in range(7):rod((-.161+i*.054,.369,-.227),(-.161+i*.054,.764,-.264),.009,honey)

col('07 | 床头与灯')
# New bed frame; retain the game's two physical blankets and pillow.
box('床底',1.48,.193,-1.48,.994,.113,2.062,cedar,.009)
for x in [1.023,1.938]:
 box('侧裙',x,.228,-1.48,.065,.128,2.061,honey,.012)
 for z in [-.547,-2.399]:rod((x,.002,z),(x,.208,z),.03,honey,.04)
for x in [.996,1.967]:
 rod((x,.095,-2.477),(x,.881,-2.477),.033,cedar)
 lathe('柱头',x,.879,-2.477,[(0,.037),(.015,.039),(.026,.03),(.055,.012)],brass)
for y in [.414,.836]:box('横档',1.48,y,-2.491,.983,.06,.061,honey,.011)
for j in range(13):
 x=1.049+j*.072
 rod((x,.425,-2.492),(x,.825,-2.492),.012,honey)
for j in range(4):
 box('床脚抽屉',1.124+j*.236,.15,-.436,.231,.251,.051,honey)
 rod((1.124+j*.236,.173,-.412),(1.124+j*.236,.173,-.389),.011,brass)
for j in range(11):
 box('护墙板',1.023+j*.14,.474,-2.97,.138,.934,.049,wood(['a87248','936142','ac754f'][j%3]))
box('压顶',1.71,.951,-2.887,1.568,.039,.234,honey,.01)
books(1.062,.972,-2.861,6)
stack(1.481,.972,-2.877,2)
sunflowers(2.221,.972,-2.881,1.06)
postcard(1.387,1.674,-2.969,.521,1,0,0,0,True)
postcard(2.181,1.45,-2.958,.149,3,0,0,.082)
# retain the animated clock centre at (1.91,1.76,-2.963)
with part(1.91,1.76,-2.979,tilt=pi/2):
 lathe('壁時計',0,0,0,[(-.02,.179),(.004,.178),(.009,.168)],cedar,60)
 lathe('盘面',0,.01,0,[(0,.159),(.002,.158)],creamware,60)
 for j in range(12):
  a=j*pi/6
  rod((.129*cos(a),.013,.129*sin(a)),(.15*cos(a),.013,.15*sin(a)),.003,iron)
drops(.975,2.267,-2.871,9,1.462)
with part(2.229,0,-2.181):
 box('床头柜',0,.266,0,.437,.34,.442,smoke,.014)
 box('桌板',0,.451,0,.462,.039,.474,maple,.009)
 for s in [-1,1]:
  for k in [-1,1]:rod((s*.174,.004,k*.177),(s*.174,.168,k*.177),.019,cedar,.026)
  box('抽面',0,.271+s*.077,.222,.399,.143,.025,wash,.006)
  rod((0,.271+s*.077,.23),(0,.271+s*.077,.26),.013,brass)
 stack(.043,.472,.089,2)
 lathe('夜灯',-.072,.471,-.078,[(0,.069),(.026,.085),(.113,.054),(.134,.038),(.15,.021)],aqua)
 lathe('灯脚',-.072,.608,-.078,[(0,.017),(.119,.014)],brass)
 lathe('灯纸',-.072,.71,-.078,[(0,.131),(.151,.085)],mat('ffcf84','Lantern',em=1.84))
 for h,b in [(.71,.131),(.861,.085)]:lathe('包边',-.072,h,-.078,[(0,b+.002),(.007,b+.002)],cedar)
 for j in range(32):
  a=j*pi/16
  rod((-.072+.132*cos(a),.71,-.078+.132*sin(a)),(-.072+.086*cos(a),.861,-.078+.086*sin(a)),.0013,'d99046',n=5)
with part(2.483,0,0,-pi/2):
 shelf(-1.465,1.504,.118,1.53)
 books(-1.865,1.524,.107,12)
 stack(-1.274,1.524,.119,4)
 pot(-.919,1.524,.131,.121,.177,False,'d3ccad')
 vine(-.914,1.662,.237,.561,4,916)
 postcard(-2.116,1.674,.136,.236,5,-.063,-.095,0,True)
 for x in [-1.593,-1.268]:postcard(x,1.221,.011,.254,3 if x< -1.5 else 5,lean=r(-.158,.12))
col('08 | 白橡木地面')
for i in range(31):
 x=-2.416+i*.1612;z=-3
 for j in range(4):
  end=min(2.002,z+(r(.47,1.56) if j==0 else 1.643))
  if end-z>.01:box('木地板',x,-.011,(z+end)/2,.1606,.021,end-z-.001,wood(pick(['af7c5b','b17f57','b78866','c59473','b88559'])),.0006)
  z=end
# woven runner aligned clear of the lectern and route
box('棉毯',.079,.004,-.838,1.502,.01,1.848,mat('acbdb5','fabric'),.005)
for i in range(2):
 frameWidth=1.426-i*.086
 for s in [-1,1]:
  box('织带',.079+frameWidth*.5*s,.01,-.838,.018,.001,frameWidth+.32,clothlight,0)
  box('织带',.079,.01,-.838+(frameWidth+.32)*.5*s,frameWidth,.001,.018,clothlight,0)
  for j in range(36):rod((-.639+.04*j,.008,-.838+.918*s),(-.65+.04*j,.007,-.838+.948*s),.0026,clothlight,n=5)
col('04 | 水屋')
with part(2.43,.858,.295,-pi/2):
 tiles(0,0,0,1.55,.606,12,8,['a9c0b5','8baea7','c3d4c5','9db6ab','b7cdbb'])
 box('铜轨',.776,.615,.024,1.557,.023,.032,brass)
 for i in range(11):
  box('实木挡板',.04+i*.132,-.478,.004,.126,.69,.024,oak)
box('灶台铜边',1.854,.829,1.085,.008,.022,1.622,brass)
with part(1.837,0,0,-pi/2):
 for x in [.552,1.065,1.592]:
  frame('柜门框',x,.446,0,.491,.63,.026,.026,wash)
  box('柜芯',x,.446,-.011,.449,.58,.011,wood('739086'))
  rod((x-.073,.687,.031),(x+.073,.687,.031),.009,brass)
pot(2.302,.859,1.786,.065,.127,False,'b46639')
pot(1.172,.819,2.711,.089,.177,True,'63847e')

# Dried herbs, family recipes, stock and a tea-towel in the narrow kitchen.
with part(2.487,0,0,-pi/2):
 shelf(1.341,1.738,.14,1.113)
 for j in range(4):
  u=.99+.159*j
  lathe('储物罐',u,1.755,.152,[(0,.054),(.012,.064),(.14,.063),(.15,.058)],pick([creamware,aqua]))
  lathe('木塞',u,1.905,.152,[(0,.062),(.021,.062)],honey)
  box('标签',u,1.835,.215,.068,.044,.002,paper)
  for i in range(3):box('标记',u,1.844-i*.009,.216,.051-.009*i,.002,.001,iron,0)
 vine(1.825,1.819,.221,.304,3,6);pot(1.753,1.755,.141,.089,.124,False,'a86238')
with part(1.777,.698,1.393,-pi/2):
 rod((-.157,0,0),(.15,0,0),.01,brass)
 for x in [-.152,.143]:rod((x,0,-.082),(x,0,0),.009,brass)
 cloth('茶巾',19,10,lambda u,t:((u-.5)*.196,.009-.313*t,.021+.007*sin(21*u)+.012*t),mat('b15e43','fabric'))
with part(0,0,2.964,pi):
 postcard(-1.309,1.463,.014,.241,5,lean=.04,framed=True)
 postcard(-1.053,1.31,.014,.151,1,lean=-.068)

# Cooker: copper rails at the splashback, ladle, oven gloves, spice bottles;
# leave space in front of the tiles for the pan, kettle and paired hands.
col('09 | 厨房小物')
with part(2.393,.856,.302,-pi/2):
 rod((.024,.506,.033),(.826,.506,.033),.007,brass)
 for j in range(3):
  x=.044+j*.106
  wire([(x,.49,.027),(x,.513,.026),(x,.52,.043),(x,.501,.055),(x,.468,.054),(x,.458,.066),(x,.465,.075)],brass,.0026)
  rod((x,.466,.066),(x,.284,.065),.011,pick([honey,cedar,wash]),.007)
  rod((x,.297,.067),(x,.237,.067),.005,brass)
  if j!=1:
   with part(x,.217,.068,tilt=pi*.5):
    lathe('铜勺',0,0,0,[(-.031,.004),(-.019,.034),(-.002,.044),(.003,.043),(-.017,.032),(-.027,.003)],brass,22)
  else:
   box('煎铲',x,.221,.073,.058,.066,.012,cedar,.005)
   for k in range(3):box('漏孔',x+.012*(k-1),.224,.08,.004,.036,.001,iron,.0005)
 for j in range(2):
  x=.458+.101*j
  lathe('调料',x,0,.074,[(0,.036),(.148,.036),(.162,.029),(.189,.015),(.23,.014)],mat(['777342','76512d'][j],'ceramic'))
  lathe('纸标',x,.05,.074,[(0,.037),(.071,.037)],paper)
  lathe('瓶塞',x,.214,.074,[(0,.019),(.027,.019)],cedar)
  for a in range(3):box('文字',x,.09-a*.008,.111,.034-a*.004,.003,.002,wash,0)
 box('搁板灯',.346,.601,.166,.616,.018,.094,lit)
 box('挡片',.346,.601,.214,.619,.033,.009,brass)
 box('灶台侧沿',-.021,-.042,.231,.027,.071,.611,honey)
 for j in range(5):
  x=.055+j*.121
  rod((x,.66,.478),(x,.66,.494),.013,zinc)
 for x in [1.724,2.023]:
  postcard(x,.514,.591,.157,5 if x>1.8 else 1,lean=.136 if x>1.8 else -.12)
  rod((x,.584,.585),(x,.584,.607),.011,brass)
# The plaster reveal by the fridge is in shade.
with part(2.487,0,.147,-pi/2):
 shelf(-.016,1.556,.114,.416)
 sunflowers(-.077,1.576,.114,.913)
 stack(.067,1.576,.103,3)
 rod((-.132,1.393,.031),(.069,1.393,.031),.011,honey)
 cloth('隔热布',20,15,lambda u,t:(-.072+.152*(u-.5)+.014*sin(4*t),1.39-.342*t,.058+.013*sin(u*16)+.017*t),mat('487577','fabric'))
# A pair of close rooftops just below the balcony.
col('10 | 邻居')
for i,(x,y,z) in enumerate([(-8.9,-2.55,-12),(-2.46,-3.295,-14),(4.07,-2.963,-14.29),(9.89,-2.696,-10.426),(13.24,-1.254,-5.916),(-11.056,-1.368,-6.14)]):
 with part(x,y,z,r(-.18,.09)):
  box('墙面',0,-2.23,0,5.341,4.46,4.31,wall)
  for s in [-1,1]:
   with part(1.412*s,.393,0,lean=-s*.346):
    body=metal(['495770','236079','a06141'][i%3])
    box('瓦面',0,0,0,3.028,.144,4.712,body)
    for j in range(14):box('棱',0,.082,-2.265+j*.348,3.028,.044,.039,body)
   for j in range(2):
    box('玻璃',s*1.35,-.812-1.972*j,2.169,1.62,1.143,.05,smoke)
    frame('窗套',s*1.35,-.812-1.972*j,2.198,1.648,1.17,.051,.048,pale)
  rod((1.155,.445,-.38),(1.155,2.64,-.38),.02,zinc)
  for j in range(4):rod((.533,1.993+.221*j,-.38),(1.78,1.993+.221*j,-.38),.009,zinc)
# Cosine-weighted hemispheres in real metres. Three independent receivers
# share one RGB texture; the distant district cannot shade the interior.
def contact_print(nx=256,ny=192):
 from mathutils.bvhtree import BVHTree
 verts=[];faces=[]
 bpy.context.view_layer.update()
 for ob in sc.objects:
  if ob.type!='MESH' or ob.data.materials[0].name.startswith(('Bay','Voile','Lantern')):continue
  start=len(verts)
  verts.extend(ob.matrix_world@v.co for v in ob.data.vertices)
  faces.extend(tuple(start+k for k in p.vertices) for p in ob.data.polygons)
 tree=BVHTree.FromPolygons(verts,faces)
 def bake(origin,tangent,radius):
  a,b=map(V,tangent)
  normal=a.cross(b).normalized()
  if normal.y<0 or normal.x<0:normal=-normal
  n=32;rays=[]
  for k in range(n):
   t=(k+.5)/n;angle=k*2.399963
   d=normal*sqrt(1-t)+(a.normalized()*cos(angle)+b.normalized()*sin(angle))*sqrt(t)
   rays.append(V(C(d)))
  output=np.empty((ny,nx))
  for j in range(ny):
   p=V(origin)+b*((j+.5)/ny)
   for i in range(nx):
    start=V(C(p+a*((i+.5)/nx)))
    occlusion=0.
    for v in rays:
     dist=tree.ray_cast(start,v,radius)[3]
     if dist is not None:occlusion+=(1-dist/radius)**1.8
    output[ny-1-j,i]=min(1.,occlusion/n)
  return output
 table=bake((-2.476,.721,-2.484),[(0,0,1.668),(.74,0,0)],.351)
 ground=bake((-2.5,.012,-3.),[(5.,0,0),(0,0,5.)],.94)
 plaster=bake((-2.495,0,-3.),[(0,0,3.14),(0,2.732,0)],.64)
 im=texture('penumbra',np.stack([table,ground,plaster],2),True)
 m=mat('ffffff','Penumbra')
 t=m.node_tree.nodes.new('ShaderNodeTexImage');t.image=im
 bs=next(o for o in m.node_tree.nodes if o.type=='BSDF_PRINCIPLED')
 m.node_tree.links.new(t.outputs[0],bs.inputs['Base Color'])
 printface('接触光',0,-.12,-.6,.04,.04,m=m)
contact_print()
