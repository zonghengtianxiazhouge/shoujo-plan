"""Cushion-supported sitting. Coordinates relative to the common sofa anchor:
-Y forward, +Z up, seat Z=.420 m. Never use on a straight-backed desk chair.
"""
from math import sin, cos, pi, tau, radians

import poses
from poses import V, X, Y, SIDES, keyed, bump, rot, smooth


SCORES = {
    "arch": ("双手撑向身后，舒展腰背",15,[(.32,0),(.401,1),(.53,1),(.639,0)]),
    "lean": ("斜倚在一边，歪着头休息",14,[(.53,0),(.604,1),(.68,1),(.757,0)]),
    "stretch": ("举起双臂，伸个长长的懒腰",14.5,[(.297,0),(.357,1),(.558,1),(.649,0)]),
    "curl": ("收起双脚，并膝坐一会儿",14,[]),
    "recline": ("往后倚，松松伸出一条腿",15,[(.417,0),(.508,1),(.647,1),(.732,0)]),
}
CLIPS = [("sit__"+slug,"坐着休息 · "+title,length,"sit","living-room")
         for slug,(title,length,_) in SCORES.items()]


def meta(name):
    if not name.startswith("sit__") or name[5:] not in SCORES:
        return {}
    group=name[5:]
    points=SCORES[group][2]
    info={"sofaOnly":True}
    if points:info["eyesClosed"]=[(0,0),*points,(1,0)]
    if group=="curl":info["lookDown"]=[(0,0),(.27,.55),(.421,.46),(.538,.11),(.812,.19),(1,0)]
    return info


def spine(r,shift,hips,waist,chest,face):
    r.bone("hips",rot(*hips),at=r.pos["hips"]+V(shift))
    r.bone("spine",rot(1.008+waist[0],*waist[1:]))
    r.bone("chest",rot(.592+chest[0],*chest[1:]))
    pitch,cant,turn=face
    r.bone("neck",rot(.7+.35*pitch,.5*cant,.48*turn))
    r.bone("head",rot(1.3+.65*pitch,.5*cant,.52*turn))


def step(r,side,w,dx,dy,yaw,pitch,knee,hop=.023):
    # She lifts first and places each sole in turn. Roll about the heel
    # (toe for positive pitch), rather than sliding a planted shoe.
    origin=r.pos["foot."+side].copy()
    pivot=V((0,-.145 if pitch>=0 else .031,-.084))
    tilt=rot(pitch*w)
    turn=rot(z=yaw*w)
    q=turn@tilt
    at=origin+V((dx*w,dy*w,0))+turn@(pivot-tilt@pivot)
    at.z=hop*sin(pi*w)-min((q@v).z for v in r.soles[side])
    knee=rot(z=knee)
    r.leg(side,at,q,knee@-Y,knee@X)


def arc(r,side,w,wrist,hand,finger,amount,via,pole=None,lift=0):
    k="hand."+side
    at=r.pos[k].lerp(V(wrist),w)+V(via)*sin(pi*w)
    hand=r.rot[k].slerp(hand,w)
    fingers={"relaxed":1-amount*w,finger:amount*w}
    r.arm(side,at,hand,pole,fingers,lift*w)


def plant(r,side,w,x,y,fan,lift):
    # Point fingers out to the side rather than forwards under a
    # nearly vertical forearm. Keep the pads planted as she exhales.
    s=1 if side=="L" else -1
    a=radians(fan)
    end=r.hand_rot(side,(s*sin(a),-cos(a),-.30),(-s*cos(a),-sin(a),0))
    back=V((s*.12,.8,-.12))
    pole=(r.rot["chest"]@V((.42*s,.60,-1))).lerp(back,w)
    arc(r,side,w,(x,y,.4552),end,"plant",1,(s*(.149-.094*w),-.089,.094),pole,lift)


