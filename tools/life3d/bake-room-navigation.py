"""Rasterize the exact authored apartment's public walkable floor, not its artwork.
Dependencies: NumPy, SciPy, Pillow. Run from the exact game checkout after git LFS.
"""
from pathlib import Path
import hashlib, json, struct
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt

asset = Path("assets/life3d/places/room.glb")
source = asset.read_bytes()
sha = hashlib.sha256(source).hexdigest()
if sha != "5c380a234e77ee3f7cefb63f958f9f6b15109b819a44c1ffc9f59a916ee0ddb2":
    raise SystemExit("Wrong room geometry; recertify its paths before rebaking.")
length, typ = struct.unpack_from("<II", source, 12)
assert typ == 0x4e4f534a
doc = json.loads(source[20:20+length])
bin_at = 28 + length
def data(index, dims):
    a=doc['accessors'][index]
    b=doc['bufferViews'][a['bufferView']]
    dt=np.dtype({5126:"<f4",5125:"<u4",5123:"<u2",5121:"u1"}[a['componentType']])
    stride=b.get('byteStride',dt.itemsize*dims)
    off=bin_at+b.get('byteOffset',0)+a.get('byteOffset',0)
    return np.ndarray((a['count'],dims),dt,buffer=source,offset=off,strides=(stride,dt.itemsize))
def points():
    for n in doc['nodes']:
        name=n.get('name')
        if name in {'Outside','LampCity','RainWindow','SleepingDuvet','Ceiling','ClockHour','ClockMinute'}:
            continue
        assert not any(a in n for a in ('matrix','rotation','scale','children')), n
        for p in doc['meshes'][n['mesh']]['primitives']:
            v=data(p['attributes']['POSITION'],3) + np.array(n.get('translation',[0,0,0]))
            idx=data(p['indices'],1).reshape(-1,3)
            yield v[idx]
origin=(-2.475,-2.975)
step=.025
shape=(199,239)
radius=.18
pixels=lambda t:[((p[0]-origin[0])/step,(p[2]-origin[1])/step) for p in t]
floor=Image.new('L',shape)
body=Image.new('L',shape)
floor_draw=ImageDraw.Draw(floor)
body_draw=ImageDraw.Draw(body)
for ts in points():
    for t in ts:
        lo=t.min(axis=0);hi=t.max(axis=0)
        if hi[0] < origin[0] or hi[2] < origin[1] or lo[0] > origin[0]+shape[0]*step or lo[2] > origin[1]+shape[1]*step:
            continue
        if hi[1] >= -.03 and hi[1] <= .024 and hi[1]-lo[1] < .012:
            # Supports are near-flat triangles around the public floor height.
            floor_draw.polygon(pixels(t),fill=1)
        if hi[1]>.036 and lo[1]<1.47:
            # Conservative 2D projection of real triangles through the body band.
            body_draw.polygon(pixels(t),fill=1)
safe=np.asarray(floor).astype(bool) & (distance_transform_edt(~np.asarray(body).astype(bool))*step >= radius+step)
for ix in range(shape[0]):
    x=origin[0]+ix*step
    for iz in range(shape[1]):
        z=origin[1]+iz*step
        # No visible route is ever permitted across the western bath partition.
        if (x<-0.91 and z>=.90) or ix<2 or iz<2 or ix>=shape[0]-2 or iz>=shape[1]-2:
            safe[iz,ix]=False
def runs(row):
    edges=np.flatnonzero(np.diff(np.r_[False,row,False]))
    return [int(i) for i in edges]
data=[runs(row) for row in safe]
out=Path('src/life3d/room-walk-grid.ts')
out.write_text('/* Baked from the exact public floor and collision geometry; see tools/life3d/bake-room-navigation.py. */\n'
    f'export const roomWalkGrid={{asset:"{sha}",origin:{json.dumps(origin)},step:{step},width:{shape[0]},radius:{radius},rows:\n'
    + "[\n" +",\n".join(json.dumps(row,separators=(',',':')) for row in data)+
    "\n]};\n")
print('room',sha,'public floor cells',int(safe.sum()),'of',safe.size)
for n,(x,z) in {'tidy':(-1.5,-1.1),'bedding':(.66,-1.4),'privacy':(-1.56,.42),'desk':(-1.39,-1.66),
                   'table':(.72,.26),'bed':(1.13,-1.48),'living':(-1.987,-.29),'default':(-.32,-.93)}.items():
    ix=round((x-origin[0])/step);iz=round((z-origin[1])/step)
    print(n,x,z,'pass' if safe[iz,ix] else 'blocked')
