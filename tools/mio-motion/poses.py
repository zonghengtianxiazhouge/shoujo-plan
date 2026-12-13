"""Mio's local coordinates (metres): +X her left, -Y forward, +Z up."""
from math import sin, cos, pi, radians, sqrt, atan2
from mathutils import Vector as V, Quaternion as Q, Euler, Matrix

TAU = pi * 2
X, Y, Z = [V(axis) for axis in ((1,0,0), (0,1,0), (0,0,1))]
SIDES = (("L", 1), ("R", -1))

# Name, caption, seconds, posture and compatible facility types.
SPECS = [
    ("stand", "站立", 6, "stand", ""),
    ("breathe", "深呼吸", 5, "stand", ""),
    ("turn", "回头张望", 3, "stand", ""),
    ("walk", "走路", 1, "stand", "walkway"),
    ("jog", "小跑", .75, "stand", "track"),
    ("sit_down", "坐下", 1.75, "transition", "seat"),
    ("rise", "起身", 1.5, "transition", "seat"),
    ("lie_down", "躺下", 4, "transition", "bed"),
    ("get_up", "起床", 4, "transition", "bed"),
    ("sleep", "睡觉", 6, "lie", "bed"),
    ("sit", "坐着休息", 6, "sit", "seat"),
    ("lesson", "听讲", 7, "sit", "desk table"),
    ("write", "记笔记", 7, "sit", "desk table"),
    ("read", "阅读", 8, "sit", "desk table"),
    ("flip", "翻书", 3, "sit", "desk table"),
    ("draw", "画速写", 6, "sit", "desk table"),
    ("drink", "喝水", 5, "stand", "water"),
    ("drink_sit", "坐着喝水", 4, "sit", "seat"),
    ("drink_milk", "喝草莓牛奶", 6, "stand", ""),
    ("sip", "慢慢喝饮品", 7, "sit", "table"),
    ("eat", "用餐", 6, "sit", "table"),
    ("pudding", "吃布丁", 5, "stand", ""),
    ("cook", "煮饭", 5, "stand", "kitchen"),
    ("cook_prep", "切菜", 3.5, "stand", "kitchen"),
    ("dishes", "清洗餐具", 5, "stand", "kitchen"),
    ("tidy", "擦拭书桌", 4, "stand", "living-room desk"),
    ("make_bed", "整理床铺", 6, "stand", "bed"),
    ("sort", "摆放书籍", 4, "stand", "shelves"),
    ("laundry", "晾衣服", 5, "stand", "balcony"),
    ("wash", "擦脸", 4, "stand", "bath"),
    ("music", "听音乐", 6, "sit", "living-room"),
    ("window", "看窗外", 8, "stand", "balcony living-room lookout"),
    ("browse", "挑书", 6, "stand", "shelves"),
    ("bench", "坐在长椅上", 7, "sit", "bench"),
    ("movie", "看电影", 8, "sit", "screen"),
    ("call", "打电话", 6, "sit", "living-room"),
    ("choose", "挑选商品", 5, "stand", "counter shelves"),
    ("buy", "付款", 4, "stand", "counter"),
    ("put", "收起便笺", 2.5, "stand", "cabinet"),
    ("take", "取出便笺", 2.5, "stand", "cabinet"),
]
SOCIAL = (("talk", "交谈", 4), ("listen", "倾听", 5), ("gaze", "注视", 6),
          ("wave", "招手", 3))
for name, label, seconds in SOCIAL:
    SPECS.extend([(name,label,seconds,"stand",""),
                  (name + "_sit", "坐着" + label,seconds,"sit","seat")])
ONCE = {"sit_down","rise","lie_down","get_up","put","take","flip","turn","wave","wave_sit"}
ONCE.update(("arrive_notes","leave_notes","arrive_sketch","leave_sketch"))
STRIDE = {"walk": .94, "jog": 1.36}


def rot(x=0,y=0,z=0):
    return Euler(tuple(map(radians, (x,y,z)))).to_quaternion()


def smooth(a,b,x):
    t = max(0., min(1., (x-a)/(b-a)))
    return t*t*(3-2*t)


def bump(t,a,b,c,d):
    return smooth(a,b,t) - smooth(c,d,t)


def keyed(t, *keys):
    value = keys[0][1]
    for (a,start),(b,end) in zip(keys,keys[1:]):
        if t <= b:
            return start + (end-start)*smooth(a,b,t)
        value = end
    return value


def frame(direction, across):
    y = V(direction).normalized()
    z = V(across).cross(y).normalized()
    return Matrix((y.cross(z), y, z)).transposed().to_quaternion()


def joint(base, target, pole, l, m):
    """Unstretched two-link IK, pole expressed as a direction."""
    v = target-base
    axis = v.normalized()
    d = min(l+m, max(abs(m-l), v.length))
    a = .5*(d+(l*l-m*m)/d)
    perp = (pole-axis*axis.dot(pole)).normalized()
    return base + axis*a + perp*sqrt(max(0,l*l-a*a)), base+axis*d