def arch(r,t):
    # Move the pelvis forward and towards the free side of the seat; the
    # small orange pillow occupies the rear right corner of Mio's sofa.
    lift=bump(t,.324,.436,.505,.635)
    out=bump(t,.041,.274,.765,.96)
    sway=bump(t,.546,.691,.704,.808)
    air=sin(t*tau*3)
    spine(r,(.046*out,-.067*out,-.003*out),(-8*out,0,1*out),
          (-29*out+.45*air,-.75*sway,0),(-5*out-6*lift,1.3*sway,0),
          (17*out-19*lift,3*out-7*sway,-6*out+9*sway))
    for side,s in SIDES:
        foot=bump(t,.105-.057*s,.278-.051*s,.76+.04*s,.885+.04*s)
        step(r,side,foot,.034-.010*s,-.294-.007*s,2*s,-21+11*lift,(1-4.6*s)*out)
        pressure=bump(t,.044+.023*s,.308+.012*s,.718+.011*s,.957+.018*s)
        plant(r,side,pressure,.055+s*.18,.166,57,-18)


def lean(r,t):
    # One palm bears weight. The knees go in the opposite direction.
    w=bump(t,.055,.31,.734,.956)
    down=bump(t,.37,.561,.659,.788)
    shoulder=bump(t,.178,.387,.42,.569)
    spine(r,(.003*w,-.026*w,-.002*w),(-3*w,4*w,-10*w),
          (-11*w,23*w,9*w),(3*shoulder+.82*sin(t*tau*3),4*w,6*w),
          (5*w+6*down,-16*w-9*shoulder,-12*w+15*down))
    for side,s in SIDES:
        foot=bump(t,.103+.059*s,.222+.056*s,.771-.057*s,.891-.057*s)
        step(r,side,foot,-.152-.011*s,-.022-.017*s,-18,5,(-16-3.5*s)*w)
    u=bump(t,.031,.339,.735,.92)
    plant(r,"L",u,.295,.088,30,-8)
    h=r.hand_rot("R",(.62,-.72,-.31),(.71,.56,.13))
    off=bump(t,.676,.738,.802,.92)
    arc(r,"R",w,(-.065+.024*down,-.227,.64+.030*off),h,"open",.27,(-.006,-.029,.07))


def recline(r,t):
    w=bump(t,.095,.332,.73,.955)
    settle=bump(t,.335,.502,.63,.82)
    sweep=smooth(.283,.606,t)
    spine(r,(.027*w,-.025*w,-.007*w),(-11*w,0,4*w),
          (-23*w,-6*w,-3*w),(5*w+.69*sin(t*tau*3),2.5*w,3*w),
          (23*w-14*settle,9*w,-12*w+11*settle))
    for side,s in SIDES:
        foot=bump(t,.138-.039*s,.313-.048*s,.749+.049*s,.896+.041*s)
        step(r,side,foot,.031-.007*s,-.084 if s==1 else -.253,4,-3 if s==1 else -23,(2-4*s)*w)
    q=r.rot["chest"]
    pos=r.point("chest",(-.087,-.179,.944+.008*sweep))
    hand=r.hand_rot("R",q@V((.98,-.05,.19)),q@V((-.32,-.08,1)))
    arc(r,"R",w,pos,hand,"open",.35,(0,-.096,.045))
    h=r.hand_rot("L",(-.32,-.88,-.37),(-.81,.38,.06))
    arc(r,"L",w,(.161,-.196+.011*sweep,.651),h,"open",.26,(.041,-.026,.044))


