"""Shop joinery. Outlines are tessellated once in Blender; no font or bitmap
is needed by the game. All placements are in local sign space, +z outwards."""
font_path=os.getenv('ATELIER_FONT', 'C:/Windows/Fonts/YuGothB.ttc')
letter_font=bpy.data.fonts.load(font_path)
letter_cache={}
enamel=mat('ffe7ac','Enamel',em=.54)
marine=mat('11303e','Lacquer')
bronze=mat('d59e51','LetterTrim',em=.19)

def letters(word,x,y,z,w,h,d,m=enamel):
 if word not in letter_cache:
  f=bpy.data.curves.new('鋳型','FONT')
  f.body=word;f.resolution_u=3;f.extrude=.01
  f.space_character=1.15
  if not word.isascii():f.font=letter_font
  ob=bpy.data.objects.new('字型',f)
  outline=ob.to_mesh()
  vs=np.array([v.co[:] for v in outline.vertices])
  assert len(vs)>0,word
  vs=(vs-vs.min(axis=0))/np.ptp(vs,axis=0)-[.5,.5,0]
  letter_cache[word]=(vs,[tuple(p.vertices) for p in outline.polygons])
  ob.to_mesh_clear();bpy.data.objects.remove(ob);bpy.data.curves.remove(f)
 vs,faces=letter_cache[word]
 mesh('铸字 '+word,vs*[w,h,d]+[x,y,z],faces,m)

def inlay(w,h,n):
 # Small hand-built seascapes behind the studio glass. Separate planes of
 # depth: brass sun, mountains, beach, sea, sail and keel.
 night=n%3==2;sea=['387699','60a7a8','4c5379'][n%3]
 def glaze(c):return mat(c,'Inlay',em=.28)
 d=min(.0038,w*.008)
 box('彩釉天光',0,0,0,w,h,d,glaze(['7da6be','cf936c','b76167'][n%3]),0)
 def disk(x,y,r,z,c):
  rod((x*w,y*h,z*d),(x*w,y*h,(z+.8)*d),r*min(w,h),glaze(c),n=32)
 def panel(points,z,c):
  p=[(x*w,y*h,z*d) for x,y in points]+[(x*w,y*h,(z+.65)*d) for x,y in points]
  N=len(points)
  faces=[tuple(reversed(range(N))),tuple(range(N,2*N))]
  faces.extend((j,(j+1)%N,(j+1)%N+N,j+N) for j in range(N))
  mesh('镶嵌',p,faces,glaze(c))
 sx=.21 if n%2 else -.21
 disk(sx,.197,.148,.51,'ffdb8c' if night else 'fff1bf')
 for j in range(4):
  X=-.49+.31*j
  panel([(max(-.5,X-.35),-.1),(min(.5,X+.36),-.1),(X,.13+.14*sin(j*3.66+n))],1.4+.72*j,'3a5364' if j%2 else '657a83')
 box('釉海',0,-h*.272,d*4.5,w,h*.456,d,glaze(sea),0)
 for j in range(7):
  box('金波',(sx+.034*sin(j*4.5))*w,-h*(.066+.05*j),d*5.2,w*(.06+.086*abs(sin(j*4))),.012*h,d*.4,enamel,0)
 with part(-sx*w*.79,-.261*h,0):
  panel([(-.137,0),(.12,0),(.071,-.056),(-.098,-.056)],5.4,'532d32')
  panel([(-.127,.017),(-.018,.017),(-.018,.29)],5.4,'fff0c2')
  panel([(-.002,.017),(.113,.017),(-.002,.215)],5.4,'f5985d')

