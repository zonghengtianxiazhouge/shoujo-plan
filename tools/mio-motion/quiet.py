"""Small changes of intent for longer actions.

Every take begins and ends in its family's first pose. Gaits retain the
original planted foot/hip solution; only the upper body changes in between.
Coordinates for gestures are in the upper-body rest frame, in metres.
"""
from math import sin, cos, pi, tau
import poses
from poses import V, Q, SIDES, bump, keyed, rot, smooth


TAKES = {
    "stand": [("fold", "在身前拢起双手", 11), ("collar", "理一理领口", 8.5)],
    "sit": [("settle", "往前欠身", 10), ("fold", "交叠双手休息", 12)],
    "breathe": [("chest", "手按胸前慢慢呼气", 11), ("shoulders", "松开双肩", 9)],
    "sleep": [("settle", "在枕上偏过脸", 13), ("sigh", "睡梦中轻叹", 11)],
    "music": [("tempo", "手指跟着打拍子", 8), ("adjust", "扶一下右边耳罩", 10)],
    "call": [("explain", "一边讲一边比划", 8.5), ("listen", "安静听电话", 11.5)],
    "bench": [("sun", "抬头望向远处", 10.5), ("settle", "往前坐一点", 12)],
    "window": [("follow", "目光沿远处缓缓移动", 12), ("fold", "拢手出神", 10)],
    "movie": [("anticipate", "往前探身看银幕", 11), ("react", "轻掩嘴角", 8)],
    "choose": [("compare", "指着另一件比较", 9.5), ("consider", "歪头想一想", 7.5)],
    "browse": [("trace", "沿着书脊挑书", 11), ("lower", "看看矮架上的书", 9)],
    "sort": [("inspect", "看看手里这本书", 9), ("align", "轻轻对齐书脊", 8.5)],
    "buy": [("receipt", "看一眼手机", 10), ("wait", "收手等候", 10)],
    "talk": [("explain", "摊手解释", 7), ("recall", "想了想接着说", 9.5)],
    "listen": [("agree", "轻点头回应", 7.5), ("incline", "稍稍侧身听", 10)],
    "gaze": [("study", "凑近细看", 8), ("consider", "静静想一会儿", 11)],
    "walk": [("swing", "轻快摆臂", 6), ("collar", "边走边理领口", 6)],
    "jog": [("drive", "收肘向前跑", 6), ("loosen", "跑动中松松双手", 6)],
}