def stretch(r,t):
    w=bump(t,.08,.356,.585,.921)
    bend=keyed(t,(0,0),(.193,4),(.34,-2),(.485,-8),(.614,5),(.743,3),(.985,0))
    release=bump(t,.69,.80,.824,.947)
    spine(r,(.017*w,-.042*w,.001*w),(-4*w,0,-2*w),
          (-11*w+5*release,bend,2*w),(-7*w+2*release,.37*bend,4*w),
          (2*w+5*release,-.52*bend,-3*w+6*release))
    for side,s in SIDES:
        foot=bump(t,.132+.029*s,.274+.031*s,.706-.023*s,.847-.021*s)
        step(r,side,foot,.016,-.053+.038*s,1,12*s,(-1-4*s)*w)
        u=bump(t,.102-.024*s,.361-.039*s,.603+.036*s,.905+.028*s)
        reach=bump(t,.262+.045*s,.423+.061*s,.497+.061*s,.639+.042*s)
        r.bone("clavicle."+side,rot(y=-s*26*u))
        shoulder=r.origin("upper_arm."+side)
        direction=V((s*(.45-.13*reach)+.008*bend,.114,1)).normalized()
        high=shoulder+direction*(.394+.049*reach)
        wrist=r.pos["hand."+side].lerp(high,u)+V((s*.105,-.142,.024))*sin(pi*u)
        first=r.rot["hand."+side]
        up=r.hand_rot(side,((.48+.35*reach)*s,-.22,1),(-.88*s,.32,.41))
        mid=r.hand_rot(side,(-.041*s,-.88,.44),(-.69*s,.19,.70))
        q=first.slerp(mid,u).slerp(mid.slerp(up,u),u)
        pole=(r.rot["chest"]@V((.42*s,.60,-1))).lerp(V((1.21*s,.162,-.74)),u)
        curl=.32*sin(pi*u)+u*(.63-.12*reach)
        r.arm(side,wrist,q,pole,{"grip":curl,"relaxed":1-curl},lift=4*u)


def curl(r,t):
    # Draw both feet under one side. Rest the back of one hand across the
    # opposite wrist rather than forming a stiff mirrored clasp.
    w=bump(t,.044,.304,.727,.966)
    peek=bump(t,.389,.532,.647,.823)
    spine(r,(-.031*w,-.035*w,-.002*w),(3*w,-1*w,8*w),
          (11*w,5*w,-3*w),(8*w+.5*sin(t*tau*4),4*w,-9*w),
          (7*w-19*peek,-16*w,6*w-16*peek))
    for side,s in SIDES:
        foot=bump(t,.107+.046*s,.253+.061*s,.716-.052*s,.84-.043*s)
        step(r,side,foot,-.116-.009*s,.045+.008*s,12,14,(12-3*s)*w)
    upper=bump(t,.06,.351,.65,.936)
    hand=r.hand_rot("R",(.88,-.31,-.13),(.18,.88,.28))
    arc(r,"R",upper,(.025,-.235,.680),hand,"open",.37,(-.024,-.077,.093))
    hand=r.hand_rot("L",(-.18,-.88,-.34),(-.86,.19,.22))
    reset=bump(t,.664,.716,.742,.809)
    arc(r,"L",w,(.1,-.25,.618+.012*reset),hand,"open",.22,(.018,-.035,.038))


ROUTINES={"arch":arch,"lean":lean,"recline":recline,"stretch":stretch,"curl":curl}


def pose(r,name,posture,t):
    poses.pose(r,"sit","sit",0)
    slug=name.split("__")[1]
    ROUTINES[slug](r,t)
    chest=r.rot["chest"].to_euler()
    sway=.35*sin(tau*2*t-.66)
    bend=-chest.x*10*bump(t,0,.23,.76,1)
    swing=sway-chest.y*14
    for part in ("back","front.L","front.R"):
        # When the arms go behind the back, the wide curtain bunches up
        # between the sleeves. Bend it from its upper joint so the ends
        # hang down, rather than inheriting the whole slope of the chest.
        gather=0
        if part=="back":
            if slug=="arch":gather=.59*bump(t,.11,.273,.759,.889)
            if slug=="lean":gather=.27*bump(t,.12,.273,.748,.906)
        n="hair."+part+".upper"
        r.bone(n,rot(bend+25*gather,swing))
        r.bones[n].scale.x=1-gather
        r.bone("hair."+part+".lower",rot(.75*bend,.71*swing))
