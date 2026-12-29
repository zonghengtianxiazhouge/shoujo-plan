"""Metric hard-surface primitives and an embedded glTF writer for the route homes."""
import io
import json
import struct
from functools import lru_cache
from math import cos, sin, pi, sqrt

import numpy as np
from PIL import Image

X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)
O = (0, 0, 0)


def add(a, b):
    return (a[0]+b[0], a[1]+b[1], a[2]+b[2])


def sub(a, b):
    return (a[0]-b[0], a[1]-b[1], a[2]-b[2])


def mul(a, s):
    return (a[0]*s, a[1]*s, a[2]*s)


def dot(a, b):
    return a[0]*b[0]+a[1]*b[1]+a[2]*b[2]


def cross(a, b):
    return (a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0])


def unit(a):
    return mul(a, 1/sqrt(dot(a, a)))


@lru_cache(maxsize=1024)
def rgb(value):
    if isinstance(value, tuple):
        return value
    return tuple((v/12.92 if v <= .04045 else ((v+.055)/1.055)**2.4)
                 for v in ((value >> shift & 255)/255 for shift in (16, 8, 0)))


def tone(c, k):
    return mul(rgb(c), k)


# Material, microstructure, perceptual roughness, metalness, period (metres).
FINISH = {
    'wall': ('HomeLime', 'lime', .89, 0, 1.52),
    'stone': ('HomeStone', 'cast', .81, 0, 1.38),
    'metal': ('HomeMetal', 'zinc', .38, .38, 1.04),
    'enamel': ('HomeEnamel', 'zinc', .655, .067, 1.04),
    'wood': ('HomeCedar', 'cedar', .54, .025, 1.72),
    'clay': ('HomeTile', 'tile', .45, .08, 1.04),
    'fabric': ('HomeFabric', None, .92, 0, 1),
    'foliage': ('HomeFoliage', None, .82, 0, 1),
    'light': ('HomeLight', None, .88, 0, 1),
    'glass': ('HomeGlass', None, .093, .083, 1),
    # The parked car has its own smooth automotive finishes. No wall grain
    # or directional metal noise on its continuous blue body or window glass.
    'vanpaint': ('VanPaint', None, .273, .31, 1),
    'vantrim': ('VanTrim', None, .667, .02, 1),
    'vanglass': ('VanGlass', None, .074, .017, 1),
    'vansatin': ('VanSatin', None, .314, .52, 1),
    'vanlens': ('VanLens', None, .154, .225, 1),
    'vancloth': ('VanCloth', None, .886, 0, 1),
}


class Batch:
    def __init__(self):
        self.ids, self.vertices, self.indices = {}, [], []

    def face(self, vertices, normal, col, uv, shade):
        vi = []
        for p, t, a in zip(vertices, uv, shade):
            key = (*p, *normal, *t, *mul(col, a))
            i = self.ids.get(key)
            if i is None:
                i = len(self.vertices)
                self.ids[key] = i
                self.vertices.append(key)
            vi.append(i)
        for j in range(1, len(vi)-1):
            self.indices.extend((vi[0], vi[j], vi[j+1]))


