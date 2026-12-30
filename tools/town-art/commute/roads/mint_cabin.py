"""Bent clear glass, paired rubber lips, ivory cap, cowl and upholstered cabin."""
from math import cos, pi, sin
from van_shape import (ALLOY, CHROME, CLOTH, INK, LENS, O, PAINT, PEWTER,
                       SEAL, TRIM, orb, path, rim, soft, tone)
from van_body import panels
from van_glass import panel
from van import dashboard, seat
from mint_panel import MINT, ROOF, RUBBER, SHADE, STEEL


def station(t):
    """Greenhouse section relating both side tangents to each end radius."""
    return (.73-.081*t+.009*sin(pi*t),.898+.597*t,1.124-.55*t,
            1.583-.26*t,.102-.028*t)


FRAMES={1:(.024,.976,.112,.949),-1:(.071,.929,.119,.904)}
SIDE_LIMITS=(.061,.951)


def reveal_heights(b,t):
    """Use the exact twelve outer lip stations from van_glass.panel."""
    rise=[.081*k/(t-b) for k in (0.,.076,.293,.617,1.)]
    return (*rise,.4,.6,*(1.-v for v in rise[::-1]))


def wind(sign):
    def pt(u,v,extra=0.):
        w,y,a,b,r=station(v)
        # Both ends are single surfaces. Never place an opaque proxy behind
        # the actual glass. A small longitudinal bulge bends the reflection.
        wave=((.036 if sign>0 else .021)+.007*sin(pi*v))*4*u*(1-u)
        return (2*u-1)*(w-r),y,(a if sign>0 else b)+wave+extra
    return pt


def side(sign,i):
    def pt(u,v,extra=0.):
        w,y,a,b,r=station(v)
        stops=(-b+r,-1.035+.053*v,-.054-.076*v,a-r)
        k=u if sign<0 else 1-u
        z=stops[i]+(stops[i+1]-stops[i])*k
        return -sign*z,y,w+.006*sin(k*pi)+extra
    return pt


def wipers(q,sign,pt):
    for offset in ((.019,.49) if sign>0 else (.23,)):
        u=offset+.059
        base=pt(u,.088,.012)
        end=pt(u,.088,.053)
        q.pipe(base,end,.0132,RUBBER,TRIM,n=14)
        q.pipe(end,pt(u,.088,.056),.009,STEEL,ALLOY,n=8)
        # A shallow dogleg carries each spring arm across the screen.
        arm=[pt(u+k,v,d) for k,v,d in ((0.,.088,.047),(.043,.106,.041),
                                      (.127,.156,.036),(.193,.176,.032))]
        path(q,arm,.0069,INK,TRIM,8)
        center=pt(u+.193,.176,.023)
        soft(q,*center,.054,.019,.029,SEAL,TRIM,.007,steps=3)
        def blade(k,d):
            return pt(offset+.08+.345*k,.139+.067*k+.004*sin(pi*k),d)
        path(q,[blade(k/14,.013) for k in range(15)],.0069,RUBBER,TRIM,8)
        path(q,[blade(k/14,.007) for k in range(15)],.0039,INK,TRIM,6)
        for k in (0.,1.):
            orb(q,*blade(k,.012),.0072,.0071,.0072,RUBBER,TRIM,9,5)
        for k in (.24,.76):
            q.pipe(center,blade(k,.015),.0036,SEAL,TRIM,n=8)


def bridge(p,end,s):
    """Curved A/C pillar with a real inner return; corners share glazing positions."""
    # The side glass has different sill and header margins. Interpolate
    # the two sets of heights around the bend instead of sampling another
    # independent arc. Both edges now meet their rubber returns exactly.
    rows=[]
    profile=[(-.043,0.),(-.009,0.),(0.,0.)]
    profile.extend((.005*sin(k*pi/12),k*pi/24) for k in range(1,13))
    profile.extend(((-.009,pi*.5),(-.043,pi*.5)))
    for vf,vs in zip(reveal_heights(*FRAMES[end][2:]),reveal_heights(*SIDE_LIMITS)):
        row=[]
        for inset,t in profile:
            v=vf+(vs-vf)*sin(t)**2
            w,y,a,b,r=station(v)
            d=a if end>0 else b
            row.append((s*(w-r+(r+inset)*sin(t)),y,end*(d-r+(r+inset)*cos(t))))
        rows.append(row)
    panels(p,rows,s*end,MINT,PAINT)
    panels(p,[[v[-1],v[0]] for v in rows],s*end,0x595853,TRIM)
    for column in (2,-3):
        path(p,[row[column] for row in rows],.0038,SEAL,TRIM,8)