class Skeleton:
    def __init__(self, rig, mesh):
        self.rig = rig
        self.bones = rig.pose.bones
        self.rest = {b.name:b.head_local.copy() for b in rig.data.bones}
        self.axes = {b.name:b.matrix_local.to_quaternion() for b in rig.data.bones}
        self.parent = {b.name:b.parent.name if b.parent else None for b in self.bones}
        self.hand_rest = {}
        self.soles = {}
        self.forefoot = {}
        for side,s in SIDES:
            h = V((s*.49,.05,-.79)).normalized()
            self.hand_rest[side] = frame(h,s*h.cross(Y))
            self.soles[side] = [v.co - self.rest['foot.'+side] for v in mesh.data.vertices
                                if v.co.z < .044 and s*(v.co.x-.00335)>0]
            joint = mesh.vertex_groups['toe.'+side].index
            self.forefoot[side] = [(v.co-self.rest['foot.'+side],
                                     next((g.weight for g in v.groups if g.group==joint),0))
                                    for v in mesh.data.vertices if v.co.z<.044 and s*(v.co.x-.00335)>0]
        self.reset()

    def reset(self):
        self.pos = {None:V((0,0,0))}
        self.rot = {None:Q()}
        self.hands = {}
        self.open_digits = {}
        self.pen_contact = None
        self.toe_flex = {}
        self.props = {}
        self.misses = {}
        for b in self.bones:
            b.rotation_mode = 'QUATERNION'
            b.location = (0,0,0)
            b.rotation_quaternion = Q()
            b.scale = (1,1,1)

    def origin(self,n):
        p = self.parent[n]
        offset = self.rest[n]-self.rest[p] if p else self.rest[n]
        return self.pos[p] + self.rot[p] @ offset

    def bone(self,n,delta=Q(),*,absolute=None,at=None):
        """FK including the original bone roll, preserving the rest armature."""
        b = self.bones[n]
        parent = self.rot[self.parent[n]]
        anchor = self.origin(n)
        self.pos[n] = anchor if at is None else V(at)
        self.rot[n] = parent @ delta if absolute is None else absolute
        basis = self.axes[n]
        b.rotation_quaternion = basis.inverted() @ parent.inverted() @ self.rot[n] @ basis
        if at is not None:
            b.location = (parent @ basis).inverted() @ (V(at)-anchor)

    def point(self,b,rest_point):
        return self.pos[b]+self.rot[b]@(V(rest_point)-self.rest[b])

    def hand_rot(self,side,direction,thumb):
        return frame(direction,thumb) @ self.hand_rest[side].inverted()

    def arm(self,side,wrist,hand=None,pole=None,fingers="relaxed",lift=0):
        s = 1 if side == 'L' else -1
        u,f,h,c = [n+'.'+side for n in ("upper_arm","forearm","hand","clavicle")]
        chest = self.rot['chest']
        w = V(wrist)
        rel = chest.inverted() @ (w-self.pos['chest'])
        protract = 14*smooth(.16,.45,-rel.y)
        self.bone(c,rot(0,-s*(lift+23*smooth(.13,.51,rel.z)),-s*protract))
        base = self.origin(u)
        upper = self.rest[f]-self.rest[u]
        lower = self.rest[h]-self.rest[f]
        p = V(pole) if pole else chest @ V((.42*s,.60,-1))
        elbow, end = joint(base,w,p,upper.length,lower.length)
        self.misses[h] = (end-w).length
        du, df = elbow-base, end-elbow
        # The elbow bends towards the palm of the original open hand.
        uq = chest @ upper.rotation_difference(chest.inverted() @ du)
        bend = du.angle(df)
        if bend > .04:
            hinge = frame(du,df) @ frame(upper,-Y).inverted()
            uq = uq.slerp(hinge, .65*smooth(.04,.85,bend))
        natural = ((uq @ lower).rotation_difference(df)) @ uq
        if hand is None:
            hand = self.hand_rot(side,df, chest @ V((s*.26,-1,.28)))
        twist = ((hand @ lower).rotation_difference(df)) @ hand
        roll = twist @ natural.inverted()
        angle = 2*atan2(V((roll.x,roll.y,roll.z)).dot(df.normalized()),roll.w)
        pronate = (s*angle+pi/2)%TAU-pi/2
        self.bone(u,absolute=uq)
        self.bone(f,absolute=Q(df,s*min(pronate*.78,2.25))@natural)
        self.bone(h,absolute=hand)
        self.hands[side] = fingers

    def leg(self,side,ankle,foot,forward=-Y,across=X):
        a,b,c = [n+'.'+side for n in ('thigh','shin','foot')]
        base = self.origin(a)
        u,v = self.rest[b]-self.rest[a], self.rest[c]-self.rest[b]
        knee,end = joint(base,ankle,forward,u.length,v.length)
        self.misses[c] = (end-ankle).length
        self.bone(a,absolute=frame(knee-base,across) @ frame(u,X).inverted())
        self.bone(b,absolute=frame(end-knee,across) @ frame(v,X).inverted())
        self.bone(c,absolute=foot)
        self.bone("toe."+side,self.toe_flex.get(side,Q()))

    def foot(self,side,phase,motion=None,offset=0):
        base = self.rest['foot.'+side].copy()
        base.y -= offset
        pitch = hop = 0
        if motion:
            run = motion == 'jog'
            contact = .36 if run else .60
            back = STRIDE[motion]*(phase-.47*contact)
            if phase < contact:
                p = phase/contact
                pitch = (-5 if run else -13)*(1-smooth(0,.18,p)) + (41 if run else 36)*smooth(.63,1,p)
            else:
                p = (phase-contact)/(1-contact)
                back -= STRIDE[motion]*smooth(0,1,p)
                pitch = keyed(p, (0,41 if run else 36),(.20,58 if run else 38),(.67,1),(1,-5 if run else -13))
                hop = (.16 if run else .052)*sin(pi*p)**1.4
            base.y += back
        q = rot(pitch)
        # Heel/toe roll about a fixed point, not about the ankle in mid-air.
        pivot = V((0,-.145 if pitch > 0 else .031,-.084))
        if motion and pitch>0:
            # Roll the heel over a flexible ball of the foot. Plant the end
            # of the shoe, not the ankle. Recompute the lowest skinned point
            # after the bend so a rising heel never lifts the whole shoe.
            flex=rot(-min(17,pitch*.49)*smooth(0,14,pitch))
            self.toe_flex[side]=flex
            ball=self.rest["toe."+side]-self.rest["foot."+side]
            def tip(p):return ball+flex@(p-ball)
            base.y += (pivot - q@tip(pivot)).y
            base.z = hop-min((q@(p.lerp(tip(p),w) if w else p)).z for p,w in self.forefoot[side])
        else:
            base.y += (pivot - q@pivot).y
            base.z = hop-min((q@p).z for p in self.soles[side])
        return base,q

    def hold(self,prop,at,q=Q(),scale=1):
        self.props[prop] = (V(at),q,scale)

    def grip(self,side,at,direction,thumb,kind,contact,pole=None,lift=0):
        center = V(at)
        h = self.hand_rot(side,direction,thumb)
        hf = h @ self.hand_rest[side]
        a,t,c = contact
        wrist = center-hf@V((t,a,-c if side=='L' else c))
        self.arm(side,wrist,h,pole,kind,lift)
        return center+(self.pos['hand.'+side]-wrist)