class Frame:
    """Right-handed face coordinates. Local +Z always points to the street."""
    def __init__(self, batches=None, at=O, x=X, y=Y, z=Z):
        self.batches = {} if batches is None else batches
        self.at, self.x, self.y, self.z = at, x, y, z

    def vector(self, p):
        return add(add(mul(self.x, p[0]), mul(self.y, p[1])), mul(self.z, p[2]))

    def point(self, p):
        return add(self.at, self.vector(p))

    def local(self, pos, x=X, y=Y, z=Z):
        return Frame(self.batches, self.point(pos), self.vector(x), self.vector(y), self.vector(z))

    def yaw(self, pos, a):
        return self.local(pos, (cos(a), 0, -sin(a)), Y, (sin(a), 0, cos(a)))

    def tilt(self, pos, a):
        return self.local(pos, X, (0, cos(a), sin(a)), (0, -sin(a), cos(a)))

    def roll(self, pos, a):
        return self.local(pos, (cos(a), sin(a), 0), (-sin(a), cos(a), 0), Z)

    def face(self, pts, c, material='metal', *, shade=None, uv=None, grain='x'):
        normal = unit(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])))
        if uv is None and material == 'light':
            uv = [(.5,.5)]*len(pts)
        if uv is None:
            k = max(range(3), key=lambda i: abs(normal[i]))
            axes = ((2, 1), (0, 2), (0, 1))[k]
            if grain == 'y' and k != 1 or grain == 'z' and k == 1:
                axes = axes[::-1]
            scale = FINISH[material][4]
            uv = [(p[axes[0]]/scale, -p[axes[1]]/scale) for p in pts]
        if material not in self.batches:
            self.batches[material] = Batch()
        self.batches[material].face([self.point(p) for p in pts], self.vector(normal),
                                    rgb(c), uv, shade or [1]*len(pts))

    def blade(self, pts, c, shades, uv):
        """Smooth, double-sided lamina. One raised midrib and a curved perimeter."""
        batch=self.batches.setdefault('foliage',Batch())
        off=len(batch.vertices)
        center,*rim=pts
        normals=[unit(cross(sub(rim[j-1],center),sub(rim[j],center))) for j in range(len(rim))]
        mean=unit(tuple(sum(v[k] for v in normals) for k in range(3)))
        vn=[mean]+[unit(add(n,normals[(j+1)%len(rim)])) for j,n in enumerate(normals)]
        for xyz,n,a,t in zip(pts,vn,shades,uv):
            batch.vertices.append((*self.point(xyz),*self.vector(n),*t,*tone(c,a)))
        for j in range(len(rim)):
            batch.indices.extend((off,off+j+1,off+(j+1)%len(rim)+1))

    def patch(self, grid, c, material, uv=None):
        """Indexed fabric/ceramic sheet with continuous normals and ambient tint."""
        batch=self.batches.setdefault(material,Batch())
        color=rgb(c)
        rows,cols=len(grid),len(grid[0])
        offset=len(batch.vertices)
        for j in range(rows):
            for i in range(cols):
                du=sub(grid[j][min(cols-1,i+1)][0],grid[j][max(0,i-1)][0])
                dv=sub(grid[min(rows-1,j+1)][i][0],grid[max(j-1,0)][i][0])
                n=unit(cross(du,dv))
                xyz,shade=grid[j][i]
                tex=uv(xyz) if uv else (0,0)
                batch.vertices.append((*self.point(xyz),*self.vector(n),*tex,*mul(color,shade)))
                if i and j:
                    k=offset+j*cols+i
                    batch.indices.extend((k-cols-1,k-cols,k,k-cols-1,k,k-1))

    def plane(self, x, y, z, w, h, c, mat='metal', **kw):
        assert w > 0 and h > 0
        l, r, b, t = x-w/2, x+w/2, y-h/2, y+h/2
        self.face([(l, b, z), (r, b, z), (r, t, z), (l, t, z)], c, mat, **kw)

    def box(self, x, y, z, w, h, d, c, mat='metal', *, bevel=0, back=True, grain=None, shade=None):
        # Exposed edges are milled back from the true face, never drawn as lines.
        assert min(w, h, d) > 0
        a, b, c0, d0 = x-w/2, x+w/2, y-h/2, y+h/2
        e, f = z-d/2, z+d/2
        g = min(bevel, w*.45, h*.45, d*.80)
        sides = [(a, c0), (b, c0), (b, d0), (a, d0)]
        outer = [(a+g, c0+g), (b-g, c0+g), (b-g, d0-g), (a+g, d0-g)]
        front = [(u, v, f) for u, v in outer]
        start = [(u, v, e) for u, v in sides]
        mid = [(u, v, f-g) for u, v in sides]
        grain = grain or ('y' if h > max(w, d) else 'z' if d > w else 'x')
        self.face(front, c, mat, grain=grain, shade=shade)
        if back:
            self.face(start[::-1], c, mat, grain=grain)
        for i in range(4):
            j = (i+1) % 4
            # Contacts sit in shallow occlusion. Add only local edge shading:
            # direct shadows and broad lighting remain the client's job.
            rear, rim = (.71,.95) if not back else (.862,.989)
            self.face([start[i], start[j], mid[j], mid[i]], c, mat, grain=grain,
                      shade=[rear,rear,rim,rim])
            if g:
                self.face([mid[i], mid[j], front[j], front[i]], c, mat, grain=grain,
                          shade=[.92,.92,1.167,1.167])

    def section(self, x, y, z, w, yz, c, mat='metal', *, caps=True):
        """Extrude a convex counter-clockwise Y/Z section along X."""
        assert w > 0
        ends = [[(x+t*w, y+dy, z+dz) for dy, dz in yz] for t in (-.5, .5)]
        left, right = ends
        for i in range(len(yz)):
            self.face([left[i-1], left[i], right[i], right[i-1]], c, mat)
        if caps:
            self.face(left[::-1], c, mat)
            self.face(right, c, mat)

    def pipe(self, p, q, r, c, mat='metal', *, n=10, caps=True):
        direction = unit(sub(q, p))
        u = unit(cross(direction, X if abs(direction[0]) < .85 else Y))
        v = cross(direction, u)
        offsets = [add(mul(u, r*cos(j*2*pi/n)), mul(v, r*sin(j*2*pi/n))) for j in range(n)]
        l, m = [[add(a, d) for d in offsets] for a in (p, q)]
        for i in range(n):
            self.face([l[i-1], l[i], m[i], m[i-1]], c, mat)
        if caps:
            self.face(l[::-1], c, mat)
            self.face(m, c, mat)

    def rim(self, x, y, z, w, h, t, d, c, mat='metal', bevel=0):
        for s in (-1, 1):
            self.box(x+s*(w-t)/2, y, z, t, h, d, c, mat, bevel=bevel)
            self.box(x, y+s*(h-t)/2, z, w-t*2, t, d, c, mat, bevel=bevel)


