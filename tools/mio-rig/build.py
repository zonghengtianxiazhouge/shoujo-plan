"""Upgrade the supplied V1 .blend without modifying it. Run inside Blender."""
from pathlib import Path
import sys

import bmesh
import bpy
from mathutils import Vector
import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE.parents[1] / "dist" / "rig"
sys.dont_write_bytecode = True
sys.path.insert(0, str(HERE))

import garment
import pigments
import portrait
from mio_pose import DIGITS, JOINTS, SIDES, finger_name, palm


def smooth(low, high, x):
    t = np.clip((x - low) / (high - low), 0, 1)
    return t*t*(3 - 2*t)


def components(edges, ids):
    """Disjoint surfaces, largest first; edge order is not significant."""
    adjacency = {i: [] for i in ids}
    for i, j in edges:
        if i in adjacency and j in adjacency:
            adjacency[i].append(j)
            adjacency[j].append(i)
    groups = []
    for i in ids:
        if i not in adjacency:
            continue
        members = [i]
        stack = adjacency.pop(i)
        while stack:
            j = stack.pop()
            if j in adjacency:
                members.append(j)
                stack.extend(adjacency.pop(j))
        groups.append(np.asarray(sorted(members)))
    return sorted(groups, key=len, reverse=True)


# Landmarks at the centre of each transverse section, in millimetres relative
# to the wrist. The thumbs are in different poses on the source mesh.
THUMBS = {
    "L": [(12,-21,-4), (32,-30,15), (50,-38,30), (68,-47,39)],
    "R": [(12,-21,-4), (35,-32,9), (56,-40,17), (76,-50,20)],
}
LANDMARKS = {
    "index": [(54,-20,-19), (84,-20,-16), (103,-19,-11), (120,-17,-8)],
    "middle": [(55,-5,-22), (85,0,-19), (105,3,-7), (124,5,2)],
    "ring": [(53,10,-17), (80,17,-10), (97,20,-1), (113,22,5)],
    "little": [(47,22,-13), (67,30,-9), (79,34,-5), (89,37,-4)],
}


def add_bones(rig):
    for name in ("Fingers.L", "Fingers.R", "Bend arcs"):
        rig.data.collections.new(name)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    bones = rig.data.edit_bones

    def add(name, a, b, parent, group, join=False):
        bone = bones.new(name)
        bone.head, bone.tail = a, b
        bone.parent = parent
        bone.use_connect = join
        for item in list(bone.collections):
            item.unassign(bone)
        rig.data.collections[group].assign(bone)
        return bone

    add("coat.hem", (.00335,-.12,.735), (.00335,-.12,.80), bones['hips'], 'Skirt')
    add("skirt.waist", (.00335,-.10,.79), (.00335,-.10,.845), bones['hips'], 'Skirt')
    for side in SIDES:
        for name in JOINTS:
            child = bones[f"{name}.{side}"]
            arc = add(f"arc.{child.name}", child.head, child.head.lerp(child.tail, .25),
                      child.parent, "Bend arcs")
            arc.roll = child.roll
        hand = bones['hand.'+side]
        for digit, points in {"thumb": THUMBS[side], **LANDMARKS}.items():
            points = np.asarray(points) @ np.asarray(palm(side)) * .001 + hand.head
            parent = hand
            for j in range(3):
                child = add(finger_name(digit,j,side), points[j], points[j+1], parent,
                            "Fingers."+side, join=j > 0)
                child.align_roll(palm(side)[2])
                parent = child
    bpy.ops.object.mode_set(mode='OBJECT')
    rig.data.collections["Bend arcs"].is_visible = False
    for side in SIDES:
        for bone in rig.data.collections["Fingers."+side].bones:
            bone.color.palette = "THEME08" if side == 'L' else "THEME02"


def weight_hand(rig, side, ids, v, edges, w):
    wrist = rig.data.bones["hand."+side].head_local
    p = (v[ids] - wrist) @ np.asarray(palm(side)).T * 1000
    # Seed each distal branch topologically; a joint shouldn't move an
    # adjacent fingertip even where two fingers are very close in space.
    a, b, c = p.T
    distal = (a > 66) | ((a > 57) & (b > 20)) | ((a > 45) & (b < -27) & (c > 3))
    tips = components(edges, ids[distal])
    assert len(tips) == 5, [len(i) for i in tips]
    tips.sort(key=lambda group: b[np.searchsorted(ids,group)].mean())
    label = np.full(len(ids), -1, dtype=int)
    for i, group in enumerate(tips):
        label[np.searchsorted(ids,group)] = i
    total = np.zeros(len(ids))
    for i, digit in enumerate(DIGITS):
        chain = np.asarray(THUMBS[side] if i == 0 else LANDMARKS[digit])
        delta = np.diff(chain,axis=0)
        unit = delta / np.linalg.norm(delta,axis=1)[:,None]
        bisect = np.vstack([unit[0], (unit[1:]+unit[:-1])*.5])
        at = np.einsum('nkd,kd->nk', p[:,None,:]-chain[:3], bisect)
        radial = np.linalg.norm(p-chain[0]-at[:,0,None]*unit[0],axis=1)
        # The skin between the knuckles shares weights. The thumb pad
        # wraps round the side of the palm rather than shearing off it.
        radius = (16, 9, 9, 8.5, 7)[i]
        near = 1-smooth(radius*.68, radius*1.55, radial)
        width = np.array((15 if i==0 else 12, 8, 7)) * (.76 if i==4 else 1)
        base, mid, tip = smooth(-width, width, at).T
        base *= np.where(label<0, near, label == i)
        total += base
        for j, factor in enumerate((1-mid, mid*(1-tip), mid*tip)):
            w[finger_name(digit,j,side)][ids] = base * factor
    for name in ("hand.", "forearm."):
        w[name+side][ids] *= np.maximum(0, 1-total)


