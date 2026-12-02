"""Fresh-scene GLB import: verify scale, embedded image and sampled motion."""
import bpy
import json
import math
import sys
from pathlib import Path
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=args[0])
rigs = [o for o in bpy.context.scene.objects if o.type == "ARMATURE"]
all_meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
# Blender's glTF importer also creates an Icosphere in the hidden
# glTF_not_exported collection as a bone display shape. It is not asset geometry.
custom_shapes = {p.custom_shape for rig in rigs for p in rig.pose.bones if p.custom_shape}
meshes = [o for o in all_meshes if o not in custom_shapes]
for rig in rigs:
    rig.data.pose_position = "REST"
bpy.context.view_layer.update()
points = [obj.matrix_world @ Vector(v) for obj in meshes for v in obj.bound_box]
bounds = [[min(v[a] for v in points) for a in range(3)],
          [max(v[a] for v in points) for a in range(3)]]
report = {"file": Path(args[0]).name, "armatures_after_reimport": len(rigs),
          "meshes_after_reimport": len(meshes),
          "excluded_bone_display_helpers": [{"name": o.name,
              "collections": [c.name for c in o.users_collection],
              "all_collections_hidden_from_render": all(c.hide_render for c in o.users_collection)}
              for o in all_meshes if o in custom_shapes],
          "rest_bounds_blender_metres": bounds,
          "height_after_reimport_m": bounds[1][2] - bounds[0][2],
          "images": [{"name": im.name, "width": im.size[0], "height": im.size[1],
                       "has_data": im.has_data, "packed": bool(im.packed_file)}
                      for im in bpy.data.images if im.type == "IMAGE"], "motion_samples": []}
for rig in rigs:
    rig.data.pose_position = "POSE"
    for track in rig.animation_data.nla_tracks if rig.animation_data else []:
        track.mute = True
    if not rig.animation_data:
        rig.animation_data_create()
    for action in bpy.data.actions:
        if not any("pose.bones" in curve.data_path for curve in action.fcurves):
            continue
        rig.animation_data.action = action
        start, end = action.frame_range
        samples = []
        for fraction in [0, .25, .5, .75, 1]:
            bpy.context.scene.frame_set(int(round(start + (end - start) * fraction)))
            bpy.context.view_layer.update()
            coords = []
            for obj in meshes:
                evaluated = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
                coords.extend(tuple(evaluated.matrix_world @ v.co) for v in evaluated.data.vertices)
            samples.append(coords)
        displacement = max(math.dist(a, b) for sample in samples[1:] for a, b in zip(samples[0], sample))
        report["motion_samples"].append({"action": action.name, "frames": [start, end],
                                            "sampled_frames": 5,
                                            "maximum_vertex_displacement_m": displacement,
                                            "all_coordinates_finite": all(math.isfinite(c) for s in samples for v in s for c in v)})
report["reimport_checks_passed"] = bool(rigs and meshes and
    abs(report["height_after_reimport_m"] - 1.51) < .002 and report["images"] and
    all(im["has_data"] for im in report["images"]) and report["motion_samples"] and
    all(s["all_coordinates_finite"] and s["maximum_vertex_displacement_m"] > .001 for s in report["motion_samples"]))
Path(args[1]).write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(json.dumps(report, ensure_ascii=False, indent=2))
