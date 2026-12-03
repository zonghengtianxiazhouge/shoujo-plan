"""Meal and housework phrases. Locations are in Mio's Blender frame (Z up).

Every phrase has its family's boundary pose and props. Add the variation
before solving the arm IK: moving the hands alone would break surface contact.
"""
from math import cos, pi, sin
from mathutils import Vector as V

import poses
from poses import (TAU, X, Y, Z, SIDES, BARREL, CUP, GRIP, MOUTH, PALM,
                   TRIPOD, PINCH, book_hand, bump, frame, rot, smooth)


FOOD = [('pick','挑一口',8),('savor','细品',10),('pause','停勺',9),
        ('lift','端起来吃',13),('portion','拨开分小份',12),('admire','看看勺里的食物',14)]
CUP_MOVES = [('hold','双手捧着喝',8),('check','端详',7.5),('pause','放低歇一歇',11),
             ('roll','转过来看看',13),('wipe','喝完抹嘴',12),('swap','换手喝',14)]
MOVES = {
    'eat': FOOD, 'pudding': FOOD,
    'drink': CUP_MOVES, 'drink_sit': CUP_MOVES, 'drink_milk': CUP_MOVES, 'sip': CUP_MOVES,
    'cook': [('inspect','舀起看看',9),('fold','沿边翻拌',8),('steam','闻香气',10),
             ('swirl','提起锅轻晃',13),('tap','敲掉勺上的汤汁',12),('simmer','等一等火候',14)],
    'cook_prep': [('steady','扶正再切',8),('check','仔细看食材',7),('gather','归拢菜片',6.5),
                  ('place','分开放好',14),('rhythm','连切两组',15),('plan','比一比厚度',13)],
    'dishes': [('rim','擦洗盘沿',8),('rinse','倾斜沥水',9),('shine','举起检查',11),
               ('back','翻洗盘底',14),('scrub','刷净油渍',12),('wring','挤干海绵',13)],
    'wash': [('dab','轻擦脸颊',8),('rest','放下毛巾照镜子',10),('press','按干下巴',7.5),
             ('brow','擦干额头',13),('neck','擦脖子',12),('hands','擦干手指',14)],
    'tidy': [('circles','局部擦洗',7.5),('lengthwise','来回推擦',8),('pause','停手看看桌面',10),
             ('dust','抖掉布上的灰',12),('swap','换手擦',14),('spot','用指尖检查桌面',13)],
    'laundry': [('shake','抖松再挂',9),('inspect','拂平衣摆',9.5),('align','调整衣架',8),
                ('sleeves','整理两只袖子',14),('settle','挂稳检查',12),('turn','看看衣领',13)],
    'make_bed': [('align','提起拉齐',9),('smooth','推平褶皱',10),('pat','轻拍被面',7.5),
                 ('corner','抹平被角',13),('check','起身检查再压平',14),('fold','拉平后轻拍',12)],
}
CLIPS = [(base+'__'+v,label+' · '+title,duration,posture,place)
         for base,label,_,posture,place in poses.SPECS
         for v,title,duration in MOVES.get(base,())]


def look(r,pitch=0,yaw=0,tilt=0):
    # Keep the breathing and head motion of the base pose, splitting the
    # new gaze direction between neck and skull. Recompute contact afterwards.
    local = r.rot['neck'].inverted() @ r.rot['head']
    r.bone('neck',absolute=r.rot['neck'] @ rot(.35*pitch,.5*tilt,.48*yaw))
    r.bone('head',local @ rot(.65*pitch,.5*tilt,.52*yaw))


def target_arm(r,side,weight,goal,arc):
    """Blend wrist targets, not bone poses, for a change of grip."""
    h='hand.'+side
    pos,q,f=r.pos[h],r.rot[h],r.hands[side]
    goal()
    finger_mix={}
    for pose,w in ((f,1-weight),(r.hands[side],weight)):
        for k,a in ({pose:1} if isinstance(pose,str) else pose).items():
            finger_mix[k]=finger_mix.get(k,0)+a*w
    r.arm(side,pos.lerp(r.pos[h],weight)+V(arc)*sin(pi*weight),
          q.slerp(r.rot[h],weight),fingers=finger_mix)


