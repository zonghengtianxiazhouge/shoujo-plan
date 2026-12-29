"""Short, swept garden grass. After roads, courts and cycle have been baked,
call nature.lawn.lawn(asset) in the garden exporter before asset.save().
Only sample the active grass triangles. Author the cut leaves in the same
local frame as the field, then instance them at measured world heights.
"""
import json
import struct
from pathlib import Path

import cv2
import numpy as np

from .gltf import ORIGIN, local, transform
from .meadow import UP, TAU, direction, sod_blades
from .soil import margin, mix


DATA = Path(__file__).resolve().parents[4] / 'assets' / 'life3d'
TURF = {'GardenLawn', 'GardenEdge', 'GardenLawnCourt'}
PAVING = {'GardenGravel', 'GardenLawnStone', 'GardenMasonry', 'GardenTrim',
          'GardenMulch', 'LaneAsphalt', 'LaneAsphaltEdge', 'KerbConcrete',
          'KerbDrainage', 'CastIron', 'YardAggregate', 'YardPaving', 'YardMasonry', 'YardCedar',
          'CourtPath', 'CourtMasonry', 'CourtSteel', 'CourtAsh'}
# New house plots. Take footpaths and the actual bicycle shelter from CourtPath.
RESERVED = ((-227.50, -173.60, -209.50, -165.00), (-210., -143.80, -200., -137.50))


