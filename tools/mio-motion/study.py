"""Study phrases splice at the original rest pose. Durations are in seconds.
Each mark occupies its own area of the paper; write them in any order.
The motion and the manifest share the same pen path and gaze cues.
"""
from math import sin, pi
import poses
import casual
from poses import V, Z, SIDES, TAU, rot, smooth, bump, keyed

# A cue is (time fraction, forward lean, total nod, turn, tilt, gaze down).
# Different tasks have their own beats: e.g. draw the axes, check the origin,
# then pull a diagonal; a classroom response includes waiting and a nod.
REST={
    "write":(4,-2,7,3,0), "draw":(4,-2,7,3,0),
    "read":(4,13,0,0,1), "lesson":(6,-2,0,0,0),
}
CUES={
    "write__support":("停笔托腮，想一想",15,[
        (.055,9,12,-3,2,.95),(.12,10,8,-1,4,.48),(.24,9,2,7,6,.15),
        (.41,8,1,8,7,.04),(.61,10,4,7,6,.33),(.72,9,9,1,4,.86),(.9,8,12,-3,1,.98)]),
    "write__stretch":("抬起左臂，舒展肩背",12,[
        (.08,9,13,-4,0,.97),(.17,6,5,0,2,.61),(.28,-2,-6,2,-3,.04),
        (.435,-9,-13,7,-9,0),(.54,-8,-9,7,-6,.04),(.65,-5,-3,3,-2,.21),
        (.78,3,8,2,3,.85),(.91,10,14,-5,0,.97)]),
    "write__count":("掰指心算",14,[
        (.09,9,13,-6,0,1),(.22,4,5,16,3,.49),(.39,3,7,13,6,.63),
        (.56,5,4,18,4,.58),(.69,6,11,-3,-4,.93),(.83,9,14,-5,-1,1)]),
    "write__rest":("轻抵下巴想下一步",14,[
        (.13,7,10,-3,3,.94),(.26,11,12,4,7,.89),(.46,9,3,-5,7,.13),
        (.61,9,7,-13,6,.44),(.78,11,12,-6,4,1),(.87,7,9,1,2,.78)]),
    "draw__gesture":("比划圆弧",14,[
        (.09,7,12,-4,2,.98),(.21,3,2,5,1,.42),(.32,4,3,-9,-4,.54),
        (.45,5,6,3,3,.67),(.52,5,4,-5,-2,.49),(.66,9,12,-4,-2,.99),
        (.77,6,7,-9,-5,.84),(.83,7,11,-6,-3,1)]),
    "draw__rest":("放松手腕和肩膀",14,[
        (.14,6,13,-3,3,1),(.28,-3,0,12,6,.12),(.40,-2,-8,5,11,0),
        (.53,-1,-6,-3,-10,0),(.69,3,5,13,-1,.73),(.86,8,11,-7,-4,1)]),
    "write__axes":("画坐标和直线",14,[
        (.09,10,14,-11,-5,1),(.32,9,11,-9,-6,1),(.49,8,9,-4,4,.87),
        (.62,11,15,-10,-8,1),(.82,9,14,-8,-3,1),(.90,6,4,1,1,.52)]),
    "write__origin":("代入横坐标",12,[
        (.10,7,12,1,4,.98),(.30,8,14,-4,2,1),(.42,6,8,7,-2,.88),
        (.53,10,14,-6,-7,1),(.76,9,12,-3,-5,1),(.85,7,7,7,1,.77)]),
    "write__result":("计算并核对结果",14,[
        (.09,10,14,-3,-4,1),(.38,11,14,-7,2,1),(.53,5,6,1,7,.74),
        (.71,8,12,-7,-5,1),(.85,5,6,-6,-3,.6),(.90,5,11,3,1,.72)]),
    "write__think":("持笔想解法",12,[
        (.12,9,14,-6,-5,1),(.26,6,5,2,1,.44),(.37,-2,-6,22,5,0),
        (.55,0,-8,17,-4,0),(.70,2,0,-5,-7,.2),(.83,9,13,-2,-4,.94)]),
    "write__review":("回看前文",13,[
        (.09,11,13,11,6,1),(.28,10,12,1,-1,1),(.34,9,10,8,-1,.96),
        (.48,11,13,-9,-6,1),(.62,7,5,-1,-1,.48),(.79,7,12,-5,4,1)]),
    "draw__moon":("勾出一弯月亮",12,[
        (.09,9,13,-11,-3,1),(.35,9,14,-9,3,1),(.49,10,13,-6,-5,1),
        (.64,11,14,-13,-8,1),(.86,6,8,-10,0,.9)]),
    "draw__feather":("添一片叶子",13,[
        (.11,11,14,-3,3,1),(.32,9,11,-6,8,.91),(.55,10,14,0,-1,1),
        (.73,10,14,-5,-5,1),(.87,6,8,1,1,.72)]),
    "draw__stars":("点上星光",12,[
        (.10,7,13,-9,-4,1),(.32,9,14,-11,-7,1),(.45,7,11,-4,1,.96),
        (.62,9,13,-9,-4,1),(.79,8,12,-2,3,1),(.9,3,4,10,5,.23)]),
    "draw__frame":("举起铅笔比画构图",14,[
        (.13,8,13,-5,3,1),(.31,2,0,-6,-5,.12),(.46,0,-3,-14,1,0),
        (.62,2,0,1,6,.17),(.75,7,9,-3,7,.94),(.87,8,14,-8,-3,1)]),
    "draw__observe":("观察光线和轮廓",13,[
        (.12,3,-5,-18,-3,0),(.27,2,-2,-27,-7,0),(.43,8,12,-3,4,1),
        (.58,10,13,-9,7,1),(.74,3,2,-19,-3,.27),(.87,6,9,-7,-4,.90)]),
    "read__turn":("读到页脚再翻页",13,[
        (.16,7,14,4,-1,1),(.30,8,15,-5,-4,1),(.46,7,12,-3,1,.91),
        (.58,3,7,4,4,.90),(.79,3,10,-3,2,1),(.91,4,13,3,-2,1)]),
    "read__margin":("用指尖循行读",14,[
        (.14,6,14,-5,-2,1),(.32,7,13,0,2,1),(.45,8,14,-4,3,1),
        (.54,7,11,2,0,1),(.72,6,14,-4,-3,1),(.86,4,10,-4,-5,.90)]),
    "read__detail":("凑近细读一段",12,[
        (.13,2,7,4,2,.84),(.29,4,9,-5,-7,.79),(.46,6,8,-1,-4,.80),
        (.62,7,11,-10,3,.83),(.79,3,10,1,2,.96)]),
    "read__lower":("放低书回味",13,[
        (.14,6,13,-4,-4,1),(.28,1,5,-7,3,.46),(.39,-3,-8,10,6,0),
        (.57,-3,-10,15,1,0),(.68,1,-1,8,-2,.21),(.84,5,12,0,-5,1)]),
    "read__window":("借光侧身阅读",14,[
        (.13,4,9,9,4,.84),(.26,3,-4,26,2,0),(.38,5,6,13,-6,.60),
        (.54,7,12,6,-7,1),(.63,6,9,12,0,.87),(.81,5,12,3,3,1)]),
    "lesson__answer":("举手回应",12,[
        (.13,1,-6,-6,2,0),(.31,4,-7,4,-3,0),(.46,6,-4,8,1,.01),
        (.55,6,4,8,3,.1),(.60,6,-4,6,1,0),(.79,9,9,-2,-4,.82)]),
    "lesson__check":("对照板书和讲义",14,[
        (.12,7,11,3,-1,1),(.26,12,15,-4,-4,1),(.39,10,3,0,2,.10),
        (.55,12,14,-9,-5,1),(.72,8,9,-1,4,.86),(.84,5,-7,12,2,0)]),
    "lesson__track":("随老师看板书",14,[
        (.09,9,-1,7,-6,0),(.26,7,-6,21,-7,0),(.46,4,-7,2,1,0),
        (.61,8,1,-11,4,0),(.71,9,7,-9,1,.1),(.78,8,-2,-8,-1,0),
        (.89,6,4,0,3,.45)]),
    "lesson__recall":("用指尖轻抵下巴，回想板书",13,[
        (.11,7,8,3,-2,.67),(.25,10,6,-6,-7,.03),(.42,11,4,2,-6,0),
        (.55,12,8,-4,-7,.75),(.69,10,3,0,-4,.04),(.83,5,-4,5,4,0)]),
    "lesson__shift":("放松肩膀再听讲",12,[
        (.12,6,9,-2,-3,.7),(.32,-3,-6,3,2,0),(.44,-2,-4,-14,4,0),
        (.63,3,2,6,-2,.3),(.81,7,7,1,0,.56)]),
}
CLIPS=[]
for name,label,template in (
    ("write__alt_base","写另一道题","write__origin"),
    ("write__alt_origin","代入二","write__result"),
    ("write__alt_result","得出四","write__origin"),
    ("write__alt_axes","过原点作图","write__axes"),
    ("draw__alt_base","画一条小鱼","draw__feather"),
    ("draw__alt_feather","勾两颗水泡","draw__stars"),
    ("draw__alt_stars","系一个蝴蝶结","draw__moon"),
    ("draw__alt_moon","添一只罐头","draw__stars"),
):
    _,length,cues=CUES[template]
    CUES[name]=(label,length,cues.copy())
