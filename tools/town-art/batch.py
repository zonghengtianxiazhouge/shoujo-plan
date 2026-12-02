"""Pack world-space triangles into a handful of self-contained glTF primitives."""
import json
import struct

import numpy as np


def glb(batches, path, prints):
    extension = "KHR_mesh_quantization"
    scene = dict(asset=dict(version="2.0"), scene=0, scenes=[dict(nodes=[])],
                 extensionsUsed=[extension], extensionsRequired=[extension],
                 nodes=[], meshes=[], materials=[], buffers=[], bufferViews=[], accessors=[])
    data = bytearray()

    def view(a, stride=None):
        descriptor = dict(buffer=0, byteOffset=len(data), byteLength=a.nbytes)
        if stride:
            descriptor["byteStride"] = stride
        scene["bufferViews"].append(descriptor)
        data.extend(a.tobytes())
        data.extend(bytes(-len(data) % 4))
        return len(scene["bufferViews"]) - 1

    def accessor(buffer, count, component, shape, offset=0, **options):
        scene["accessors"].append(dict(
            bufferView=buffer, count=count, byteOffset=offset, componentType=component,
            type=shape, **options))
        return len(scene["accessors"]) - 1

    if prints:
        image = view(np.frombuffer(prints, dtype=np.uint8))
        scene["images"] = [dict(bufferView=image, mimeType="image/jpeg")]
        scene["textures"] = [dict(source=0)]

    triangles = 0
    for index, (name, corners) in enumerate(sorted(batches.items())):
        # Keep float positions: paper layers and stitching are often < 1 mm apart.
        uv = corners.shape[1] == 11
        fields = [("xyz", "<f4", 3), ("norm", "i1", 4), ("color", "u1", 4)]
        if uv:
            fields.append(("uv", "<f4", 2))
        verts = np.zeros(len(corners), dtype=fields)
        verts["xyz"] = np.round(corners[:, :3], 5)
        node = dict(name=name, mesh=index)
        if name in ("ClockHour", "ClockMinute"):
            lo, hi = verts["xyz"].min(axis=0), verts["xyz"].max(axis=0)
            pivot = (lo+hi)*.5
            pivot[1] = lo[1]
            verts["xyz"] -= pivot
            node["translation"] = pivot.tolist()
        elif name in ("CampusGateL", "CampusGateR"):
            node["translation"] = [-2.28 if name=="CampusGateL" else 2.28, 0, 106.91]
            verts["xyz"] -= node["translation"]
        verts["norm"][:, :3] = np.rint(np.clip(corners[:, 3:6], -1, 1) * 127)
        verts["color"][:, :3] = np.rint(np.clip(corners[:, 6:9], 0, 1) * 255)
        if uv:
            verts["uv"] = corners[:, 9:]
        # Weld only where attributes also match, preserving hard edges after batching.
        packed = verts.view(np.dtype(("V", verts.dtype.itemsize)))
        _, first, face = np.unique(packed, return_index=True, return_inverse=True)
        order = np.argsort(first)
        verts = verts[first[order]]
        face = np.argsort(order)[face]
        triangles += len(face) // 3

        size = len(verts)
        v = view(verts, verts.dtype.itemsize)
        attrs = dict(POSITION=accessor(v, size, 5126, "VEC3",
                                      min=verts["xyz"].min(axis=0).tolist(),
                                      max=verts["xyz"].max(axis=0).tolist()),
                     NORMAL=accessor(v, size, 5120, "VEC3", 12, normalized=True),
                     COLOR_0=accessor(v, size, 5121, "VEC3", 16, normalized=True))
        if uv:
            attrs["TEXCOORD_0"] = accessor(v, size, 5126, "VEC2", 20)
        small = size <= 65535
        indices = accessor(view(face.astype("<u2" if small else "<u4")), len(face),
                           5123 if small else 5125, "SCALAR")
        transparent = name in ("RainWindow", "Glass")
        scene["materials"].append(dict(
            name=name, doubleSided=True, alphaMode="BLEND" if transparent else "OPAQUE",
            pbrMetallicRoughness=dict(baseColorFactor=[1, 1, 1, .06 if transparent else 1],
                                      metallicFactor=0, roughnessFactor=.88)))
        if name.endswith("Print"):
            if not uv or not prints:
                raise ValueError(f"{path.stem}: {name} needs UVs and an embedded JPEG")
            scene["materials"][-1]["pbrMetallicRoughness"]["baseColorTexture"] = dict(index=0)
        primitive = dict(indices=indices, attributes=attrs, material=index)
        scene["meshes"].append(dict(name=name, primitives=[primitive]))
        scene["nodes"].append(node)
        scene["scenes"][0]["nodes"].append(index)
    scene["buffers"].append(dict(byteLength=len(data)))
    descriptor = json.dumps(scene, separators=(",", ":")).encode()
    descriptor += b" " * (-len(descriptor) % 4)
    with path.open("wb") as out:
        out.write(struct.pack("<4sIII4s", b"glTF", 2, len(descriptor) + len(data) + 28,
                              len(descriptor), b"JSON"))
        out.write(descriptor)
        out.write(struct.pack("<I4s", len(data), b"BIN\0"))
        out.write(data)
    print(f"{path.stem}: {len(batches)} batches, {triangles} triangles, {len(data)/1e6:.1f} MB", flush=True)