# Longer phrases move between two intentions. Each landmark is a change from
# the opening: lean, tilt, turn, nod, cant and look (degrees). The eyes/head
# lead on changes of direction; the chest catches up. The timing and two
# hands are choreographed separately below, not speed variants of short takes.
PHRASES = {
    "stand": [
        ("cuff","看看手腕，松开手指",14,(4,2,4,16,3,7),(2,0,-4,7,-4,-4)),
        ("tuck","侧头拢一拢鬓发",15,(-1,2,6,-3,-3,14),(3,-3,-7,4,9,-5)),
        ("stretch","抬肩活动颈侧",13.5,(-2,-4,-2,2,13,3),(1,3,1,4,-10,-2))],
    "sit": [
        ("palms","翻过掌心舒展手腕",14.5,(9,-2,-4,7,6,1),(3,0,2,10,-4,-2)),
        ("think","托腮走神，再坐直",15,(5,3,3,5,-7,9),(-3,-1,-5,-3,3,-11)),
        ("relax","松松肩，抚平膝前的裙褶",13,(-2,1,0,-6,0,3),(8,-1,-2,6,4,-2))],
    "breathe": [
        ("belly","感受腹部起伏，再缓缓吐气",14,(2,-1,-1,4,2,-2),(-3,0,1,-5,-2,2)),
        ("guide","双手随呼吸抬起又落下",15,(-4,0,-1,-4,-2,0),(3,1,1,5,3,0)),
        ("release","侧颈放松，长舒一口气",14,(1,3,3,-6,-13,4),(-2,-2,-2,1,10,-2))],
    "music": [
        ("melody","指尖随着旋律轻轻起伏",14,(1,-3,-3,-2,6,3),(-3,2,4,-6,-4,-2)),
        ("chorus","双手扶住耳机听一段",15,(4,1,0,2,-2,-3),(1,-2,-3,-6,3,2)),
        ("piano","两手在膝上弹一段音阶",14.5,(6,-2,1,4,4,-6),(3,3,2,-4,-6,6))],
    "call": [
        ("ponder","听到要紧处，抬手想了想",14.5,(5,3,3,4,-4,2),(2,-1,2,-3,4,9)),
        ("idea","想起一件事，竖起食指",15,(-1,1,-4,-6,3,4),(5,-2,3,1,-2,-5)),
        ("aside","掩住嘴小声说，再放松下来",13.5,(7,-2,-2,1,3,-2),(-2,2,0,-4,4,6))],
    "bench": [
        ("breeze","转过脸，抬手拢住鬓发",14.5,(1,1,-8,-5,-5,-12),(4,-2,4,-6,6,1)),
        ("drift","望着身边出神，慢慢回过头",14,(5,-3,8,2,4,22),(-2,1,0,-4,3,8)),
        ("ease","舒展双手，再把手放回膝头",13,(-2,2,-3,-7,-4,-2),(8,-2,1,1,3,4))],
    "window": [
        ("track","用指尖描画远处的一线轮廓",15,(2,-1,5,-3,-2,3),(3,1,-7,1,3,-27)),
        ("shade","用手遮一遮亮处，向外细看",14,(7,-1,-3,-9,4,-12),(4,2,1,3,-2,-3)),
        ("below","从近处移目，望向更远的地方",13,(8,1,-4,12,3,-21),(-2,-2,4,-10,-4,4))],
    "movie": [
        ("startle","被情节惊了一下，慢慢松口气",14,(5,1,2,-4,-2,2),(-2,-1,-2,1,4,-1)),
        ("suspense","两手握紧，坐直等待转折",15,(10,-1,-1,-7,-1,3),(2,2,1,-1,-4,-5)),
        ("moved","抚着胸口，看入了神",13.5,(-1,-1,2,2,6,-2),(7,1,0,-6,1,2))],
    "choose": [
        ("shortlist","指尖在上下两件之间犹豫",15,(2,-1,5,-9,2,6),(5,2,-3,5,-4,-7)),
        ("count","竖起手指盘算，又看一眼",14,(1,2,-3,5,5,-6),(5,-2,3,-4,-4,8)),
        ("decide","从旁边看到眼前，点头选好",15,(2,-2,-6,-4,6,-12),(4,1,2,-5,-3,3))],
    "browse": [
        ("high","往上排找，指着一处细看",15,(-2,-1,-6,-18,2,-9),(5,2,-3,-13,4,7)),
        ("near","凑近看小字，歪头琢磨",14,(10,-3,4,-7,4,3),(2,1,-3,3,8,-1)),
        ("pick","顺着书架看过去，又回看一本",14,(2,2,6,0,5,12),(6,0,-4,-4,-3,-6))],
    "sort": [
        ("support","双手托起书，看看封面",15,(3,-2,1,6,3,-2),(1,1,2,-2,-2,2)),
        ("space","先找到空位，再把书靠过去",15,(2,1,6,-7,2,5),(4,0,-1,-4,-3,5)),
        ("check","翻转书身，检查朝向",14.5,(2,2,2,6,-5,-3),(3,-2,-2,4,5,0))],
    "buy": [
        ("thanks","抬头向店员点头致谢",15,(-3,1,1,-12,2,2),(1,-1,-2,-9,1,4)),
        ("watch","放低手机，回头看看身旁",15,(-2,-1,-10,-7,3,-18),(0,2,5,-9,-3,3)),
        ("clarify","用空手指向柜台一侧",15,(2,2,6,1,3,9),(-2,0,-1,-10,-4,5))],
    "talk": [
        ("point","举起食指补充一句",15,(-2,1,3,-2,7,3),(5,-2,-3,-1,-3,-4)),
        ("measure","双手比画大小，歪头解释",15,(2,-1,1,4,-2,-3),(4,2,-5,-6,5,3)),
        ("share","先指指自己，再轻轻摊手",15,(4,2,-2,3,2,4),(2,-3,3,-4,-7,-4))],
    "listen": [
        ("empathy","抚着胸口，轻点头示意",14.5,(0,2,-2,-2,6,2),(4,-2,2,-4,1,-3)),
        ("curious","带着疑问想想，再抬头听",14.5,(1,2,-4,3,10,0),(4,-1,1,-8,1,-1)),
        ("attend","侧过身听，又转回来回应",14,(2,1,8,-6,-1,-9),(1,-1,-4,1,7,4))],
    "gaze": [
        ("scan","从上往下细看",14,(2,-2,3,-10,4,3),(6,2,-3,9,-6,-2)),
        ("follow","抬起指尖逐处看过去",15,(4,1,6,-3,3,8),(3,-1,-6,-1,0,-7)),
        ("notice","注意到一处，往前看了看",14.5,(-1,1,-2,-4,-7,-6),(7,-3,1,-4,5,1))],
}

LANDMARKS = {}
for group,phrases in PHRASES.items():
    for slug,label,length,first,last in phrases:
        TAKES[group].append((slug,label,length))
        LANDMARKS[group,slug] = first,last
TAKES["sleep"] += [("nestle","朝枕侧微微缩起肩",14),("dream","睡梦中轻动下颌",14.5),
                   ("stir","换个方向，呼吸又缓下来",15)]