for base in ("write","draw"):
    CUES[base+"__page"]=("翻到下一页",5,[
        (.148,9,14,9,3,1),(.32,10,13,7,-2,1),
        (.61,11,13,-7,-5,1),(.81,7,10,-4,-2,.92)])
for name,(label,seconds,cues) in CUES.items():
    base=name.split("__")[0]
    cues.insert(0,(0,*REST[base]))
    cues.append((1,*REST[base]))
    CLIPS.append((name,label,seconds,"sit","desk table"))


def lines(*paths):
    return [segment for path in paths for segment in zip(path,path[1:])]


PATHS={
    "write":poses.MATH,
    "draw":poses.SKETCH,
    "write__alt_base":lines(
        [(28,18),(33,27)],[(38,18),(29,34)],[(45,21),(56,21)],[(45,26),(56,26)],
        [(63,20),(68,16),(72,21),(63,30),(72,30)],[(79,20),(89,30)],[(89,20),(79,30)]),
    "write__alt_origin":lines(
        [(23,42),(33,52)],[(33,42),(23,52)],[(39,44),(48,44)],[(39,49),(48,49)],
        [(54,42),(57,39),(61,39),(63,42),(62,45),(54,52),(63,52)]),
    "write__alt_result":lines(
        [(22,60),(27,68)],[(32,59),(23,73)],[(38,63),(47,63)],[(38,67),(47,67)],
        [(59,58),(51,66),(62,66)],[(59,58),(59,71)],[(24,77),(61,77)],[(66,66),(69,69),(73,62)]),
    "write__alt_axes":lines(
        [(86,76),(86,36)],[(82,41),(86,36),(90,41)],
        [(76,67),(117,67)],[(112,63),(117,67),(112,71)],
        [(92,65),(92,69)],[(84,61),(88,61)],[(82,75),(100,39)],[(97,42),(99,44)]),
    "draw__alt_base":lines(
        [(23,63),(38,52),(51,54),(62,63),(44,73),(32,71),(23,63)],
        [(62,63),(74,55),(74,71),(62,63)],[(36,60),(36,63)]),
    "draw__alt_feather":lines(
        [(27,32),(23,37),(25,43),(31,44),(35,39),(33,33),(27,32)],
        [(18,19),(23,23),(19,27),(15,23),(18,19)]),
    "draw__alt_stars":lines(
        [(65,33),(53,24),(49,26),(50,39),(65,33),(76,21),(81,23),(82,36),(65,33)],
        [(65,33),(59,45)],[(65,33),(74,44)]),
    "draw__alt_moon":lines(
        [(88,49),(95,44),(113,44),(120,49),(113,54),(95,54),(88,49)],
        [(88,49),(88,68),(104,73),(120,68),(120,49)]),
    # Intercept (0,1) of y = x + 1. Units on either axis are 7 mm.
    "write__axes":lines(
        [(86,76),(86,39)],[(82,44),(86,39),(90,44)],
        [(76,67),(117,67)],[(112,63),(117,67),(112,71)],
        [(93,65),(93,69)],[(84,60),(88,60)],[(77,69),(106,40)],[(85,59),(87,61)]),
    "write__origin":lines(
        [(24,42),(33,51)],[(33,42),(24,51)],[(39,45),(48,45)],[(39,49),(48,49)],
        [(58,40),(54,42),(54,49),(58,52),(62,50),(62,42),(58,40)]),
    "write__result":lines(
        [(24,60),(29,68)],[(34,59),(25,73)],[(38,63),(47,63)],[(38,67),(47,67)],
        [(53,62),(57,59),(57,70)],[(53,70),(61,70)],[(23,77),(61,77)],[(64,66),(67,69),(72,60)]),
    "draw__moon":lines(
        [(107,21),(98,21),(90,27),(88,36),(93,44),(102,49),(111,47),(118,40),
         (106,40),(101,31),(107,21)]),
    "draw__feather":lines(
        [(29,42),(37,38),(65,25)],[(36,38),(41,26),(54,24),(65,25),(57,37),(46,40),(36,38)],
        [(46,34),(49,27)],[(53,31),(59,31)]),
    "draw__stars":lines(
        [(92,55),(96,61),(92,68),(88,61),(92,55)],
        [(115,60),(120,67),(115,76),(110,67),(115,60)],[(23,53),(23,61)],[(19,57),(27,57)]),
}
# Each phrase draws ten strokes. Loops and diagonals stay on the paper;
# the nib lifts at discontinuities. A long stroke takes longer than a tick.
BEATS={}
for name,path in PATHS.items():
    assert len(path)==10
    if "__" not in name:continue
    weights=[((V(b)-V(a)).length**.52 + (2 if j==0 or path[j-1][1]!=a else 0))
             for j,(a,b) in enumerate(path)]
    BEATS[name]=[.11+.69*sum(weights[:i])/sum(weights) for i in range(len(path)+1)]