def off_hand(r,w,wrist,direction,thumb,arc,curled=.55,pole=None,flip=False):
    # Let go of a surface before changing the palm orientation.
    h='hand.L'
    end=r.hand_rot('L',direction,thumb)
    fingers=r.hands['L']
    f={fingers:1} if isinstance(fingers,str) else fingers
    pose={name:(1-w)*a for name,a in f.items()}
    pose['relaxed']=pose.get('relaxed',0)+curled*w
    if pole:
        pole=(r.rot['chest']@V((.42,.60,-1))).lerp(V(pole),w)
    if flip:
        mid=r.hand_rot('L',(-.42,-1,.15),(-1,.14,-.16))
        qa=r.rot[h].slerp(mid,w)
        qb=mid.slerp(end,w)
        hand=qa.slerp(qb,w)
    else:
        hand=r.rot[h].slerp(end,w)
    r.arm('L',r.pos[h].lerp(V(wrist),w)+V(arc)*sin(pi*w),
          hand,fingers=pose,pole=pole)


def meal(r,base,v,t):
    taste=bump(t,.18,.421,.52,.765)
    bite=v not in ('pause','portion')
    up=taste if bite else 0
    scoop=bump(t,.005,.10,.15,.22) if bite else 0
    select=bump(t,.005,.10,.20,.36) if v=='pick' else 0
    rest=bump(t,.06,.28,.69,.94) if v=='pause' else 0
    savor=bump(t,.56,.68,.83,.98) if v=='savor' else 0
    nod=bump(t,.68,.75,.75,.82)
    lift=bump(t,.025,.23,.77,.97) if v=='lift' else 0
    stir=bump(t,.03,.20,.75,.96) if v=='portion' else 0
    inspect=bump(t,.16,.24,.32,.415) if v=='admire' else 0
    if v=='admire':
        up=.51*smooth(.17,.245,t)+.49*smooth(.32,.421,t)-smooth(.52,.78,t)
        savor=bump(t,.71,.80,.89,.96)*.62
    look(r,10*select-7*savor+5*nod*savor-11*rest,
         6*select-10*savor+24*rest,4*savor-3*rest)
    turn=TAU*(1.7*t-.3*sin(TAU*t))
    look(r,10*stir-5*lift,-13*inspect+stir*6*sin(turn)+5*lift,-7*inspect)

    if base=='pudding':
        p=V((.034+.024*rest,-.275-.022*select,1.005+.015*up-.066*rest+.030*savor))
        p+=V((.028*lift+.009*stir,-.018*lift,.106*lift-.034*stir))
        cup=r.grip('L',p,(-.48,-1,0),Z,{'grip':.40},CUP)
        r.hold('custard',cup)
        at=cup+V((.013*select,0,.061))
        at+=stir*V((.017*cos(turn),.010*sin(turn),-.023+.004*cos(3*turn)))
    else:
        # Choose the side dish to the left or the rice on the right.
        at=V((-.055+.097*select,-.409-.010*select,.787+.021*select))
        if lift:
            tray=V((.036*lift,-.444+.168*lift,.72+.16*lift))
            at+=tray-V((0,-.444,.72))
            r.hold('bento',tray)
            off_hand(r,smooth(0,.48,lift),tray+V((.141,.036,-.035)),
                     (-.94,-.27,.12),(.17,-1,.14),(.04,.004,.018),.28)
        at+=stir*V((.018+.037*sin(turn),-.032+.019*cos(turn),-.013+.011*cos(4*turn)))
        if savor:
            wrist=r.point("head",MOUTH)+V((.071,-.028,-.083))
            off_hand(r,savor,wrist,(-.65,.06,.75),(-.71,.49,-.40),
                     (.049,-.038,.021),.20)
    at+=V((-.056*rest-.028*savor,.020*rest-.006*scoop,.032*rest+.056*savor-.025*scoop))
    mouth=r.point('head',MOUTH)+V((-.004,-.014,-.005))
    at=at.lerp(mouth,up)-Y*(.046*sin(pi*up))
    at+=V((-.085*inspect,-.021*inspect,.025*inspect))
    axis=V((-.77,.47-1.14*up+.17*stir*cos(turn),.57*(1-up)-.07*up+.24*stir)).normalized()
    q=frame(axis,axis.cross(Z))
    fingers=frame((.68,-.90+up,.40*up-.17),(.37-.64*up,.21,.9))
    fingers=(fingers@BARREL).rotation_difference(axis) @ fingers
    pinch=at+q@V((0,.088,.006))
    held=r.grip('R',pinch,fingers@Y,fingers@X,'write',TRIPOD)
    r.hold('spoon',at+held-pinch,q)
    amount=bump(t,.120,.16,.43,.46) if bite else 0
    r.hold('bite',at+held-pinch,q,max(.00001,amount))