def pose(r,name,posture,t,*,head=None,hands=None,desk_clearance=0):
    r.reset()
    a = TAU*t
    wind = sin(a)
    seated = posture == "sit"
    moving = name in STRIDE
    bed = name in ("lie_down","get_up","sleep")
    progress = 1-t if name in ("rise","get_up") else t
    sit = 1. if seated or name == "sleep" else 0.
    offset = .24*sit
    if posture == 'transition':
        offset = .24
        sit = smooth(.06,.8,progress*(2.5 if bed else 1))
    hips = V((0,.011*sit-(1-sit)*offset,-.010-.173*sit))
    hips.y += desk_clearance*smooth(.03,.96,1-sit)
    lean = 1.6+.65*wind + 22*sin(pi*sit)
    pitch, tilt, yaw = 2+.9*wind, 1.3*sin(a), 1.6*sin(a)
    twist = pelvis_yaw = pelvis_pitch = 0
    if moving:
        run = name == 'jog'
        hips.z = (-.038+.023*cos(2*a+1.87)) if run else (-.041-.023*cos(2*a-.6))
        hips.x = (.012 if run else .019)*sin(a-.31)
        pelvis_yaw, twist = -5*cos(a), (14 if run else 11)*cos(a)
        yaw = -twist-pelvis_yaw
        lean = (9 if run else 3) + sin(2*a)
        pitch = -lean+3
    elif name in ("rise","sit_down"):
        # Before leaving the seat the face leads, the pelvis follows, then
        # the shoulders uncurl. Landing has its own softer recovery.
        up = name=="rise"
        load = bump(t,.012,.209,.28,.76) if up else bump(t,.13,.54,.73,.97)
        settle = bump(t,.66,.81,.84,.99)
        hips.x += (.011 if up else -.008)*load
        lean += (16 if up else 9)*load + (-3 if up else 2.2)*settle
        pitch += (-11 if up else -7)*load + (4 if up else -2)*settle
        tilt += 2.6*load
        twist += (-3.4 if up else 2.7)*load
    elif name == 'breathe':
        lean -= 2.7*wind
        pitch -= 4*wind
    elif name == 'tidy':
        hips.z -= .038
        hips.x = .020*wind
    elif name == 'make_bed':
        fold=bump(t,0,.24,.80,1)
        lift=bump(t,.26,.40,.40,.56)
        hips.z -= .222*fold - .038*lift
        hips.y += .076*fold
        pelvis_pitch=27*fold
        lean+=29*fold-4*lift
        pitch+=7*fold
    elif name == 'turn':
        turn = bump(t,.02,.42,.64,.99)
        pelvis_yaw, twist, yaw = 7*turn,19*turn,29*turn
        tilt = -5*turn
    elif name in ('stand','sit'):
        hips.x = (.003 if seated else .009)*sin(a)
    lean,twist,pitch,tilt,yaw = (head or activity_head)(name,t,lean,twist,pitch,tilt,yaw)
    lie = 0
    if bed:
        lie = 1 if name == 'sleep' else smooth(.36,.95,progress)
        lean = (1-lie)*lean+lie*.4*wind
        pitch = (1-lie)*pitch+lie*4
        yaw = (1-lie)*yaw + 11*lie
        tilt = (1-lie)*tilt + 1.5*lie
    r.bone('root')
    r.bone('hips',rot(pelvis_pitch,0,pelvis_yaw), at=r.rest['hips']+hips)
    feet = {}
    for side,s in SIDES:
        ph = (t+(0 if s==1 else .5))%1
        feet[side] = r.foot(side,ph,name if moving else None,offset)
        base = r.origin('thigh.'+side)
        delta = base-feet[side][0]
        if moving:
            hips.z -= max(0,delta.z-sqrt(.657**2-delta.x**2-delta.y**2))
            r.bone('hips',rot(z=pelvis_yaw),at=r.rest['hips']+hips)
    if lie:
        recline(r,lie,feet)
    else:
        for side,s in SIDES:
            r.leg(side,*feet[side])
    r.bone('spine',rot(lean*.63,0,twist*.45))
    r.bone('chest',rot(lean*.37,0,twist*.55))
    r.bone('neck',rot(pitch*.35,tilt*.5,yaw*.48))
    r.bone('head',rot(pitch*.65,tilt*.5,yaw*.52))
    for side,s in SIDES:
        shoulder = r.point('chest', r.rest['upper_arm.'+side])
        swing = s*cos(a) if moving else 0
        if moving and run:
            wrist = shoulder+V(((.041+.046*swing)*s,.135*swing-.11,-.12-.125*swing))
            aim=V((s*(-.24+.1*swing),-.75-.48*swing,.74-.41*swing))
            fist=r.hand_rot(side,aim,(.16*s,.45,1))
            r.arm(side,wrist,fist,fingers={'relaxed':.32,'grip':.68})
        else:
            swing_y = .113*swing
            wrist = shoulder+V((.103*s,swing_y-.040,-.423+.031*swing*swing))
            lap = V((.122*s,-.179,.637))
            wrist = wrist.lerp(lap,sit)
            if name in ("rise","sit_down"):
                # Slide off the lap in an arc, leading with the right hand.
                release = bump(progress,.11,.40+s*.04,.55+s*.036,.99)
                wrist += V((s*.059,-.056,.069))*release
                # The right corner of the home desktop is closer to her.
                wrist.y += desk_clearance*(1.21 if side=="R" else .34)*smooth(.08,.61,1-sit)
            hang = r.hand_rot(side,(0,swing*.34-.19,-1),(s*.24,-1,.2))
            rest = r.hand_rot(side,(-s*.68,-1,-.23),(-s,.55,.15))
            h=hang.slerp(rest,sit)
            if lie:
                # Fold hands on top of the cardigan as the torso reclines.
                b=smooth(0,.54,lie)
                hand=V((s*.080,-.145,.923+s*.037))
                pos=(lap-hips).lerp(hand,b)
                pos.y-=.065*sin(pi*b)
                wrist = r.point('hips',pos)
                h=r.rot['hips']@rest.slerp(r.hand_rot(side,(-s,-.29,-.40),(-s*.34,0,1)),b)
            pole=r.rot["chest"]@V((s*(.42+.54*lie),.60-.33*lie,-1))
            r.arm(side,wrist,h,pole=pole,fingers={"relaxed":1-.68*lie})
    (hands or activity_hands)(r,name,t,seated)
    for part in ("back","front.L","front.R"):
        n = "hair."+part
        flutter = (.35 if not moving else 1.8)*sin(a-.66)
        r.bone(n+".upper",rot(-1.55*lie if part=="back" else 0,flutter))
        r.bone(n+".lower",rot(0,flutter*.71))