def meta(name):
    info={}
    if name=="write__support":
        info.update(lockHead=True,lookAcross=[(0,0),(.125,-.21),(.23,.57),(.417,.73),
            (.52,.33),(.58,.52),(.71,-.23),(.9,-.11),(1,0)])
    if name=="write__stretch":
        info.update(eyesClosed=[(0,0),(.237,.13),(.31,1),(.52,1),(.58,.38),(.69,0),(1,0)])
    if name in CUES:info["lookDown"]=[[t,g] for t,l,p,y,b,g in CUES[name][2]]
    if name in PATHS:info["strokes"]=PATHS[name]
    return info


def head(name,t,lean,twist,pitch,tilt,yaw):
    cues=CUES[name][2]
    def curve(i):return keyed(t,*[(c[0],c[i]) for c in cues])
    v=sin(TAU*t)
    lean=curve(1)+.56*sin(3*TAU*t)
    yaw=curve(3)+.55*v
    twist=(yaw-cues[0][3])*.25
    return lean,twist,curve(2)-lean,curve(4)+.46*v,yaw-twist


def pose(r,name,posture,t):
    poses.pose(r,name,posture,t,head=head,hands=hands)


def finish(r,name,t):
    if name=="write__support":
        # Same jaw geometry and hair clearance as the supported classroom
        # pose. Keep the writing hand and the current page independent.
        casual.finish(r,name,t)
    elif name=="write__stretch":
        # Let the upper back clear the raised sleeve and the chair back.
        k="hair.back.upper"
        r.bones[k].location+=(r.rot["chest"]@r.axes[k]).inverted()@V((0,.026,0))*bump(t,.18,.36,.6,.78)