def beverage(r,base,v,t):
    bottle=base in ('drink','drink_sit')
    seated=base in ('drink_sit','sip')
    h=-.173 if seated else 0
    up=bump(t,.08,.37,.62,.86)
    w=bump(t,.02,.28,.74,.96)
    prop='bottle' if bottle else 'coffee' if base=='sip' else 'milk'
    if v in ('hold','wipe','swap'):
        look(r,-4*w,3*w)
        poses.drink(r,'drink' if bottle else base,t,h)
        origin,q,_=r.props[prop]
        if v=='wipe':
            wipe=bump(t,.68,.79,.83,.95)
            look(r,-5*wipe,-7*wipe)
            wrist=r.point('head',MOUTH)+V((.062+.060*smooth(.765,.85,t),-.02,-.072))
            off_hand(r,wipe,wrist,(-.71,.04,.71),(-.68,.26,-.48),(.043,-.105,.062),
                     .32,flip=not seated)
            return
        if v=='swap':
            reach=bump(t,.01,.18,.81,.99)
            change=bump(t,.15,.29,.68,.835)
            at=origin+.075*reach*(1-up)*X
            # Support the lower half while the opposite hand lets go.
            r.grip('R',at+.014*reach*(q@Z),q@V((.29,-1,0)),q@Z,{'grip':.44},CUP)
            def lower():
                wrist=(-.143,-.22,.67) if seated else (-.165,-.13,.83)
                r.arm('R',wrist,r.hand_rot('R',(.32,-1,-.48),X),fingers='relaxed')
            target_arm(r,'R',change,lower,(-.109,0,.039))
            def receive():
                r.grip('L',at-.045*(1-change)*(q@Z),q@V((-.29,-1,0)),q@Z,{'grip':.44},CUP)
            target_arm(r,'L',reach,receive,(.048,-.051,.035))
            r.hold(prop,at,q)
            return
        # Support the vessel from below, then withdraw to the lap.
        bottom={'bottle':.078,'coffee':.062,'milk':.046}[prop]
        clearance={'bottle':.022,'coffee':.003,'milk':.005}[prop]
        foot=origin-q@Z*(bottom+clearance)
        if bottle:
            foot+=q@Y*.006
        off_hand(r,w,foot+V((.084,.045,-.035)),(-1,-.32,.24),
                 (.17,-1,.22),(.042,-.060,.025),.28)
        return
    # Undo the original drinking head tilt when the cup never touches the lips.
    undo=(19 if bottle else 9)*up
    origin=V((-.075,-.230,.997+h))
    if v=='roll':
        roll=w*sin(2*TAU*t)
        look(r,undo+14*w,8*roll,-8*roll)
        origin+=w*V((.073,-.048,.031))
        q=rot(-8*w,8*roll,13*roll)
        def cradle():
            r.grip('L',origin-.040*(q@Z),q@V((-.37,-1,.08)),q@Z,{'grip':.35},CUP)
        target_arm(r,'L',w,cradle,(.032,-.06,.036))
        at=origin+.023*w*(q@Z)
        r.grip('R',at,q@V((.29,-1,0)),q@Z,{'grip':.44-.07*roll},CUP)
        r.hold(prop,origin,q@rot(z=56*roll))
        return
    if v=='check':
        turn=bump(t,.31,.51,.58,.73)
        look(r,undo+8*w,-15*w+6*turn,-7*w)
        q=rot(-6*w,15*turn-6*w,-21*turn+9*w)
        origin+=w*V((-.037,-.095,.103))
    else:
        look(r,undo-13*w,27*bump(t,.20,.43,.62,.85)-9*bump(t,.05,.16,.21,.35))
        q=rot(5*w,2*w)
        # Keep it above the lap, or down by the waist while standing.
        origin+=w*V((-.066,.011,-.048 if seated else -.147))
    center=r.grip('R',origin,q@V((.29,-1,0)),q@Z,{'grip':.44},CUP)
    r.hold(prop,center,q)


