"""Additional V1 deformers. Keep every rest point, face and UV loop intact.

Each helper is a child of its old influence, in the same roll. Moving a share
of that influence to it therefore leaves the pose unchanged until actuated.
"""
import bpy
import numpy as np

from mio_pose import SIDES, palm


def ramp(lo, hi, x):
    u = np.clip((x-lo)/(hi-lo), 0, 1)
    return u*u*(3-2*u)


def install(rig, body, components):
    mesh = body.data
    v = np.array([p.co[:] for p in mesh.vertices])
    parts = components(np.array([e.vertices[:] for e in mesh.edges]), range(len(v)))
    assert [len(g) for g in parts[:7]] == [8350,5852,4278,4178,2080,1758,678]
    coat, hair, left, right, _, skirt, fringe = parts[:7]
    group = {g.name:g.index for g in body.vertex_groups}
    base = np.zeros((len(v),len(group)), dtype='f4')
    for p in mesh.vertices:
        for w in p.groups:
            base[p.index,w.group] = w.weight
    free = 4 - np.count_nonzero(base, axis=1)
    assert free.min() >= 0
    x,y,z = v.T
    # Ease the back locks away from the skull a little sooner. Otherwise
    # looking straight ahead above a bent spine puts an angular ledge in the
    # nape. Transfer between the two existing groups, not a fifth influence.
    neck = group["hair.back.upper"]
    head = group["head"]
    ids = hair[(base[hair,neck]>.0001) & (z[hair]>.995)]
    target = .965 * ramp(1.255,1.019,z[ids])**.45
    shift = np.clip(target+base[ids,head]-1.,0.,np.maximum(0.,base[ids,head]-.035))
    base[ids,neck] += shift
    base[ids,head] -= shift
    for j in ids[shift>0.]:
        for k in (neck,head):
            body.vertex_groups[k].add([int(j)],float(base[j,k]),'REPLACE')

    # Separate material regions in the joined uniform without adding draw calls
    # or relying on GLB vertex order. 0 = untouched, e.g. fingers and skin.
    panels = np.zeros(len(v), dtype='f4')
    panels[coat] = 1  # cardigan / collar
    panels[coat[np.abs(x[coat]-.00335)>.148]] = 2  # sleeve
    panels[np.concatenate(parts[9:12])] = 3  # bow
    panels[skirt] = 4
    panels[hair[(z[hair]>1.36)|(y[hair]>.047)|((np.abs(x[hair]-.00335)>.065)&(z[hair]<1.22))]] = 5
    panels[fringe] = 5
    panels[np.concatenate(parts[7:9])] = 6
    weave = mesh.attributes.new('_MIO_PANEL', 'FLOAT', 'POINT')
    weave.data.foreach_set('value', panels)

    collections = ['Spine and blades','Sleeve roll','Palm arch','Locks and ribbons']
    for name in collections:
        rig.data.collections.new(name)
    controls = []

    def split(name, parent, ids, factor, section, offset=0., span=.28):
        src = group[parent]
        g = body.vertex_groups.new(name=name)
        original = body.vertex_groups[src]
        if factor is None:
            # The shoulder already uses four weights. Inherit the complete
            # clavicle field rather than trimming a weight or leaving holes.
            points = ids[base[ids,src]>0]
            moved = base[points,src].copy()
            original.remove(points.tolist())
        else:
            value = base[ids,src]*factor
            use = (value>.0005) & (free[ids]>0)
            points = ids[use]
            moved = value[use].astype('f4')
            free[points] -= 1
            for j,weight in zip(points,base[points,src]-moved):
                original.add([int(j)],float(weight),'REPLACE')
        assert len(points)>5, (name,len(points))
        base[points,src] -= moved
        for j,w in zip(points,moved):
            g.add([int(j)],float(w),'REPLACE')
        controls.append((name,parent,section,offset,span))

    mid = abs(x[coat]-.00335)
    split("lumbar","spine",coat,.76*ramp(.979,.856,z[coat])*ramp(.13,.088,mid),0,.03)
    split("ribs","chest",coat,.64*ramp(1.135,1.037,z[coat])*ramp(.149,.108,mid),0,.06)
    for side,s in SIDES.items():
        arm = rig.data.bones['forearm.'+side]
        u = (v[coat]-arm.head_local) @ np.array(arm.tail_local-arm.head_local) / arm.length**2
        split('blade.'+side,'clavicle.'+side,coat,None,0,.42)
        split('cuff.'+side,'forearm.'+side,coat,.95*ramp(.63,.92,u),1,.76,.21)
        split('roll.forearm.'+side,'forearm.'+side,coat,
              .87*ramp(.85,.27,u)*ramp(.02,.21,u),1,.18,.41)
        upper = rig.data.bones['upper_arm.'+side]
        a = (v[coat]-upper.head_local) @ np.array(upper.tail_local-upper.head_local) / upper.length**2
        split('roll.upper_arm.'+side,'upper_arm.'+side,coat,
              .79*ramp(.8,.18,a)*ramp(.015,.2,a),1,.16,.36)
        wrist = rig.data.bones['hand.'+side].head_local
        ids = left if side=='L' else right
        f,across,_ = ((v[ids]-wrist) @ np.array(palm(side)).T).T
        split('palm.'+side,'hand.'+side,ids,.86*ramp(.003,.042,f)*ramp(-.006,.021,across),2,.09,.56)
        # The lower half of the back curtain can now trail independently on
        # each side. The front tip is a third link, not a loose strip of faces.
        split('fall.'+side,'hair.back.lower',hair,
              .88*ramp(1.015,.843,z[hair])*ramp(-.01,.063,(x[hair]-.00335)*s),3,.50,.47)
        split('tip.'+side,'hair.front.'+side+'.lower',hair,.94*ramp(1.05,.938,z[hair]),3,.56,.42)
        tail = parts[11 if s==1 else 10]
        split('ribbon.'+side,'chest',tail,.9*ramp(1.071,1.007,z[tail]),3)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    bones = rig.data.edit_bones
    for name,parent,section,start,width in controls:
        p = bones[parent]
        child = bones.new(name)
        child.parent = p
        child.head = p.head.lerp(p.tail,start)
        child.tail = p.head.lerp(p.tail,start+width)
        child.roll = p.roll
        if name.startswith('ribbon'):
            sign = 1 if name.endswith('L') else -1
            child.head = (.00335+sign*.018,-.125,1.065)
            child.tail = (.00335+sign*.029,-.128,1.0)
            child.align_roll((0,-1,0))
        for collection in tuple(child.collections):
            collection.unassign(child)
        rig.data.collections[collections[section]].assign(child)
    bpy.ops.object.mode_set(mode='OBJECT')
    for i,collection in enumerate(collections):
        for bone in rig.data.collections[collection].bones:
            bone.color.palette = ("THEME04","THEME03","THEME08","THEME06")[i]
    mesh.update()