def recline(r,u,feet):
    """Sit on the side of the bed, bring legs up, pivot onto the mattress."""
    slide=smooth(.56,.98,u)
    pitch=keyed(u,(0,0),(.42,-43),(.68,-50),(1,-84))
    turn=rot(z=90*smooth(.14,.96,u))
    q=turn@rot(pitch)
    anchor=V((.00335,-.001+.351*slide,.537+.037*smooth(.12,.38,u)))
    r.bone('hips',q,at=anchor)
    for side,s in SIDES:
        rest,flat=feet[side]
        dx=rest.x-anchor.x
        reach=keyed(u,(0,anchor.y-rest.y),(.32,.425),(.60,.52),(1,.630))
        ankle=anchor+turn@V((dx,-reach,0))
        ankle.z=keyed(u,(0,rest.z),(.55,.546),(.80,.546),(1,.494))
        foot=turn@rot(-73*smooth(.25,1,u),s*14*smooth(.6,1,u))
        r.leg(side,ankle,foot,q@-Y,turn@X)


def activity_head(n,t,l,w,p,b,y):
    w1,w2=sin(TAU*t),sin(TAU*t*2)
    k=n.removesuffix("_sit")
    if k=="listen":
        p += 7*bump(t,.25,.32,.33,.40)+4.5*bump(t,.405,.47,.48,.54)
        b-=4
        l+=2
    elif k=="talk":
        y += -3*w1
        b += 4*w1
        p += 2.4*sin(TAU*3*t)-2
        w = 2*w1
    elif k=="gaze":
        b+=4*bump(t,.15,.42,.67,.9)
        p-=3.8
    elif k=="wave":
        p-=5*bump(t,.1,.3,.71,.9)
        b+=5*bump(t,.05,.2,.65,.85)
    elif n=="window":
        p=-8-6*w1
        y=19*cos(TAU*t)-4
        w=5*cos(TAU*t)-2
    elif n=="bench":
        p+= -9*bump(t,.2,.49,.74,.97)
        y+= 13*w1
        w=4*w1
    elif n=="movie":
        p=-11+3*w2
        l+=6*bump(t,.22,.32,.54,.80)
        y=5*w1
    elif n=="music":
        b=4.2*w2
        p=3+2.5*sin(TAU*t*4)
        w=-2*w2
    elif n=="call":
        p=3+3.1*w2
        b=-5+1.5*w1
    elif n in ("read","flip"):
        return 4,0,9+w1,2*w1,3.8*w2
    elif n in ("lesson","write","draw"):
        if n=="lesson":
            check=bump(t,.33,.48,.76,.92)
            return 6+2*check,0,-8+14*check+w1,2*w1,3*w2
        focus=bump(t,0,.065,.8,.92)
        l=4+5*focus
        p=-6+11*focus+w1
        b=3-6*focus+w2
        y=7-12*focus+2*w2
    elif n in ("eat","pudding"):
        take=bump(t,.18,.42,.52,.74)
        l=(7 if n=="eat" else 3)+w1
        p=12-l-6*take+w2
        b=2-4*take
    elif k in ("drink","drink_milk","sip"):
        take=bump(t,.08,.37,.62,.86)
        p=(8-19*take) if k=="drink" else (12-9*take)
        y=-4
        b=2
    elif n in ("cook","dishes","tidy","wash"):
        l={"cook":12,"dishes":9,"tidy":16,"wash":4}[n]+1.3*w1
        p=16 if n!="wash" else 5+2*w2
        y=9*w1 if n=="tidy" else 2.3*w1
    elif n=="cook_prep":
        l,p,y=10+1.5*w2,17+w1,-3+w2
    elif n=="laundry":
        lift=bump(t,.04,.40,.68,.96)
        l,p=5+6*lift,11-35*lift
        b=2*w1
    elif n in ("browse","choose","sort","take","put","buy"):
        l+=4
        p=8+4*w2 if n!="browse" else 4-12*w1
        y=15*w1 if n in ("browse","choose") else -2+3*w1
    return l,w,p,b,y