def outside_mirror(q,s):
    """Small pedestal, pivot shoe, compound mirror body and a separate repeater."""
    x=-.711*s
    soft(q,x,.916,.732,.158,.033,.032,RUBBER,TRIM,.028,steps=4)
    q.pipe((x,.92,.746),(x+.031*s,1.004,.796),.0178,SEAL,TRIM,n=13)
    q.pipe((x+.031*s,.996,.789),(x+.031*s,1.027,.789),.0226,INK,TRIM,n=15)
    shell=q.yaw((x+.047*s,1.044,.809),-s*1.445)
    soft(shell,0.,0.,-.013,.142,.107,.072,INK,TRIM,.043,bevel=.028,steps=5)
    soft(shell,0.,.006,.008,.143,.106,.085,MINT,PAINT,.043,bevel=.037,steps=6)
    pane=shell.yaw((0.,0.,-.047),pi)
    soft(pane,0.,0.,0.,.141,.105,.022,RUBBER,TRIM,.037,steps=5)
    soft(pane,0.,.001,.011,.12,.082,.008,0x98AFB2,LENS,.03,back=False,steps=6)
    soft(shell,0.,-.013,.049,.096,.014,.009,0xE6D6A7,LENS,.006,back=False)
    for t in (-1,0,1):
        shell.box(s*(.028+.007*t),-.012,.054,.004,.009,.002,0xE9A849,LENS)


def roof(p):
    # Local XY on this frame lies flat. Each rolled perimeter is a real
    # continuous crease with enough profile stations to carry a sky highlight.
    q=p.tilt((0.,0.,-.41),-pi/2)
    soft(q,0.,0.,1.467,1.284,1.947,.036,0xB8AE9D,CLOTH,.081)
    sections=((1.301,2.009,.094,1.466),(1.34,2.036,.098,1.474),
              (1.366,2.052,.112,1.486),(1.378,2.067,.118,1.503),
              (1.374,2.062,.119,1.522),(1.339,2.034,.133,1.546),
              (1.268,1.978,.147,1.564),(1.164,1.827,.156,1.577),
              (.957,1.61,.17,1.589),(.714,1.301,.187,1.598),(.473,.998,.175,1.602),
              (.305,.738,.132,1.605))
    rows=[]
    for w,h,r,z in sections:
        row=[(x,y,z) for x,y in rim(w,h,r,10)]
        rows.append(row+[row[0]])
    panels(q,rows,1,ROOF,PAINT)
    q.face(rows[-1][:-1],ROOF,PAINT)
    q.face(rows[0][-2::-1],0xB8B4A9,TRIM)
    path(q,[(x,y,1.472) for x,y,z in rows[1]],.0053,SEAL,TRIM,7)
    for s in (-1,1):
        path(p,[(s*.658,1.558,k*.148-.348) for k in range(-6,6)],
             .0056,0xB1AA9C,TRIM,7)
    back=p.yaw((0.,1.507,-1.432),pi)
    soft(back,0.,0.,0.,1.302,.058,.151,ROOF,PAINT,.028,steps=4)
    soft(back,0.,-.011,.074,.453,.03,.021,0x902622,LENS,.011,back=False)
    for k in range(13):back.box((k-6)*.033,-.01,.085,.026,.012,.003,0xC74732,LENS)
    orb(p,.071,1.573,-1.041,.036,.034,.043,SEAL,TRIM,16)
    antenna=[(.071,1.582,-1.044),(.071,1.636,-1.099),(.071,1.837,-1.316)]
    p.pipe(antenna[0],antenna[1],.0114,RUBBER,TRIM,n=10)
    p.pipe(antenna[1],antenna[2],.0049,SEAL,TRIM,n=9)
    orb(p,.071,1.837,-1.316,.0054,.006,.0054,SEAL,TRIM,9,4)


