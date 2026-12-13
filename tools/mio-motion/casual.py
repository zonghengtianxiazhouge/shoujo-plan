"""Weight shifts and supported poses for the classroom desk."""
from math import pi, sin

import poses
from poses import V, SIDES, bump, keyed, rot, smooth

CLIPS=[
    ("lesson__drift","侧过身，望着窗外出神",18,"sit","desk"),
    ("lesson__prop","右手托右腮，听老师讲题",20,"sit","desk"),
    ("lesson__prop_left","左手托左腮，歪头看黑板",19,"sit","desk"),
    ("lesson__doze","伏在手臂上打个盹",26,"sit","desk"),
]
EYES={
    "lesson__drift":[(0,0),(.28,.13),(.51,.26),(.74,.09),(.82,0),(1,0)],
    "lesson__prop":[(0,0),(.32,.16),(.68,.29),(.85,0),(1,0)],
    "lesson__prop_left":[(0,0),(.27,.29),(.43,.46),(.55,.12),(.78,.18),(1,0)],
    "lesson__doze":[(0,0),(.032,.46),(.068,.75),(.088,.07),(.15,.28),
                    (.246,1),(.781,1),(.802,.49),(.818,.91),(.838,.23),(.93,0),(1,0)]
}
LOOK={
    "lesson__drift":[(0,0),(.15,.94),(.27,.32),(.48,0),(.77,.38),(.83,0),(1,0)],
    "lesson__prop":[(0,0),(.16,.78),(.32,.18),(.63,0),(.81,.51),(1,0)],
    "lesson__prop_left":[(0,0),(.18,.6),(.42,.21),(.53,.87),(.73,.16),(1,0)],
    "lesson__doze":[(0,0),(.09,.31),(.21,.86),(.81,.72),(.94,0),(1,0)],
}
ACROSS={
    "lesson__drift":[(0,0),(.18,-.21),(.214,.76),(.34,.14),(.41,.5),(.58,.18),
                     (.67,.39),(.714,-.85),(.812,-.1),(1,0)],
    "lesson__prop":[(0,0),(.18,.06),(.32,.52),(.42,.41),(.493,.06),(.625,-.12),(.72,.61),(1,0)],
    "lesson__prop_left":[(0,0),(.28,-.09),(.376,.41),(.548,.05),(.638,-.33),(.76,-.06),(1,0)],
    "lesson__doze":[(0,0),(.79,0),(.81,.32),(.877,.72),(.947,-.2),(1,0)],
}


def meta(name):
    if name not in EYES:return {}
    return dict(eyesClosed=EYES[name],lookDown=LOOK[name],lookAcross=ACROSS[name],
                lockHead=name!="lesson__drift",classroomOnly=True)


def bend(r,w,seat,spine,chest,head):
    r.bone('hips',at=r.pos['hips']+w*V(seat))
    for side,s in SIDES:
        r.leg(side,*r.foot(side,0,offset=.24))
    r.bone('spine',absolute=r.rot['spine'].slerp(spine,w))
    r.bone('chest',absolute=r.rot['chest'].slerp(chest,w))
    r.bone('neck',absolute=r.rot['neck'].slerp(chest.slerp(head,.45),w))
    r.bone('head',absolute=r.rot['head'].slerp(head,w))


def drift(r,t):
    w=bump(t,.022,.208,.79,.973)
    away=bump(t,.185,.334,.686,.814)
    slow=sin(8*pi*t)
    pitch=keyed(t,(.09,8),(.17,16),(.306,-3),(.432,-9),(.566,4),(.714,1),(.79,-9),(.85,3))
    yaw=keyed(t,(.17,2),(.33,43),(.49,56),(.60,44),(.72,49),(.828,-4))
    bend(r,w,(.028,-.02,0),rot(-4,4+6*away),rot(8+slow,10+2*away,12*away),
         rot(pitch,5+3*slow-14*away,yaw))
    # Let one hand fall to the thigh. Trace the margin with the other,
    # absent-mindedly drumming two fingers, until her attention returns.
    hand=r.hand_rot("L",(-.65,-.94,-.22),(-1,.58,.09))
    end=V((.144,-.161,.645))
    wrist=r.pos["hand.L"].lerp(end,w)+V((.027,.056,.085))*sin(pi*w)
    r.arm("L",wrist,r.rot["hand.L"].slerp(hand,w),fingers={"relaxed":w,"press":1-w})
    slide=bump(t,.23,.38,.53,.66)
    wrist=r.pos["hand.R"]+V((w*.038+.027*slide,.008*w,0))
    r.arm("R",wrist,r.rot["hand.R"],fingers="press")
    for digit,lag in (("index",0),("middle",.016)):
        r.open_digits[digit,"R"]=.34*sum(bump(t-k-lag,0,.009,.013,.022)for k in (.337,.371,.5,.646))


