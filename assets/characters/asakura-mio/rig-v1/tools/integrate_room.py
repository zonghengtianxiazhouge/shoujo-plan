"""Append Mio's weighted model to the two existing apartment scenes."""

import argparse
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector


STANDING_POINT = (-0.36, 1.20, 0.022)
STANDING_YAW = math.radians(10.0)
SCENES = ('Mio_Day', 'Mio_Night')


def add_shared_collection(name):
    coll = bpy.data.collections.new(name)
    for scene_name in SCENES:
        bpy.data.scenes[scene_name].collection.children.link(coll)
    return coll


def point_camera(camera, target):
    camera.rotation_euler = (Vector(target) - camera.location).to_track_quat('-Z', 'Y').to_euler()


def add_character_camera():
    cam_data = bpy.data.cameras.new('Mio__Character_Full_Body')
    cam_data.type = 'PERSP'
    cam_data.lens = 34.0
    cam_data.clip_start = 0.05
    cam_data.passepartout_alpha = 0.92
    cam = bpy.data.objects.new(cam_data.name, cam_data)
    bpy.data.collections['Mio__Cameras'].objects.link(cam)
    cam.location = (0.32, -1.95, 1.20)
    point_camera(cam, (-0.24, 1.20, 0.785))
    return cam


def character_anchor(collection):
    anchor = bpy.data.objects.new('Mio__Character_Position', None)
    anchor.empty_display_type = 'PLAIN_AXES'
    anchor.empty_display_size = 0.22
    collection.objects.link(anchor)
    return anchor


def append_character(rig_file, collection, anchor):
    with bpy.data.libraries.load(str(rig_file), link=False) as (available, wanted):
        wanted.objects = list(available.objects)
        wanted.actions = list(available.actions)
    loaded = {obj for obj in wanted.objects if obj is not None}
    armatures = [obj for obj in loaded if obj.type == 'ARMATURE']
    if len(armatures) != 1:
        raise ValueError(f'Expected one character armature, found {[obj.name for obj in armatures]}')
    rig = armatures[0]
    weighted = {obj for obj in loaded if obj.type == 'MESH' and any(
        mod.type == 'ARMATURE' and mod.object == rig for mod in obj.modifiers
    )}
    if not weighted:
        raise ValueError('No mesh carries the character armature modifier')
    character = {rig, *weighted, *rig.children_recursive}
    for obj in tuple(character):
        parent = obj.parent
        while parent and parent in loaded:
            character.add(parent)
            parent = parent.parent
    for obj in character:
        collection.objects.link(obj)
    for obj in character:
        if obj.parent is None:
            obj.parent = anchor
    for action in wanted.actions:
        if action is not None:
            action.use_fake_user = True
    return rig, weighted


def use_character_clip(scene, rig, gesture_frame):
    action = rig.animation_data.action if rig.animation_data else None
    if action is None:
        raise ValueError('The character has no active demonstration action')
    start, end = map(round, action.frame_range)
    scene.frame_start, scene.frame_end = start, end
    scene.frame_preview_start, scene.frame_preview_end = start, end
    scene.use_preview_range = False
    scene.render.fps, scene.render.fps_base = 24, 1.0
    scene.timeline_markers.new('Standing', frame=start)
    if gesture_frame is not None:
        scene.timeline_markers.new('Lift arm and turn head', frame=gesture_frame)
    scene.timeline_markers.new('Bend knee', frame=61)
    scene.timeline_markers.new('Return', frame=end)


def configure_shadows(scene, blockers):
    primary = {'Mio__Morning_sun', 'Mio__Window_soft_light', 'Mio__Room_bounced_fill',
               'Mio__Moonlight', 'Mio__Night_window', 'Mio__Night_ambient'}
    scene.eevee.use_shadows = True
    scene.eevee.shadow_ray_count = 3
    scene.eevee.shadow_step_count = 8
    scene.world.use_sun_shadow = False
    for light in (obj for obj in scene.objects if obj.type == 'LIGHT'):
        light.data.use_shadow = light.name in primary
        if light.data.use_shadow:
            light.light_linking.blocker_collection = blockers


