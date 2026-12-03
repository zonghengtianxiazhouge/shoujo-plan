"""Six-second walks/runs. The legs come unchanged from the standard gait.
Cue entries describe the upper body at two points (lean, nod, tilt, turn).
"""
from math import cos, sin, tau

import poses
from poses import SIDES, V, rot, bump, gesture

WALK={
    "passing": ("回望路旁", (0,-3,-4,19), (2,5,2,36)),
    "sky": ("仰头看一会儿天空", (-2,-15,2,-12), (0,-9,-5,8)),
    "steps": ("低头留意脚下", (5,14,-3,4), (2,4,1,-8)),
    "gather": ("两手拢在身前", (2,4,-3,-8), (1,-5,3,13)),
    "rhythm": ("屈起胳膊轻轻迈步", (2,-1,2,2), (0,-5,-2,7)),
    "hand": ("抬起手看看袖口", (2,11,-3,-10), (0,4,2,-4)),
    "exhale": ("挺直身，缓缓呼气", (-3,-6,0,3), (6,4,3,8)),
    "across": ("左右看看", (1,0,1,-25), (0,-2,-2,26)),
    "ponder": ("若有所思地偏头", (3,7,9,9), (-2,-5,-4,-10)),
}
JOG={
    "line": ("目光从路面移向前方", (2,10,-2,4), (-3,-6,1,1)),
    "breath": ("抬起胸口调整呼吸", (-5,-5,1,3), (3,5,1,-7)),
    "pace": ("前倾稳住步子", (5,-3,-2,4), (3,-6,3,2)),
    "near": ("望向左侧再看向前方", (2,-4,3,22), (-1,-4,1,9)),
    "far": ("留意侧前方", (-3,-4,-4,-9), (0,2,0,-22)),
    "shoulders": ("交替放松双肩", (-1,-2,5,5), (1,1,-4,-4)),
    "palm": ("松开拳再慢慢握拢", (1,3,-3,1), (-1,-3,2,3)),
    "elbow": ("带动双臂向后摆", (4,-2,1,-5), (1,-1,0,7)),
    "float": ("张开双臂舒缓片刻", (-3,1,1,1), (-3,-7,-2,2)),
}
ACTS={base+"__"+slug:spec for base,group in (("walk",WALK),("jog",JOG))
      for slug,spec in group.items()}
CLIPS=[(name,label,6,"stand","walkway" if name.startswith("walk") else "track")
       for name,(label,*_) in ACTS.items()]


def meta(name):
    if name not in ACTS:
        return {}
    _,first,last=ACTS[name]
    return dict(lookDown=[[0,0],[.29,max(first[1]/20,0)],[.64,max(last[1]/20,0)],[1,0]])


def pose(r,name,posture,t):
    gait,act=name.split("__")
    run=gait=="jog"
    phase=((8 if run else 6)*t)%1
    a=bump(t,.07,.26,.38,.61)
    b=bump(t,.38,.61,.71,.93)
    w=a+b
    _,early,late=ACTS[name]

    def head(n,u,lean,twist,pitch,cant,yaw):
        dl,dp,dc,dy=[a*x+b*y for x,y in zip(early,late)]
        return lean+dl,twist+.16*dy,pitch+dp,cant+dc,yaw+.84*dy

    def hands(r,n,u,seated):
        if act=="hand":
            gesture(r,"R",a+.61*b,(-.129,-.233,1.039),
                    (.48,-.82,.21),(.45,.28,.84),arc=(-.019,-.082,.012))
        for side,s in SIDES:
            h="hand."+side
            k=s*cos(tau*u)
            if act=="gather":
                gesture(r,side,w,(.092*s,-.206+s*.02,.934+.027*s+.010*sin(2*tau*u)),
                        (-.72*s,-.69,.08),(-.42*s,.26,.72),arc=(.016*s,-.083,0))
            elif act=="rhythm":
                r.arm(side,r.pos[h]+V((-.010*s,-.051,.081-.052*k))*w,
                      rot(-22*w)@r.rot[h],fingers={"grip":.41*w,"relaxed":1-.41*w})
            elif act=="exhale":
                r.arm(side,r.pos[h]+V((.057*s,-.024*k,.046))*a,r.rot[h])
            elif run:
                grip=.68
                shift=V((0,0,0))
                tilt=0
                if act=="breath":
                    shift=V((.019*s,0,.04))*a+V((0,-.018,-.03))*b
                if act=="pace":
                    shift=V((.004*s,-.023,.024-.014*k))*w
                    grip+=.19*w
                if act=="shoulders":
                    shift=V((s*.041,-.01,-.043))*(a if s>0 else b)
                if act=="palm":
                    grip-=.64*w
                    tilt=6*w
                if act=="elbow":
                    shift=V((.015*s,.035+.009*k,-.011))*w
                    tilt=9*w
                if act=="float":
                    shift=V((s*.092,-.045*k,-.079+.046*k))*w
                    tilt=6*w
                    grip-=.55*w
                r.arm(side,r.pos[h]+shift,rot(tilt)@r.rot[h],
                      fingers={"grip":grip,"relaxed":1-grip})

    poses.pose(r,gait,posture,phase,head=head,hands=hands)
