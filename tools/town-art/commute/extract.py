"""Read the R44f parcel and R45 author placements in Blender background mode. No save or render."""
import hashlib
import sys
from collections import defaultdict
from pathlib import Path

import bpy
import numpy as np


def attributes(seq, key, width, dtype='f'):
    data = np.empty(len(seq) * width, dtype)
    seq.foreach_get(key, data)
    return data.reshape(-1, width)


def mesh(output, o, key, ratio=1.):
    # One decimated prototype per actual scanned shoot; keep each original planting transform.
    if ratio < 1.:
        mod = o.modifiers.new('Commute preview reduction', 'DECIMATE')
        mod.ratio = ratio
        mod.use_collapse_triangulate = True
        o = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
    m = o.data
    m.calc_loop_triangles()
    corners = attributes(m.loop_triangles, 'loops', 3, 'i')
    triangles = attributes(m.loop_triangles, 'vertices', 3, 'i')
    uv = attributes(m.uv_layers.active.data, 'uv', 2)
    output[key + 'pos'] = attributes(m.vertices, 'co', 3)
    output[key + 'uv'] = uv[corners]
    output[key + 'idx'] = triangles
    output[key + 'world'] = np.array(o.matrix_world)
    print(key, len(m.vertices), len(triangles), flush=True)
    if key == 'soil':
        output['tint'] = attributes(m.color_attributes['ECO / measured macro pigment'].data, 'color', 4)
        output['cover'] = attributes(m.color_attributes['ECO / root litter coverage'].data, 'color', 4)


def understorey(output, collection):
    groups = defaultdict(list)
    for o in collection.objects:
        if o.type != 'MESH':
            continue
        if o.name.endswith('_wood_original'):
            mesh(output, o, 'framework_' + o.name)
        elif o.data.name.startswith('True_shrub_04_intact_tip_'):
            groups['shrub_04_' + o.data.name[-1]].append(o)
        elif o.name.startswith('R44e understorey'):
            name = o.name.split('• ')[1]
            groups[name + '_' + o.data.name.replace('.', '_')].append(o)
    for name, batch in sorted(groups.items()):
        shoot = name.startswith('shrub_04_')
        if shoot:
            # Only the original scan envelope and axes are needed for the new broadleaf sprigs.
            output[name + 'pos'] = attributes(batch[0].data.vertices, 'co', 3)
        else:
            mesh(output, batch[0], name, .56)
        transforms = np.array([np.array(o.matrix_world) for o in batch])
        if shoot:
            # Retain the three independently modelled frameworks and the exact shoot attachment.
            transforms[:, 2, 3] -= np.array([o.parent.matrix_world.translation.z for o in batch])
            output[name + 'base'] = np.array([o.parent.matrix_world.translation[:2] for o in batch])
        output[name + 'roots'] = transforms


def main(root, destination=None):
    root = Path(root)
    dest = Path(destination) if destination else root
    dest.mkdir(exist_ok=True, parents=True)
    # Run only the verified author placement pass and never the subsequent save/render code.
    ref = (root / 'refine_parcel_b.py').read_bytes()
    if hashlib.sha256(ref).hexdigest() != '4a28fd962b17a790c21b0754fff013c9b1179de992aee97e71059657c01519d2':
        raise ValueError('Expected the registered R45b placement script from the R45c handoff.')
    exec(compile(ref.decode().split('# Save editable')[0], 'R45-parcel', 'exec'), {})
    bpy.context.view_layer.update()
    output = {}
    for c in bpy.data.collections:
        if c.name.startswith('00 • Four'):
            for o in c.objects:
                mesh(output, o, o.name)
        if c.name.startswith('Sample 00'):
            mesh(output, c.objects[0], 'soil')
        if c.name.startswith(('R45b •', '00 • 北', 'Windrows • 0')):
            output[c.name.split(' ')[0]] = np.array([[*o.location, *o.scale] for o in c.objects])
        if c.name.startswith('08 •'):
            understorey(output, c)
    prefixes = ('volunteer-', 'ecology-dirt-', 'ecology-sparse-grass-', 'fern_02-', 'nettle_plant-', 'shrub_03-')
    for img in bpy.data.images:
        if img.name.startswith(prefixes):
            (dest / (img.name + '.raw')).write_bytes(img.packed_file.data)
    np.savez(dest / 'nature.npz', **output)


if __name__ == '__main__':
    main(*sys.argv[sys.argv.index('--') + 1:])