CLIPS = [
    (family+"__"+slug, title+" · "+caption, length, posture, facilities)
    for family,title,_,posture,facilities in poses.SPECS
    if family in TAKES or family in ("talk_sit","listen_sit","gaze_sit")
    for slug,caption,length in TAKES[family.removesuffix("_sit")]
]


def torso(r,lean=0,tilt=0,twist=0,nod=0,cant=0,look=0):
    """Rotate joints relative to the source pose, keeping the pelvis and feet."""
    joints=[("spine",.62*lean,.64*tilt,.47*twist),
            ("chest",.38*lean,.36*tilt,.53*twist),
            ("neck",.33*nod,.49*cant,.46*look),
            ("head",.67*nod,.51*cant,.54*look)]
    local={n:r.rot[r.parent[n]].inverted()@r.rot[n] for n,*_ in joints}
    for n,p,b,y in joints:
        r.bone(n,local[n]@rot(p,b,y))


def hands(r,seated,air):
    for side,s in SIDES:
        if seated:
            wrist=V((.122*s,-.179,.637))
            q=r.hand_rot(side,(-s*.68,-1,-.23),(-s,.55,.15))
        else:
            shoulder=r.point("chest",r.rest["upper_arm."+side])
            wrist=shoulder+V((s*(.103+.004*air),-.04-.014*air,-.423))
            q=r.hand_rot(side,(0,-.19,-1),(s*.24,-1,.2))
        r.arm(side,wrist,q)


def reach(r,side,w,at,aim,thumb,finger="relaxed",strength=1,space="chest",arc=.09,lift=0):
    """Reach in a shallow arc. When raising a hand, let the fingers lead the wrist."""
    if w<=0:return
    name="hand."+side
    s=1 if side=="L" else -1
    q=r.rot[space] if space else Q()
    goal=r.point(space,at) if space else V(at)
    wrist=r.pos[name].lerp(goal,w)+V((.019*s,-arc,lift))*sin(pi*w)
    end=r.hand_rot(side,q@V(aim),q@V(thumb))
    start=r.rot[name]
    if aim[2]>.57:
        middle=r.hand_rot(side,(-s*.34,-1,.22),(-s*.62,.06,.68))
        # Spherical Bezier: no stop or sudden wrist flip at the middle pose.
        hand=start.slerp(middle,w).slerp(middle.slerp(end,w),w)
    else:
        hand=start.slerp(end,w)
    fingers="relaxed" if finger=="relaxed" else {"relaxed":1-strength*w,finger:strength*w}
    r.arm(side,wrist,hand,fingers=fingers)


def chest(r,side,u,h=1.014):
    s=1 if side=="L" else -1
    reach(r,side,u,(.094*s,-.194,h),(-.58*s,.12,.83),
          (.31*s,-.18,.95),"open",.31)


def outward(r,side,u,accent):
    s=1 if side=="L" else -1
    reach(r,side,u,(s*(.13+.03*accent),-.229-.036*accent,1.015+.039*accent),
          (-s*.33,-.84,.47),(s*.97,-.12,.60),"open",.35,arc=.045)


def fold(r,seated,w):
    for side,s in SIDES:
        if seated:
            # The right hand sits above the back of the left, clear of the skirt.
            reach(r,side,w,(.076*s,-.208,.674-.027*s),(-s,-.43,-.13),
                  (-.44*s,1,.12),"open",.12,None,.042,.021)
        else:
            reach(r,side,w,(.078*s,-.210+.024*s,.851+.013*s),(-.91*s,0,-.36),
                  (-.25*s,-.06,1),"grip",.10,arc=.061)