def stir(r,v,t):
    a=TAU*t
    w=bump(t,.09,.29,.74,.95)
    tray=r.props['pan'][0]
    if v=='inspect':
        peak=bump(t,.28,.45,.59,.79)
        look(r,-6*peak,3*peak,-9*peak)
        at=V((.026*sin(a),.034*cos(a)+.084*peak,.033+.162*peak))
        axis=V((-.37-.56*peak,.32,.89-.46*peak))
    elif v=='steam':
        lean=bump(t,.28,.46,.66,.87)
        fan=bump(t,.31,.42,.47,.55)+bump(t,.56,.64,.67,.76)
        look(r,-16*lean,8*lean,-6*lean)
        at=V((-.039*w,.034*(1-w),.033))
        axis=V((-.37,.32-.26*w,.89))
        off_hand(r,w,(.106,-.338+.101*fan,1.073+.048*fan),
                 (-.52,-1+.73*fan,.29+.65*fan),(-.84,.32,.27),(.017,0,.065),.23)
    elif v=='swirl':
        rise=bump(t,.20,.32,.61,.78)
        wave=TAU*(4.3*t+.21*sin(a))
        pos=tray+V((.026*sin(wave),.032*cos(wave),.047))*rise
        q=rot(6*rise*cos(wave),7*rise*sin(wave))
        r.hold('pan',pos,q)
        r.grip('L',pos+q@V((.148,0,.068)),q@-Y,q@-X,{'grip':.77},(.055,0,.015))
        look(r,2*rise,9*rise*sin(wave))
        at=V((.024*sin(2*a)-.016*w,.034*cos(a),.033+.142*w))
        axis=V((-.37-.46*w,.32,.89-.43*w))
    elif v=='tap':
        taps=bump(t,.34,.375,.375,.431)+bump(t,.44,.485,.485,.54)+bump(t,.58,.635,.635,.71)
        look(r,-5*w,-6*w,3*taps)
        at=V((.041*sin(a)*(1-w)-.067*w,.034*(1-w),.033+.109*w-.047*taps))
        axis=V((-.37-.15*w,.32+.13*w,.89))
    elif v=='simmer':
        stir=(1-w)*sin(5*a)
        look(r,-19*w,20*w*cos(a),4*w)
        at=V((-.026*stir-.021*w,.034*(1-w),.033+.009*stir))
        axis=V((-.37,.32,.89))
        off_hand(r,w,(.181,-.134,.872),(-.38,-.51,-.72),(-.69,-.35,.62),(.068,-.026,.072),.67)
    else:
        arc=TAU*(2.3*sin(a/2)**2+.32*sin(2*a))
        look(r,3*w,7*w*sin(arc))
        at=V((.037*sin(arc),.034*cos(arc),.033+.022*w*sin(2*a)))
        axis=V((-.37+.20*sin(arc),.32,.89))
    axis.normalize()
    grip=tray+at+.156*axis
    d=V((.62,-1,0))
    hand=r.grip('R',grip,d-axis*d.dot(axis),axis,'grip',GRIP)
    r.hold('ladle',tray+at+hand-grip,Z.rotation_difference(axis))


