"""R10 decoration on the first six opposite lots only. Exact anchors from original GLB."""
import base64, json, math, hashlib
from pathlib import Path
import numpy as np
from far_survey import mesh, surf, d, buf
T=[]
def lin(c):
 return np.array(list(bytes.fromhex(c)),dtype=np.float32)**2.2/255**2.2
def quad(seq,c,k=9,opt=1):
 p=np.asarray(seq,dtype='f4')
 if p.shape!=(4,3):raise ValueError(p)
 n=np.cross(p[1]-p[0],p[2]-p[0]); mag=np.linalg.norm(n)
 if mag<1e-6:return
 tab=np.tile([*(n/mag),*lin(c),k,opt],(4,1))
 T.append(np.hstack((p,tab))[[0,1,2,0,2,3]].astype('<f4'))
def box(at,sz,c,k=9,opt=1):
 p=np.asarray(at); h=np.diag(sz)*.5
 for j in range(3):
  for s in (-1,1):
   o=p+h[j]*s;a=h[(j+1)%3];b=h[(j+2)%3]*s
   quad([o-a-b,o+a-b,o+a+b,o-a+b],c,k,opt)
def bar(A,B,w,c,k=9,opt=1):
 a,b=np.asarray(A),np.asarray(B)
 n=b-a;n=n/max(.00001,np.linalg.norm(n))
 X=np.cross(n,np.eye(3)[abs(n).argmin()]); X=X*w/2/np.linalg.norm(X);Y=np.cross(n,X)
 a0=[X,Y,-X,-Y,X]
 for x,y in zip(a0,a0[1:]):quad([a+x,a+y,b+y,b+x],c,k,opt)
def front(x0,x1,y0,y1,z,c,k,opt=1):
 quad([(x0,y0,z),(x0,y1,z),(x1,y1,z),(x1,y0,z)],c,k,opt)
def side(x,y0,y1,z0,z1,c,k,opt=1):
 quad([(x,y0,z0),(x,y1,z0),(x,y1,z1),(x,y0,z1)],c,k,opt)
def roof(x,a,z,b,h0,h1,c,metal,chip,trim,opt):
 # Roof replaces the visual skin only. Wrap both edges & soffits at real profiles.
 z0=z-.259;z1=b+.239;k=4 if metal else 3
 for s in (-1,1):
  e=x+a*s
  p=[(e,h0,z0),(e,h0,z1),(x,h1,z1),(x,h1,z0)]
  quad(p if s<0 else p[::-1],c,k,opt)
  bar((e,h0-.008,z0),(e,h0-.008,z1),.132,trim)
  bar((e,h0-.055,z0),(x,h1-.050,z0),.148,trim)
  bar((e,h0-.055,z1),(x,h1-.050,z1),.148,chip)
  quad([(e,h0-.09,z0),(e,h0-.09,z1),(e+.22*-s,h0-.09,z1),(e+.22*-s,h0-.09,z0)][::s],chip,9,opt)
 bar((x,h1+.028,z0-.033),(x,h1+.028,z1+.033),.135,c,k,opt)
 # Gable fills close the visible wedge, not a card visible through the edge.
 p=[(x-a,h0-.09,z0+.092),(x,h1,z0+.092),(x+a,h0-.09,z0+.092),(x+a-.01,h0-.092,z0+.092)]
 quad(p,chip,0,opt)
 p=[(x-a,h0-.09,z1-.092),(x,h1,z1-.092),(x+a,h0-.09,z1-.092),(x+a-.01,h0-.092,z1-.092)]
 quad(p[::-1],chip,0,opt)
 # Rain gutter and back edge: geometric silhouette, retained at distance.
 bar((x+a+.060,h0-.073,z0),(x+a+.060,h0-.073,z1),.103,'545c60')
 for h in (z0+.093,z1-.103):
  box((x+a+.049,h0-.072,h),(.131,.142,.128),'5d615d')