def head_and_body(family,slug,t,w):
    """Lean, side bend, chest turn, pitch, head tilt, gaze relative to the opening."""
    a=sin(t*tau)
    beat=sin(t*tau*2)
    step=smooth(.34,.58,t)
    nod=bump(t,.25,.31,.321,.40)
    second=bump(t,.54,.595,.602,.69)
    if family=="talk":
        if slug=="explain":return (4,-1,4,-5+3*beat,-5,2-5*step)
        return (1,2,-3,-6+9*step+5*second,6-8*step,-6+8*step)
    if family=="listen":
        if slug=="agree":return (2,-2,1,-3+11*nod+7*second,3,2)
        return (5,3,-3,-4+5*second,12-5*step,3)
    if family=="gaze":
        if slug=="study":return (7,1,2,-5+5*beat,-3-5*step,3*a)
        return (1,-3,-4,1+5*step,8,2)
    if family=="call":
        if slug=="listen":return (2,-3,2,3+6*nod+4*second,1,2-6*step)
        return (4,2,-2,-3+2.6*beat,5,-7+5*step)
    if family=="music":
        if slug=="tempo":return (1.9,1.5*beat,2*a,3*cos(tau*t*8),4.2*beat,0)
        return (2,-1,-2,4-11*step+2*sin(tau*t*6),4,4)
    if family=="movie":
        if slug=="anticipate":return (13,-1,0,-14,2,-3+6*step)
        return (2-4*nod,2,0,3-5*nod,-3,3*a)
    if family=="breathe":
        if slug=="shoulders":return (-2*a,2*beat,0,-9*a-2,-4*beat,0)
        return (-1+4*step,1,0,4+7*step,-3,0)
    if family=="window":
        if slug=="follow":return (2,0,-9+5*step,-11+12*step,-4,-33+18*step)
        return (1,1,-5,7+6*step,5,-11-5*step)
    if family=="bench":
        if slug=="sun":return (-2,1,5,-14+2*beat,3,11-19*step)
        return (11,-1,-6,-9,4,-10+4*step)
    if family in ("buy","sort"):
        if slug in ("inspect","receipt"):return (3,-1,-2,11-7*step,4,2)
        return (-1,0,3,-8+4*second,-4,3)
    if family=="choose":
        if slug=="compare":return (4,1,7-4*step,1+2*beat,2,9-15*step)
        return (1,-2,-5,1,8,-6+5*step)
    if family=="browse":
        if slug=="trace":return (3,2*a,5*a,-4,2,12*a)
        return (9,-1,-3,12+3*a,4,-4+8*step)
    if slug=="fold":return (2,-2,1,6-5*step,5,-5)
    if slug=="settle":return (9,1,-1,-5,-3,8*a)
    return (2,1,3,12-14*step,-4,4)


def sleep(r,slug,t,w):
    poses.pose(r,"sleep","lie",2*t)
    # Remain supine, never roll the body through the fitted duvet. The motion
    # of both wrists stays in the plane of the blanket rather than lifting it.
    drift=bump(t,.11,.34,.72,.97)
    curl=0
    if slug=="settle":
        torso(r,nod=1.5*w,cant=-2*drift,look=-20*drift)
    elif slug=="sigh":
        breath=keyed(t,(0,0),(.25,-.8),(.33,-1),(.62,.6),(.94,0))
        torso(r,lean=breath*.54,nod=-breath,look=5*drift)
    elif slug=="nestle":
        curl=bump(t,.26,.43,.512,.802)
        torso(r,nod=2.8*curl,cant=-6.8*drift,look=9*w)
    elif slug=="dream":
        dream=bump(t,.21,.36,.39,.53)+.65*bump(t,.61,.737,.74,.86)
        torso(r,nod=4.4*dream,cant=2.4*drift,look=-11*w)
    else:
        restless=keyed(t,(.04,0),(.21,7),(.34,12),(.526,-8),(.67,-13),(.976,0))
        curl=-.67*bump(t,.33,.60,.65,.81)
        torso(r,nod=-.8*drift,cant=-.19*restless,look=restless)
    for side,s in SIDES:
        key="hand."+side
        offset=r.rot["hips"]@V((s*.002,-.004,.005*s))
        pole=r.rot["chest"]@V((s*.96,.27,-1))
        r.arm(side,r.pos[key]+offset*w,r.rot[key],pole,
              {"relaxed":.32+w*(.27 if slug=="settle" else .22)},lift=4*max(0,s*curl))


def locomotion(r,family,slug,t,w):
    # Exactly six walking or eight running periods in either six-second take.
    phase=t*(6 if family=="walk" else 8)%1
    poses.pose(r,family,"stand",phase)
    if slug=="collar":
        chest(r,"R",bump(t,.10,.32,.52,.77),1.03+.018*sin(tau*t))
        return
    for side,s in SIDES:
        k=s*cos(tau*phase)
        h="hand."+side
        u=r.pos[h]
        if slug=="swing":
            u+=V((.007*s,.032*k,.035-.026*k))*w
            r.arm(side,u,rot(-8*w)@r.rot[h],fingers={"relaxed":1-.16*w,"grip":.16*w})
        elif slug=="drive":
            u+=V((s*.005,.017*k,.038-.018*k))*w
            r.arm(side,u,rot(7*w)@r.rot[h],fingers={"relaxed":.32-.16*w,"grip":.68+.16*w})
        else:
            u+=V((.034*s,-.028*k,-.061+.017*k))*w
            r.arm(side,u,rot(14*w)@r.rot[h],fingers={"relaxed":.32+.56*w,"grip":.68-.56*w})