PINCH=(.073,.020,.026)
TRIPOD=(.0727,.0193,.0229)
BARREL=V((.365,-.721,-.589)).normalized()
GRIP=(.055,0,.003)
PALM=(.051,0,.012)
CUP=(.061,0,.030)
MOUTH=V((.00335,-.1237,1.24145))


def gesture(r,side,weight,wrist,direction,thumb,kind="relaxed",arc=(0,-.12,0)):
    h="hand."+side
    target=r.pos[h].lerp(V(wrist),weight)+V(arc)*sin(pi*weight)
    active=r.rot[h].slerp(r.hand_rot(side,direction,thumb),weight)
    posture=kind if kind=="relaxed" else {"relaxed":1-weight,kind:weight}
    r.arm(side,target,active,fingers=posture)


def activity_hands(r,n,t,seated):
    wave=sin(t*TAU)
    h=-.173 if seated else 0
    k=n.removesuffix('_sit')
    if k=='talk':
        w=bump(t,.05,.28,.6,.93)
        emphasis=bump(t,.30,.40,.45,.56)
        gesture(r,"R",w,(-.14+.04*emphasis,-.22-.05*emphasis,.98+h+.025*emphasis),
                (.6,-.36,.61),(-.4,-.36,.72),"relaxed",(0,-.06,.01))
    elif k=="wave":
        swing=sin(TAU*4*t)
        w=bump(t,.01,.29,.69,.99)
        target=V((-.25+.043*swing,-.154,1.21+h-.01*abs(wave)))
        wrist=r.pos["hand.R"].lerp(target,w)+V((-.035,-.10,0))*sin(pi*w)
        mid=r.hand_rot("R",(-.09,-1,.33),(.77,0,.52))
        high=r.hand_rot("R",(.42*swing,-.17,1),(1,0,0))
        hand=(r.rot["hand.R"].slerp(mid,2*w) if w<.5 else mid.slerp(high,2*w-1))
        r.arm("R",wrist,hand,fingers={"relaxed":1-w})
    elif n=="movie":
        gesture(r,"L",bump(t,.2,.32,.56,.79),(.077,-.184,1.007),
                (-.67,0,.84),(.74,0,.51))
    elif n=="music":
        q=r.rot["head"]
        center=r.point("head",(.00335,-.009,1.327))
        r.hold("phones",center,q)
        gesture(r,"L",bump(t,.10,.28,.53,.70),
                center+q@V((.185,-.041,-.076)),q@V((0,.24,1)),q@-Y)
    elif n=="call":
        phone(r,n,t)
    elif n in ("read","flip"):
        reading(r,n,t)
    elif n in ("lesson","write","draw"):
        study(r,n,t)
    elif k in ("drink","drink_milk","sip"):
        drink(r,k,t,h)
    elif n in ("eat","pudding"):
        eat(r,n,t)
    elif n in ("cook","dishes","tidy","wash","laundry"):
        chores(r,n,t)
    elif n=="cook_prep":
        prep(r,t)
    elif n=="make_bed":
        make_bed(r,t)
    elif n in ("sort","put","take","buy","browse","choose"):
        shopping(r,n,t)