def greenhouse(p):
    for end in (-1,1):
        q=p.yaw(O,0. if end>0 else pi)
        pt=wind(end)
        panel(q,pt,FRAMES[end],
              0x94B4BB if end>0 else 0x608792)
        for s in (-1,1):bridge(p,end,s)
        wipers(q,end,pt)
        depth=1.117 if end>0 else 1.567
        soft(q,0.,.92,depth-.014,1.292,.046,.128,0x343E41,TRIM,.017,steps=3)
        if end>0:
            for s in (-1,1):
                for j in range(12):
                    x=s*(.126+.03*j)
                    q.box(x,.943,1.153,.017,.005,.047,INK,TRIM,bevel=.001)
        else:
            # Embedded fine heater strips on the inside of the rear glass.
            for k in range(6):
                path(q,[pt(.112+i*.0485,.237+.092*k,-.0025) for i in range(17)],.00078,0x806A51,ALLOY,4)
    for s in (-1,1):
        q=p.yaw(O,s*pi/2)
        for i in range(3):
            a,b=((.102,.064),(.052,.044),(.048,.046))[i]
            l,r=(a,b) if s<0 else (b,a)
            panel(q,side(s,i),(l,1.-r,*SIDE_LIMITS),[0x648B91,0x759AA3,0x89AAB3][i],i==0)
        for z,drift,w in ((-1.035,.053,.036),(-.054,-.076,.043)):
            rows=[]
            for j in range(16):
                v=j/15
                x,y,*_=station(v)
                center=-s*(z+drift*v)
                rows.append([(center+u*w,y,x+r) for u,r in
                             ((-1.,.005),(-.88,.012),(-.64,.017),(.68,.017),(.89,.012),(1.,.005))])
            panels(q,rows,1,0x202A30,TRIM)
        soft(q,s*.23,.911,.721,2.519,.039,.044,RUBBER,TRIM,.015,steps=3)
        soft(q,s*.23,.916,.744,2.501,.009,.008,STEEL,ALLOY,.004,steps=2)
        outside_mirror(q,s)
    roof(p)


def cabin(p):
    """Shorter than the van. Reuse the project seat frames and lower the H point."""
    dashboard(p.local((0.,-.134,-.086)))
    for sign in (-1,1):
        seat(p.local((sign*.332,-.131,.056)),False)
        seat(p.local((sign*.312,-.152,-.838)),True)
        inside=p.yaw((sign*.678,0.,0.),-sign*pi/2)
        for a,b in ((-1.467,-.076),(-.077,1.027)):
            x=sign*(a+b)*.5
            soft(inside,x,.708,-.021,b-a,.423,.081,0x3B4243,TRIM,.061)
            soft(inside,x,.678,.016,b-a-.124,.183,.022,0x807462,CLOTH,.049)
            soft(inside,x,.677,.034,.356,.071,.064,0x4D4D49,TRIM,.031)
            soft(inside,x,.781,.04,.136,.023,.023,STEEL,ALLOY,.011)
        soft(inside,-.225*sign,.886,.004,2.58,.052,.098,0x434641,TRIM,.022)
        post=inside.roll((-.089*sign,1.163,.046),.117*sign).tilt(O,.142)
        post.box(0.,0.,0.,.063,.599,.032,0x514F48,TRIM,bevel=.009)
        post.box(0.,-.013,.021,.041,.518,.011,RUBBER,CLOTH)
        post.box(0.,.144,.035,.061,.051,.026,STEEL,ALLOY,bevel=.007)
        brow=p.tilt((sign*.329,1.421,.537),-.122)
        soft(brow,0.,0.,0.,.411,.041,.154,0xC8BEAB,CLOTH,.016)
        # Under-dash glove compartment and raised carpet under the split seats.
        p.box(sign*.322,.383,-.243,.522,.071,1.704,0x41423E,CLOTH,bevel=.016)
    p.pipe((.017,1.478,.557),(.017,1.36,.508),.011,SEAL,TRIM,n=12)
    center=p.yaw((.017,1.357,.503),pi+.113)
    soft(center,0.,0.,0.,.244,.074,.035,SEAL,TRIM,.026,steps=4)
    soft(center,0.,.003,.018,.223,.054,.007,0x83999C,LENS,.019,back=False)
    soft(p,0.,.857,-1.302,1.315,.037,.449,0x4B4845,CLOTH,.017)
    soft(p,0.,.608,-1.491,1.327,.537,.12,0x434949,TRIM,.056)
    soft(p,0.,.513,.012,.118,.186,.462,0x534F4A,TRIM,.041)
    for z in (-.064,.064):
        p.pipe((0.,.607,z),(0.,.614,z),.039,INK,TRIM,n=16)