def frame(cx,y,z,ww,hh,profile,warm,curtain,seed):
 # Original pane @ z is left but fully occluded by a deeper visible pocket.
 x0,x1=cx-ww*.5,cx+ww*.5;y0,y1=y-hh*.5,y+hh*.5
 trim=['626463','817367','5d686f','484d4d'][profile]
 light=['a29986','b7a792','89969b','777e79'][profile]
 box((cx,y,z-.046),(ww+.087,hh+.072,.096),'333b43',9)
 edge=z-.141
 # Close against the original glazing panel: curtain geometry starts behind the proud trim.
 front(x0+.035,x1-.035,y0+.027,y1-.028,z-.100,'ac9070' if warm else '626f75',6 if warm else 5,(seed%9+.5)*.108)
 for s in (-1,1):
  xx=cx+s*ww*.49
  box((xx,y,edge),(.083,hh+.08,.112),trim)
  box((xx-s*.036,y,edge-.055),(.019,hh-.014,.014),light)
  zz=z-.106
  u0=x0+.037+(0 if s<0 else ww*(.72 if curtain else .82))
  u1=x1-.034 if s>0 else x0+ww*(.26 if curtain else .16)
  if curtain:front(u0,u1,y0+.038,y1-.038,zz,'b4a294' if warm else '969a95',7,1 if s>0 else -1)
 for yy in (y0+.022,y1-.019):
  box((cx,yy,edge),(ww+.045,.069,.108),trim)
  box((cx,yy-.036,edge-.060),(ww-.052,.013,.011),light)
 box((cx,y,edge),(.050,hh-.06,.106),trim)
 box((cx,y+hh*.04,edge+.012),(ww-.071,.042,.083),trim)
 box((cx,y0-.039,z-.196),(ww+.215,.066,.255),light)
 box((cx,y1+.065,z-.174),(ww+.174,.080,.209),trim)
 for s in (-1,1):box((cx+s*ww*.39,y0-.101,z-.149),(.070,.123,.113),trim)
def side_window(x,z,y,w,h,kind,opt):
 # A few side elevations are blank in the original, not all are given the same openings.
 front_x=x+.047
 side(front_x,y-h*.5,y+h*.5,z-w*.5,z+w*.5,'3d515c',5,opt)
 for zz in (z-w*.48,z+w*.48):
  box((x+.107,y,zz),(.152,h+.09,.065),'777d7d')
 for yy in (y-h*.48,y+h*.48):
  box((x+.107,yy,z),(.152,.063,w+.07),'777d7d')
 box((x+.11,y,z),(.15,.037,w-.06),'7d8584')
 box((x+.14,y-h*.52,z),(.258,.067,w+.15),'9d9b8d')
def service(x,z,y,kind):
 box((x+.17,y,z),(.36,.55,.89),'b6b2a7',2,.44)
 box((x+.359,y,z-.107),(.026,.412,.465),'667672')
 for j in range(7):
  dy=j*.051-.155
  box((x+.375,y+dy,z-.107),(.031,.013,.423),'989a8b')
 for side0 in (-1,1):
  bar((x+.04,y-.408,z+side0*.29),(x+.313,y-.26,z+side0*.29),.038,'6e7673')
 bar((x+.30,y+.137,z+.44),(x+.092,y+.425,z+.64),.043,'878e85')
 bar((x+.092,y+.425,z+.64),(x+.070,y+.423,z+.97),.031,'a3a59a')
# Wall dimensions are reconstructed from the broad, real planar triangles, not a by-eye proxy.
walls=surf('Stucco',lambda p,n,a,v:(n[:,2]<-.8)&(a>15)&(v[:,2]<.004))
homes=[r for r in walls if 5.9<r[0][2]<6.8 and abs(r[1][1]-6.1)<.01]
assert len(homes)==6,(len(homes),homes)
windows=[]
for name in ('Studio','LampCity'):
 for lo,hi,area,c in surf(name,lambda p,n,a,v:(n[:,2]<-.8)&(a>.8)&(a<.95)&(v[:,2]<.007)):
  if not(5.98<lo[2]<6.5 and .96<hi[0]-lo[0]<1.39 and abs(hi[1]-lo[1]-1.26)<.02):continue
  windows.append((lo,hi,name=="LampCity"))