def goods(r,family,slug,t,w):
    progress=smooth(.36,.57,t)
    if family=="buy":
        # The original buy is the only handover. The phone stays on Mio's side
        # of the counter during both follow-ups.
        check=slug=="receipt"
        q=rot(88-51*w,-9-10*w,-28-66*w) if check else rot(88+7*w,-9+24*w,-28-15*w)
        center=V((-.035,-.238,.996))+w*(V((.083,-.049,.089)) if check else V((-.010,.032,-.052)))
        wrist,hand=poses.book_hand(r,"R",center+q@V((-.032,-.043,0)),q@rot(180))
        r.arm("R",wrist,hand,fingers="book")
        r.hold("phone",center+r.pos["hand.R"]-wrist,q)
    elif family=="sort":
        inspect=slug=="inspect"
        q=rot(90-19*w if inspect else 90,-3+3*w,-10+(13 if inspect else 10)*w)
        center=V((-.076,-.226,1.075))
        center+=w*(V((.036,-.068,.026)) if inspect else V((.077-.059*progress,-.153,.056)))
        edge=center+q@V((-.048,0,0))
        hold=r.grip("R",edge,(.77,-.65,.17),(.27,.4,1),"pinch",poses.PINCH)
        r.hold("hardback",center+hold-edge,q)
    elif slug=="consider":
        chest(r,"R",w,1.006)
    elif slug=="lower":
        reach(r,"R",w,(-.139+.073*progress,-.312,.915),(.362,-.92,.134),(.671,.12,.633),
              "point",.45,None,.055)
    else:
        x=.136-.211*progress
        h=1.113 if family=="choose" else 1.172
        reach(r,"L",w,(x,-.314,h-.035*progress),(-.267,-.94,.231),(-.75,.16,.69),
              "point",.94 if family=="choose" else .63,None,.064)


def leisure(r,family,slug,t,w):
    q=r.rot["head"]
    if family=="music":
        center=r.point("head",(.00335,-.009,1.327))
        r.hold("phones",center,q)
        if slug=="adjust":
            u=bump(t,.12,.26,.39,.57)
            reach(r,"R",u,(-.19,-.05,1.251),(0,.24,1),(0,-1,0),"open",.51,space="head")
        else:
            for side,s in SIDES:
                beat=.5*(1+s*sin(tau*t*8))
                off=w*beat
                h="hand."+side
                r.arm(side,r.pos[h]+V((0,-.006,.020))*off,rot(-6*off)@r.rot[h],
                      fingers={"relaxed":1-.29*off,"open":.29*off})
    elif family=="call":
        poses.phone(r,"call",0)
        if slug=="explain":
            outward(r,"L",bump(t,.092,.253,.592,.794),sin(2*tau*t))
        else:
            u=r.pos["hand.L"]
            r.arm("L",u+w*V((-.055,-.018,.016)),r.rot["hand.L"])
    elif slug=="react":
        reach(r,"R",bump(t,.13,.269,.47,.743),(-.061,-.192,1.148),(.473,.169,.81),
              (-.814,-.16,.59),"open",.18,space="head")
    elif slug in ("sun","anticipate"):
        fold(r,True,w)
    else:
        # Slide both hands forward over the lap as the torso comes forward.
        for side,s in SIDES:
            reach(r,side,w,(s*.091,-.269,.591),(-s*.18,-.89,-.37),(-s,0,0),
                  "open",.56,None,0,.031)


def landmark(group,slug,t):
    a,b=LANDMARKS[group,slug]
    # Offset the head by roughly half a second from the shoulders.
    values=[]
    for j,(x,y) in enumerate(zip(a,b)):
        u=t+(.034 if j>=3 else 0)
        values.append(keyed(u,(.04,0),(.248,x),(.36,x),(.626,y),(.791,y),(.987,0)))
    l,tilt,twist,nod,cant,look=values
    if group=="music":
        pulse=sin(6*tau*t)
        tilt+=1.25*pulse
        nod+=1.6*sin(11*tau*t)
        cant+=2.25*pulse
    if group=="talk" or group=="call" and slug!="ponder":
        nod+=2.35*sin(5*tau*t)
        tilt+=.8*sin(2*tau*t)
    if group=="listen" or slug in ("ponder","decide"):
        nod+=8*bump(t,.61,.659,.665,.726)+5*bump(t,.76,.806,.81,.854)
    if slug=="thanks":
        bow=bump(t,.39,.49,.519,.628)
        l+=9*bow
        nod+=12*bow+4.8*bump(t,.69,.729,.75,.815)
    if slug=="startle":
        recoil=bump(t,.334,.375,.39,.523)
        l-=10*recoil
        nod-=3*recoil
    if slug=="notice":
        nod-=8*bump(t,.36,.419,.447,.55)
    if group=="breathe":
        l-=1.85*sin(tau*t*3)
        nod-=2.50*sin(tau*t*3)
    return l,tilt,twist,nod,cant,look


