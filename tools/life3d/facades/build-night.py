"""Isolated distant-lot art. Rebuilds original R10d geometry on the live SHA-checked street before adding details.
Public entry: rebuild.py (runs this worker in a temporary directory). Does not modify the GLB.
"""
from pathlib import Path
import os,sys,json,base64,hashlib,runpy,numpy as np
from PIL import Image,ImageDraw,ImageFont
SRC=Path(sys.argv[2]).resolve()
old=runpy.run_path(str(Path(__file__).with_name('build-facades.py'))); T=old['T']; box=old['box']; front=old['front']; side=old['side']; roof=old['roof']; quad=old['quad']; bar=old['bar']; frame=old['frame']
spec=json.loads(Path('far-geometry.json').read_text())
assert spec['tris']==5914
if os.environ.get('SHOUJO_FACADE_BASE_EDIT')!='1':
 assert hashlib.sha256(Path('far-geometry.bin').read_bytes()).hexdigest()=='b237ce928191b3cc30e898679eeb517ae8d4184ce54d99aafd93e462595ca5b1'
start=len(T); addparts=[]; first=lambda:len(T)
def finish(start,label): addparts.append([label,sum(len(a)//3 for a in T[start:])])
houses=spec['houses']
# Each shop occupies the ORIGINAL lower sash, not the neighbouring door. No signs outside the lot.
names=['霧生書房','日の出茶舗','町の修理室','若葉薬局','トワ洋裁','青庭写真館']
col=['496e73','93684d','62696b','617d70','856d78','4c626f']
paint=['caab74','ab8e64','b2a396','b3b6a2','c8afaa','b1bebd']
winx=[]
for i,h in enumerate(houses):
 a=first();lo,hi=h['bounds'];x=h['x']; z=lo[2]
 # Original lower-window x-centres follow its measured sash, not a guessed repeated grid.
 lower=[(wl,wh)for wl,wh,lit in old['windows'] if lo[0]+.18<wl[0]<hi[0]-.14 and wl[1]<2];assert len(lower)==1
 wcenter=float((lower[0][0][0]+ lower[0][1][0])*.5);winx.append(wcenter)
 # Fitted sign and its inset frame.
 wy=3.12; ww=2.38;wh=.48
 box((wcenter,wy,z-.171),(ww+.15,wh+.10,.167),'625f54')
 box((wcenter,wy-.27,z-.249),(ww+.18,.046,.085),paint[i])
 front(wcenter-ww/2,wcenter+ww/2,wy-wh/2,wy+wh/2,z-.258,col[i],11+i,i)
 # Real shallow display: an open upper glass transom with a back, soffit, jambs and sill;
 # distinct, readable objects immediately in front of the glass, not a baked storefront photograph.
 xx=wcenter;g=z-.30; wi=1.85 if i in(0,2,5)else 1.67
 box((xx,1.82,z-.155),(wi+.14,1.86,.20),'6f6b5d')
 front(xx-wi/2,xx+wi/2,.99,2.64,g+.019,'b39972' if i in(0,1,4) else '71827f',6 if i in(0,4) else 5,.84)
 for u in (-1,1):
  box((xx+u*(wi/2+.013),1.80,g-.016),(.067,1.71,.127),paint[i])
 for yy in (1.00,2.35,2.64):
  box((xx,yy,g-.026),(wi+.12,.062,.132),paint[i])
 box((xx,1.02,g-.112),(wi+.16,.126,.252),'918b73')
 if i==0:
  for j,(tone,dy) in enumerate([('bb7f64',.37),('a6ab86',.46),('d2b78b',.39),('8999a1',.52)]):
   xxj=xx-.63+j*.38;box((xxj,1.10+dy/2,g-.076),(.28,dy,.051),tone);box((xxj,1.15+dy*.63,g-.107),(.17,.028,.009),'d6cbb5')
  box((xx,1.72,g-.083),(wi-.10,.055,.14),'ae9976')
  for j in range(9): box((xx-.66+j*.154,1.88+(j%3)*.025,g-.075),(.084+(j%2)*.022,.27+(j%3)*.053,.112),['83958e','b69d80','9b7c70'][j%3])
 elif i==1:
  for j in range(4):box((xx-.55+j*.355,1.29,g-.081),(.225,.40,.136),['8b8560','b5ad7a','7e8b6d','aa9273'][j]);box((xx-.55+j*.355,1.48,g-.081),(.245,.055,.15),'c5b38b')
  for j in range(4):
   u=xx-.62+j*.406;front(u,u+.29,2.11,2.50,g-.071,'7d896f',7,j*.24)
 elif i==2:
  for j in range(6):
   xxj=xx-.67+j*.235;bar((xxj,1.86,g-.06),(xxj+(.09 if j%2 else -.06),2.08+(j%3)*.05,g-.06),.048,'acb0a3')
  box((xx,1.50,g-.065),(wi-.15,.11,.17),'82766b')
  for j in range(3):box((xx-.58+j*.49,1.22,g-.080),(.40,.22,.12),'99927e')
 elif i==3:
  front(xx-.60,xx+.62,1.12,2.16,g-.058,'98a8a0',9);box((xx,1.66,g-.073),(.16,.58,.03),'e0d9bb');box((xx,1.68,g-.076),(.52,.16,.034),'e0d9bb')
 elif i==4:
  for j in range(5):
   xxj=xx-.56+j*.26;box((xxj,1.33+(j%2)*.05,g-.089),(.245,.43+(j%2)*.09,.12),['a79188','bec1ae','a0a6b8','c4ad95','aa939e'][j])
  bar((xx-.60,2.18,g-.06),(xx+.58,2.18,g-.06),.042,'938875')
  front(xx-.41,xx-.02,1.85,2.16,g-.082,'bfb09d',7,1)
 elif i==5:
  for j in range(3):
   u=xx-.54+j*.51;py=1.81+(.20 if j==1 else 0);box((u,py,g-.063),(.41,.54,.047),'baaa8d');front(u-.153,u+.153,py-.203,py+.203,g-.09,['899fa2','a59a87','919779'][j],9); front(u-.13,u+.13,py-.16,py-.12,g-.093,'c4bdaa',9)
 # Half-width work awnings on alternate shops. Do not widen the actual route.
 if i in(0,1,4):
  ztop=z-.20; zout=z-.67; ya=2.895;yb=2.74;aw=wi+.39
  for j in range(5):
   x0=xx-aw/2+j*aw/5;x1=x0+aw/5
   cloth=[('73918e','aeb3a1'),('a98063','b99f80'),None,None,('9f8990','b7a6a5')][i][int(j in(0,4))]
   quad([(x0,ya,ztop),(x1,ya,ztop),(x1,yb,zout),(x0,yb,zout)],cloth,9)
   front(x0,x1,yb-.095,yb,zout,cloth,9)
  for e in(-1,1):bar((xx+e*aw*.43,yb-.26,z-.12),(xx+e*aw*.43,yb-.02,zout+.035),.049,'746f63')
 finish(a,'shop '+names[i])
# Two different occupied attic silhouettes on existing second-floor structures; old first-floor slab
# and gable alignments are the plinths, never a floating stack. Keep the other four as two-storey buildings.
for i,left,right,frontdz,backdz,base,high,gap,tone,tile in [(3,-2.70,2.67,1.03,6.35,5.90,8.45,1.11,'c8b99f','637175'),(5,-2.42,2.45,.60,5.20,6.07,8.12,.52,'adbbb2','5b7275')]:
 a=first();h=houses[i]; x=h['x'];z=h['bounds'][0][2];x0=x+left;x1=x+right;zf=z+frontdz;zb=z+backdz;c=(x0+x1)/2
 box((c,(base+high)/2,(zf+zb)/2),(x1-x0,high-base,zb-zf),tone,2 if i==5 else 0,.85)
 frame(c-.98,high-.69,zf,1.07,.84,1,False,True,i);frame(c+.85,high-.69,zf,1.17,.84,0,True,i==3,7+i)
 old['side_window'](x1,zf+(zb-zf)*.56,high-.72,.92,.83,0,.78)
 roof(c,(x1-x0)/2+.17,zf,zb,high,high+gap,tile,i==5,tone,'6e756c',.87)
 if i==3:
  box((c,high-.09,zf-.105),(x1-x0+.23,.13,.20),'827b68')
  for q in(-1,1):
   box((c+q*1.92,high-.66,zf-.064),(.104,1.16,.134),'a0957e')
 else:
  box((c,high-.06,zf-.117),(x1-x0+.17,.11,.22),'798b83')
 finish(a,'occupied attic on existing lot '+str(i))
# Non-traversable retained garden, framed by gap x9.32..11.45; start behind both buildings.
# All exposed tall plinths extend from the original ground, not a suggestion of a new street/door.
a=first()
for j,(x0,x1,z0,z1,y) in enumerate([(9.46,11.36,13.81,14.48,.80),(9.48,12.12,14.48,15.65,1.15),(9.50,13.10,15.65,17.27,1.54),(9.53,15.75,17.27,18.12,1.77)]):
 xc=(x0+x1)/2;zc=(z0+z1)/2
 box((xc,y/2,zc),(x1-x0,y,z1-z0),'989785',10)
 box((xc,y+.04,zc),(x1-x0+.045,.08,z1-z0+.042),'aaab93')
# Balustrade and a small garden bench boundary, well inland; no tread or open route.
for x in(9.77,10.41,11.05):box((x,.98,13.95),(.065,.34,.071),'7b8175')
bar((9.74,1.137,13.95),(11.08,1.137,13.95),.059,'858c7c')
finish(a,'retained garden behind original gap')
for r in spec['roofSkinsBack']:
 a=first();x=r['x'];z=r['z'];y=r['shellY']
 # Only dress measured upper storey; original doors/frames below retained.
 zs=z-.14; col0='aeb2a1' if x<0 else 'a1a8ac'
 box((x,y-.22,zs),(7.66,.13,.21),col0)
 # The eastern house owns a deep upper verandah; the western one retains its original quiet roof.
 if x>0:
  box((x+.14,y-1.94,z-.24),(5.52,.13,.55),'98978c',10)
  for k in range(12):box((x-2.49+k*.48,y-1.61,z-.445),(.049,.56,.052),'78847d')
  bar((x-2.54,y-1.32,z-.445),(x+2.83,y-1.32,z-.445),.082,'9ca59b')
  for k in(-1,1):
   u=x+k*1.78;frame(u,y-1.0,z-.02,1.14,1.22,2,k==1,True,14+k)
 else:
  frame(x-1.91,y-1.35,z-.095,1.63,1.20,1,False,True,18)
 finish(a,'rear roof house '+str(x))
mat=np.concatenate(T).astype('<f4');assert len(mat)%3==0; assert np.isfinite(mat).all()
# Indexed packing; coordinates to 1 mm relative to x=-16m, exact normals quantized to 1/127.
# Source linear colors restored from sRGB8 to avoid banding in dark tones.
rec=np.zeros(len(mat),dtype=np.dtype([('xyz','<u2',3),('n','i1',3),('srgb','u1',3),('kind','u1'),('misc','i1')],align=False))
scaled=(mat[:,:3]-[-16,0,0])*1000
assert scaled.min()>-1 and scaled.max()<65535
rec['xyz']=np.rint(scaled).clip(0,65535);rec['n']=np.rint(mat[:,3:6]*127);rec['srgb']=np.rint(np.maximum(0,mat[:,6:9])**(1/2.2)*255)
rec['kind']=np.rint(mat[:,9]);rec['misc']=np.rint(np.clip(mat[:,10],-1,1)*100)
uniq,inds=np.unique(rec,return_inverse=True);assert len(uniq)<65536 and uniq.dtype.itemsize==14
buf=uniq.tobytes()+inds.astype('<u2').tobytes()
# Single-channel crisp letterpress signs shared across six local meshes, grown from readable actual names.
atlas=Image.new('L',(256,384),0)
draw=ImageDraw.Draw(atlas)
for i,n in enumerate(names):
 ff=ImageFont.truetype(str(Path(os.environ.get('SHOUJO_FACADE_FONTS','/usr/share/fonts/opentype/noto'))/('NotoSerifCJK-Bold.ttc' if i in(0,1,5) else 'NotoSansCJK-Bold.ttc')),38,index=0)
 draw.text((128,64*i+30),n,fill=242,font=ff,anchor='mm',stroke_width=0)
# trim bytes to nibble precision for signs (atlas still has 16 smooth coverage levels).
a8=np.asarray(atlas,dtype='u1').reshape(-1)//16;alpha=((a8[0::2]<<4)|a8[1::2]).tobytes()
def b64(by):return base64.b64encode(by).decode()
out=f"// Generated by build-night.py from unchanged official street.glb.\nexport const facadeVertices={len(uniq)}, facadeGeometry='{b64(buf)}', facadeInk='{b64(alpha)}', shopCentres={json.dumps([round(x,4)for x in winx])};\n"
(SRC/'packed-facades.ts').write_bytes(out.encode('utf-8'))
spec.update(tris=len(mat)//3,verticesBeforeIndex=len(mat),gpuVertices=len(uniq),packedBytes=len(buf),bounds=[mat[:,:3].min(0).tolist(),mat[:,:3].max(0).tolist()],signs=names,original5914Matched=True,newGroups=addparts,geometrySHA256=hashlib.sha256(buf).hexdigest(),highestNewRoofByLot=[7.47,7.28,6.92,9.56,7.48,8.64]); Path('night-geometry.json').write_text(json.dumps(spec,ensure_ascii=False,indent=2),encoding='utf-8')
print('NEW',len(mat)//3, len(uniq),len(buf),spec['geometrySHA256'])
