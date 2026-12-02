"""Read-only Blender inspection of the saved character .blend."""
import bpy
import json
import math
import sys
from pathlib import Path

args = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.open_mainfile(filepath=args[0])
armatures = [o for o in bpy.data.objects if o.type == "ARMATURE"]
meshes = [o for o in bpy.data.objects if o.type == "MESH"
          and any(m.type == "ARMATURE" for m in o.modifiers)]
report = {"file": Path(args[0]).name, "blender": bpy.app.version_string,
          "armature_count": len(armatures), "rigged_mesh_count": len(meshes),
          "armatures": [], "meshes": [], "images": [], "actions": []}
for arm in armatures:
    report["armatures"].append({"name": arm.name, "bones": len(arm.data.bones),
                                "deform_bones": sum(b.use_deform for b in arm.data.bones),
                                "constraints": sum(len(p.constraints) for p in arm.pose.bones),
                                "bone_names": [b.name for b in arm.data.bones]})
for obj in meshes:
    obj.data.calc_loop_triangles()
    rig = next(m.object for m in obj.modifiers if m.type == "ARMATURE")
    deform_names = {b.name for b in rig.data.bones if b.use_deform}
    deform_groups = {g.index for g in obj.vertex_groups if g.name in deform_names}
    sums = [sum(g.weight for g in v.groups if g.group in deform_groups) for v in obj.data.vertices]
    counts = [sum(g.weight > 1e-6 for g in v.groups if g.group in deform_groups) for v in obj.data.vertices]
    report["meshes"].append({"name": obj.name, "vertices": len(obj.data.vertices),
                              "polygons": len(obj.data.polygons), "triangles": len(obj.data.loop_triangles),
                              "UV_layers": len(obj.data.uv_layers), "vertex_groups": len(obj.vertex_groups),
                              "unweighted_vertices": sum(s < 1e-6 for s in sums),
                              "max_weight_sum_error": max((abs(s - 1) for s in sums), default=0),
                              "weights_finite": all(math.isfinite(s) for s in sums),
                              "maximum_influences": max(counts, default=0),
                              "shape_keys": list(obj.data.shape_keys.key_blocks.keys()) if obj.data.shape_keys else []})
for img in bpy.data.images:
    if img.type == "IMAGE" and img.source == "FILE":
        report["images"].append({"name": img.name, "size": list(img.size),
                                  "packed": bool(img.packed_file), "has_data": img.has_data})
for action in bpy.data.actions:
    report["actions"].append({"name": action.name, "frames": list(action.frame_range),
                               "curves": len(action.fcurves)})
report["structural_checks_passed"] = bool(armatures and meshes and all(
    m["unweighted_vertices"] == 0 and m["max_weight_sum_error"] < 0.001 and m["weights_finite"]
    for m in report["meshes"]))
Path(args[1]).write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(json.dumps({k: v for k, v in report.items() if k not in ["armatures"]}, ensure_ascii=False, indent=2))