def shoulder_break(r,t):
    lift=bump(t,.102,.381,.562,.872)
    reach=bump(t,.321,.458,.512,.654)
    k="hand.L"
    # Let the elbow clear the book before opening the palm above her head.
    r.bone("clavicle.L",rot(y=-26*lift))
    top=r.origin("upper_arm.L")+V((.50-.18*reach,.035,1)).normalized()*(.387+.046*reach)
    wrist=r.pos[k].lerp(top,lift)+V((.175,-.144,.041))*sin(pi*lift)
    mid=r.hand_rot("L",(.04,-.88,.44),(-.69,.19,.70))
    high=r.hand_rot("L",(.31+.38*reach,-.22,1),(-.88,.32,.41))
    palm=r.rot[k].slerp(mid,lift).slerp(mid.slerp(high,lift),lift)
    pole=(r.rot['chest']@V((.42,.6,-1))).lerp(V((1.21,.162,-.74)),lift)
    curl=lift*(.52-.39*reach)
    r.arm("L",wrist,palm,pole,{"press":1-lift,"relaxed":lift-curl,"grip":curl},lift=4*lift)
    for j,digit in enumerate(("index","middle","ring","little")):
        delay=.011*j
        r.open_digits[digit,"L"]=(.74-.068*j)*bump(t,.274+delay,.409+delay,.514+delay,.683+delay)