def bind(rig, obj, v, edges, parts):
    names = [g.name for g in obj.vertex_groups]
    w = {b.name: np.zeros(len(v)) for b in rig.data.bones if b.use_deform}
    for i, vert in enumerate(obj.data.vertices):
        for g in vert.groups:
            w[names[g.group]][i] = g.weight
    x, y, z = v.T
    for side, ids in zip(SIDES, parts[4:6]):
        weight_hand(rig,side,ids,v,edges,w)
        # Shared wrist band under the ribbed cuff, easing into the palm.
        hand, arm = w["hand."+side], w["forearm."+side]
        band = smooth(-.034,.031,(v-rig.data.bones["hand."+side].head_local) @ palm(side)[0])
        sleeve = parts[0]
        shift = .35 * arm[sleeve] * band[sleeve]
        arm[sleeve] -= shift
        hand[sleeve] += shift
        for joint in JOINTS:
            child = rig.data.bones[f"{joint}.{side}"]
            a,b = w[child.parent.name],w[child.name]
            transfer = np.minimum(a,b)*(.87 if joint != "thigh" else .58)
            w[f"arc.{child.name}"] += 2*transfer
            a -= transfer
            b -= transfer
    ids = parts[3]
    lower = 1 - smooth(.681,.806,z[ids])
    front = smooth(.069,-.087,y[ids])
    left = smooth(-.043,.043,x[ids]-.00335)
    gather = smooth(.02,-.085,y[ids])
    w['hips'][ids] = (1-lower)*(1-gather)
    w['skirt.waist'][ids] = (1-lower)*gather
    for side, portion in [('L',left),('R',1-left)]:
        w["skirt.front."+side][ids] = lower*portion*front
        w["skirt.back."+side][ids] = lower*portion*(1-front)
    coat = np.concatenate([parts[i] for i in (0,18,19,20)])
    drape = smooth(.974,.742,z[coat])*smooth(.075,-.095,y[coat])
    for name in ("hips","spine"):
        portion = w[name][coat]*drape
        w["coat.hem"][coat] += portion
        w[name][coat] -= portion

    for group in (18, 19, 20):
        for column in w.values():
            column[parts[group]] = column[parts[group]].mean()

    # The source bake contains cardigan ghosts on the hidden waistband.
    # Re-use a clean swatch from the same pleat on the band and inner lining.
    fabric = set(parts[3])
    lining = set(parts[2])
    uv = obj.data.uv_layers.active.uv
    for poly in obj.data.polygons:
        first = poly.vertices[0]
        if (first in fabric and poly.center.z > .709) or (first in lining and poly.center.z > .634):
            for j in poly.loop_indices:
                index = obj.data.loops[j].vertex_index
                uv[j].vector = (.601+(z[index]-.745)*.025, .732+.016*x[index])

    # Taper only the hidden inner waist so the folded outer shell can pass
    # around the hip. The outer legs and both shoe soles are untouched.
    ids = parts[2]
    amount = .57*smooth(.59,.725,z[ids])
    centre = .00335 + .055*np.tanh((x[ids]-.00335)/.049)
    v[ids,0] += amount*(centre-x[ids])
    v[ids,1] += amount*(-.009-y[ids])
    v[ids,2] -= .39*np.maximum(z[ids]-.732,0)
    obj.data.vertices.foreach_set("co", v.astype(np.float32).ravel())

    obj.vertex_groups.clear()
    weights = np.array(list(w.values())).T
    weights[weights<1e-5] = 0
    order = np.argsort(-weights,axis=1,kind='stable')
    np.put_along_axis(weights,order[:,4:],0,axis=1)
    assert weights.sum(axis=1).min() > 0
    weights /= weights.sum(axis=1,keepdims=True)
    for name, column in zip(w, weights.T):
        group = obj.vertex_groups.new(name=name)
        for index in column.nonzero()[0]:
            group.add([int(index)],column[index],"REPLACE")