def add_night_desk_bounce(character):
    data = bpy.data.lights.new('Mio__Desk_bounce_character', 'AREA')
    data.shape, data.size, data.energy = 'DISK', 1.65, 34.0
    data.color, data.use_shadow = (1.0, 0.77, 0.60), False
    light = bpy.data.objects.new(data.name, data)
    bpy.data.collections['Mio__NightLights'].objects.link(light)
    light.location = (-1.72, -0.70, 1.50)
    light.rotation_euler = (Vector((-0.36, 1.20, 1.20)) - light.location).to_track_quat('-Z', 'Y').to_euler()
    light.light_linking.receiver_collection = character


def set_day_view(camera, rig, start_frame):
    day = bpy.data.scenes['Mio_Day']
    for name in SCENES:
        scene = bpy.data.scenes[name]
        scene.camera = camera
        scene.frame_set(start_frame)
    bpy.context.window.scene = day
    view = bpy.context.view_layer
    for obj in view.objects:
        if obj.select_get():
            obj.select_set(False)
    rig.select_set(True)
    view.objects.active = rig
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == 'VIEW_3D' and area.spaces.active.region_3d:
                space = area.spaces.active
                space.region_3d.view_perspective = 'CAMERA'
                if screen == bpy.data.screens.get('Layout'):
                    space.region_3d.view_camera_zoom = 15
                    space.shading.type = 'MATERIAL'
                    space.shading.use_scene_lights = True
                    space.shading.use_scene_world = True
    bpy.context.view_layer.update()


def render_view(scene, filepath, width, samples):
    bpy.context.window.scene = scene
    render = scene.render
    render.engine = 'BLENDER_EEVEE_NEXT'
    render.resolution_x = width
    render.resolution_y = round(width * 9 / 16)
    render.resolution_percentage = 100
    render.image_settings.file_format = 'PNG'
    render.image_settings.color_mode = 'RGB'
    render.image_settings.color_depth = '8'
    render.filepath = str(filepath)
    scene.eevee.taa_render_samples = samples
    bpy.context.view_layer.update()
    bpy.ops.render.render(write_still=True, scene=scene.name)


def main():
    opts = argparse.ArgumentParser()
    opts.add_argument('--rig', required=True, type=Path)
    opts.add_argument('--out', required=True, type=Path)
    opts.add_argument('--rest', type=int, default=1)
    opts.add_argument('--wave', type=int)
    opts.add_argument('--previews', type=Path)
    opts.add_argument('--width', type=int, default=1280)
    opts.add_argument('--samples', type=int, default=32)
    args = opts.parse_args(sys.argv[sys.argv.index('--') + 1:])
    bpy.context.preferences.filepaths.save_version = 0
    bpy.context.window.scene = bpy.data.scenes['Mio_Day']
    collection = add_shared_collection('Mio__Character')
    anchor = character_anchor(collection)
    rig, meshes = append_character(args.rig.resolve(), collection, anchor)
    anchor.location = STANDING_POINT
    anchor.rotation_euler.z = STANDING_YAW
    camera = add_character_camera()
    set_day_view(camera, rig, args.rest)
    for name in SCENES:
        scene = bpy.data.scenes[name]
        configure_shadows(scene, collection)
        use_character_clip(scene, rig, args.wave)
    add_night_desk_bounce(collection)
    bpy.ops.file.pack_all()
    args.out.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(args.out.resolve()), compress=True)
    print('Integrated', rig.name, 'with', [obj.name for obj in meshes], str(args.out), flush=True)
    if args.previews:
        args.previews.mkdir(parents=True, exist_ok=True)
        day = bpy.data.scenes['Mio_Day']
        day.frame_set(args.rest)
        render_view(day, args.previews / 'mio_apartment_standing.png', args.width, args.samples)
        if args.wave is not None:
            day.frame_set(args.wave)
            render_view(day, args.previews / 'mio_apartment_gesture.png', args.width, args.samples)


if __name__ == '__main__':
    main()