def hands(r,name,t,seated):
    base,kind=name.split("__")
    if base=="read":
        read(r,kind,t)
        return
    r.hold("sketch" if base=="draw" else "notes",(0,-.456,.72))
    sliding=kind in ("review","observe","track","think","recall")
    advance=(.022 if sliding else .006)*bump(t,.23,.31,.78,.91)
    r.arm("L",(.134-advance*.4,-.353-advance,.75725),
          r.hand_rot("L",(-.32,-1,0),(-1,.32,0)),fingers="press")
    if base=="lesson":
        lesson(r,kind,t)
        return
    origin=PATHS[base][0][0]
    surface=V((0,-.456,.73846))
    direction=V((.62+.04*sin(3*TAU*t),-.78,-.27))
    thumb=V((.68,.29,.68))
    if name in PATHS:
        r.hold("ink",surface)
        pen=surface+poses.stroke_position(r,PATHS[name],t,origin=origin,beats=BEATS[name])
    else:
        pen=surface+V((-.001*origin[0],.001*origin[1],.009))
        u=bump(t,.06,.31,.64,.91)
        if kind=="support":
            casual.supported(r,1,t,casual.fold(name,t),writing=True)
            hover=bump(t,.025,.161,.738,.914)
            trace=bump(t,.38,.52,.59,.74)
            pen=pen.lerp(V((-.105+.027*trace,-.419+.012*trace,.746+.004*sin(TAU*3*t))),hover)
            turn=rot((4+5*trace)*hover,-8*hover,(5-8*trace)*hover)
        elif kind=="stretch":
            shoulder_break(r,t)
            # Elbow bends first; the nib lifts before the weight moves back.
            hover=bump(t,.074,.25,.676,.897)
            pen=pen.lerp(V((-.129,-.313,.812+.004*sin(TAU*2*t))),hover)
            turn=rot(-5*hover,7*hover,-8*hover)
        elif kind in ("gesture","count","rest"):
            pen,turn=pause(r,base,kind,t,pen)
        elif kind=="page":
            u=bump(t,.025,.24,.774,.977)
            pen=pen.lerp(V((-.127,-.285,.92)),u)
            turn=rot(-5*u,-5*u,0)
            turn_copybook(r,base,t)
        elif kind=="think":
            # Pen poised under the chin. A pause, glance, then a short hover.
            pen=pen.lerp(V((-.035,-.24,.883+.007*sin(TAU*3*t))),u)
            turn=rot(-13*u,-18*u,7*u)
        elif kind=="frame":
            # Hold the pencil in the line of sight to compare proportions.
            x=-.063+.113*bump(t,.36,.50,.56,.66)
            pen=pen.lerp(V((x,-.367,.943)),u)
            turn=rot(16*u,(-15+13*sin(TAU*t))*u,0)
        elif kind=="observe":
            u=bump(t,.04,.24,.81,.94)
            preview=bump(t,.31,.44,.56,.72)
            pen=pen.lerp(V((-.104+.065*preview,-.334-.1*preview,.856-.099*preview)),u)
            turn=rot(u*12,u*(18-24*preview),0)
        else:
            u=bump(t,0,.11,.83,1)
            x=keyed(t,(.11,-.013),(.30,-.094),(.36,-.024),(.52,-.102),(.69,-.027),(.82,-.060))
            y=keyed(t,(.11,-.459),(.31,-.459),(.36,-.430),(.52,-.430),(.71,-.392))
            pen=pen.lerp(V((x,y,.748+.012*bump(t,.3,.34,.34,.38))),u)
            turn=rot(5*u,-2*u,0)
        direction=turn@direction
        thumb=turn@thumb
    poses.hold_pen(r,base,pen,direction,thumb)


def touch_chin(r,side):
    # A thoughtful fingertip touch, not a load-bearing pose. Follow the
    # head through its turn so the fingertip doesn't cut into the cheek.
    s=1 if side=="L" else -1
    tip=r.point("head",(.00335+s*.08535,-.154,1.1432))
    aim=r.rot["head"]@r.hand_rot(side,(-s*.4386,.3498,.8278),(s*.3909,.9037,-.1748))
    return tip,aim


