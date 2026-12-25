"""Valley woods: real trunks to walk between; divided crowns, not billboards."""
forestState=random.getstate()
random.seed(47317)
palettes=[
 ['45654c','749251','638754','64793e'],['818c43','819d47','849c52','acac57'],
 ['667948','98a148','85893e','af9d4b'],['365848','507753','47734d','618047'],
 ['516f45','719655','809653','70884c'],['778840','91a550','a5a052','b38042'],
 ['2f5648','426758','4c714c','3a6349'],['375446','3f6553','4e7755','597b58']]
for style,palette in enumerate(palettes):
 pine=style>=6
 h=[6.18,6.74,5.66,9.72,9.16,8.28,9.76,13.56][style]
 r=[2.72,3.27,2.87,3.95,4.6,3.89,2.35,3.11][style]
 trunk=coat(pick(['63503e','5b4c42','655748']),bark)
 lobes=[]
 with model('treeWood'+str(style)):
  mid=atRange();start=twigMark()
  post((0,-.11,0),(.06,h*.76,.03),.216,trunk,.072,9)
  solid(0,0,.416,.416,0,h*.68)
  retainTwigs(mid,start)
  for j in range(6):
   a=j*2.4
   post((0,.32,0),(.55*cos(a),-.032,.55*sin(a)),.107,trunk,.032,6)
  total=14 if pine else 11
  for j in range(total):
   a=j*2.399+style
   f=j/(total-1)
   span=r*(1-f)**(.88 if pine else .43)*(.53 if pine else .65)
   span*=U(.82,1.24)
   top=Vector((span*cos(a),h*(.39+.52*f)+U(-.31,.31),span*sin(a)))
   root=Vector((.035,top.y*.717,.019))
   start=twigMark()
   post(root,top,.088,trunk,.018,6)
   retainTwigs(mid,start)
   size=r*U(.43,.56)*(1-f*.46 if pine else 1)
   rise=size*(1.5 if pine else .778)
   grade=.59+.533*f
   lobes.append((top,size,rise,grade))
   start=twigMark()
   clump(*top,size,rise,size,palette,7,4,grade)
   retainTwigs(mid,start)
   for k in range(7):
    theta=2.4*k+a
    offset=Vector((size*cos(theta),rise*U(-.82,.732),size*sin(theta)))
    end=top+offset*.832
    post(top,end,.024,trunk,.007,4)
    bud=twigMark()
    clump(*end,size*.45,rise*.47,size*.399,palette,7,4,grade)
    # Preserve the tips on the side lit silhouette in the middle distance.
    smallLobe(mid,bud)
    for b in range(3):
     l=theta+U(-.942,.942)
     leafTip=end+Vector((.386*size*cos(l),rise*U(-.383,.423),.386*size*sin(l)))
     whorl(leafTip,l,.23,palette,grade)
    whorl(top+offset*1.07,theta,.28,palette,grade)
 with model('distantTreeWood'+str(style)):
  post((0,-.05,0),(.05,h*.698,.03),.213,trunk,.075,5)
  for top,size,rise,grade in lobes[::2]:
   clump(*top,1.11*size,1.17*rise,1.13*size,palette,5,3,grade)
   # Broken edges instead of a single pyramid at the far lip of the paddy.
   for j in range(4):
    a=j*pi*.5+top.y
    q=top+Vector((size*cos(a),rise*U(-.51,.48),size*sin(a)))
    w=size*U(.43,.64)
    clump(*q,w,.526*rise,w,palette,5,2,grade*U(.77,1.2))
random.setstate(forestState)