def refine_hands(rig, obj, bm, detail):
    edges = [e for e in bm.edges if e.link_faces and e.link_faces[0].material_index==detail]
    bmesh.ops.subdivide_edges(bm,edges=edges,cuts=1,use_grid_fill=True)
    hands = [pt for pt in bm.verts if pt.link_faces and pt.link_faces[0].material_index==detail]
    # Round the angular pads and eliminate spikes; pull back a little
    # after the positive passes to limit volume loss at the fingertips.
    for k in (.51,.54,.49,-.37,.51,.6,.56):
        bmesh.ops.smooth_vert(bm, verts=hands, factor=k,
                              use_axis_x=True, use_axis_y=True, use_axis_z=True)
    layer = bm.loops.layers.uv.active
    deform = bm.verts.layers.deform.active
    for pt in hands:
        weights = pt[deform]
        order = sorted(weights.keys(),key=weights.get,reverse=True)
        for index in order[4:]:
            del weights[index]
        total = sum(weights.values())
        for index in order[:4]:
            weights[index] /= total
    for side,s in SIDES.items():
        basis = palm(side)
        pads = {}
        for i,digit in enumerate(DIGITS):
            name = finger_name(digit,2,side)
            joint = rig.data.bones[name]
            axis = (joint.tail_local-joint.head_local).normalized()
            normal = -basis[1] if i==0 else -basis[2]
            u = normal.cross(axis).normalized()
            h = (.005,.0044,.0048,.0042,.0031)[i]
            pads[obj.vertex_groups[name].index] = (joint.tail_local - axis*h*1.48, axis, u, h)
        faces = {f for pt in hands if pt.co.x*s>0 for f in pt.link_faces}
        for f in faces:
            f.material_index = detail
            f.smooth = True
            pad = max(pads,key=lambda g:f.verts[0][deform].get(g,0))
            center, axis, across, length = pads[pad]
            use_nail = (f.verts[0][deform].get(pad,0)>.45 and
                        (f.calc_center_median()-center).dot(axis.cross(across))>.0007)
            for loop in f.loops:
                if use_nail:
                    d = loop.vert.co-center
                    x = max(-2,min(2,d.dot(across)/(.74*length)))
                    y = max(-1.52,min(1.52,d.dot(axis)/length))
                    loop[layer].uv = (.75+.068*x,.125+.072*y)
                else:
                    pink = max(loop.vert[deform].get(g,0) for g in pads)
                    loop[layer].uv = (.865,.324+.137*pink)


def main():
    rig, obj = [bpy.data.objects[name] for name in ('Mio_Rig','Mio_Mesh')]
    v = np.array([list(vert.co) for vert in obj.data.vertices])
    edges = np.array([list(e.vertices) for e in obj.data.edges])
    parts = components(edges, range(len(v)))
    assert [len(p) for p in parts[:7]] == [8350,7663,2080,1758,1071,1046,678]
    assert len(rig.data.bones)==32
    bpy.context.scene.frame_set(1)
    add_bones(rig)
    bind(rig,obj,v,edges,parts)
    OUT.mkdir(exist_ok=True, parents=True)
    details = pigments.atlas(OUT)
    removed = portrait.model(rig,obj,v,edges,parts,components,details)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.faces.ensure_lookup_table()
    obsolete = [bm.faces[i] for i in removed]
    ids = set(np.concatenate(parts[4:6]))
    fringe = set(parts[6])
    bangs = [pt for pt in bm.verts if pt.index in fringe]
    layer = bm.loops.layers.uv.active
    for pt in bangs:
        for loop in pt.link_loops:
            loop[layer].uv = pigments.fringe_uv(pt.co)
        tip = smooth(1.357,1.298,pt.co.z)
        lift = .0075 if pt.co.x < -.032 else .0037
        pt.co.z += tip*lift
        if pt.co.x < -.032:
            pt.co.x -= tip*.002
    detail = len(obj.data.materials)
    obj.data.materials.append(details)
    for poly in bm.faces:
        if poly.verts[0].index in ids:
            poly.material_index = detail
        elif poly.verts[0].index in fringe:
            poly.material_index = detail+1
    bmesh.ops.delete(bm,geom=obsolete,context="FACES")
    refine_hands(rig,obj,bm,detail)
    for poly in bm.faces:
        if poly.material_index==detail+1:
            poly.material_index=detail
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    garment.install(rig, obj, components)
    rig["secondary_motion"] = "FK + lumbar, ribs, blades, sleeve rolls, palms, cuffs, skirt, hair and ribbons"
    rig["source"] = "Tripo V1; Mio Life retopologised eyes, lips and fingers"
    for area in bpy.context.screen.areas:
        if area.type == "VIEW_3D":
            area.spaces.active.overlay.show_overlays = False
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"mio_life_rig.blend"), compress=True)


if __name__ == "__main__":
    main()
