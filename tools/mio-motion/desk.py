"""A complete chair transition for the two papers on Mio's home desk.
The pen rests on the paper while the chair movement plays; nothing is hidden.
"""
from math import pi, radians, sin
from mathutils import Quaternion as Q
import poses
from poses import V, X, Y, Z, smooth, bump

REACH = 2.75
CLIPS = [
    ("arrive_notes","坐下，拿起笔",1.75+REACH,"transition","desk"),
    ("leave_notes","放下笔，起身",REACH+1.5,"transition","desk"),
    ("arrive_sketch","坐下，拿起铅笔",1.75+REACH,"transition","desk"),
    ("leave_sketch","放下铅笔，起身",REACH+1.5,"transition","desk"),
]
REST = V((-.089,-.516,.7428))
AXIS = V((.325,.946,0)).normalized()


def meta(name):
    if name not in {row[0] for row in CLIPS}:return {}
    start=name.startswith("arrive")
    eyes=[(0,0),(.35,.51),(.57,1),(.84,.87),(1,0)] if start else [
        (0,0),(.13,.96),(.42,1),(.61,.40),(.79,0),(1,0)]
    return {"lookDown":eyes}


def pose(r,name,posture,t):
    arrive=name.startswith("arrive")
    paper=name.split("_",1)[1]
    pen="pen" if paper=="notes" else "pencil"
    move="sit_down" if arrive else "rise"
    length=1.75 if arrive else 1.5
    # u=0 writing, u=1 hands back in the lap. Pick up and put down
    # use exactly the same contact points, in opposite order.
    time=(1-t if arrive else t)*(REACH+length)
    u=min(1.,time/REACH)
    chair=max(0.,(time-REACH)/length)
    lean=bump(u,0,.34,.51,.978)
    seated=smooth(.084,.91,u)

    def gaze(n,phase,l,w,p,b,y):
        if u>=1:return l,w,p,b,y
        return (4-2.4*seated+6*lean,0,-6+8*seated+9*lean,3*(1-seated)-5*lean,7*(1-seated)-16*lean)

    poses.pose(r,move,posture,1-chair if arrive else chair,head=gaze,desk_clearance=.042)
    r.hold(paper,(0,-.456,.72))
    r.hold(pen,REST,Z.rotation_difference(AXIS))
    r.pen_contact=1-smooth(.426,.563,u)
    if u>=1:return
    lap={s:(r.pos["hand."+s],r.rot["hand."+s]) for s in ["L","R"]}

    # Retain the tripod until the barrel is parallel to the page. Unfold
    # the fingers and let the last few mm settle before withdrawing the hand.
    x,y=(poses.MATH if paper=="notes" else poses.SKETCH)[0][0]
    nib=V((-.001*x,-.456+.001*y,.74746))
    poses.hold_pen(r,"write" if paper=="notes" else "draw",nib,
                   V((.62,-.78,-.27)),V((.68,.29,.68)))
    h=r.rot["hand.R"]@r.hand_rest["R"]
    flat=Q(AXIS,radians(96))@(h@poses.BARREL).rotation_difference(AXIS)@h
    turn=smooth(.044,.424,u)
    q=h.slerp(flat,turn)
    axis=q@poses.BARREL
    at=nib.lerp(REST+.0066*Z,turn)+.045*sin(pi*turn)*Z
    pinch=at+.028*axis
    r.grip("R",pinch,q@Y,q@X,"write",poses.TRIPOD)
    drop=smooth(.421,.465,u)
    r.hold(pen,at-.0066*drop*Z,Z.rotation_difference(axis))
    r.arm("L",(.134,-.353,.75725),r.hand_rot("L",(-.32,-1,0),(-1,.32,0)),fingers="press")

    for side,s in poses.SIDES:
        left=side=="L"
        reach=smooth(.265,.845,u) if left else smooth(.449,.967,u)
        rest,relaxed=lap[side]
        k="hand."+side
        wrist=r.pos[k].lerp(rest,reach)+sin(pi*reach)*V((s*.057,.019,.102 if left else .115))
        lift=bump(u,.421,.517,.562,.705) if not left else 0.
        wrist.z+=.024*lift
        hand=r.rot[k].slerp(relaxed,reach)
        grip=1-reach if left else r.pen_contact
        loose=reach if left else reach+.63*(1-grip-reach)
        fingers={"press" if left else "write":grip,"relaxed":loose}
        r.arm(side,wrist,hand,fingers=fingers)