def grain_maps(kind, n=512):
    """Original periodic albedo and tangent-space relief, neutral under any sky."""
    rng = np.random.default_rng({'lime': 501, 'cast': 502, 'zinc': 503, 'cedar': 504, 'tile': 505}[kind])
    y, x = np.mgrid[0:n, 0:n]/n

    def noise(w, h=None):
        h = h or w
        a = rng.standard_normal((h, w))
        # Explicitly wrap the four neighbours on both axes.
        ix, iy = (x*w).astype(int), (y*h).astype(int)
        dx, dy = x*w-ix, y*h-iy
        dx, dy = dx**2*(3-2*dx), dy**2*(3-2*dy)
        u, v = (ix+1) % w, (iy+1) % h
        return (1-dy)*((1-dx)*a[iy, ix]+dx*a[iy, u])+dy*((1-dx)*a[v, ix]+dx*a[v, u])

    base = .52*noise(4)+.32*noise(11)+.21*noise(25)+.16*noise(56)
    grit = .67*noise(111)+.38*noise(244)+.23*noise(n)
    if kind == 'cedar':
        knot = .24*noise(5, 8)+.08*noise(13, 16)
        ring = np.sin(2*pi*(y*52+1.15*base+.63*knot))
        fine = .55*noise(6, 223)+.32*noise(15, 307)
        pattern = .55*noise(3, 29)+.31*ring+.52*fine
        color = 228+19*pattern+5*grit
        height = .118*pattern+.05*grit
    elif kind == 'cast':
        pits = np.maximum(.0, noise(249)-1.55)+.4*np.maximum(0, noise(97)-1.98)
        color = 230+10*base+7*grit-37*pits
        height = .115*grit-.31*pits
    elif kind == 'lime':
        color = 246+4.7*base+4.8*grit
        height = .075*grit
    elif kind == 'tile':
        color = 237+11*base+4*grit
        height = .039*grit+.10*base
    else:
        color = 246+3.1*base+2*grit
        height = .016*grit
    normal = np.stack([(np.roll(height, 1, axis=1)-np.roll(height, -1, axis=1))*.5,
                       (np.roll(height, -1, axis=0)-np.roll(height, 1, axis=0))*.5,
                       np.ones_like(height)], -1)
    normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
    return (np.clip(color, 0, 255).astype('uint8'), np.rint((normal+1)*127.5).astype('uint8'))