def chop(r,v,t):
    if v in ('steady','rhythm'):
        # Check the uncut end, then make three cuts, with a pause after the first.
        phase=(smooth(.26,.42,t)+2*smooth(.55,.89,t))/3
        reach=bump(t,.02,.11,.16,.245)
        if v=='rhythm':
            phase=smooth(.01,.23,t)+2*smooth(.55,.96,t)
            reach=bump(t,.25,.34,.45,.54)
            # Readjust the hand on the vegetable after the first group.
            look(r,-11*reach,-7*reach,-6*reach)
        poses.prep(r,phase%1)
        r.arm('L',r.pos['hand.L']+reach*V((.019,0,.019)),r.rot['hand.L'],
              fingers=r.hands['L'])
        look(r,3*reach,10*reach,-4*reach)
        return
    w=bump(t,.025,.28,.68,.955)
    poses.prep(r,0)
    edge,q,_=r.props['chopper']
    if v=='plan':
        trace=bump(t,.29,.42,.48,.56)+bump(t,.59,.66,.70,.79)
        look(r,7*w,-6*trace,-4*w)
        edge+=w*V((-.082,.026,-.022))
        q=rot(6+11*w,0,-3*w)
        wrist=V((.105-.064*trace,-.347,.957))
        def measure():
            r.arm('L',wrist,r.hand_rot('L',(-.51,-.87,-.46),-X),fingers='point')
        target_arm(r,'L',w,measure,(.017,.004,.031))
    elif v in ('check','place'):
        # Stop at the board edge and hold a slice up to the light.
        take=bump(t,.11,.30,.78,.95)
        lift=bump(t,.30,.47,.59,.78)
        look(r,3*take-16*lift,9*lift,-12*lift)
        edge+=w*V((-.077,.053,.006))
        q=rot(6,0,-7*w)
        h='hand.L'
        wrist,hand=r.pos[h],r.rot[h]
        at=r.props['round'][0]+lift*V((.074,.077,.224))
        turn=rot(z=48*lift)
        if v=='place':
            move=bump(t,.28,.57,.92,.993)
            at=r.props['round'][0]+move*V((.064,-.056,-.012))+Z*(.106*bump(t,.28,.41,.44,.575))
            turn=rot(y=-90*move)
            lift=0
            take=bump(t,.09,.27,.58,.795)
        r.hold('round',at,turn,max(.00001,bump(t,.14,.266,.79,.92)))
        r.grip('L',at+Z*.015,(-.72,-.64,-.59+.76*lift),(-.51,.55,.11),'pinch',PINCH)
        wrist=wrist.lerp(r.pos[h],take)+Z*(.045*sin(pi*take))
        r.arm('L',wrist,hand.slerp(r.rot[h],take),fingers={'grip':.434*(1-take),'pinch':take})
    else:
        # Guide a loose round sideways against the stack; no cutting stroke.
        sweep=smooth(.32,.63,t)
        look(r,3*w,-11*w*sweep)
        edge+=w*V((-.009-.031*sweep,-.012,-.063))
        q=rot(6*(1-w),-5*w)
        at=r.props['round'][0]+w*V((-.012-.034*sweep,-.004,-.005*sweep))
        r.hold('round',at,rot(y=-63*sweep*w),max(.00001,w))
    grip=edge+q@V((0,.112,.036))
    hand=r.grip('R',grip,q@V((.33,-.87,-.27)),q@V((.65,-.80,.3)),
                {'grip':.86},(.058,0,.015),pole=(-.44,.85,-.57))
    r.hold('chopper',edge+hand-grip,q)


def dishes(r,v,t):
    a=TAU*t
    w=bump(t,.055,.32,.71,.935)
    at=V((.011,-.312,1.009))
    if v=='rim':
        q=rot(-31-18*w,-13-10*sin(a),18*w)
        u=.034*sin(2*a)-.030*w
        pad=V((u,(.04+.021*w)*cos(2*a),.007))
        look(r,0,-6*w,3*w)
    elif v=='rinse':
        drain=bump(t,.35,.57,.66,.82)
        at+=V((.019*w,-.039*w,-.029*w+.068*drain))
        q=rot(-31+36*w,-13+41*drain)
        pad=V((-.117*w,.04,.007+.064*w))
        look(r,5*w,5*w,-4*drain)
    elif v=='scrub':
        stroke=(.022+.010*sin(2*a))*sin(9*a-.7*sin(a))
        at+=w*V((0,-.021,.044))
        q=rot(-31+13*w,-13-16*w)
        pad=V((-.018*w+stroke,.040*(1-w)-.027*w*cos(a),.007-.003*w))
        look(r,6*w,-8*w,-3*w)
    elif v=='back':
        invert=bump(t,.22,.34,.67,.79)
        q=rot(-31+43*invert,-13)
        at+=w*V((.018,-.040,.079))
        pad=V((0,.04,.007))
        look(r,-8*w,6*w)
    elif v=='wring':
        q=rot(-31+17*w,-13+24*w)
        at+=w*V((.077,.010,-.038))
        pad=V((0,.04,.007))
        look(r,4*w,-15*w,-4*w)
    else:
        test=bump(t,.29,.40,.46,.54)+bump(t,.56,.62,.69,.76)
        at+=V((.036*w,-.054*w,.129*w))
        q=rot(-31-38*w,-13+18*w+18*test)
        pad=V((-.071*w+.043*test,.040-.062*test,.007+.040*max(0,w-test)))
        look(r,-13*w,6*w,6*test)
    wing=q@rot(z=24-16*invert if v=='back' else 24)
    rim=at+wing@(X*.094)
    wrist,hand=book_hand(r,'L',rim,wing)
    r.arm('L',wrist,hand,fingers='book')
    r.hold('plate',at,q)
    pad=at+q@pad
    squeeze=0
    pole=None
    if v=='back':
        # Move clear of the plate before turning the wrist; slide the sponge
        # back in from below. Release it along the same clear side.
        clear=bump(t,.02,.15,.86,.984)
        turn=bump(t,.184,.316,.690,.825)
        brush=bump(t,.289,.379,.623,.713)
        wipe=at+q@V((-.013+.040*sin(5*a),.026*cos(5*a),-.014))
        pad=(pad.lerp(V((-.153,-.288,1.07-.117*w)),clear)
             +Z*(.041*sin(pi*clear))).lerp(wipe,brush)
        q=rot(-31+223*turn,-13)@rot(z=66*turn)
        pole=(r.rot['chest']@V((-.42,.60,-1))).lerp(V((-1.6,.25,-.59)),clear)
    elif v=='wring':
        squeeze=bump(t,.31,.374,.40,.47)+bump(t,.51,.58,.62,.67)
        pad=pad.lerp(V((-.076,-.384,1.013-.033*squeeze)),w)
        q=q.slerp(rot(-46,17),w)
    elif v=='rinse':
        q=q.slerp(rot(-31,-13),w)
        pad=pad.lerp(V((-.109,-.306,1.02)),w)
    palm=pad+q@Z*.023
    held=r.grip('R',palm,q@V((.73,-.64,0)),q@V((.68,.72,0)),
                {'relaxed':.37,'grip':.39*squeeze},PALM,pole=pole)
    r.hold('sponge',pad+held-palm,q,1-.19*squeeze)