# Each stroke has its own tiny mesh segment; the pen follows its moving end.
# Coordinates are mm on the right-hand page, X increasing to the writer's right.
MATH = [
    ((24,19),(29,27)), ((34,18),(25,34)),             # y
    ((42,21),(53,21)), ((42,26),(53,26)),             # =
    ((61,19),(71,29)), ((71,19),(60,29)),             # x
    ((78,24),(89,24)), ((84,19),(84,29)),             # +
    ((98,21),(103,17)), ((103,17),(103,31)),          # 1
]
HEART = [(47,58),(38,53),(33,61),(48,75),(61,59),(56,52),(47,58)]
SPARKLE = [(73,53),(77,60),(74,67),(70,60),(73,53)]
SKETCH = [*zip(HEART, HEART[1:]), *zip(SPARKLE, SPARKLE[1:])]


def stroke_position(r,paths,t,*,origin=None,beats=None):
    pen = None
    def p(x,y):
        return V((-.001*x,.001*y,0))
    first = p(*(origin or paths[0][0]))
    previous = first + Z*.009
    if beats and t<beats[0]:
        w=smooth(0,beats[0],t)
        pen=first.lerp(p(*paths[0][0]),w)+Z*(.009+.024*sin(pi*w))
    if beats:
        previous=p(*paths[0][0])+Z*.009
    for i,(a,b) in enumerate(paths):
        start,end=p(*a),p(*b)
        u=(t-beats[i])/(beats[i+1]-beats[i]) if beats else t*12.5-i
        skip=.42 if (previous-start).length>.001 else 0
        run=smooth(skip,1,u)
        bone=r.bones[f"stroke.{i:02d}"]
        bone.location=start
        bone.rotation_quaternion=Y.rotation_difference(end-start)
        width=max(.00001,(1-smooth(.94,1,t))*smooth(0,.045,run))
        bone.scale=(width,max(.00001,run*(end-start).length*100),width)
        if 0<=u<=1:
            if u<skip:
                flight=smooth(0,skip,u)
                pen=previous.lerp(start,flight)+Z*(.006*sin(flight*pi))
            else:
                pen=start.lerp(end,run)
        previous=end
    if pen is None:
        lift=smooth(.80,.86,t)
        back=smooth(.86,1,t)
        pen=end.lerp(first,back)+Z*(.022*lift-.013*back)
    return pen


def study(r,n,t):
    wave=sin(TAU*t)
    book=V((0,-.456,.72))
    r.hold("sketch" if n=="draw" else "notes",book)
    r.arm("L",(.134,-.353,.75725),r.hand_rot("L",(-.32,-1,0),(-1,.32,0)),
          fingers="press")
    if n=="lesson":
        r.arm("R",(-.126,-.352,.75725),r.hand_rot("R",(.48,-1,0),(1,.48,0)),
              fingers="press")
        return
    surface=book+Z*.01846
    r.hold("ink",surface)
    pt=surface+stroke_position(r,MATH if n=="write" else SKETCH,t)
    d=V((.62+.045*wave,-.78,-.27))
    thumb=V((.68,.29,.68))
    hold_pen(r,n,pt,d,thumb)


def hold_pen(r,n,pt,d,thumb):
    # Three fingertip pads cradle an 8.6 mm nib; the upper barrel rests
    # at the base of the thumb. Frame axes: toward thumb, fingers, palm.
    # A small roll around the nib on the upstroke. The pen tip retains
    # the exact paper-space path, rather than inheriting a wrist offset.
    lift=smooth(.73846,.757,pt.z)
    roll=rot(1.6*lift,1.4*lift,1.1*lift)
    d,thumb=roll@d,roll@thumb
    axis=frame(d,thumb) @ BARREL
    pinch=pt+.028*axis
    hold=r.grip("R",pinch,d,thumb,"write",TRIPOD)
    r.hold("pencil" if n=="draw" else "pen",pt+hold-pinch,Z.rotation_difference(axis))


def book_hand(r,side,edge,q):
    s = 1 if side=="L" else -1
    wrist=edge+q@V((s*.048,.037,-.003))
    hand=r.hand_rot(side,q@V((-.90*s,-.44,0)),q@V((s*.44,-.90,0)))
    return wrist,hand


