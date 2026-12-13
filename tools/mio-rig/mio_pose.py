"""Pose utilities for Mio. Pure FK result: no drivers, state, or scene evaluation."""
from functools import lru_cache
from math import atan2, cos, radians, sin

from mathutils import Quaternion, Vector

SIDES = {"L": 1, "R": -1}
JOINTS = ("upper_arm", "forearm", "hand", "thigh", "shin")
DIGITS = ("thumb", "index", "middle", "ring", "little")


def finger_name(digit, joint, side):
    return f"{digit}.{joint + 1:02d}.{side}"


def palm(side):
    """Rest-space distal, pinky-side and palmar directions, mirrored across X."""
    s = SIDES[side]
    a = Vector((s * .49, .05, -.79)).normalized()
    b = -s * a.cross(Vector((0, 1, 0))).normalized()
    return a, b, s * b.cross(a)


def _smooth(low, high, x):
    t = min(1., max(0., (x - low) / (high - low)))
    return t*t*(3 - 2*t)


def _rotation(bone):
    rest = bone.bone.matrix_local.to_quaternion()
    return rest @ bone.rotation_quaternion @ rest.inverted()


def _bend(bone, rotation, offset):
    rest = bone.bone.matrix_local.to_quaternion()
    bone.rotation_quaternion = rest.inverted() @ rotation @ rest
    bone.location = rest.inverted() @ offset


def correct(rig):
    """Call once after setting a fresh frame's main bones, before keying all bones.
    Joint arcs preserve volume in linear skinning. Panel offsets are in hip space.
    FK flutter on the four panel bones is attenuated against a raised leg.
    """
    p = rig.pose.bones
    angles = {}
    for side in SIDES:
        for joint in JOINTS:
            child = p[f"{joint}.{side}"]
            arc = p[f"arc.{child.name}"]
            arc.rotation_quaternion = Quaternion().slerp(child.rotation_quaternion, .5)
        axis = _rotation(p[f"thigh.{side}"]) @ Vector((0, 0, -1))
        angles[side] = atan2(-axis.y, -axis.z)
    forward = max(angles.values())
    backward = min(angles.values())
    seat = _smooth(.45, 1.37, forward)
    both = _smooth(.42, 1.32, backward)
    hem = p["coat.hem"]
    _bend(p["skirt.waist"], Quaternion(), Vector((0, .002, .072))*seat)
    fold = max(0, sin(forward*.84))
    _bend(hem, Quaternion(), Vector((0, -.036*fold, .108*fold)))
    hem.scale = (1 + .09*fold, 1, 1)
    for side, sign in SIDES.items():
        thigh = p[f"thigh.{side}"]
        hip = thigh.bone.head_local
        inv = _rotation(thigh).inverted()
        axis = inv.inverted() @ Vector((0, 0, -1))
        spread = max(0, axis.x*sign)
        for panel, extreme in (("front", forward), ("back", backward)):
            front = panel == "front"
            bend = .76 * extreme + .24 * angles[side]
            bend *= .71 + .29*_smooth(.35, 1.25, abs(bend))
            drape = seat if front else both
            rot = Quaternion((1, 0, 0), -bend)
            push = Vector((sign * (.08*spread + .006*drape),
                           -.084*seat if front else .024*both,
                           seat*(-.007 - .066*cos(bend)) if front else .028*both))
            b = p[f"skirt.{panel}.{side}"]
            flutter = Quaternion().slerp(_rotation(b), .66*(1-drape))
            at = b.bone.head_local - hip
            _bend(b, inv @ rot @ flutter, inv @ (rot @ at + push) - at)

    # Long locks rest outside the blouse. Cancel inward pitch where a moving
    # lock would enter the chest; tuck the back curtain forward when seated.
    for name, sign in (("back", 1), ("front.L", -1), ("front.R", -1)):
        upper = p["hair." + name + ".upper"]
        lower = p["hair." + name + ".lower"]
        rot = _rotation(upper)
        tip = rot @ (_rotation(lower) @ (lower.bone.tail_local-lower.bone.head_local)
                     + (upper.bone.tail_local-upper.bone.head_local))
        drift = tip.y - (lower.bone.tail_local-upper.bone.head_local).y
        limit = .013 if sign == 1 else .002
        lift = max(0., -sign*drift-limit)
        if sign == 1:
            lift -= both*max(0., drift+.008)
        q = Quaternion((1, 0, 0), sign*lift / max(.2, -tip.z)) @ rot
        _bend(upper, q, Vector((0, 0, 0)))