def lesson(r,kind,t):
    wrist=V((-.126,-.352,.75725))
    hand=r.hand_rot("R",(.48,-1,0),(1,.48,0))
    pointer="relaxed"
    if kind=="track":
        wrist+=V((.028,-.008,0))*bump(t,.19,.25,.43,.52)
        r.arm("R",wrist,hand,fingers="press")
        return
    if kind=="answer":
        u=bump(t,.04,.23,.42,.64)
        aim=r.hand_rot("R",(.094,-.099,1),(1,0,0))
        point=V((-.241,-.144,1.347-.012*sin(TAU*2*t)))
        lift=V((-.037,-.055,.056))
        pointer="open"
    elif kind=="check":
        u=bump(t,.055,.18,.68,.81)
        row=bump(t,.40,.46,1,1.01)
        x=keyed(t,(.2,-.028),(.34,-.084),(.38,-.084),(.47,-.032),(.66,-.103))
        direction=(.46,-.69,-.64)
        aim=r.hand_rot("R",direction,(.81,.54,0))
        tip=(aim@r.hand_rest["R"])@V((.017,.121,-.014))
        point=V((x,-.449+row*.011,.7407+.014*bump(t,.36,.40,.44,.48)))-tip
        lift=V((-.006,.034,.04))
        pointer="point"
    elif kind=="recall":
        u=bump(t,.10,.23,.68,.81)
        point,aim=touch_chin(r,"R")
        lift=V((-.003,.022,.017))
    else:
        u=bump(t,.08,.22,.62,.85)
        aim=r.hand_rot("R",(.68,-1,-.23),(1,.55,.15))
        point=V((-.122,-.179,.637))
        lift=V((0,.079,.087))
        wl=r.pos["hand.L"].lerp(V((.122,-.179,.637)),u)+lift*sin(pi*u)
        ql=r.hand_rot("L",(-.68,-1,-.23),(-1,.55,.15))
        r.arm("L",wl,r.rot["hand.L"].slerp(ql,u),fingers={"press":1-u,"relaxed":u})
    r.arm("R",wrist.lerp(point,u)+lift*sin(pi*u),hand.slerp(aim,u),
          fingers={"press":1-u,pointer:u})


def read(r,kind,t):
    u=bump(t,.04,.27,.75,.96)
    at=V((0,-.307,.874+.003*sin(TAU*3*t)))
    q=rot(-57)
    if kind=="turn":
        turn=(t-.24)/.42
        at+=V((-.009,.015,.008))*u
        q=rot(-57+14*u)
        # Settle the turning leaf back into the page stack. Reset its
        # shape gradually, out of sight, before the next phrase.
        poses.reading(r,"flip",max(0,min(turn,1)),at=at,q=q)
        shown=bump(t,.20,.24,.66,.71)
        r.hold("page",at+q@V((0,0,-.004*(1-shown))),q)
        if t>=.71:
            # Keep the hidden panels flat while they return to the right.
            point=V((0,0,.0084))
            flip=1-smooth(.74,.94,t)
            arc=rot(y=12+156*flip)
            for i in range(5):
                b=r.bones[f"leaf.{i}"]
                b.location=point
                b.rotation_quaternion=arc
                point+=arc@V((-.0222,0,0))
        scale=1-bump(t,.71,.74,.94,.97)
        if scale<1:
            r.hold("page",at+q@V((0,0,-.004)),q,max(.00001,scale))
        return
    if kind=="lower":
        v=bump(t,.16,.36,.63,.86)
        at+=V((.021,.061,-.10))*v
        q=rot(-57+36*v,-5*v,-7*v)
    elif kind=="detail":
        shift=bump(t,.42,.51,.61,.76)
        at+=V((-.026*shift,.034*u,.095*u))
        q=rot(-57-11*u,-6*shift,-3*u)
    elif kind=="window":
        at+=V((.070,.014,.046))*u
        q=rot(-57+6*u,5*u,18*u)
    else:
        at+=V((.017,0,.021))*u
        q=rot(-57+13*u,-3*u,5*u)
    poses.reading(r,"read",t,at=at,q=q)
    if kind=="margin":
        # Move away from the fore-edge first; the index then follows two
        # lines. The left thumb and four fingers keep the book open throughout.
        wing=q@rot(y=12)
        loose=bump(t,.08,.16,.85,.92)
        slide=bump(t,.155,.30,.72,.85)
        x=keyed(t,(.3,-.036),(.45,-.096),(.53,-.029),(.71,-.084))
        line=.042+.018*smooth(.46,.54,t)
        tip=at+wing@V((x,line,.0092+.008*bump(t,.45,.48,.51,.54)))
        aim=r.hand_rot("R",wing@V((.56,-.51,-.64)),wing@V((.11,-.84,.28)))
        end=tip-(aim@r.hand_rest["R"])@V((.017,.121,-.014))
        hover=r.pos["hand.R"]+wing@V((-.070,.022,0))*loose
        lift=wing@V((-.021,.016,.047))*sin(pi*slide)
        r.arm("R",hover.lerp(end,slide)+lift,r.rot["hand.R"].slerp(aim,slide),
              fingers={"book":1-slide,"point":slide})