def tuft(r,side,u,sweep):
    s=1 if side=="L" else -1
    reach(r,side,u,(s*(.162+.019*sweep),-.144+.063*sweep,1.238-.044*sweep),
          (-.18*s,.14,.93),(-.72*s,-1,.20),"open",.49,"head")


def chin(r,side,u):
    s=1 if side=="L" else -1
    reach(r,side,u,(.079*s,-.169,1.145),(-s*.56,.08,.82),
          (.43*s,-.22,.81),"grip",.21,"head")


def index(r,side,u,y):
    s=1 if side=="L" else -1
    reach(r,side,u,(s*.146,-.237,1.072+y*.024),(-.18*s,-.18,1),
          (-.74*s,-.58,.47),"point",.97,arc=.056)


def shoulder_roll(r,t,u):
    if u<=0:return
    release=smooth(.38,.79,t)
    for side,s in SIDES:
        h="hand."+side
        roll=u*(.81+.19*s*sin(tau*t*2))
        wrist=r.pos[h]+roll*V((s*(.028+.021*release),.009-.04*release,.031))
        r.arm(side,wrist,r.rot[h],lift=8.8*roll,fingers={"relaxed":1-.37*roll})


def roll_palms(r,u,accent):
    for side,s in SIDES:
        h="hand."+side
        goal=V((.106*s,-.234,.723+s*accent*.023))
        wrist=r.pos[h].lerp(goal,u)
        hand=r.hand_rot(side,(-s*.37,-.91,.21),(s*.91,-.14,.46))
        hand=r.rot[h].slerp(hand,u)
        relax=.46-.30*sin(s*accent*pi)
        r.arm(side,wrist,hand,fingers={"open":u*relax,"relaxed":1-u*relax})


def line(r,side,u,x,height):
    s=1 if side=="L" else -1
    reach(r,side,u,(x,-.314,height),(-.21*s,-.85,.46),
          (-s*.79,.13,.55),"point",.91,arc=.048)


def close_book(r,slug,t,a,b,w):
    center=V((-.076,-.226,1.075))
    if slug=="space":
        center+=V((-.032,-.024,-.165))*a+V((.098,-.162,.026))*b
        q=rot(90-14*a,-3+3*b,-10+10*b)
        line(r,"L",a,.165-.075*smooth(.18,.38,t),1.073)
    elif slug=="check":
        q=rot(90-34*a+8*b,-3+5*a,-10-27*a+29*b)
        center+=V((.018,-.096,.048))*a+V((.053,-.064,-.024))*b
        chest(r,"L",b,1.01)
    else:
        q=rot(90-21*w,-3+3*w,-10+14*b)
        center+=V((.073,-.101,.058))*w+V((0,-.031,.021))*b
    # The book cannot turn inside a fixed pinch: rotate both hand axes with it.
    delta=q@rot(90,-3,-10).inverted()
    edge=center+q@V((-.048,0,0))
    actual=r.grip("R",edge,delta@V((.77,-.65,.17)),delta@V((.27,.4,1)),"pinch",poses.PINCH)
    center+=actual-edge
    r.hold("hardback",center,q)
    if slug=="support":
        # Left palm supports the foot of the book; right fingertips keep the spine.
        reach(r,"L",bump(t,.22,.36,.70,.823),center+q@V((.089,-.0755,-.006)),
              q@V((-.96,-.13,.15)),q@V((.11,.18,.99)),"open",.86,None,.036)


def waiting(r,slug,a,b,w):
    # Never extend back over the counter, even during the nod and glance aside.
    low=.93*w if slug=="watch" else .52*a+.83*b
    at=V((-.035,-.238,.996))+V((-.081,.008,-.164))*low
    q=rot(88+5*low,-9+41*low,-28-50*low)
    wrist,hand=poses.book_hand(r,"R",at+q@V((-.032,-.043,0)),q@rot(180))
    r.arm("R",wrist,hand,fingers="book")
    r.hold("phone",at+r.pos["hand.R"]-wrist,q)
    if slug=="thanks":
        chest(r,"L",a,1.033)
    elif slug=="clarify":
        line(r,"L",a,.208,1.045)
        outward(r,"L",b,.18)