def wash(r,v,t):
    w=bump(t,.08,.28,.75,.94)
    at=V((0,-.182,1.015))
    if v=='rest':
        look(r,-13*w,18*w*sin(TAU*t))
        q=(r.rot['head']@rot(90)).slerp(rot(108,6),w)
        at+=w*V((.026,-.081,-.063))
    elif v=='hands':
        look(r,14*w,3*w*sin(4*pi*t))
        q=(r.rot['head']@rot(90)).slerp(rot(96,7),w)
        at+=w*V((-.041,-.06,.027))
    else:
        if v=='dab':
            side=bump(t,.15,.32,.4,.54)-bump(t,.46,.61,.68,.87)
            look(r,3*w,-10*side,6*side)
            offset=V((.045*side,-.020,.021*abs(side)))
            q=r.rot['head']@rot(90,0,16*side)
        elif v=='brow':
            stroke=sin(2*TAU*t)*w
            look(r,-9*w,5*stroke)
            q=r.rot['head']@rot(90+6*w,7*stroke)
            offset=V((.025*stroke,-.052,.088+.014*cos(3*TAU*t)))
        elif v=='neck':
            slide=bump(t,.20,.36,.61,.81)
            look(r,-19*w,19*w,9*w)
            q=r.rot['head']@rot(90,-12*slide,-22*slide)
            offset=V((-.053*slide,.018*slide,-.09+.030*sin(TAU*t*3)))
        else:
            look(r,-15*w,5*w)
            roll=w*sin(TAU*t*2)
            q=r.rot['head']@rot(90-23*w,8*roll)
            offset=V((.020*roll,-.012,-.046+.006*roll))
        at=at.lerp(r.point('head',MOUTH+offset),w)-Y*(.029*sin(pi*w))
    r.hold('towel',at,q)
    for side,s in SIDES:
        dry=w if v=='hands' and side=='L' else 0
        grip=at+q@V((.068*s-.047*dry,.026*dry*sin(TAU*t*6),.010))
        r.grip(side,grip,q@V((-.37*s,.92,0)),q@V((.92*s,.36,0)),{'relaxed':.34},PALM)