def relief(key,x,y,z,w,h,photo):
 with part(x,y,z):
  if key=='prints':return inlay(w,h,photo)
  if key=='round':
   for radius,a,b,m in [(.49,-.004,.006,marine),(.442,.006,.008,bronze),(.432,.008,.01,marine)]:
    rod((0,0,a),(0,0,b),w*radius,m,n=64)
   box('相机',0,.033,.014,.374,.205,.012,enamel,.006)
   box('取景器',-.021,.147,.014,.152,.046,.012,enamel)
   for radius,a,b,m in [(.093,.019,.027,marine),(.077,.027,.032,bronze),(.064,.032,.038,marine)]:
    rod((0,.035,a),(0,.035,b),radius,m,n=40)
   rod((-.023,.064,.038),(-.023,.064,.04),.015,enamel,n=16)
   letters('AONIWA',0,-.159,.011,.367,.061,.007)
   return
  d=min(.008,.016*min(w,h))
  bg={'postal':'af3129','notice':'91241d','drink':'b64332','flower':'80534f','club':'255c7b','run':'294573','folio':'805331','cafe':'244748','menu':'243e38','board':'263e40'}
  box('珐琅底板',0,0,0,w,h,d,mat(bg[key],'Lacquer') if key in bg else marine)
  t=min(.009,h*.021,w*.018)
  frame('包金',0,0,d*.6,w-t*3,h-t*3,t,d*.38,bronze)
  def label(s,Y,W,H,X=0,m=enamel):
   letters(s,X*w,Y*h,d*.48,w*W,h*H,d*.94,m)
  def rule(X,Y,W):
   box('细金线',X*w,Y*h,d*.7,W*w,t*.67,d*.51,bronze,0)
  if key=='name':
   label('青 庭 写 真 館',.075,.463,.489)
   label('A O N I W A    P H O T O    S T U D I O',-.327,.319,.079)
   for s,title in [(-1,'S I N C E   1 9 6 4'),(1,'F I L M   /   D I G I T A L')]:
    label(title,0,.138,.082,.36*s)
    for Y in [-.13,.13]:rule(.36*s,Y,.116)
    for X in [.26,.46]:rod((X*s*w,0,d*.6),(X*s*w,0,d*1.35),.017,bronze,n=16)
  elif key in ('menu','board','hours'):
   rows={'board':['青庭写真館','PORTRAITS','記念写真','証明写真','FILM  /  PRINT','10 : 00 - 19 : 00'],
         'menu':['喫 茶','CAFE MENU','珈琲   420','紅茶   450','ケーキ  550','9 : 00 - 20 : 00'],
         'hours':['営業時間','OPEN','10 : 00','19 : 00','火曜定休','AONIWA']}[key]
   for i,(Y,W,H) in enumerate([(.313,.72,.133),(.183,.57,.044),(.017,.59,.077),(-.115,.59,.077),(-.235,.56,.055),(-.367,.62,.05)]):
    label(rows[i],Y,W,H)
   rule(0,.11,.81);rule(0,-.302,.81)
  elif key=='postal':
   for Y in [.25,.031]:box('〒',0,h*Y,d,w*.58,h*.097,d,enamel)
   box('〒',0,h*-.135,d,w*.086,h*.38,d,enamel)
  elif key=='notice':
   label('POST',.16,.65,.243);label('集配時刻',-.18,.72,.169)
  elif key=='open':label('OPEN',0,.751,.532)
  elif key=='folio':
   label('夏 の 記 録',.075,.69,.182);label('AONIWA',-.187,.35,.051)
  else:
   title,subtitle,W={
    'flower':('花 だ よ り','F L O W E R S',.39),
    'cafe':('珈 琲 と 焼 菓 子','K I S S A    M I N A T O',.443),
    'paper':('青 空 文 庫','B O O K S',.422),
    'drink':('海風サイダー','S O D A',.816),
    'club':('写真部 作品展','PHOTO CLUB',.773),
    'run':('風を追い越せ','TRACK & FIELD',.795)
   }[key]
   label(title,.078,W,.421 if key!='run' else .346)
   label(subtitle,-.277,W*.59,.081)
   if W<.55:
    for s in [-1,1]:rule(.372*s,0,.137)
