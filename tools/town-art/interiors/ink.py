"""Carry forward authored captions, not complete legacy meshes.

These small reliefs are part of the original game's furniture, e.g. the four
grocery notes, the keyboard legend geometry and Shiori's two record jackets.
Read their geometry directly so no OS font or user-installed artwork is needed.
"""
from functools import lru_cache
import json
import struct

import numpy as np

from layout import ART


@lru_cache(maxsize=7)
def detail(key):
    name = {'notes':'fridge', 'legends':'studyTable', 'jackets':'listeningShelf'}.get(key,key)
    with (ART/'town.glb').open('rb') as stream:
        magic, version, size, length, _ = struct.unpack('<5I', stream.read(20))
        assert magic == 0x46546c67 and version == 2 and size > length
        doc = json.loads(stream.read(length))
        def read(k):
            a = doc['accessors'][k]
            v = doc['bufferViews'][a['bufferView']]
            assert 'byteStride' not in v
            stream.seek(28+length+v.get('byteOffset', 0)+a.get('byteOffset', 0))
            dtype = {5121:'u1', 5123:'<u2', 5125:'<u4', 5126:'<f4'}[a['componentType']]
            return np.frombuffer(stream.read(v['byteLength']), dtype).reshape(a['count'], -1)
        prim, = next(m['primitives'] for m in doc['meshes'] if m['name'] == name)
        xyz = read(prim['attributes']['POSITION'])
        rgb = read(prim['attributes']['COLOR_0'])
        assert rgb.dtype == np.uint16
        ix = read(prim['indices']).reshape(-1, 3)
    x, y, z = xyz.T
    if key == 'notes':
        sel = (z>.410)&(((abs(x)<.166)&(y>.68))|((x>.169)&(y>1.56)))
    elif key == 'legends':
        sel = (y>.74552)&(y<.7464)&(abs(x+.105)<.148)&(abs(z+.045)<.071)
    elif key=='jackets':
        sel = y>1.37
    else:
        # Preserve only the actual inlaid name, never old backing boards.
        sel = (abs(x-.862)<.2)&(abs(y-1.694)<.088)&(z>.2177)&(z<.2301)
    ix = ix[sel[ix].all(1)]
    assert len(ix) == {'notes':5150, 'legends':7136, 'jackets':2720,
                       'room':1220, 'chinatsu-home':1968, 'rina-home':1208, 'shiori-home':844}[key], key
    return xyz[ix].astype(float), rgb[ix, :3].mean(1)/65535


def preserve(q, key):
    positions, tints = detail(key)
    # Glyph strokes are quantised to float32 after their survey transform.
    # Remove any stroke triangles that collapse below the actual storage grid.
    world = np.asarray([q.at]) + positions @ np.array([q.x, q.y, q.z])
    p = world.astype(np.float32)
    w = np.cross(p[:, 1]-p[:, 0], p[:, 2]-p[:, 0])
    n = np.cross(positions[:, 1]-positions[:, 0], positions[:, 2]-positions[:, 0])
    safe = (w*(n @ np.array([q.x, q.y, q.z]))).sum(1)>1.e-26
    assert safe.sum() > .98*len(safe)
    for tri, col in zip(positions[safe].tolist(), tints[safe].tolist()):
        q.face(tri, tuple(col), 'satin' if key=='room' or key.endswith('-home') else 'fabric')
