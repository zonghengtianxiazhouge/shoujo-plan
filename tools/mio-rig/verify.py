"""Run on dist/rig/mio_life_rig.blend. Sample the motion author's actual FK inputs."""
import json
from pathlib import Path
import sys

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import numpy as np

HERE = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path[:0] = [str(HERE),str(HERE.parent/'mio-motion')]

from build import components
from mio_pose import SIDES, DIGITS, fingers, correct
from portrait import FACE_KEYS
import poses
import articulation
import props


def vertices(obj):
    data = obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
    values = np.empty(len(data.vertices)*3,np.float32)
    data.vertices.foreach_get("co",values)
    return values.reshape(-1,3)


def audit(obj):
    mesh = obj.data
    mesh.calc_loop_triangles()
    weights = np.zeros((len(mesh.vertices),len(obj.vertex_groups)))
    for pt in mesh.vertices:
        for g in pt.groups:
            weights[pt.index,g.group] = g.weight
    assert np.max(abs(weights.sum(axis=1)-1))<1e-6
    count = int((weights>0).sum(1).max())
    assert count <= 4
    return {"vertices":len(mesh.vertices),"triangles":len(mesh.loop_triangles),
            "max_influences":count},weights


def radial_mm(tri,at,q):
    """Closest distance of triangle edges to the pen axis, in millimetres."""
    axis = np.array(q @ Vector((0,0,1)))
    y = tri - at
    d = y-(y @ axis)[...,None]*axis
    e = np.roll(d,1,axis=1)-d
    t = np.clip(-(d*e).sum(2)/np.maximum(1e-14,(e*e).sum(2)),0,1)
    return 1000*np.linalg.norm(d+t[...,None]*e,axis=2).min()


def main():
    rig,body,face = [bpy.data.objects[name] for name in ("Mio_Rig","Mio_Mesh","Mio_Face")]
    body_info,w = audit(body)
    face_info,_ = audit(face)
    assert abs(np.ptp(vertices(body)[:,2])-1.51)<1e-5
    keys = face.data.shape_keys.key_blocks
    assert list(keys.keys())[1:] == FACE_KEYS and all(keys[k].value==0 for k in FACE_KEYS)
    for name in FACE_KEYS:
        keys[name].value=1
        assert np.max(abs(vertices(face)-np.array([p.co[:] for p in face.data.vertices]))) > .001
        keys[name].value=0

    report = {"body":body_info, "face":face_info, "bones":len(rig.data.bones), "morphs":len(FACE_KEYS)}
    rig.animation_data_clear()
    props.install(rig)
    motion = poses.Skeleton(rig,body)
    tri = np.array([p.vertices[:] for p in body.data.loop_triangles])
    edges = np.array([p.vertices[:] for p in body.data.edges])
    regions = components(edges,range(len(w)))
    shells = []
    for length in (2080,1758):  # uncut inner legs, pleated outer skirt
        ids, = (a for a in regions if len(a)==length)
        faces = tri[np.isin(tri[:,0],ids)]
        shells.append((ids,np.searchsorted(ids,faces)))
    def pick(name):
        return w[:,body.vertex_groups[name].index]>.43
    fingers_r = ['thumb.03.R','index.03.R','middle.03.R','thumb.01.R']
    targets = [tri[pick(j)[tri].any(1)] for j in fingers_r]

    def overlap():
        v = vertices(body)
        a,b = (BVHTree.FromPolygons(v[ids],polys,all_triangles=True) for ids,polys in shells)
        return len(a.overlap(b)),float(v[shells[1][0],2].min())

    data = {}
    for name,_,seconds,posture,_ in poses.SPECS:
        if name not in ("write","draw","read","sit","sit_down","walk","jog","lie_down","sleep"):
            continue
        samples = []
        frames = round(seconds*24) if name in ("sit_down","walk","jog","lie_down") else 6
        for frame in range(frames+1):
            poses.pose(motion,name,posture,frame/frames)
            for side in SIDES:
                fingers(rig,side,motion.hands[side])
            correct(rig)
            articulation.finish(motion,name,frame/frames,seconds)
            if name in ("write","draw"):
                v = vertices(body)
                at,q,_ = motion.props["pen" if name=="write" else "pencil"]
                samples.append([radial_mm(v[faces],at,q) for faces in targets])
            elif name=="read":
                v = vertices(body)
                at,q,_ = motion.props["novel"]
                contact = []
                for side,s in SIDES.items():
                    wing = q @ poses.rot(y=-s*12)
                    x,y,z = ((v-at) @ np.asarray(wing.to_matrix())).T
                    inside = (abs(y)<.077)&(s*x<.114)&(s*x>0)
                    for digit in DIGITS:
                        heights = z[pick(f"{digit}.03.{side}") & inside]
                        contact.append(1000*(heights.min() if digit=="thumb" else heights.max()))
                samples.append(contact)
            else:
                samples.append(overlap())
        a = np.array(samples,dtype=float)
        info = data[name] = {"samples":len(samples)}
        if name in ("write","draw"):
            info["pen_axis_mm_thumb_index_middle_web"] = a.mean(0).round(2).tolist()
            assert np.max(abs(a-4.3)) < .5, info
        elif name=="read":
            info["worst_page_offset_mm"] = round(float(abs(a - [7,-7,-7,-7,-7]*2).max()),2)
            assert info["worst_page_offset_mm"]<.6, info
        else:
            info["peak_leg_skirt_crossings"] = int(a[:,0].max())
            info["lowest_skirt_z_m"] = round(a[:,1].min(),4)
    report["poses"] = data
    report["stress"] = {}
    for angle in (78,87,99):
        motion.reset()
        for side in SIDES:
            for limb,delta in (("thigh",-angle),("shin",88)):
                bone = rig.pose.bones[limb+'.'+side]
                q = bone.bone.matrix_local.to_quaternion()
                bone.rotation_quaternion = q.inverted() @ poses.rot(delta) @ q
        correct(rig)
        report["stress"][angle] = overlap()[0]
    out = json.dumps(report,ensure_ascii=False,indent=2)
    print(out)
    (HERE.parents[1]/"dist"/"rig"/"report.json").write_text(out,encoding="utf-8")
    assert max(report["stress"].values())==0
    assert max(k.get("peak_leg_skirt_crossings",0) for k in data.values())==0


if __name__ == "__main__":
    main()