def listening(r,slug,t,a,b,w):
    q=r.rot["head"]
    r.hold("phones",r.point("head",(.00335,-.009,1.327)),q)
    for side,s in SIDES:
        if slug=="chorus":
            u=bump(t,.07+.07*s,.29+.052*s,.612-.074*s,.774-.068*s)
            reach(r,side,u,(.00335+s*.194,-.054,1.25),(0,.24,1),(0,-1,0),"open",.51,"head")
        elif slug=="piano":
            h="hand."+side
            beat=.5+.5*sin(tau*(t*17+s*.24))
            flutter=w*(beat*(.63+s*.33*(b-a)))
            offset=V((s*.023+.027*sin(tau*t),-.036,-.006+.016*beat))*w
            r.arm(side,r.pos[h]+offset,rot(-7*beat*w)@r.rot[h],
                  fingers={"relaxed":1-.79*w,"point":.27*flutter,"open":.79*w-.27*flutter})
        else:
            u=a if side=="L" else b
            reach(r,side,u,(s*.109+.032*cos(tau*t*4),-.216,1.025+.027*sin(tau*t*4)),
                  (-.27*s,-.65,.72),(-.90*s,-.16,.26),"point",.73,arc=.062)


def phrase(r,group,slug,t,w,seated):
    a=bump(t,.061,.223,.315,.505)
    b=bump(t,.505,.658,.747,.954)
    sweep=smooth(.298,.603,t)
    accent=sin(tau*2*t)
    if group=="sort":
        close_book(r,slug,t,a,b,w)
    elif group=="buy":
        waiting(r,slug,a,b,w)
    elif group=="music":
        listening(r,slug,t,a,b,w)
    elif group=="call":
        poses.phone(r,"call",0)
        if slug=="ponder":
            chin(r,"L",a)
            chest(r,"L",b,.992)
        elif slug=="idea":
            index(r,"L",a,accent)
            outward(r,"L",b,.62+.38*accent)
        else:
            reach(r,"L",a,(.087,-.205,1.164),(-.58,.17,.81),
                  (.71,-.12,.56),"open",.25,space="head")
            reach(r,"L",b,(.096,-.264,.607),(-.2,-1,-.22),(-1,0,0),"open",.56,None,0,.027)
    elif group=="talk":
        if slug=="point":
            index(r,"R",a,accent)
            outward(r,"L",b,.88*accent)
        elif slug=="share":
            chest(r,"L",a)
            outward(r,"R",b,accent)
        else:
            width=.07+.094*sweep+.019*sin(tau*t*3)
            for side,s in SIDES:
                reach(r,side,w,(width*s,-.246,1.054-.042*sweep),(.08*s,-.89,.45),
                      (.15*s,.54,1),"open",.56,arc=.045)
    elif group=="listen":
        if slug=="empathy":
            chest(r,"L",a)
            fold(r,seated,b)
        elif slug=="curious":
            # Below the chin rather than fixed to it: seated eyes can face a partner.
            reach(r,"R",a,(-.095,-.206,1.073),(.38,0,.88),(-.61,-.35,.42),"grip",.3)
            outward(r,"R",.71*b,-.28)
        else:
            fold(r,seated,a)
            chest(r,"R",b,.970)
    elif group=="gaze":
        if slug=="scan":
            fold(r,seated,a)
            reach(r,"L",b,(.102,-.231,1.005),(-.33,-.72,.40),(-.77,.26,.44),"point",.59)
        elif slug=="follow":
            line(r,"R",w,.038-.169*sweep,1.15-.057*sweep)
        else:
            chest(r,"L",bump(t,.308,.429,.501,.659),1.041)
            outward(r,"R",b,-.42)
    elif group=="choose":
        if slug=="shortlist":
            line(r,"R",w,.060-.152*sweep,1.207-.228*sweep)
        elif slug=="count":
            index(r,"R",a,.24)
            line(r,"L",b,.184,1.013)
        else:
            chest(r,"L",a,.978)
            line(r,"R",b,-.096+.062*smooth(.546,.72,t),1.112)
    elif group=="browse":
        if slug=="high":
            line(r,"R",w,-.19+.217*sweep,1.253-.038*sweep)
        elif slug=="near":
            line(r,"L",a,.092,1.047)
            chin(r,"R",b)
        else:
            reach(r,"L",a,(.156,-.296,1.088),(-.22,-.79,.62),(-.63,.27,.68),"open",.25)
            line(r,"R",b,-.194,1.10)
    elif group=="movie":
        if slug=="startle":
            u=bump(t,.329,.384,.474,.704)
            for side,s in SIDES:
                reach(r,side,u,(s*.103,-.21,1.034+s*.032),(-.23*s,.01,1),
                      (-.83*s,-.49,.03),"grip",.69,arc=.056)
        elif slug=="suspense":
            for side,s in SIDES:
                reach(r,side,w,(s*.071,-.234,1.063-.113*sweep),(-.36*s,-.21,.83),
                      (-.85*s,-.54,.09),"grip",.72-.33*sweep,arc=.062)
        else:
            chest(r,"L",a,1.038)
            fold(r,True,b)
    elif group=="window":
        if slug=="track":
            line(r,"L",w,.22-.253*sweep,1.259-.066*sweep)
        elif slug=="shade":
            reach(r,"R",a,(-.102,-.212,1.322),(.84,-.16,.61),(.16,.89,-.43),
                  "open",.88,"head",.09)
            chest(r,"R",b,1.013)
        else:
            fold(r,False,a)
            reach(r,"L",b,(.165,-.226,1.059),(-.13,-.79,.71),(-.72,.19,.23),"open",.44)
    elif group=="breathe":
        if slug=="belly":
            reach(r,"R",w,(-.102,-.184,.917),(.93,.025,.28),(-.34,.04,.93),"open",.52)
            chest(r,"L",b,1.042)
        elif slug=="release":
            shoulder_roll(r,t,a)
            chest(r,"L",b)
        else:
            for side,s in SIDES:
                reach(r,side,w,(.138*s,-.202,.989+.063*sin(tau*3*t)),
                      (-.72*s,-.48,.21),(.31*s,-.45,1),"open",.58,arc=.049)
    elif slug in ("tuck","breeze"):
        tuft(r,"R" if slug=="breeze" else "L",bump(t,.125,.258,.538,.751),sweep)
    elif slug=="drift":
        fold(r,True,a)
        chin(r,"L",b)
    elif slug=="cuff":
        outward(r,"L",a,-.49)
        reach(r,"R",b,(-.088,-.211,.976),(.22,-.67,.71),(-.67,.25,.57),
              "open",.65+.30*accent)
    elif slug=="think":
        chin(r,"L",a)
        fold(r,True,b)
    elif slug in ("palms","ease"):
        roll_palms(r,a,accent)
        if slug=="palms": fold(r,True,b)
        else: leisure(r,"sit","settle",t,b)
    elif slug in ("stretch","relax"):
        shoulder_roll(r,t,a)
        if seated: leisure(r,"sit","settle",t,b)
        else: shoulder_roll(r,t,b*.56)