def wipe(r,v,t):
    a=TAU*t
    w=bump(t,.02,.19,.84,.98)
    lift=0
    if v=='circles':
        u=.032*sin(4*a)-.083*w
        depth=.023*cos(4*a)*w
        look(r,4*w,-9*(sin(a)+w))
    elif v=='lengthwise':
        u=.090*sin(a+.33*sin(3*a))
        depth=.023*sin(4*a)
        look(r,2*w)
    elif v=='dust':
        shake=bump(t,.23,.36,.64,.79)
        u=.079*sin(3*a)*(1-shake)-.022*shake
        depth=shake*.054
        lift=(.172+.021*sin(11*a))*shake
        look(r,-8*shake,-5*w)
    elif v=='spot':
        probe=bump(t,.10,.19,.30,.41)+bump(t,.70,.78,.86,.97)
        work=bump(t,.33,.46,.59,.72)
        u=-.083*probe+(.068+.025*sin(10*a))*work
        depth=.017*work*cos(10*a)
        look(r,6*probe,6*probe)
        def check_spot():
            r.arm('L',(.065,-.244,.776),r.hand_rot('L',(-.49,-.78,-.33),-X),fingers='point')
        target_arm(r,'L',probe,check_spot,(0,0,.045))
    elif v=='swap':
        stroke=bump(t,.26,.37,.68,.78)
        u=.084*w+.035*stroke*sin(6*a)
        depth=.020*stroke*sin(4*a)
        look(r,0,7*stroke)
    else:
        rest=bump(t,.34,.46,.75,.88)
        u=.10*sin(2*a)*(1-rest)-.033*rest
        depth=0
        look(r,-17*rest,18*rest,-5*rest)
        brush=bump(t,.35,.48,.61,.73)
        edge=r.point('head',(.118,-.078+.09*smooth(.48,.63,t),1.336))
        off_hand(r,brush,edge+V((.022,-.019,-.096)),(-.13,.14,1),(-.6,.7,-.19),
                 (.042,-.037,.029),.28,pole=(.62,-.91,-.78))
    at=V((-.083+u,-.320+depth,.72+lift))
    q=rot(z=20+126*u)
    if lift:q=rot(44*shake,9*shake*sin(11*a),20+126*u)
    palm=at+q@Z*.013
    curled=smooth(0,.10,lift)
    held=r.grip('R',palm,q@-Y,q@X,{'press':1-curled,'grip':.38*curled},(.06,0,.020))
    r.hold('cloth',at+held-palm,q)
    if v=='swap':
        leave=bump(t,.15,.235,.795,.89)
        def rest():
            r.arm('R',(-.191,-.238,.741),r.hand_rot('R',(.08,-1,0),X),fingers='press')
        def take():
            r.grip('L',palm,(-.31,-1,0),-X,'press',(.06,0,.020))
        target_arm(r,'R',leave,rest,(0,0,.051))
        target_arm(r,'L',bump(t,.215,.31,.726,.808),take,(0,0,.043))


def hang(r,v,t):
    w=bump(t,.06,.32,.67,.95)
    slide=0
    if v=='inspect':
        up=.554*w
        slide=bump(t,.32,.59,.60,.78)
        q=rot(0,5*w,8*w)
        at=V((0,-.25-.078*w,1.105+.519*up))
        # Hold one shoulder still and run the other hand down the fabric.
        look(r,25*w+10*slide,-11*w)
    elif v=='turn':
        turn=bump(t,.13,.28,.34,.51)-bump(t,.52,.68,.73,.88)
        up=.41*w
        q=rot(-7*w,4*turn,30*turn)
        at=V((.006*turn,-.25-.094*w,1.105+.519*up))
        look(r,29*w,14*turn,5*turn)
    elif v in ('settle','sleeves'):
        up=bump(t,.02,.27,.80,.99)
        clip=bump(t,.23,.30,.77,.83)
        at=V((0,-.25-.09*clip,1.105+.519*up+.034*sin(pi*clip)))
        q=rot()
        look(r,12*clip,17*clip*sin(2*TAU*t))
    else:
        shake=bump(t,.02,.12,.23,.31) if v=='shake' else 0
        up=bump(t,.30 if v=='shake' else .06,.51,.69,.98)
        clip=smooth(.45,.55,t)-smooth(.64,.77,t)
        move=.048*(2*smooth(.48,.7,t)-1)*w if v=='align' else 0
        q=rot(3*shake,6*shake*sin(10*pi*t),4*shake)
        at=V((move,-.25-.09*clip-.041*shake,1.105+.519*up+.034*sin(clip*pi)))
        at.z+=shake*(.068+.032*sin(17*pi*t))
        look(r,13*shake,210*move)
    r.hold('shirt',at,q)
    for side,s in SIDES:
        drag=slide if side=='R' else 0
        sleeve=0
        if v=='sleeves':
            lag=.205 if side=='R' else 0
            sleeve=bump(t,.322+lag,.456+lag,.49+lag,.585+lag)
        grip=at+q@V((s*(.117-.029*drag+.088*sleeve),.032*drag,
                     -.156-.271*drag-.070*sleeve))
        direction=V((s*-.47,-.49-.33*(1-up),.43+.37*up-.74*drag))
        r.grip(side,grip,q@direction,q@V((s*-.77,.18,-.32)),{'grip':.47-.28*drag},
               (.063,0,.014),pole=(.82*s,.31,-.63),lift=11*up)
        if v=='settle':
            release=bump(t,.32,.47,.60,.75)
            wrist=r.pos['hand.'+side].lerp(V((.174*s,-.161,.904)),release)
            hand=r.hand_rot(side,(-.23*s,-.64,-.81),(-s,.30,0))
            r.arm(side,wrist,r.rot['hand.'+side].slerp(hand,release),
                  fingers={'grip':.47*(1-release),'relaxed':.78*release},
                  pole=(.82*s,.31,-.63),lift=11*up*(1-release))