def turn_copybook(r,base,t):
    """Lift the pencil out of the way; push the near corner over with the
    left index. At .74 the old ink is completely under the new page."""
    mode="sheetnotes" if base=="write" else "sheetsketch"
    shown=bump(t,.14,.24,.746,.796)
    mount=V((0,-.456,.7325+.008*shown))
    hidden=bump(t,.80,.83,.958,.986)
    r.hold(mode,mount,scale=max(.00001,1-hidden))
    corner=V((0,0,0))
    for i in range(5):
        delay=.014*(4-i)
        phase=smooth(.28+delay,.648+delay,t)-smooth(.83,.956,t)
        arc=rot(y=-180*phase)
        b=r.bones[f"{mode}.{i}"]
        b.location=corner
        b.rotation_quaternion=arc
        corner+=arc@V((.0276,0,0))
    # Stop following the corner as gravity takes the last fifth of the page.
    u=bump(t,.08,.264,.565,.782)
    aim=r.hand_rot("L",(-.50,-.71,-.56),(-.74,.60,0))
    tip=(aim@r.hand_rest["L"])@V((.017,.121,.014))
    # The pad sits 1.2 mm behind the tip reference along the near edge.
    end=mount+corner+V((-.0001,.0882,.00035))-tip
    wrist=V((.134,-.353,.75725)).lerp(end,u)+V((.022,.031,.051))*sin(pi*u)
    q=r.hand_rot("L",(-.32,-1,0),(-1,.32,0))
    r.arm("L",wrist,q.slerp(aim,u),fingers={"press":1-u,"point":u})


def pause(r,base,kind,t,pen):
    u=bump(t,.068,.23,.62,.83)
    lift=V((.01,.009,.05))
    fingers={"press":1-u,"relaxed":u}
    if kind=="count":
        hand=r.hand_rot("L",(-.19,-.25,.98),(.23,.93,.09))
        end=V((.114-.03*sin(TAU*t),-.269,1.012))
        fingers={"press":1-u,"point":u}
        # Index already extended; unfold the other fingers one by one.
        for i,digit in enumerate(("middle","ring","little")):
            cue=.28+.094*i
            r.open_digits[(digit,"L")]=.89*bump(t,cue,cue+.041,.59,.69)
        pen=pen.lerp(V((-.078,-.402,.748+.021*sin(3*pi*t)**2)),u)
        turn=rot(7*u,-5*u,2*u)
    elif kind=="gesture":
        hand=r.hand_rot("L",(-.12,-.39,.95),(-.50,.78,.46))
        end=V((.127,-.30,.928))
        fingers={"press":1-u,"point":u}
        r.open_digits[("thumb","L")]=u*.88
        circle=TAU*smooth(.22,.55,t)
        pen=pen.lerp(V((-.049+.063*sin(circle),-.31,.907+.053*sin(circle+.5*pi))),u)
        turn=rot(-8*u,-13*u,6*u*sin(circle))
    elif base=="write":
        u=bump(t,.087,.245,.678,.842)
        end,hand=touch_chin(r,"L")
        pen=pen.lerp(V((-.065,-.407,.744+.012*bump(t,.46,.54,.63,.69))),u)
        turn=rot(6*u,-5*u,-6*u)
        fingers={"press":1-u,"relaxed":u}
    else:
        # Turn the free wrist palm-up and loosen it while sitting back.
        relax=sin(.5*pi*bump(t,.27,.415,.531,.62))
        hand=r.hand_rot("L",(-.16,-.37,.86),(-.89,-.19,.09))
        end=V((.207+.047*relax,-.195,.926+.042*relax))
        fingers={"press":1-u,"relaxed":u*(1-relax),"open":u*relax}
        pen=pen.lerp(V((-.177-.047*relax,-.242,.84+.047*relax)),u)
        turn=rot(-12*u,-23*u,0)
    point=r.pos["hand.L"].lerp(end,u)+lift*sin(pi*u)
    aim=r.rot["hand.L"].slerp(hand,u)
    r.arm("L",point,aim,fingers=fingers)
    return pen,turn