def supported(r,s,t,w,*,writing=False):
    breathing=.36*sin(10*pi*t)
    head=rot(-2.96,11,11) if s==1 else rot(-3.14,-13,-14)
    # Tip the upper and lower ribs in opposite directions on each breath
    # so the receiving palm and the planted elbow barely move.
    bend(r,w,(s*.022,-.052,0),rot(20+breathing,s*16),rot(39-.56*breathing,s*13),head)
    for side,sign in SIDES:
        if writing and sign!=s:continue  # right hand is solved against the pen
        h="hand."+side
        wrist=r.pos[h]
        hand=r.rot[h]
        if sign==s:
            q=r.rot['head']
            # Plant the thenar pad below her own left/right jaw. The
            # fingers fan out along that cheek, not across the chin.
            heel=.02194 if s==1 else -.02248
            at=r.point('head',(.00335+heel,-.117,1.2034))
            hold=q@rot(y=2*s)@r.hand_rot(side,(s*.471,-.485,1),(s*.975,1,0))
            facing=hand.slerp(hold,w)
            elbow=V((s*.042,-.59,-1))
            pole=(r.rot['chest']@V((s*.42,.60,-1))).lerp(elbow,w)
            clearance=.045+.019*smooth(.65,.88,w)
            r.arm(side,wrist.lerp(at,w)+sin(pi*w)*V((s*.069,-.024,clearance)),
                  facing,pole,{"press":1-w,"relaxed":.16*w,"grip":.84*w})
            r.open_digits["thumb",side]=w
        else:
            fidget=bump(t,.333,.455,.69,.79) if s==-1 else bump(t,.453,.526,.616,.71)
            free=V((sign*(.109-.039*fidget),-.343-.005*fidget,.757))
            direction=(s*.83,-.52,0)
            align=r.hand_rot(side,direction,(s*.52,.83,0))
            pole=(r.rot["chest"]@V((sign*.42,.60,-1))).lerp(V((sign*.70,.29,-.73)),w)
            r.arm(side,wrist.lerp(free,w),hand.slerp(align,w),pole,fingers="press")
            if s==1:
                r.open_digits["index",side]=.24*bump(t,.454,.53,.586,.64)


def doze(r,t,w):
    droop=22*bump(t,.008,.067,.069,.089)
    startle=-7*bump(t,.076,.091,.095,.125)
    nod=droop+startle-9*bump(t,.895,.926,.934,.987)
    r.rot['neck'] @= rot(.41*nod)
    r.rot['head'] @= rot(nod)
    breath=.66*sin(10*pi*(t-.271))
    bend(r,w,(0,-.016,0),rot(41+breath),rot(62.23-.55*breath),rot(62.32)@rot(0,0,-56.85))
    # Push the workbook ahead with the left fingertips before crossing
    # the forearms. Pull it back only once she has sat up.
    slide=bump(t,.097,.167,.882,.946)
    r.hold("notes",(0,-.456-.16*slide,.72))
    for side,s in SIDES:
        h="hand."+side
        u=bump(t,.169,.248,.828,.881) if s==1 else bump(t,.106,.235,.828,.938)
        start,aim=r.pos[h],r.rot[h]
        if s==1:
            push=bump(t,.071,.119,.917,.963)
            start+=V((-.024*push,-.16*slide+.024*push,.01435*push))
            aim=rot(8*push)@aim
        wrist=V((s*.022,-.46 if s==1 else -.371,.766 if s==1 else .768))
        hand=r.hand_rot(side,(-s,0,-.18),(0,1,0))
        pole=r.rot['chest']@V((s*.42,.60,-1))
        if s==1:pole=pole.lerp(V((.97,.08,-.10)),slide)
        pole=pole.lerp(V((s*.95,-.62,-.290 if s==1 else -.188)),u)
        arc=V((s*.027,-.006 if s==1 else .063,.045))
        r.arm(side,start.lerp(wrist,u)+arc*sin(pi*u),aim.slerp(hand,u),pole,
              fingers={"press":1-u,"relaxed":.67*u})


def fold(name,t):
    if name.endswith("doze"):return bump(t,.087,.271,.80,.985)
    if name=="write__support":return bump(t,.068,.234,.737,.894)
    if name.endswith("left"):return bump(t,.062,.234,.737,.958)
    return bump(t,.035,.224,.806,.963)


def pose(r,name,posture,t):
    poses.pose(r,"lesson",posture,t)
    if name=="lesson__doze":doze(r,t,fold(name,t))
    elif name=="lesson__drift":drift(r,t)
    else:supported(r,-1 if name=="lesson__prop" else 1,t,fold(name,t))


def finish(r,name,t):
    nap=name.endswith("doze")
    left=name in ("lesson__prop_left","write__support")
    if name.endswith("drift"):return
    w=fold(name,t)
    # The upper curtain lies along the shoulder blades. Below the
    # mid-back it hangs under its own weight instead of following the ribs.
    back="hair.back."
    offset=rot(59 if nap else 17,0 if nap else (1 if left else -1)*10)
    flutter=.35*sin(2*pi*t-.66)
    basis=r.axes[back+"upper"]
    upper=r.rot['chest']@basis@r.bones[back+"upper"].rotation_quaternion@basis.inverted()
    # Carry the bind point down as well as back. A pure shoulder rotation
    # makes a shelf where the locks change from skull to spine weights.
    at=r.origin(back+"upper")+w*V((0,.042,.024) if nap else (0,.151,-.026))
    r.bone(back+"upper",at=at,absolute=upper.slerp(offset,w))
    r.bone(back+"lower",absolute=(r.rot[back+"upper"]@rot(0,.71*flutter)).slerp(rot(37 if nap else 19),w))
    if nap:
        for side,s in SIDES:
            lock="hair.front."+side+".lower"
            r.bone(lock,rot(-17*w,.71*flutter))
    else:
        side,s=SIDES[0 if left else 1]
        # Uncurl at the knuckles but keep the tips rounded below the eye.
        # The two thumb roots in the scan have different resting postures.
        palm=r.rot["head"].inverted()@r.rot["hand."+side]
        def tilt(joint,rotation):
            key=joint+"."+side
            basis=palm@r.axes[key]
            bone=r.bones[key]
            bone.rotation_quaternion=basis.inverted()@rotation@basis@bone.rotation_quaternion
        thumb=rot(30*w,37*w) if s==1 else rot(21*w,-24*w)
        tilt("thumb.01",thumb)
        for joint in ("thumb.02","thumb.03"):tilt(joint,rot(y=-14*s*w))
        for digit in ("index","middle","ring","little"):
            tilt(digit+".01",rot(2*w,16*s*w,s*w))
