"""Small glTF 2 writer for the commute parcel. Author in metres in the R44f frame."""
import io
import json
import struct
from pathlib import Path

import cv2
import numpy as np
from PIL import Image


# Blender XY -> game X,-Z, origin at the registered field centre.
R = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]])
ORIGIN = np.array([-223.30, 0., -145.20])


def unit(a):
    return a / np.maximum(1e-10, np.linalg.norm(a, axis=-1, keepdims=True))


def normals(points, faces):
    triangle = points[faces]
    vectors = np.cross(triangle[:, 1] - triangle[:, 0], triangle[:, 2] - triangle[:, 0])
    out = np.zeros(points.shape, dtype='f')
    for column in faces.T:
        np.add.at(out, column, vectors)
    short = np.linalg.norm(out, axis=1) < 1e-11
    out[short] = [0, 0, 1]
    return unit(out)


def local(world_x, world_z):
    return np.array([world_x - ORIGIN[0], ORIGIN[2] - world_z, 0.])


def transform(xyz, rotation=0., scale=1.):
    c, s = np.cos(rotation), np.sin(rotation)
    m = np.eye(4)
    m[:3, :3] = np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]]) * scale
    m[:3, 3] = xyz
    return m


def bleed(image):
    """Extend the nearest leaf colour into the transparent space in the atlas.
    Preserve the measured coverage at every texel. Dark fringes would otherwise
    appear when RGB and alpha are mip-filtered separately in the client.
    """
    w,h = image.size
    if min(w,h) <= 4:
        return image
    # Pillow downsamples RGBA with associated alpha. The reduced colour is a
    # weighted average of the visible samples, including at the outer margin.
    small = bleed(image.resize((w//2,h//2), Image.Resampling.BOX))
    bg = small.convert('RGB').resize((w,h), Image.Resampling.BILINEAR)
    alpha = image.getchannel('A')
    mask = alpha.point([0]+[255]*255)
    bg.paste(image.convert('RGB'), mask=mask)
    bg.putalpha(alpha)
    return bg


class Asset:
    def __init__(self, root):
        self.root = Path(root)
        self.src = np.load(self.root / 'nature.npz')
        self.doc = dict(asset={'version': '2.0', 'generator': 'Aoniwa / commute parcel'},
                        scene=0, scenes=[{'nodes': []}], nodes=[], meshes=[], materials=[],
                        images=[], textures=[], bufferViews=[], accessors=[])
        self.blob = bytearray()
        self.textures = {}
        self.triangles = 0

    def measured(self, key):
        p, i, t, m = [self.src[key + suffix] for suffix in ('pos', 'idx', 'uv', 'world')]
        uv = np.zeros((len(p), 2), dtype='f')
        uv[i] = t
        if not key.startswith('idleEdge_') and np.any(abs(uv[i] - t) > 1.e-6):
            # Keep UV seams even if the Blender decimator welded the corner positions.
            pairs = np.column_stack([i.ravel(), t.reshape(-1, 2)])
            keys, order = np.unique(pairs, axis=0, return_inverse=True)
            p, uv = p[keys[:, 0].astype('i')], keys[:, 1:]
            i = order.reshape(-1, 3)
        return p, i, uv, m

    def add(self, key, value):
        self.doc[key].append(value)
        return len(self.doc[key]) - 1

    def view(self, data):
        i = self.add('bufferViews', dict(buffer=0, byteOffset=len(self.blob), byteLength=len(data)))
        self.blob.extend(data)
        self.blob.extend(bytes(-len(self.blob) % 4))
        return i

    def attr(self, array, kind=5126, bounds=False):
        a = np.ascontiguousarray(array, dtype={5126: '<f4', 5125: '<u4', 5123: '<u2', 5121: 'u1'}[kind])
        assert np.isfinite(a).all()
        spec = dict(bufferView=self.view(a.tobytes()), componentType=kind, count=len(a),
                    type='SCALAR' if a.ndim == 1 else 'VEC' + str(a.shape[1]))
        if kind == 5121:
            spec['normalized'] = True
        if bounds:
            spec.update(min=a.min(0).tolist(), max=a.max(0).tolist())
        return self.add('accessors', spec)

    def texture(self, key, width=1024, alpha=False, bitmap=None, quality=90):
        if key in self.textures:
            return self.textures[key]
        if bitmap is None:
            with Image.open(self.root / (key + '.webp.raw')) as source:
                target = (width, round(width / source.width * source.height))
                bitmap = source.convert('RGBA' if alpha else 'RGB').resize(target, Image.Resampling.LANCZOS)
                if alpha:
                    bitmap = bleed(bitmap)
        out = io.BytesIO()
        if alpha:
            bitmap.save(out, 'PNG', compress_level=3)
        else:
            bitmap.save(out, 'JPEG', quality=quality, subsampling=0)
        image = self.add('images', dict(name=key, bufferView=self.view(out.getvalue()),
                                        mimeType='image/png' if alpha else 'image/jpeg'))
        ref = dict(index=self.add('textures', dict(source=image)))
        self.textures[key] = ref
        return ref

    def material(self, name, pigment=None, normal=None, strength=.68, rough=.8,
                 cutoff=0., blend=False, double=True, metal=0.):
        pbr = dict(metallicFactor=metal, roughnessFactor=rough)
        if pigment:
            pbr['baseColorTexture'] = pigment
        m = dict(name=name, pbrMetallicRoughness=pbr, doubleSided=double)
        if normal:
            m['normalTexture'] = dict(**normal, scale=strength)
        if cutoff:
            m.update(alphaMode='MASK', alphaCutoff=cutoff)
        if blend:
            m.update(alphaMode='BLEND')
        return self.add('materials', m)

    def plant_material(self, key, width=1024, woody=False):
        index = self.material(key, self.texture(key + '-pigment', width, not woody),
                              self.texture(key + '-physical', width, quality=86),
                              strength=.68 if woody else .4, rough=1.,
                              cutoff=0. if woody else .32)
        # R44f packs OpenGL normals in RGB and linear roughness in A.
        with Image.open(self.root / (key + '-physical.webp.raw')) as source:
            w = width // 2
            r = source.getchannel('A').resize((w, round(w * source.height / source.width)))
        # Maintain a matte cuticle while retaining the source's roughness variation.
        values = np.array(r, dtype='f')
        optical = np.clip((.36 + .63 * values / 255) * 255, 0, 255).astype('u1')
        packed = self.texture(key + '-surface', bitmap=Image.fromarray(optical), quality=89)
        self.doc['materials'][index]['pbrMetallicRoughness']['metallicRoughnessTexture'] = packed
        return index

    def mesh(self, name, material, p, i, color, uv=None, n=None, instances=None):
        positions = np.asarray(p)
        i = np.asarray(i).reshape(-1, 3)
        assert i.min() >= 0 and i.max() < len(positions)
        if n is None:
            n = normals(positions, i)
        p = positions @ R.T
        if instances is None:
            p += ORIGIN
        c = np.asarray(color)
        c = np.broadcast_to(c, (len(p), c.shape[-1]))
        if c.shape[1] == 3:
            # VEC4 bytes keep every vertex attribute aligned to a four-byte boundary.
            c = np.column_stack([c, np.ones(len(c))])
        attrs = {'POSITION': self.attr(p, bounds=True), 'NORMAL': self.attr(unit(n) @ R.T),
                 'COLOR_0': self.attr(np.clip(c * 255 + .5, 0, 255), 5121)}
        if uv is not None:
            attrs['TEXCOORD_0'] = self.attr(np.asarray(uv) * [1, -1] + [0, 1])
        primitive = dict(attributes=attrs, indices=self.attr(i.ravel(), 5123 if len(p) < 65535 else 5125),
                         material=material)
        node = dict(name=name, mesh=self.add('meshes', dict(name=name, primitives=[primitive])))
        if instances is not None:
            m = np.asarray(instances)
            translation = m[:, :3, 3] @ R.T + ORIGIN
            matrices = R @ m[:, :3, :3] @ R.T
            scales = np.linalg.norm(matrices, axis=1)
            rv = np.stack([cv2.Rodrigues(a)[0].ravel() for a in matrices / scales[:, None, :]])
            angle = np.linalg.norm(rv, axis=1, keepdims=True)
            rotation = np.hstack([rv * .5 * np.sinc(angle / (2 * np.pi)), np.cos(angle / 2)])
            node['extensions'] = {'EXT_mesh_gpu_instancing': {'attributes': {
                'TRANSLATION': self.attr(translation), 'ROTATION': self.attr(rotation),
                'SCALE': self.attr(scales)}}}
            self.doc['extensionsRequired'] = self.doc['extensionsUsed'] = ['EXT_mesh_gpu_instancing']
        self.doc['scenes'][0]['nodes'].append(self.add('nodes', node))
        tris = len(i) * (len(instances) if instances is not None else 1)
        self.triangles += tris
        print(name, len(p), 'verts,', tris, 'instanced triangles')

    def save(self, path):
        self.doc['buffers'] = [{'byteLength': len(self.blob)}]
        j = json.dumps(self.doc, separators=(',', ':')).encode()
        j += b' ' * (-len(j) % 4)
        destination = Path(path)
        tmp = destination.with_suffix('.glb.part')
        with tmp.open('wb') as f:
            f.write(struct.pack('<5I', 0x46546c67, 2, 28 + len(j) + len(self.blob), len(j), 0x4e4f534a))
            f.write(j)
            f.write(struct.pack('<II', len(self.blob), 0x004e4942))
            f.write(self.blob)
        tmp.replace(destination)
        print(destination, destination.stat().st_size, 'bytes,', self.triangles, 'instanced triangles')


class Geometry:
    """Batch small pieces with independent UVs and colour gradients."""
    def __init__(self):
        self.p, self.i, self.c, self.uv = [], [], [], []
        self.count = 0

    def add(self, points, faces, color, uv=None):
        p = np.asarray(points).reshape(-1, 3)
        self.p.append(p)
        self.i.append(np.asarray(faces).reshape(-1, 3) + self.count)
        self.c.append(np.broadcast_to(color, p.shape))
        if uv is not None:
            self.uv.append(np.asarray(uv))
        self.count += len(p)

    def emit(self, asset, name, material, instances=None, tilt=0.):
        p, i = np.vstack(self.p), np.vstack(self.i)
        n = normals(p, i)
        if tilt:
            n = unit(n * (1 - tilt) + [0., 0., tilt])
        asset.mesh(name, material, p, i, np.vstack(self.c), np.vstack(self.uv) if self.uv else None,
                   n, instances)
