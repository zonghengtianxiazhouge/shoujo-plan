"""Independent checks of the delivered GLB bytes (not the Blender scene)."""
import io
import json
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image

COMPONENTS = {5120: "i1", 5121: "u1", 5122: "<i2", 5123: "<u2", 5125: "<u4", 5126: "<f4"}
WIDTHS = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def inspect(path):
    data = Path(path).read_bytes()
    magic, version, declared_size = struct.unpack_from("<4sII", data)
    assert magic == b"glTF" and version == 2 and declared_size == len(data)
    offset, document, blob = 12, None, b""
    while offset < len(data):
        size, kind = struct.unpack_from("<II", data, offset)
        payload = data[offset + 8:offset + 8 + size]
        if kind == 0x4E4F534A:
            document = json.loads(payload)
        elif kind == 0x004E4942:
            blob = payload
        offset += 8 + size
    assert document is not None

    def accessor(index):
        acc = document["accessors"][index]
        assert "sparse" not in acc, "Sparse accessors need separate validation"
        view = document["bufferViews"][acc["bufferView"]]
        dtype = np.dtype(COMPONENTS[acc["componentType"]])
        width = WIDTHS[acc["type"]]
        stride = view.get("byteStride", width * dtype.itemsize)
        base = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
        arr = np.ndarray((acc["count"], width), dtype=dtype, buffer=blob,
                         offset=base, strides=(stride, dtype.itemsize)).copy()
        if acc.get("normalized") and dtype.kind in "iu":
            arr = arr.astype(np.float64) / np.iinfo(dtype).max
        return arr

    skins = document.get("skins", [])
    meshes = document.get("meshes", [])
    report = {"file": Path(path).name, "bytes": len(data), "glTF_version": version,
              "skin_count": len(skins), "mesh_count": len(meshes),
              "skins": [], "primitives": [], "animations": [], "images": []}
    for skin in skins:
        matrices = accessor(skin["inverseBindMatrices"])
        report["skins"].append({"name": skin.get("name"), "joint_count": len(skin["joints"]),
                                "inverse_bind_matrices_finite": bool(np.isfinite(matrices).all())})
    skin_by_mesh = {node["mesh"]: skins[node["skin"]] for node in document.get("nodes", [])
                    if "mesh" in node and "skin" in node}
    for mesh_id, mesh in enumerate(meshes):
        for primitive in mesh["primitives"]:
            attrs = primitive["attributes"]
            positions = accessor(attrs["POSITION"])
            record = {"mesh": mesh.get("name"), "vertices_after_UV_seams": len(positions),
                      "positions_finite": bool(np.isfinite(positions).all()),
                      "triangles": int(document["accessors"][primitive["indices"]]["count"] // 3)
                      if "indices" in primitive else int(len(positions) // 3),
                      "has_uv": "TEXCOORD_0" in attrs,
                      "has_skin_attributes": "WEIGHTS_0" in attrs and "JOINTS_0" in attrs}
            if record["has_skin_attributes"]:
                weights = np.concatenate([accessor(attrs[k]) for k in sorted(attrs) if k.startswith("WEIGHTS_")], axis=1)
                joints = np.concatenate([accessor(attrs[k]) for k in sorted(attrs) if k.startswith("JOINTS_")], axis=1)
                sums = weights.sum(axis=1)
                joint_count = len(skin_by_mesh[mesh_id]["joints"])
                active = weights > 1e-6
                record.update({"weights_finite": bool(np.isfinite(weights).all()),
                               "unweighted_vertices": int((sums < 1e-6).sum()),
                               "max_weight_sum_error": float(np.abs(sums - 1).max()),
                               "maximum_influences": int(active.sum(axis=1).max()),
                               "joint_indices_in_range": bool((joints[active] < joint_count).all())})
            report["primitives"].append(record)
    for animation in document.get("animations", []):
        times = [accessor(s["input"]) for s in animation["samplers"]]
        outputs = [accessor(s["output"]) for s in animation["samplers"]]
        report["animations"].append({"name": animation.get("name"), "channels": len(animation["channels"]),
                                     "time_start": float(min(t.min() for t in times)),
                                     "time_end": float(max(t.max() for t in times)),
                                     "values_finite": bool(all(np.isfinite(v).all() for v in outputs))})
    for image in document.get("images", []):
        item = {"name": image.get("name"), "embedded": "bufferView" in image}
        if "bufferView" in image:
            view = document["bufferViews"][image["bufferView"]]
            start = view.get("byteOffset", 0)
            raw = blob[start:start + view["byteLength"]]
            with Image.open(io.BytesIO(raw)) as im:
                item.update({"width": im.width, "height": im.height, "format": im.format})
        else:
            item["uri"] = image.get("uri")
        report["images"].append(item)
    report["checks_passed"] = bool(skins and all(
        p["positions_finite"] and p["has_uv"] and p["has_skin_attributes"]
        and p.get("weights_finite") and p.get("unweighted_vertices") == 0
        and p.get("max_weight_sum_error", 1) < 0.001 and p.get("joint_indices_in_range")
        for p in report["primitives"])
        and all(i["embedded"] for i in report["images"])
        and all(a["values_finite"] for a in report["animations"]))
    return report


if __name__ == "__main__":
    result = inspect(sys.argv[1])
    text = json.dumps(result, ensure_ascii=False, indent=2)
    if len(sys.argv) > 2:
        Path(sys.argv[2]).write_text(text + "\n", encoding="utf-8")
    print(text)
    sys.exit(0 if result["checks_passed"] else 1)