class GLB:
    def __init__(self):
        self.doc = dict(asset={'version': '2.0', 'generator': 'Aoniwa / route residences'},
                        scene=0, scenes=[{'nodes': []}], nodes=[], meshes=[], images=[],
                        textures=[], samplers=[dict(magFilter=9729, minFilter=9987)],
                        materials=[], accessors=[], bufferViews=[])
        self.blob = bytearray()
        self.materials = {}

    def append(self, name, obj):
        seq = self.doc[name]
        seq.append(obj)
        return len(seq)-1

    def view(self, data):
        n = self.append('bufferViews', dict(buffer=0, byteOffset=len(self.blob), byteLength=len(data)))
        self.blob.extend(data)
        self.blob.extend(b'\0'*(-len(self.blob) % 4))
        return n

    def attr(self, a, code=5126, *, normalized=False, bounds=False):
        data = np.ascontiguousarray(a, dtype={5126: '<f4', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5121: 'u1'}[code])
        info = dict(bufferView=self.view(data.tobytes()), componentType=code, count=len(data),
                    type='SCALAR' if data.ndim == 1 else 'VEC'+str(data.shape[1]))
        if bounds:
            info.update(min=data.min(0).tolist(), max=data.max(0).tolist())
        if normalized:
            info.update(normalized=True)
        return self.append('accessors', info)

    def texture(self, pixels, label):
        buf = io.BytesIO()
        Image.fromarray(pixels).save(buf, 'PNG', compress_level=5)
        img = self.append('images', dict(name=label, mimeType='image/png', bufferView=self.view(buf.getvalue())))
        return dict(index=self.append('textures', dict(source=img, sampler=0)))

    def material(self, key):
        if key in self.materials:
            return self.materials[key]
        name, tex, rough, metal, _ = FINISH[key]
        mr = dict(metallicFactor=metal, roughnessFactor=rough)
        mat = dict(name=name, pbrMetallicRoughness=mr)
        if key=='enamel':
            # Painted aluminium shares only the microstructure with exposed metal.
            source=self.doc['materials'][self.material('metal')]
            mr['baseColorTexture']=source['pbrMetallicRoughness']['baseColorTexture']
            mat['normalTexture']=source['normalTexture']
        elif tex:
            a, n = grain_maps(tex, 256 if tex == 'zinc' else 512)
            mr['baseColorTexture'] = self.texture(a, name+'Color')
            mat['normalTexture'] = self.texture(n, name+'Relief')
            if tex in ('zinc','cedar','tile'):
                # Handled metal and sealed wood retain satin flecks. Keep this
                # field low-frequency and independent of the client's wetness.
                k=len(a)//128
                tone_map=a.reshape(128,k,128,k).mean((1,3))
                variance=np.clip((tone_map-tone_map.mean())*.004,-.059,.059)
                packed=np.full((128,128,3),255,dtype='uint8')
                packed[:,:,1]=np.rint((rough+variance)*255).astype('uint8')
                mr['roughnessFactor']=1
                mr['metallicRoughnessTexture']=self.texture(packed,name+'Finish')
        if key=='foliage':
            # A single small linear vein field shared by all the herb varieties.
            # Leaves do not use alpha cards or a distance-switched mesh.
            v,u=np.mgrid[0:128,0:128]/127
            t=np.abs(u-.5)
            spine=np.exp(-((t/.016)**2))*(1-.36*v)
            phase=np.abs((v*5.7-t*2.53+.14*np.sin(t*8)+.5)%1-.5)
            veins=np.exp(-((phase/.058)**2))*np.maximum(0,1-t*1.69)
            value=219+23*spine+13*veins+11*v+2*np.cos(57*u+9*v)
            mr['baseColorTexture']=self.texture(np.clip(value,0,255).astype('uint8'),'HomeLeafVein')
            mat['doubleSided']=True
        if key == 'vanglass':
            mat['alphaMode'] = 'BLEND'
            mat['doubleSided'] = True
            mr['baseColorFactor'] = [1, 1, 1, .27]
        if key == 'glass':
            mat['alphaMode'] = 'BLEND'
            mr['baseColorFactor'] = [1, 1, 1, .34]
        if key == 'light':
            # Soft local pools of light in lit rooms, driven by the town dusk setting.
            y,x=np.mgrid[0:128,0:128]
            r=((x-63.5)**2+(y-63.5)**2)/(63.5**2)
            profile=np.maximum(0,1-np.sqrt(r)*.99)**2
            glow=np.rint(255*profile**(1/2.2)).astype('uint8')
            mat['emissiveTexture']=self.texture(glow,'HomeDusk')
            mat['emissiveFactor'] = [.79, .48, .219]
        self.materials[key] = self.append('materials', mat)
        return self.materials[key]

    def house(self, root, position, yaw, frame):
        children = []
        for key, batch in frame.batches.items():
            vs = np.array(batch.vertices)
            assert np.isfinite(vs).all()
            assert np.allclose(np.linalg.norm(vs[:, 3:6], axis=1), 1)
            # Check final floating-point geometry, including smooth cloth normals.
            tri=np.asarray(batch.indices,dtype=np.uint32).reshape(-1,3)
            corners=vs[:,:3].astype('<f4')[tri]
            n=np.cross(corners[:,1]-corners[:,0],corners[:,2]-corners[:,0])
            assert np.all((n*vs[tri,3:6].mean(1)).sum(axis=1)>0), (root,key)
            if key=='glass':
                # The live mirror groups each pair of triangles into one pane.
                quads=tri.reshape(-1,6)
                assert (quads[:,0]==quads[:,3]).all() and (quads[:,2]==quads[:,4]).all()
                normals=vs[quads,3:6]
                assert np.allclose(normals,normals[:,:1])
            attrib = dict(POSITION=self.attr(vs[:, :3], bounds=True), NORMAL=self.attr(vs[:, 3:6]))
            if FINISH[key][1] or key in ('light','foliage'):
                attrib['TEXCOORD_0'] = self.attr(vs[:, 6:8])
            color = np.rint(np.clip(vs[:, 8:], 0, 1)*255)
            attrib['COLOR_0'] = self.attr(np.column_stack([color, np.full(len(color), 255)]), 5121, normalized=True)
            ix = self.attr(batch.indices, 5123 if len(vs) < 65535 else 5125)
            primitive = dict(attributes=attrib, indices=ix, material=self.material(key))
            name='HomeFoliage_'+root[4:] if key=='foliage' else root+'_'+key
            mesh = self.append('meshes', dict(name=name, primitives=[primitive]))
            children.append(self.append('nodes', dict(name=name, mesh=mesh)))
        node = self.append('nodes', dict(name=root, translation=position, children=children,
                                         rotation=[0, sin(yaw/2), 0, cos(yaw/2)]))
        self.doc['scenes'][0]['nodes'].append(node)

    def binary(self):
        self.doc['buffers'] = [{'byteLength': len(self.blob)}]
        manifest = json.dumps(self.doc, separators=(',', ':')).encode()
        manifest += b' '*(-len(manifest) % 4)
        return (struct.pack('<5I', 0x46546c67, 2, len(manifest)+28+len(self.blob), len(manifest), 0x4e4f534a)
                +manifest+struct.pack('<II', len(self.blob), 0x004e4942)+self.blob)