# Absolute angles per phalanx, measured toward the palm. Fingers fan out
# separately in the open pose, and close along converging planes in a grip.
ANGLES = {
    "relaxed": ((13, 34, 46), (16, 44, 56), (18, 50, 65), (25, 52, 67)),
    "grip": ((44, 131, 192), (46, 132, 193), (46, 135, 193), (31, 93, 150)),
    "book": ((3.7, 12, 24), (3.4, 10, 25), (0, 10, 24), (-.5, 11, 25)),
    "press": ((38, 34, 15), (38, 32, 14), (38, 32, 14), (47, 41, 23)),
    # The heel of the hand is raised over the sofa. Open the knuckles
    # without lifting the finger pads off the cushion.
    "plant": ((24, 20, 1), (23, 17, -1), (24, 18, 0), (35, 29, 11)),
    "write": ((14.6, 81.7, 126), (21.8, 82.7, 118.5), (48, 122, 171), (47, 113, 164)),
    "pinch": ((14, 81, 132), (30, 105, 161), (50, 130, 180), (51, 128, 170)),
    "point": ((1, 5, 7), (50, 135, 192), (55, 144, 205), (49, 133, 191)),
}
THUMB = {
    "relaxed": ((23, -24), (24, -8), (9, 4)),
    "grip": ((36, -28), (39, 12), (4, 29)),
    "pinch": ((36, -20), (35, 8), (25, 18)),
    "book": ((34,-34), (21.5,14), (-11.5,19)),
    "press": ((16,-31), (14,-26), (9,-13)),
    "plant": ((13,-31), (12,-26), (8,-13)),
    "write": ((42.7,-23.1), (35.5,9.2), (2.35,19.3)),
    "point": ((42, -17), (37, 21), (-8, 43)),
}


@lru_cache(maxsize=24)
def _finger_pose(data, side, pose):
    a, b, c = palm(side)
    result = {}
    for i, digit in enumerate(DIGITS):
        rot = Quaternion()
        for j in range(3):
            name = finger_name(digit, j, side)
            bone = data.bones[name]
            rest = bone.matrix_local.to_quaternion()
            if pose == "open":
                result[name] = Quaternion()
                continue
            if digit == "thumb":
                bend, fan = THUMB[pose][j]
                if pose == "book" and j == 1:
                    bend += -2.3 if side == "L" else .9
            else:
                bend = ANGLES[pose][i-1][j]
                spread = pose in ("relaxed", "book", "press")
                fan = (-3, 1, 4, 6)[i-1] if spread else (2, 2, -1, -4)[i-1]
                if pose == "write" and digit in ("index","middle"):
                    fan = ((-3.05,-2.,-3.),(-3.05,-3.1,-5.4))[i-1][j]
            curl = radians(bend)
            fan = radians(fan)
            goal = cos(fan)*(cos(curl)*a + sin(curl)*c) + sin(fan)*b
            direction = bone.tail_local - bone.head_local
            local = direction.rotation_difference(rot.inverted() @ goal)
            result[name] = rest.inverted() @ local @ rest
            rot = rot @ local
    return result


def fingers(rig, side, pose="relaxed", amount=1.0):
    """Pose all 15 phalanges on one hand, or blend named poses by a weight map."""
    weights = {pose: amount} if isinstance(pose, str) else pose
    values = [(w, _finger_pose(rig.data, side, key)) for key, w in weights.items() if w > 0]
    opened = _finger_pose(rig.data, side, "open")
    for name in opened:
        total = max(0., 1-sum(w for w, _ in values))
        q = Quaternion()
        for w, qs in values:
            total += w
            q = q.slerp(qs[name], w/total)
        rig.pose.bones[name].rotation_quaternion = q
