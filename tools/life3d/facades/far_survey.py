import json,numpy as np,struct,sys,hashlib
from collections import defaultdict
if len(sys.argv)<2:raise SystemExit('Supply the exact original street.glb file as the first argument.')
f=sys.argv[1]
buf=open(f,'rb').read()
assert hashlib.sha256(buf).hexdigest()=='176970f459fa241863b6a4fa23147e3a7cf4179f742c1bed2c2c767de7279133'
l=struct.unpack_from('<I',buf,12)[0];d=json.loads(buf[20:20+l])
def read(i):
 a=d["accessors"][i];v=d["bufferViews"][a["bufferView"]]
 ty={5120:'i1',5121:'u1',5123:'u2',5125:'u4',5126:'f4'}[a["componentType"]];n={"SCALAR":1,"VEC2":2,"VEC3":3,"VEC4":4}[a["type"]];m=np.dtype(ty).itemsize
 x=np.ndarray((a["count"],n),dtype=ty,buffer=buf,offset=28+l+v.get("byteOffset",0)+a.get("byteOffset",0),strides=(v.get("byteStride",m*n),m))
 if a.get("normalized"):return x.astype("f4")/(127 if ty=="i1" else 255 if ty=="u1" else 65535)
 return x
def mesh(name):
 p=next(m for m in d["meshes"]if m["name"]==name)["primitives"][0]
 ix=read(p["indices"]).reshape((-1,3))
 return {k:read(a)[ix]for k,a in p["attributes"].items()}
def surf(na,kind):
 t=mesh(na);P=t["POSITION"]; xyz=P.mean(1); T=t["COLOR_0"].mean(1)
 N=t["NORMAL"].mean(1)
 area=np.linalg.norm(np.cross(P[:,1]-P[:,0],P[:,2]-P[:,0]),axis=1)*.5
 plane=(P.max(1)-P.min(1))
 col=np.clip(T[:,:3],.0,1.)
 col=np.round(np.where(col<=.0031308,12.92*col,1.055*col**(1/2.4)-.055)*255).astype(int)
 cols=['%02x%02x%02x'%tuple(x)for x in col]
 ix=np.flatnonzero((xyz[:,0]<40)&(xyz[:,0]>-25)&(xyz[:,2]>4.4)&(xyz[:,2]<19)&(xyz[:,1]>.8)&kind(xyz,N,area,plane))
 oo={}
 for i in ix:
  lo,hi=P[i].min(0),P[i].max(0);k=tuple(np.r_[lo,hi].round(3))
  if k in oo:continue
  oo[k]=(lo,hi,area[i],cols[i])
 return list(oo.values())
if __name__=='__main__':
 for ma in ['Outside','LampCity','Studio','Scenery','Stucco']:
  print(ma,'front')
  for lo,hi,area,c in surf(ma,lambda p,n,a,v:(n[:,2]<-.80)&(v[:,2]<.02)&(a>.35)):print(lo.round(3),hi.round(3),round(area,3),c)