def reading(r,n,t,*,at=None,q=None):
    if at is None:at=V((0,-.307,.874+.004*sin(t*TAU)))
    if q is None:q=rot(-57-1.3*sin(t*TAU))
    r.hold("novel",at,q)
    for side,s in SIDES:
        wing=q@rot(y=-s*12)
        edge=at+wing@V((s*.115,.003,0))
        wrist,hand=book_hand(r,side,edge,wing)
        if side=="L" or n=="read":
            r.arm(side,wrist,hand,fingers="book")
            continue
        # The outer panel leads the inner ones. The fingertip follows its
        # bottom corner, then slides away before the paper settles flat.
        point=V((0,0,.0084))
        r.hold("page",at,q)
        for i in range(5):
            lead=.012*(4-i)
            phase=smooth(.26+lead,.615+lead,t)
            arc=rot(y=12+156*phase)
            b=r.bones[f"leaf.{i}"]
            b.location=point
            b.rotation_quaternion=arc
            point+=arc@V((-.0222,0,0))
        point.y=.074
        point.z+=.002
        pointer=r.hand_rot(side,q@V((.90,-.46,-.13)),q@V((-.43,-.91,0)))
        tip=(pointer@r.hand_rest[side])@V((.017,.121,-.014))
        goal=at+q@point-tip
        # Pull the four fingers clear of the cover *before* rotating from
        # cradling the book to pointing, then retrace the lateral release.
        loose=bump(t,.015,.13,.865,.99)
        slide=bump(t,.13,.257,.62,.865)
        wrist+=wing@V((-.070,.022,0))*loose
        lift=q@V((-.015,.021,.037))*sin(pi*slide)
        r.arm(side,wrist.lerp(goal,slide)+lift,hand.slerp(pointer,slide),
              fingers={"book":1-slide,"point":slide})


def drink(r,n,t,h):
    up=bump(t,.08,.37,.62,.86)
    angle=-71 if n=="drink" else -22
    q=rot(angle*up)
    mouth=r.point("head",MOUTH)
    tip={'drink':(0,.006,.078),'drink_milk':(0,.028,.107),'sip':(0,.026,.116)}[n]
    dest=mouth-q@V(tip)
    at=V((-.075,-.230,.997+h)).lerp(dest,up)
    at.y-=.041*sin(pi*up)
    center=r.grip("R",at,q@V((.29,-1,0)),q@Z,
                  {"grip":.44},CUP)
    r.hold({'drink':'bottle','drink_milk':'milk','sip':'coffee'}[n],center,q)


def eat(r,n,t):
    up=bump(t,.18,.421,.52,.765)
    scoop=bump(t,.005,.10,.15,.22)
    if n=='pudding':
        cup=r.grip("L",(.034,-.275,1.005+.015*up),(-.48,-1,0),Z,
                   {"grip":.40},CUP)
        r.hold("custard",cup)
        at=cup+V((0,0,.061))
    else:
        r.hold("bento",(0,-.444,.72))
        r.grip("L",(.129,-.40,.738),(.03,-1,0),(-1,0,0),{"relaxed":.30},PALM)
        at=V((-.055,-.409,.787))
    at.z-=.025*scoop
    at.y-=.006*scoop
    to=r.point("head",MOUTH)+V((-.004,-.014,-.005))
    at=at.lerp(to,up)
    at.y-=.046*sin(pi*up)
    # Spoon local Y is the stem; the right hand carries it in a pen grip.
    axis=V((-.77,.47-1.14*up,.57*(1-up)-.07*up)).normalized()
    q=frame(axis,axis.cross(Z))
    hf=frame((.68,-.90+up,.40*up-.17),(.37-.64*up,.21,.9))
    hf=(hf@BARREL).rotation_difference(axis) @ hf
    pinch=at+q@V((0,.088,.006))
    hold=r.grip("R",pinch,hf@Y,hf@X,"write",TRIPOD)
    r.hold("spoon",at+hold-pinch,q)
    r.hold("bite",at+hold-pinch,q,max(.00001,bump(t,.120,.16,.43,.46)))


def phone(r,n,t):
    if n=='call':
        face=r.rot['head']
        q=face@rot(90,17,98)
        at=r.point("head",(-.154,-.066,1.285))
        down=.018*bump(t,.71,.84,.88,1)
        at.z-=down
        wrist,hand=book_hand(r,"R",at+q@V((.008,-.054,0)),q@rot(z=110))
    else:
        give=bump(t,.09,.38,.69,.95)
        q=rot(88+14*give,-9,-28+7*give)
        at=V((-.035,-.238-.163*give,.996+.116*give))
        wrist,hand=book_hand(r,"R",at+q@V((-.032,-.043,0)),q@rot(180))
    r.arm("R",wrist,hand,fingers="book")
    r.hold("phone",at+r.pos["hand.R"]-wrist,q)


def prep(r,t):
    # The right hand and the edge share one trajectory. A small, tilted
    # round peels away at contact, then settles behind the cut pieces.
    phase=(3*t+.06*sin(t*TAU))%1
    drop=bump(phase,.09,.42,.53,.91)
    fall=smooth(.35,.68,phase)
    base=V((-.019,-.427,.865))
    edge=base+V((-.0025,.012*(1-drop),.068*(1-drop)))
    q=rot(6*(1-drop))
    grip=edge+q@V((0,.112,.036))
    actual=r.grip("R",grip,q@V((.33,-.87,-.27)),q@V((.65,-.80,.3)),
                  {"grip":.86},(.058,0,.015),pole=(-.44,.85,-.57))
    r.hold("chopper",edge+actual-grip,q)
    # The off hand stays on the uncut end, well away from the edge.
    r.arm("L",(.096,-.349,.947),r.hand_rot("L",(-.26,-1,-.19),-X),
          fingers={"grip":.434+.006*drop})
    r.hold("vegetables",base)
    s=max(.00001,bump(phase,.012,.12,.78,.98))
    r.hold("round",base+V((-.006-.045*fall,-.008*fall,.016-.005*fall)),
           rot(y=-63*fall),s)