windows=[r for r in windows if r[0][0]<36.4]
assert len(windows)==18,len(windows)
tones=[
 # front,return,lower skirting,color of thatched or seam sheet,fascia trim, roof height,roof material,facade material
 ('b3ac97','929286','919184','5c6471','596266',7.47,0,0),
 ('9faeae','7b9194','8f9090','5f7678','657373',7.28,1,2),
 ('b1a49b','a19891','87847c','677478','686e67',6.92,1,0),
 ('c9baa4','a59c8d','a6a090','646e71','716c62',7.75,0,0),
 ('acada2','8c926e','989c8a','5c686e','676862',7.48,1,2),
 ('aab8b3','829b93','818d83','677372','65746c',7.07,1,0),
]
measure=[]
for i,((lo,hi,area,_),t)in enumerate(zip(sorted(homes,key=lambda r:r[0][0]),tones)):
 x0,y0,z=map(float,lo);x1,y1,_=map(float,hi);x=(x0+x1)*.5;w=x1-x0;b=z+7
 face,returning,base,tile,trim,top,metal,fac=t
 assert abs(x-(-12+9*i))<.008
 # Walls are original exterior locations. Skim faces behind any existing props / trims.
 f=z-.012;right=x1+.012
 shade=(.93+i*.022)
 front(x0,x1,y0,6.08,f,face,fac,shade)
 side(right,y0,6.08,z,b,returning,fac,shade)
 # Local stone courses, base tile and rain drip break through the tall continuous plane.
 front(x0,x1,y0,.625,f-.002,base,10,1)
 side(right+.002,y0,.625,z,b,base,10,1)
 c=['a39b86','7d9193','aba394','b6ab99','969486','8ca59a'][i]
 front(x0,x1,2.78,3.23,f-.003,c,2 if i%2 else 0,1)
 side(right+.003,2.78,3.23,z,b,c,2 if i%2 else 0,1)
 box((x,3.176,z-.035),(w+.039,.068,.124),trim)
 box((x1+.045,3.176,z+3.5),(.113,.067,7.14),trim)
 # End grain trim, soffit, bent down pipe and brackets.
 box((x1-.015,3.08,z-.018),(.128,5.87,.113),'9d9b8b' if i%2 else '8a8d80')
 bx=x1-.24-(i%2)*.08;zDrain=z-.124
 bar((bx,6.043,z-.23),(bx,5.68,zDrain),.081,'666b68')
 bar((bx,5.68,zDrain),(bx,.47,zDrain),.074,'78827c')
 bar((bx,.47,zDrain),(bx,.289,z-.202),.075,'666d68')
 for yy in (1.09,2.15,3.76,5.12):
  box((bx,yy,zDrain+.025),(.117,.049,.108),'77786e')
 if i not in (2,5):
  roof(x,w*.5+.32,z,b,6.22,top,tile,metal,face,trim,shade)
 else:
  # Low parapet stays low, but staggered mass and a cap reveal real depth.
  box((x,6.12,z+3.5),(w+.38,.135,7.39),tile,4,shade)
  for zz in (z-.184,b+.184):box((x,6.24,zz),(w+.36,.24,.12),face)
  for xx in (x0-.16,x1+.16):box((xx,6.24,z+3.5),(.13,.24,7.25),face)
  box((x,6.382,z-.176),(w+.44,.045,.19),trim)
  z2=z+1.14+i*.09
  xx=x+.83-(i%3)*.34
  roofH=top-6.221-.073
  box((xx,6.221+roofH*.5,z2),(2.1,roofH,1.65),returning,2,shade)
  box((xx,top-.0365,z2),(2.25,.073,1.84),tile,4,shade)
  front(xx-.66,xx+.69,6.41,6.69,z2-.839,'546a6d',5,.53)
 # Visibly used homes. Only a couple of exterior windows emit muted amber.
 ws=[s for s in windows if x0+.18<s[0][0]<x1-.14]
 assert len(ws)==3,(x,len(ws))
 for j,(wl,wh,lit)in enumerate(ws):
  mid=(wl+wh)/2
  warm=lit and i in (1,3,4)
  frame(float(mid[0]),float(mid[1]),float(mid[2]),1.36,1.26,(i+j//2)%4,warm,(j+i)%3!=2,i*3+j)
 if i in (2,3):
  # Foundation slots and side sash are visible from the along-street camera.
  side_window(x1,z+3.55,4.53,.76+(i%2)*.233,1.18,0,.56)
  side_window(x1,z+5.11,2.31,.83,.85,0,.23)
  service(x1,z+1.97,2.33,i)
 if i==2:
  # One small lived-in balcony, with a folded faded cotton cloth. No repeat other lots.
  xc=x-.72
  box((xc,3.12,z-.46),(2.76,.148,.96),'a29a8b',10)
  box((xc,3.25,z-.846),(2.75,.085,.16),'79766c')
  for j in range(10):
   u=xc-1.29+j*.286
   box((u,3.72,z-.876),(.033,.88,.035),'6f7974')
  bar((xc-1.39,4.113,z-.87),(xc+1.39,4.113,z-.87),.061,'92958a')
  for q in (-1,1):
   v=xc+q*1.36
   bar((v,4.113,z-.885),(v,4.113,z-.09),.061,'92958a')
   bar((v,2.73,z-.046),(v,3.054,z-.533),.084,'72766d')
  u=xc-.26
  front(u-.372,u+.193,3.62,4.10,z-.903,'a7a398',7,.52)
  for q in [u-.35,u+.168]:
   box((q,4.103,z-.897),(.024,.056,.017),'ae9c7b')
 if i==3:
  # Timber bracket and slatted porch enclosure on lower side, not a new outward route.
  for j in range(10):
   box((x1+.074,1.55,z+.516+j*.15),(.115,1.36,.065),'8b806e')
  box((x1+.07,2.25,z+1.16),(.136,.089,1.57),'6b665c')
  box((x1+.07,.85,z+1.16),(.134,.084,1.57),'716f5f')
 if i in (0,2,4):
  zc=z+3.66
  ax=x-.26
  y=top if top>7 else 6.22
  bar((ax,y-.146,zc),(ax,y+1.03,zc),.047,'777b76')
  bar((ax,y+.96,zc-.62),(ax,y+.96,zc+.56),.032,'777b76')
  for j in range(4):
   zz=zc-.49+j*.257
   bar((ax-.22+j*.016,y+.965,zz),(ax+.21-j*.016,y+.965,zz),.021,'777b76')
 # Leave original planters alone: several footpads intersected the existing fence.
 measure.append(dict(x=round(x,3),bounds=[list(map(float,lo)),list(map(float,hi))],roofUpper=top,frontWindows=len(ws),siding=fac,roofSurface='seamed' if metal else 'tile'))
# Two existing second-row backs get only a light terracotta/zinc roof skin,
# so there is a silhouette beyond the first row. No expanded lots or road barriers.
back=[]
for lo,hi,a,c in surf('Outside',lambda p,n,a,v:(n[:,2]<-.8)&(a>18)&(v[:,2]<.004)):
 q=(float(lo[0])+float(hi[0]))*.5
 if abs(float(lo[2])-18.15)>.002 or min(abs(q+2),abs(q-16))>.01:continue
 w=float(hi[0]-lo[0]);shell=float(hi[1]);z=float(lo[2])
 hue,tab,delta=(('899386','71847a',.37)if q<0 else ('858a90','637581',.25))
 roof(q,w*.5+.342,z,z+7.70,shell+.072,shell+min(1.72,w*.205)+delta,hue,q>0,tab,'6d756f',.98)
 back.append({'x':int(round(q)),'shellY':round(shell,3),'z':round(z,3),'roofPeak':round(shell+min(1.72,w*.205)+delta,3)})
assert len(back)==2
# Keep the existing town boundary, hills, terrain and road.
mesh_data=np.concatenate(T).astype('<f4')
assert mesh_data.shape[0]//3<7500
spec=dict(verts=int(len(mesh_data)),tris=int(len(mesh_data)//3),encoding='interleaved float32-le position3 normal3 colourLinear3 kind1 value1',houses=measure,roofSkinsBack=back)
Path('far-geometry.bin').write_bytes(mesh_data.tobytes())
Path('far-geometry.json').write_text(json.dumps(spec,indent=2))
print(spec["verts"],spec["tris"],hashlib.sha256(mesh_data.tobytes()).hexdigest())
for h in measure:print(h["x"],h["bounds"],h["roofUpper"],h["frontWindows"])