# View direction supplements the animated neck and head when inspecting
# an object below eye level. Times are fractions, as in pose().
def meta(name):
    down={
        "stand__cuff":(.8,.65), "sit__palms":(.81,.46), "sit__relax":(0,.53),
        "music__piano":(.55,.22), "buy__receipt":(.95,.76), "sort__inspect":(.92,.70),
        "sort__support":(.88,.78), "sort__check":(.81,.65), "sort__space":(.26,.19),
        "gaze__scan":(0,.47), "window__below":(.36,0), "choose__shortlist":(0,.46),
    }
    if name not in down:
        return {}
    a,b=down[name]
    return {"lookDown":[[0,0],[.19,a],[.38,a],[.63,b],[.78,b],[1,0]]}


def pose(r,name,posture,t):
    base,slug=name.split("__")
    family=base.removesuffix("_sit")
    seated=posture=="sit"
    w=bump(t,.015,.236,.711,.986)
    if family in ("walk","jog"):
        locomotion(r,family,slug,t,w)
        return
    if family=="sleep":
        sleep(r,slug,t,w)
        return
    poses.pose(r,base,posture,0)
    air=sin(2*tau*t)
    longer=(family,slug) in LANDMARKS
    if longer:
        lean,tilt,twist,nod,cant,look=landmark(family,slug,t)
    else:
        lean,tilt,twist,nod,cant,look=(w*x for x in head_and_body(family,slug,t,w))
    torso(r,lean+.73*air,tilt,twist,nod+.83*sin(tau*t),cant,look)
    hands(r,seated,air)
    if longer:
        phrase(r,family,slug,t,w,seated)
    elif family in ("browse","choose","buy","sort"):
        goods(r,family,slug,t,w)
    elif family in ("movie","music","bench","call") or slug=="settle":
        leisure(r,family,slug,t,w)
    elif slug=="explain":
        outward(r,"L",bump(t,.05,.24,.61,.84),sin(tau*2*t))
    elif slug in ("chest","collar","recall","consider"):
        u=bump(t,.135,.302,.537,.784)
        chest(r,"R",u,1.041+.012*air if slug=="collar" else 1.008)
    elif slug in ("agree","fold"):
        fold(r,seated,w)
    elif slug=="shoulders":
        lift=bump(t,.05,.23,.33,.565)+.66*bump(t,.56,.71,.76,.94)
        for side,s in SIDES:
            h="hand."+side
            wrist=r.pos[h]+lift*V((s*.026,.009,.021))
            r.arm(side,wrist,r.rot[h],lift=7.6*lift,fingers={"relaxed":1-.28*lift})
    # A small delayed sway follows each shift of weight; bone corrections
    # handle the larger response of the loose side strands to head turns.
    for part in ("back","front.L","front.R"):
        n="hair."+part
        flutter=.35*sin(tau*2*t-.66)+.44*w*sin(tau*t-.21)
        r.bone(n+".upper",rot(0,flutter))
        r.bone(n+".lower",rot(0,.71*flutter))