def surfaces(file):
    """Read only the static, packed surface batches of roads/mesh.py."""
    with file.open('rb') as stream:
        magic, version, _, length, _ = struct.unpack('<5I', stream.read(20))
        assert magic == 0x46546c67 and version == 2
        doc = json.loads(stream.read(length))
        stream.read(8)
        base = stream.tell()

        def read(view, offset=0, dtype='u1'):
            v = doc['bufferViews'][view]
            assert 'byteStride' not in v
            stream.seek(base + v.get('byteOffset', 0) + offset)
            return np.fromfile(stream, dtype=dtype, count=(v['byteLength']-offset)//np.dtype(dtype).itemsize)

        def array(key, width):
            a = doc['accessors'][key]
            kind = {5121:'u1', 5123:'<u2', 5125:'<u4', 5126:'<f4'}[a['componentType']]
            data = read(a['bufferView'], a.get('byteOffset', 0), kind)
            size = a['count']*(1 if a['type']=='SCALAR' else width)
            return data[:size].reshape(-1, width)

        for mesh in doc['meshes']:
            for p in mesh['primitives']:
                if file.name=='town.glb':
                    # Original flagstones stop at 3.533 m but roadSheet_apron
                    # connects them to the actual road, up to 5.37 m out.
                    if mesh['name'] not in ('roadSheet_lane','roadSheet_apron'):
                        continue
                    name='LaneAsphalt'
                else:
                    mat = doc['materials'][p['material']]
                    name = mat['name']
                    if name not in TURF and name not in PAVING:
                        continue
                attr = p['attributes']
                faces = array(p['indices'], 3)
                points = array(attr['POSITION'], 3)
                # Clamp tapered sod near a boundary. Test the baked colour
                # along the two worn earth tracks, retaining their bare cores.
                vigour = np.ones(len(points), dtype='f')
                if name == 'GardenEdge':
                    vigour = array(attr['COLOR_0'], 4)[:, 3].astype('f') / 255.
                elif name == 'GardenLawnCourt':
                    i = mat['pbrMetallicRoughness']['baseColorTexture']['index']
                    view = doc['images'][doc['textures'][i]['source']]['bufferView']
                    image = cv2.imdecode(read(view), cv2.IMREAD_COLOR)
                    image = cv2.GaussianBlur(image, (0, 0), 3.9)
                    uv = array(attr['TEXCOORD_0'], 2)
                    u,v = (uv*image.shape[1::-1]).astype('i').T
                    _,green,red = image[v,u].astype('f').T
                    vigour = mix((green-red+4.) / 22.)
                    del image
                yield name, np.column_stack([points, vigour])[faces]


def mulch(asset):
    """Keep the earth under the new hedges exposed, using the garden
    exporter's own geometry before it has been written to disk.
    """
    def read(key):
        a = asset.doc['accessors'][key]
        v = asset.doc['bufferViews'][a['bufferView']]
        kind = {5123:'<u2', 5125:'<u4', 5126:'<f4'}[a['componentType']]
        return np.frombuffer(asset.blob,kind,v['byteLength']//np.dtype(kind).itemsize,
                             offset=v['byteOffset']).reshape(-1,3)
    for mesh in asset.doc['meshes']:
        if mesh['name']=='GardenSoil':
            p = mesh['primitives'][0]
            pts = read(p['attributes']['POSITION'])
            yield pts[read(p['indices'])]


def samples(data, asset=None):
    """A tight exclusion stencil around kerbs, threshold slabs and flagstones."""
    origin = np.array([-242., -174.])
    ppu = 40.
    mask = np.ones((int(42*ppu), int(81*ppu)), 'u1')
    rng = np.random.default_rng(419614)
    def pixels(xz):
        return np.rint((xz-origin)*ppu).astype('i')

    fields = []
    if asset is not None:
        for tri in mulch(asset):
            for face in pixels(tri[:,:,[0,2]]):
                cv2.fillConvexPoly(mask,face,0)
    for file in ('commute-roads.glb', 'commute-courts.glb', 'commute-cycle.glb', 'town.glb'):
        for name, tri in surfaces(data/file):
            if name in TURF:
                fields.append(tri)
                continue
            floor = tri[tri[:,:,1].min(1) < .22]
            for face in pixels(floor[:,:,[0,2]]):
                cv2.fillConvexPoly(mask, face, 0)
    for left, top, right, bottom in RESERVED:
        p, q = pixels([[left, top], [right, bottom]])
        cv2.rectangle(mask, p, q, 0, -1)
    plan = json.loads((data/'plan.json').read_bytes())
    def block(x,z,w,d,yaw,v=0.):
        c,s = np.cos(yaw),np.sin(yaw)
        corners = np.array([[-1,-1], [1,-1], [1,1], [-1,1]]) * [w*.5,d*.5]
        cv2.fillConvexPoly(mask, pixels((corners+[0,v]) @ [[c,-s],[s,c]]+[x,z]), 0)

    for _,x,z,w,d,yaw in plan['blocks']:
        if -248.<x<-159. and -180.<z<-127.:
            block(x,z,w,d,yaw)
    # Existing walls, downspouts, the parked cycle and air-conditioning units
    # remain in the original town. Include its measured drive and front paths.
    for x,z,w,d,low,_,yaw in plan['walls']:
        if -197.<x<-161. and -174.<z<-133. and low<.12:
            block(x,z,w+.04,d+.04,yaw)
    for name,x,_,z,yaw in plan['items']:
        if -197.<x<-161. and -174.<z<-133.:
            # Home1Bend now has an offset rear threshold and a curved walk.
            # Its full gravel bed, drain, flags and kerb are in PAVING, so
            # only Home1East still needs an unpaved landing allowance.
            if name=='house1' and abs(x+187.53607)<.001:
                block(x,z,1.55,1.62,yaw,-8.67)
            elif name=='flagstones':
                # Carry the full slab width, including its bevel, across
                # the narrower apron to the already excluded road surface.
                block(x,z,1.59,5.85,yaw,2.9)
            elif name=='drive':
                block(x,z,2.81,6.13,yaw,2.61)
    clearance = cv2.distanceTransform(mask, cv2.DIST_L2, 5)/ppu
    tri = np.vstack(fields)
    a, b, c = tri.transpose(1,0,2)
    area = .5*np.abs((b[:,0]-a[:,0])*(c[:,2]-a[:,2])-(b[:,2]-a[:,2])*(c[:,0]-a[:,0]))
    # Jitter within the actual triangles. Every root takes its interpolated Y,
    # even across the 9 mm rise along the original house foundation.
    # Give the visible verges and service walk a little more coverage than
    # the far side of the rear gardens, where the surface mat carries the lay.
    close = ((a[:,2]<-142.)&(a[:,2]>-171.5)) | (a[:,0]<-228.9)
    bend = (a[:,0]>-196.5)
    rate = np.where(bend,np.where(close,42.,28.),np.where(close,72.,39.))
    rate = np.where(a[:,0]>-180.,29.,rate)
    n = (area*rate + rng.random(len(area))).astype('i')
    a, b, c = np.repeat(tri, n, axis=0).transpose(1,0,2)
    s, t = rng.random((2,len(a),1))
    u = np.sqrt(s)
    x, h, z, sod = ((1.-u)*a + u*((1.-t)*b + t*c)).T
    i,j = pixels(np.column_stack([x,z])).T
    gap = clearance[j,i]
    # The registered plot and the playable home retain their own groundcover.
    field = margin(x-ORIGIN[0], ORIGIN[2]-z)
    gap = np.minimum(gap, np.maximum(x+228.45, z+160.18))
    gap = np.minimum(gap, -field)
    bank = mix((gap-.062)/.284)
    wave = .54*np.sin(2.26*x+1.34*z)+.31*np.sin(3.2*z-1.01*x)+.22*np.sin(6.24*x-2.16*z)
    moisture = .54 + .4*wave + .17*np.sin(.79*x-1.44*z)
    # Leave an occasional tuft beside the mown verge, then lay the short
    # growth flatter in the trampled zone. Thin distant rows organically.
    cut = np.exp(-((x+208.25+.071*(z+152))/.74)**2)*np.clip((z+158)*.5,0,1)
    density = (.78+.22*wave)*(.81+.19*bank)*sod*(1.-.28*cut)
    keep = (gap > .074) & (sod > .26) & (rng.random(len(x)) < density)
    lay = -.76 + .63*np.sin(1.4*x-.94*z)+.37*np.cos(3.4*z+.71*x)+rng.normal(0,.46,len(x))
    vigor = np.clip(.87+.29*wave-.24*cut+.13*rng.standard_normal(len(x)),.57,1.28)
    rise = vigor*(.80+.51*bank)*(.55+.45*sod)
    # Leave one pixel of stencil uncertainty plus half a blade at the kerb.
    spread = np.minimum((gap-.034)/.17, rng.uniform(.94,1.31,len(x)))
    tone = np.clip(moisture + rng.normal(0,.26,len(x)),0.,1.)
    k = np.minimum(4, np.floor(tone*5.)).astype('i')
    k[(rng.random(len(x))<.078)&(bank>.46)] = 5
    return np.column_stack([x, h, z, k, lay, spread, rise])[keep]


def runners(g, pigment, seed):
    """Round over the lowest layer with creeping, flattened leaves."""
    rng = np.random.default_rng(seed)
    for j in range(6):
        a = j*2.4
        start = direction(a)*rng.uniform(.022,.084)-UP*.002
        axis = direction(a*.42+rng.normal(0,.68))
        side = np.cross(UP,axis)*rng.uniform(.005,.008)
        reach = axis*rng.uniform(.049,.081)
        mid = start+reach*.43+UP*rng.uniform(.022,.033)
        tip = start+reach+UP*rng.uniform(.011,.031)
        g.add([start,mid-side,mid+side,tip],[[0,1,2],[1,3,2]],
              np.array([.53,.92,.81,1.16])[:,None]*pigment)


def lawn(asset, data=DATA):
    patches = samples(data, asset)
    groups = [[] for _ in range(6)]
    for x,h,z,k,angle,s,rise in patches:
        p = local(x,z)
        p[2] = h-.001
        groups[int(k)].append(transform(p, angle, [s,s,rise]))
    material = asset.material('Lawn blades', rough=.93)
    colors = ((.228,.291,.083), (.189,.278,.072), (.166,.264,.072),
              (.142,.247,.069), (.129,.225,.064), (.173,.263,.067))
    for k,group in enumerate(groups):
        if group:
            g = sod_blades(69345+k,colors[k],k==5)
            runners(g,colors[k],781+k)
            g.emit(asset,'LawnBlades'+str(k),material,group,tilt=.72)
    return material
