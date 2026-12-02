"""Render actual Blender-deformed QA poses in a neutral studio."""
import argparse
import bpy
import json
import math
import sys
from pathlib import Path
from mathutils import Matrix, Quaternion, Vector

p = argparse.ArgumentParser()
p.add_argument("--blend", required=True)
p.add_argument("--profile", required=True)
p.add_argument("--output", required=True)
p.add_argument("--poses", default="rest,arm_elbow,knee,head_turn,seated_stress")
args = p.parse_args(sys.argv[sys.argv.index("--") + 1:])
bpy.ops.wm.open_mainfile(filepath=args.blend)
scene = bpy.context.scene
rig = next(o for o in scene.objects if o.type == "ARMATURE")
profile = json.loads(Path(args.profile).read_text())
dest = Path(args.output)
dest.mkdir(parents=True, exist_ok=True)

scene.render.engine = "CYCLES"
scene.cycles.samples = 96
scene.cycles.use_denoising = False
scene.render.resolution_x = 700
scene.render.resolution_y = 900
scene.render.resolution_percentage = 100
scene.view_settings.view_transform = "Standard"
scene.view_settings.look = "None"
scene.view_settings.exposure = 0
scene.world = bpy.data.worlds.new("Review neutral world")
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs["Color"].default_value = (.65, .65, .65, 1)
scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = .7
for obj in scene.objects:
    if obj.type == "MESH":
        for material in obj.data.materials:
            if material and material.use_nodes:
                for node in material.node_tree.nodes:
                    if node.type == "BSDF_PRINCIPLED":
                        node.inputs["Roughness"].default_value = .78
                        node.inputs["Metallic"].default_value = 0

def aim(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()

def light(name, pos, energy, size):
    data = bpy.data.lights.new(name, "AREA")
    data.energy = energy
    data.shape = "DISK"
    data.size = size
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.location = pos
    aim(obj, (0, 0, .8))

light("Review key", (3, -4, 5), 350, 4.0)
light("Review fill", (-3, 4, 4), 300, 4.0)
bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, -.003))
ground = bpy.context.object
ground.name = "Review floor"
mat = bpy.data.materials.new("Review soft gray")
mat.diffuse_color = (.20, .21, .23, 1)
mat.use_nodes = True
mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (.20, .21, .23, 1)
mat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = .9
ground.data.materials.append(mat)

cam_data = bpy.data.cameras.new("Review camera")
cam_data.type = "ORTHO"
cam_data.ortho_scale = 1.84
camera = bpy.data.objects.new("Review camera", cam_data)
scene.collection.objects.link(camera)
scene.camera = camera

def reset():
    if rig.animation_data:
        rig.animation_data.action = None
        for track in rig.animation_data.nla_tracks:
            track.mute = True
    for bone in rig.pose.bones:
        bone.matrix_basis = Matrix.Identity(4)

for pose in args.poses.split(","):
    reset()
    test = profile["qa"][pose]
    for item in test.get("rotations_deg", []):
        bone = rig.pose.bones[item["bone"]]
        basis = bone.bone.matrix_local.to_quaternion()
        bone.rotation_mode = "QUATERNION"
        bone.rotation_quaternion = basis.inverted() @ Quaternion(Vector(item["axis"]).normalized(), math.radians(item["degrees"])) @ basis
    camera.location = (2.7, -4.8, 1.1)
    if pose == "rest":
        camera.location = (0, -5, 1.0)
    elif pose in {"knee", "seated_stress"}:
        camera.location = (4.5, -1.9, 1.05)
    aim(camera, (0, 0, .77))
    bpy.context.view_layer.update()
    scene.render.filepath = str(dest / (pose + ".png"))
    bpy.ops.render.render(write_still=True)
    print("REVIEW RENDER", pose, flush=True)
