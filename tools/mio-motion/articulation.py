"""Secondary FK for the original Mio rig. All inputs are absolute clip time.
No spring history is baked into the animation or the save.
"""
from math import sin, radians, tau
from mathutils import Quaternion, Vector
from mio_pose import SIDES, palm
from poses import rot, smooth
from casual import fold


def swivel(r, digit, degrees):
    """Move a knuckle about the line from its base to the distal hinge.
    Counter-rotate the last segment so the pad stays on the barrel.
    """
    a,b,c = [digit+'.0'+str(i)+'.R' for i in (1,2,3)]
    qa,qb,qc = (r.bones[n].rotation_quaternion.copy() for n in (a,b,c))
    x,y,z = (r.axes[n] for n in (a,b,c))
    u = x @ qa @ x.inverted()
    v = u @ y @ qb @ y.inverted()
    chord = u @ (r.rest[b]-r.rest[a]) + v @ (r.rest[c]-r.rest[b])
    swing = Quaternion(chord.normalized(),radians(degrees))
    r.bones[a].rotation_quaternion = x.inverted() @ swing @ x @ qa
    end = v @ z
    r.bones[c].rotation_quaternion = end.inverted() @ swing.inverted() @ end @ qc


def pen_pressure(r,weight):
    # Hand posture is driven by the actual path: open the last two fingers
    # on the way up. No extra random movement while the tip is on a line.
    nib = r.props.get('pen') or r.props['pencil']
    x,y,z = nib[0]
    lift = smooth(.7385,.754,z)
    hover = smooth(.751,.844,z)
    reach = max(-1,min(1,(-x-.044)*15+(y+.415)*6))
    grip = .73-lift*.67-.38*hover
    swivel(r,'thumb',(-2.1*grip+1.2*reach)*weight)
    swivel(r,'index',(4.8*grip-2.1*reach)*weight)
    swivel(r,'middle',(-2.5*grip+.95*reach)*weight)
    for digit,size in [('ring',.048),('little',.085)]:
        opening = weight*size*(.53*lift + .42*hover + .05*reach)
        for j in range(3):
            bone = r.bones[f'{digit}.0{j+1}.R']
            q = bone.rotation_quaternion
            bone.rotation_quaternion = q.slerp(Quaternion(),max(0.,opening))
    return grip


def offset(r,name,delta):
    # Mini pose-space offsets in the parent's anatomical coordinates.
    r.bones[name].location = r.axes[name].inverted() @ Vector(delta)


def finish(r,name,t,seconds):
    family=name.split('__')[0]
    writing=float(family in ('write','draw')) if r.pen_contact is None else r.pen_contact
    pressure=pen_pressure(r,writing) if writing else 0.
    stride=family in ('walk','jog')
    beats=max(1,round(seconds/4.2))
    phase=t*tau*beats
    breath=sin(phase)*(.45 if stride else 1.)
    settle=sin(phase-.62)-sin(-.62)
    support=fold(name,t) if name in ('lesson__doze','lesson__prop','lesson__prop_left','write__support') else 0.
    # A slight counter-curve and rib expansion within the old torso. The
    # neck, jaw and prop anchors stay in the original IK chain.
    lean=(r.rot['spine'] @ Vector((0,0,1))).y
    offset(r,'lumbar',(0,.004*lean+.0016*settle,-.001*breath))
    offset(r,'ribs',(0,-.0035*breath,.0024*breath))
    for side,s in SIDES.items():
        def bone(base):return base+'.'+side
        if writing or family=='lesson':
            # Lift each front section over the sailor collar when the ribcage
            # tips forward. Let the lower section hang, not stick out straight.
            name_top='hair.front.'+side+'.upper'
            basis=r.axes[name_top]
            prop = name in ('lesson__prop','lesson__prop_left','write__support')
            load = support if prop and side==('R' if name=='lesson__prop' else 'L') else 0.
            # A raised elbow brushes its lock towards the bow, over the cuff.
            drape=1. if family=='lesson' else writing
            lift=(.014+.004*support+.013*load)*drape
            r.bones[name_top].location+=basis.inverted()@Vector((-.056*s*load,-lift,0))
            r.bones[name_top].rotation_quaternion = (basis.inverted() @ rot((-4.6-1.6*support)*drape)
                                                     @ basis @ r.bones[name_top].rotation_quaternion)
            k='hair.front.'+side+'.lower'
            basis=r.axes[k]
            r.bones[k].rotation_quaternion = (basis.inverted() @ rot(4.2*drape) @ basis
                                              @ r.bones[k].rotation_quaternion)
        upper,lower,hand=(bone(k) for k in ('upper_arm','forearm','hand'))
        axis = r.pos[hand]-r.pos[lower]
        height = axis.normalized().z
        reach = r.rot['chest'].inverted() @ (r.pos[hand]-r.pos[upper])
        forward = smooth(.01,.426,-reach.y)
        high = smooth(.01,.373,reach.z)
        # Small scapular slide above the clavicle. The sleeve counters a
        # share of axial twist near the elbow, leaving the wrist end alone.
        offset(r,bone('blade'),(s*.008*forward,-.009*forward,.011*high+.002*settle))
        for segment,gain in [(upper,.28),(lower,.41)]:
            q=r.bones[segment].rotation_quaternion
            angle=2*q.w*q.y  # signed, bounded and continuous across q / -q
            angle*=1-.95*support
            r.bones['roll.'+segment].rotation_quaternion = Quaternion((0,1,0),-gain*angle)
        cuff=r.bones[bone('cuff')]
        gravity=smooth(-.78,.86,height)
        cuff.location.y=(.002-.010*gravity)*(1-.68*support)
        gather=.012*gravity
        cuff.scale=(1+gather,1-.6*gather,1+gather)

        # Arch the pinkie side of the palm. Preserve the thumb heel on the
        # supported cheek, and both flat hands on book/page contacts.
        shape = r.hands[side]
        amount = shape if isinstance(shape,dict) else {shape:1.}
        # Compress the soft base of the thumb when the left palm is flat
        # against the book. The nail and the fingers stay free to articulate.
        press=amount.get('press',0.)*(1.-smooth(.757,.773,r.pos[hand].z))
        if side=='L' and (writing or family=='lesson' or r.pen_contact is not None) and press:
            key='thumb.01.L'
            r.bones[key].location=(r.rot[hand]@r.axes[key]).inverted()@Vector((0,0,.0035*press))
            r.bones[hand].location=(r.rot[lower]@r.axes[hand]).inverted()@Vector((0,0,-.00054*press))
        cup=amount.get('grip',0)*4.6 + amount.get('relaxed',0)*1.35
        if writing and side=='R':cup+=writing*(2.4+pressure*1.7-cup)
        cup*=1.-support
        basis=r.axes[bone('palm')]
        a=palm(side)[0]
        pivot=Quaternion(basis.inverted() @ a,radians(s*cup))
        r.bones[bone('palm')].rotation_quaternion=pivot
        # Underlying contour for viewers without the game's dynamic drag.
        cycle=(seconds/(.75 if family=='jog' else 1)) if stride else beats
        wave=sin(cycle*t*tau+s*.59)
        sway=(2.35 if stride else .66-.37*support)*wave
        for lock,angles in [('fall',(.41*sway,sway,0)),('tip',(-.24*sway,.69*sway,0)),
                            ('ribbon',(.71*sway,.75*sway,0))]:
            k=bone(lock)
            basis=r.axes[k]
            r.bones[k].rotation_quaternion=basis.inverted()@rot(*angles)@basis