def make_bed(r,t):
    # Bend from the hips, lift a fold and smooth outwards with both palms.
    # BeddingCover uses the same lift in the scene on the moving plateau.
    hold=bump(t,0,.25,.78,1)
    lift=.094*bump(t,.26,.40,.40,.56)
    spread=smooth(.56,.78,t)
    grasp=bump(t,.205,.255,.51,.59)
    for side,s in SIDES:
        h="hand."+side
        height=.460+lift+.022*grasp+.004*sin(pi*grasp)
        wrist=V((s*(.109+.102*spread),-.402-lift*.72,height))
        direction=V((s*(-.24+.46*spread),-1,-.10-.15*grasp))
        pose=r.hand_rot(side,direction,-s*X)
        pos=r.pos[h].lerp(wrist,hold)+V((0,-.023,.086))*sin(pi*hold)
        fingers={"press":hold*(1-grasp),"relaxed":1-hold,"grip":.39*hold*grasp}
        r.arm(side,pos,r.rot[h].slerp(pose,hold),pole=(.63*s,.58,-.34),fingers=fingers)


def chores(r,n,t):
    a=TAU*t
    if n=="cook":
        tray=V((0,-.44,.89))
        r.hold("pan",tray)
        r.grip("L",tray+V((.148,0,.068)),-Y,-X,{"grip":.77},(.055,0,.015))
        at=tray+V((.041*sin(2*a),.034*cos(2*a),.033+.016*sin(a)))
        axis=V((-.37+.10*sin(2*a),.32,.89)).normalized()
        grip=at+.156*axis
        d=V((.62,-1,0))
        d-=axis*d.dot(axis)
        hold=r.grip("R",grip,d,axis,"grip",GRIP)
        r.hold("ladle",at+hold-grip,Z.rotation_difference(axis))
    elif n=="dishes":
        q=rot(-31,-13-4*sin(a),0)
        at=V((.011,-.312,1.009))
        wing=q@rot(z=24)
        wrist,hand=book_hand(r,"L",at+wing@(X*.094),wing)
        r.arm("L",wrist,hand,fingers="book")
        r.hold("plate",at,q)
        pad=at+q@V((.033*sin(a*3),.040*cos(a*3),.007))
        hand=pad+q@Z*.023
        hold=r.grip("R",hand,q@V((.73,-.64,0)),q@V((.68,.72,0)),{"relaxed":.37},PALM)
        r.hold("sponge",pad+hold-hand,q)
    elif n=="tidy":
        at=V((-.083+.128*sin(a),-.320-.022*sin(a*2),.72))
        q=rot(z=20+19*sin(a))
        palm=at+q@Z*.013
        hold=r.grip("R",palm,q@-Y,q@X,"press",(.06,0,.020))
        r.arm("L",(.164,-.231,.741),r.hand_rot("L",(.14,-1,0),-X),fingers="press")
        r.hold("cloth",at+hold-palm,q)
    elif n=="wash":
        up=bump(t,.08,.34,.70,.94)
        q=r.rot["head"]@rot(90)
        p=V((0,-.182,1.015)).lerp(r.point("head",MOUTH+V((0,-.024,0))),up)
        p.z+=.041*up*cos(2*a)
        r.hold("towel",p,q)
        for side,s in SIDES:
            edge=p+q@V((.068*s,0,.010))
            r.grip(side,edge,q@V((-.37*s,.92,0)),q@V((.92*s,.36,0)),{"relaxed":.34},PALM)
    elif n=="laundry":
        up=bump(t,.04,.40,.68,.96)
        clip=smooth(.32,.46,t)-smooth(.62,.78,t)
        at=V((0,-.25-.09*clip,1.105+.519*up+.034*sin(clip*pi)))
        r.hold("shirt",at)
        for side,s in SIDES:
            grip=at+V((s*.117,0,-.156))
            d=(s*-.47,-.49-.33*(1-up),.43+.37*up)
            r.grip(side,grip,d,(s*-.77,.18,-.32),{"grip":.47},
                   (.063,0,.014),pole=(.82*s,.31,-.63),lift=11*up)


def shopping(r,n,t):
    if n=="buy":
        phone(r,n,t)
    elif n in ("choose","browse"):
        w=bump(t,.10,.28,.70,.92)
        p=V((-.086+.083*sin(TAU*t),-.272,1.038+.06*cos(TAU*t)))
        gesture(r,"R",w,p,(.17,-1,.36),(.68,.2,.54),
                "point" if n=="choose" else "relaxed",(0,-.09,.01))
    else:
        book=n=="sort"
        progress=1-t if n=="take" else t
        place=smooth(.07,.57,progress) if not book else bump(t,.08,.39,.70,.93)
        q=rot(90,-3+3*place,-10+10*place) if book else rot(14*(1-place))
        center=V((-.076,-.226,1.075)).lerp(V((-.018,-.399,1.135 if book else 1.052)),place)
        amount=1 if book else 1-smooth(.53,.98,progress)
        edge=center+q@V((-.048,0 if book else .026,0))
        hand=edge + (1-amount)*V((-.048,.17,-.097))
        hold=r.grip("R",hand,(.77,-.65,.17),(.27,.4,1),{"pinch":amount,"relaxed":1-amount},PINCH)
        r.hold("hardback" if book else "note",center+hold-hand,q)
