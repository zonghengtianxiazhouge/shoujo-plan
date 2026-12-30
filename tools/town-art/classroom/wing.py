"""Recover the original school geometry in its local Y-up frame (+56, 0, -84).

Read one mesh directly from the project, without loading the whole town.
The classroom and exterior authors own disjoint sets of complete components.
"""
from pathlib import Path
import json
import struct

import numpy as np

DATA = Path(__file__).resolve().parents[3]/'assets/life3d'


def original(name):
    with (DATA/'town.glb').open('rb') as f:
        magic,version,_,length,_ = struct.unpack('<5I', f.read(20))
        assert magic==0x46546c67 and version==2
        gltf = json.loads(f.read(length))
        f.read(8)
        start = f.tell()

        def get(key):
            spec = gltf['accessors'][key]
            view = gltf['bufferViews'][spec['bufferView']]
            assert 'byteStride' not in view
            f.seek(start+spec.get('byteOffset',0)+view.get('byteOffset',0))
            kind = {5126:'<f4',5125:'<u4',5123:'<u2',5121:'u1'}[spec['componentType']]
            size = {'SCALAR':1,'VEC3':3,'VEC4':4}[spec['type']]
            raw = np.fromfile(f,kind,size*spec['count']).reshape(-1,size)
            return raw.astype('f')/np.iinfo(raw.dtype).max if spec.get('normalized') else raw

        mesh, = (m for m in gltf['meshes'] if m['name']==name)
        part, = mesh['primitives']
        a = part['attributes']
        return dict(p=get(a['POSITION']),tri=get(part['indices']).reshape(-1,3),
                    color=get(a['COLOR_0']),tag=get(a['_SURFACE']).ravel())


def parts(name):
    """Split at closed index intervals. Do not slice through boxes or returns."""
    data = original(name)
    p,tri = data['p'],data['tri']
    high = np.maximum.accumulate(tri.max(axis=1))
    low = np.minimum.accumulate(tri.min(axis=1)[::-1])[::-1]
    starts = np.r_[0,np.flatnonzero(high[:-1]<low[1:])+1]
    pieces = np.repeat(np.arange(len(starts)),np.diff(np.r_[starts,len(tri)]))
    lo = np.minimum.reduceat(p[tri].min(1),starts)
    hi = np.maximum.reduceat(p[tri].max(1),starts)
    data.update(piece=pieces,lo=lo,hi=hi,centre=(lo+hi)*.5)
    return data


def wing():
    """Boolean masks are indexed by triangle. Slabs belong to the interior.
    Preserve the top slab itself at 7.2 m, including the roof stair opening.
    """
    data = parts('schoolWing')
    x,y,z = data['centre'].T
    w,h,d = (data['hi']-data['lo']).T
    slab = (w>2.99)&(d>2.99)&(((abs(h-.206)<.001)&(abs((y+.104)/3.6-np.rint((y+.104)/3.6))<.001))|
                               ((abs(h-.012)<.001)&(abs(y/3.6-np.rint(y/3.6))<.001)))
    roof = ~slab&(y>7.192)
    joints = (w>79.72)&(d<.049)&(h<.016)
    outer = ~slab&~roof&~joints&((abs(x)>39.49)|(z>-.315)|(z< -13.613))
    i = data['piece']
    data.update(slab=slab[i], roof=roof[i], facade=outer[i], inside=~(outer|roof)[i])
    return data