def bed(r,v,t):
    # align and fold keep the original moving surface at t=.26..56.
    # The other phrases keep the duvet down and alternate the leading hand.
    w=bump(t,.16,.26,.78,.87)
    if not w:
        return
    look(r,0,9*w*sin(TAU*t))
    for side,s in SIDES:
        h='hand.'+side
        if v in ('align','fold'):
            pull=bump(t,.27,.40,.52,.62)
            put=bump(t,.59,.67,.68,.77)
            if v=='align':
                shift=V((.062*pull,.012*s*pull,.042*put if side=='L' else 0))
            else:
                # Pull the fold taut between the hands, then pat it down.
                pat=bump(t,.595,.625,.63,.663)+bump(t,.673,.706,.708,.74)
                shift=V((s*.068*pull,.016*pull-.024*put,.025*pat))
            wrist=r.pos[h]+shift
            hand,fingers=r.rot[h],r.hands[side]
        else:
            lead=.090 if side=='R' else 0
            sweep=bump(t,.28+lead,.47+lead,.55+lead,.76)
            pat=0
            if v=='pat':
                pat=.049*(bump(t,.29+lead,.348+lead,.35+lead,.41+lead)
                          +bump(t,.50+lead,.57+lead,.57+lead,.65+lead))
            x=s*(.098+.11*sweep)
            reach=.041*sweep
            if v=='corner':
                tuck=bump(t,.28,.35,.59,.76)
                pat+=(.003 if side=='L' else -.0015)*tuck
                if side=='L':
                    x=.101+.135*tuck
                    reach=tuck*(.038+.017*sin(6*TAU*t))
                    look(r,4*tuck,16*tuck,4*tuck)
                else:
                    x=-.095+.031*tuck
                    reach=0
            elif v=='check':
                x=.1*s-.062*sin(3*TAU*t)
                reach=.02+.019*s*cos(3*TAU*t)
                pat-=.002
            wrist=V((x,-.404-reach,.460+pat+.002*sweep))
            wrist=r.pos[h].lerp(wrist,w)
            q=r.hand_rot(side,(s*(-.24+.39*sweep),-1,-.10),-s*X)
            hand=r.rot[h].slerp(q,w)
            fingers={key:val*(1-w) for key,val in r.hands[side].items()}
            fingers['press']+=w
        r.arm(side,wrist,hand,pole=(.63*s,.58,-.34),fingers=fingers)


CHORES={'cook':stir,'cook_prep':chop,'dishes':dishes,'wash':wash,
        'tidy':wipe,'laundry':hang,'make_bed':bed}


def pose(r,name,posture,t):
    base,v=name.split('__')
    if name=='make_bed__check':
        # A first, shallow bow to check from both sides, then a full bend.
        bow=bump(t,0,.12,.23,.35)
        phase=.139*bow+smooth(.36,.998,t)
        poses.pose(r,base,posture,phase)
        look(r,3*bow,20*bow*sin(TAU*t*3))
        bed(r,v,phase)
        return
    poses.pose(r,base,posture,t)
    if base in CHORES:
        CHORES[base](r,v,t)
    elif base in ('eat','pudding'):
        meal(r,base,v,t)
    else:
        beverage(r,base,v,t)
