"""At the cabinet. Splice onto the LAST frame of the transfer; never store or
retrieve again. A deposited slip stays put even as the fingers withdraw.
"""
from math import sin, pi

import poses
from poses import PINCH, V, bump, rot, gesture

# name, caption, duration, then head (nod, tilt, yaw) at two reading beats
ACTS = {
    "take__near": ("凑近看便笺上的小字",14,(7,-6,4),(3,3,-3)),
    "take__light": ("转向亮处细看",14,(2,6,19),(5,-4,11)),
    "take__margin": ("顺着便笺边缘找一行",13,(7,3,-4),(11,-2,6)),
    "take__recall": ("低头看过，又抬头回想",15,(5,-4,0),(-17,5,-18)),
    "take__lower": ("放低便笺又看一遍",13,(-6,7,9),(7,-3,-4)),
    "put__check": ("收回手，确认便笺的位置",14,(6,-4,-3),(8,1,4)),
    "put__shelf": ("看过旁边几层格子",14,(-18,5,11),(-4,4,-17)),
    "put__corner": ("指一指柜子里的角落",13,(-3,3,12),(6,-3,6)),
    "put__think": ("默记放便笺的地方",15,(-4,6,-8),(-15,2,7)),
    "put__rest": ("双手放下，松一口气",13,(-19,-5,-19),(4,3,-2)),
}
CLIPS=[(name,label,sec,"stand","cabinet") for name,(label,sec,*_) in ACTS.items()]


def meta(name):
    if name not in ACTS:
        return {}
    eyes=[min(1,max(0,.56+p[0]*.04)) for p in ACTS[name][2:]]
    return dict(loop=True,lookDown=[[0,.4],[.25,eyes[0]],[.62,eyes[1]],[1,.4]])


def pose(r,name,posture,t):
    kind,move=name.split("__")
    a=bump(t,.035,.21,.4,.60)
    b=bump(t,.4,.60,.77,.95)
    w=a+b
    s=sin(t*4*pi)

    def head(n,t,lean,twist,nod,cant,yaw):
        first,second=ACTS[name][2:]
        p,c,y=[x*a+z*b for x,z in zip(first,second)]
        return 5.6+.6*s+.29*p,.26*y,8+p+.55*s,c,-2+.74*y

    def hands(r,n,t,seated):
        if n=="take":
            # Move thumb-index pinch and memo as one frame, turning its face
            # towards the reader. The left hand gestures over the free edge.
            left=move=="light"
            up=(.112 if move=="near" else .063)*w
            if move=="recall":
                up-=.135*b
                gesture(r,"L",.94*b,(.125,-.167,1.063),(-.64,-.03,.69),(.24,-.88,.58))
            if move=="lower":
                up-=.165*a
            x=.04*w+(.092*a+.061*b if left else 0)
            center=V((-.076+x,-.226-.068*w,1.075+up+.003*s))
            away=b if move=="recall" else a if move=="lower" else 0
            twist=rot(-41*w+30*away,4*s,11*a if left else -4*b)
            q=twist@rot(14)
            edge=center+q@V((-.048,.026,0))
            hit=r.grip("R",edge,twist@V((.77,-.65,.17)),twist@V((.27,.4,1)),"pinch",PINCH)
            r.hold("note",center+hit-edge,q)
            if move=="margin":
                offset=q@V((0,.024*(a-b),0))
                gesture(r,"L",w,center+offset+V((.144,.030,-.008)),
                        (-.97,-.24,.13),(-.09,.17,1),"point")
        else:
            poses.shopping(r,n,1)
            if move=="corner":
                gesture(r,"L",w,(.09,-.258,1.02+.098*a),(-.25,-.85,.4),(-.72,.17,.68),"point")
            if move=="think":
                gesture(r,"L",a+.84*b,(.112,-.194,1.12),(-.6,-.09,.8),(.41,-.79,.59))
            rest=V((-.223,-.067,.765))
            if move=="check":
                rest=V((-.146,-.266,1.035-.025*b))
                gesture(r,"R",w,rest,(.33,-.92,.18),(.78,.22,.57),arc=(0,-.012,.02))
            else:
                gesture(r,"R",w,rest,(.03,-.18,-1),(-.24,-1,.2),arc=(-.02,-.015,0))

    poses.pose(r,kind,posture,t,head=head,hands=hands)
