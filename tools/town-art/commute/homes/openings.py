"""Joinery and rooms. A window is cut into the envelope before any trim is built."""
from math import pi, sin, cos, floor
from model import tone
from rooms import room
from fittings import badge, heater
from planters import shelf

BLACK = 0x242B30


def shade(p, w, h, c, trim, coverage, pitch, tilt, external):
    """Outdoor aluminium Venetian or a lighter indoor set between jambs."""
    w -= .009
    cap = .098 if external else .076
    g = .028 if external else .017
    span = w-g*2-.014
    count=max(3,floor(((h-.023)*coverage-cap)/pitch))
    drop=pitch*count+cap+.018
    casing=tone(trim,1.48 if external else 1.08)
    tape=tone(c,.86 if external else .64)
    # Rolled sheet-metal cassette, shadow gap, rounded endstops and latch tabs.
    p.section(0,0,0,w,[(-cap,-.046),(0,-.046),(0,.051),(-.008,.062),
                        (-.019,.068),(-cap+.011,.068),(-cap,.052)],casing)
    p.box(0,-cap,.004,span-.019,.009,.051,0x2D3131)
    p.box(0,-cap+.016,.068,span,.008,.005,tone(trim,2.21))
    p.box(0,-.028,.068,span-.005,.006,.005,tone(trim,.81))
    for s in (-1,1):
        u=s*(w-g)/2
        p.box(s*(w-.033)/2,-cap/2,.014,.037,cap+.002,.114,tone(trim,.93),bevel=.007)
        p.box(u,-h/2,-.017,g,h,.102,trim,bevel=.004)
        p.box(u-s*.002,-h/2,.041,g+.009,h-.013,.021,casing,bevel=.004)
        p.box(u-s*(g+.005)/2,-h/2,.007,.006,h,.057,BLACK)
        p.box(u,-h+.029,.023,g+.012,.047,.079,tone(trim,1.83),bevel=.004)
        if external:
            p.pipe((u,-.033,.064),(u,-.033,.074),.007,0x9C9588,n=7)
            p.box(u-s*.054,-cap*.41,.071,.038,.032,.011,tone(trim,1.86),bevel=.003)
            p.pipe((u-s*.054,-cap*.41,.073),(u-s*.054,-cap*.41,.081),.008,0xA19D90,n=7)
    # A cambered roll-formed section. The thick lip is a folded return, the
    # cloth ladders hold each blade and the bottom rail occupies the final slot.
    theta=tilt*pi/180
    dy=sin(theta)*.043
    dz=cos(theta)*.043
    for j in range(count):
        y=-cap-(j+.5)*pitch
        yz=[(-dy-.004,dz+.001),(-dy+.002,dz+.001),(-dy*.32+.006,dz*.32),
            (dy*.45+.004,-dz*.45),(dy,-dz)]
        k=(.994+.029*sin(j*.87+count))*(.7 if j==0 else 1)
        for i in range(1,5):
            a,b=yz[i-1:i+1]
            corners=[(x,y+u,v) for x,(u,v) in ((-span/2,a),(span/2,a),(span/2,b),(-span/2,b))]
            p.face(corners,tone(c,k*(1.27,1.068,.949,.84)[i-1]),'enamel',shade=[1,1,.87,.87])
            if i>1:
                p.face([(x,u-.003,z) for x,u,z in corners[::-1]],tone(c,.687*k),'enamel')
        if external:
            for s in (-1,1):
                p.box(s*(span/2+.004),y,.0,.009,.014,.018,0x7B7567)
    p.section(0,-drop,0,span,[(-.017,-.028),(-.01,-.038),(.021,-.038),(.021,.039),
                              (.008,.043),(-.012,.042),(-.017,.034)],casing)
    p.plane(0,-drop+.006,.043,span-.009,.011,tone(c,.66))
    for t in (-.36,.36) if w<1.96 else (-.376,.046,.376):
        u=t*span
        p.box(u,-(cap+drop)*.5,dz+.004,.018,drop-cap+.002,.004,tape,'fabric')
        p.box(u,-(cap+drop)*.5,-dz-.002,.014,drop-cap+.002,.004,tone(c,.55),'fabric')
        p.box(u,-drop,.042,.029,.034,.011,casing,bevel=.004)
        p.box(u,-drop+.003,.049,.016,.011,.004,tape)
        if external:
            p.box(u,-cap+.004,.045,.024,.018,.018,tone(c,.69),bevel=.003)
            p.box(u,-(cap+drop)*.5,dz+.0064,.003,drop-cap,.002,tone(c,1.16),'fabric')
    # Pulley loop with a weighted acorn, anchored just behind the lowered face.
    x,y=span*.451,-min(h-.116,drop+.244)
    p.pipe((x,-cap,-.036),(x,y,-.036),.0039,0xC1AB85,'fabric',n=5)
    p.pipe((x+.014,-cap,-.036),(x,y,-.036),.0026,0xA7906A,'fabric',n=5)
    p.pipe((x,y,-.036),(x,y-.038,-.036),.011,0x745A3D,'wood',n=8)
    p.pipe((x,y-.038,-.036),(x,y-.047,-.036),.013,0xBDA179,n=8)


def reveal(p,w,h,depth,c,mat):
    for s in (-1,1):
        p.yaw((s*w/2,0,-depth/2),-s*pi/2).plane(0,0,0,depth,h,c,mat,grain='y')
        p.tilt((0,s*h/2,-depth/2),s*pi/2).plane(0,0,0,w,depth,tone(c,.77 if s>0 else 1.08),mat)


def window(p, w, h, style, seed, cover=0, *, outside=False, pull=.0, light=False,
           paper=False, hood=False, pots=False, transom=False, mullions=False):
    c,trim,cedar = style['frame'],style['trim'],style['wood']
    primary = 'wood' if style['id']==7 else 'metal'
    reveal(p,w,h,.152,tone(style['lime'],.74),'wall')
    # Backstop liner, front casement and folded perimeter weather seal.
    p.rim(0,0,-.104,w,h,.057,.106,tone(c,.76),primary)
    p.rim(0,0,-.027,w,h,.024,.036,tone(c,.81),primary)
    p.rim(0,0,-.043,w-.038,h-.038,.029,.036,c,primary,.005)
    p.rim(0,0,.005,w+.11,h+.11,.062,.048,trim,primary,.007)
    p.rim(0,0,.031,w+.104,h+.104,.012,.009,tone(trim,1.32),primary)
    p.rim(0,0,-.015,w+.131,h+.132,.013,.035,tone(trim,.54),primary)
    # Cill: raised rear stop, outward fall, folded drip and end dams.
    sill = -h/2-.041
    p.section(0,sill,0,w+.166,[(-.038,-.024),(.036,-.024),(.022,.143),
                               (.013,.158),(-.018,.158),(-.038,.14)],trim)
    p.box(0,sill-.024,.143,w+.176,.019,.027,tone(trim,.74),bevel=.003)
    for s in (-1,1):
        p.box((w+.167)*s/2,sill+.014,.074,.02,.059,.169,tone(trim,1.11),bevel=.006)
    # Overlapping sliding lights. Gaskets kept distinct from the glazing, which
    # has its own transparent material for sky reflection in the renderer.
    a = w/2-.036
    b = h-.113
    t = .032
    for s,z in ((-1,-.076),(1,-.112)):
        u = s*(w/2-.061-a/2)
        p.rim(u,0,z,a,b,t,.036,c,primary,.004)
        p.rim(u,0,z+.003,a-2*t,b-2*t,.01,.019,BLACK)
        p.plane(u,0,z,a-2*t-.011,b-2*t-.011,style['glass'],'glass',
                shade=[.65,.68,1,.934])
        if transom:
            p.box(u,b/2-.245,z+.022,a-.057,.029,.027,c,primary,bevel=.002)
        if mullions:
            p.box(u,0,z+.016,.023,b-.07,.021,c,primary,bevel=.003)
        if s<0 and 'face' not in style:
            p.box(u+a/2-.016,-.05,z+.034,.026,.129,.024,tone(c,1.6),bevel=.005)
            p.box(u+a/2-.045,-.012,z+.051,.073,.018,.018,tone(c,1.78),bevel=.003)
    if cover:
        y = h/2+(.055 if outside else -.062)
        z = .097 if outside else -.213
        shade(p.local((0,y,z)),w+(.061 if outside else -.113),
              h+(.053 if outside else -.117),style['blades'][seed%3],trim,cover,
              (.066,.069,.067)[seed%3],(38,38,41,34)[seed%4],outside)
    if 'face' in style:
        from sashes import runners
        runners(p, w, h, style, cover and outside, hood)
    room(p,w,h,style['id'],seed,style['cloth'][seed%3],pull,light,paper,
         style=style if 'face' in style else None)
    if hood:
        y = h/2+.162
        awning=p.tilt((0,y,0),.131)
        awning.box(0,0,.135,w+.37,.053,.316,cedar,'wood',bevel=.006)
        awning.box(0,.032,.146,w+.426,.018,.339,style['roof'])
        awning.box(0,.009,.309,w+.437,.056,.028,trim,bevel=.004)
        for s in (-1,1):
            awning.box(s*(w+.376)/2,.003,.149,.027,.06,.323,trim)
            awning.box(s*(w+.191)/2,-.051,.103,.05,.061,.211,cedar,'wood')
    if pots:
        shelf(p.local((0,-h/2-.081,0)),style,pots)


def door(p, w, h, style, back=False):
    # Keep function identity for the original plan and infill facade dispatch.
    from portals import doorway
    doorway(p, w, h, style, back)


def entrance(p, style):
    from portals import canopy, steps
    c, trim = style['frame'], style['trim']
    steps(p, style)
    # Wall lamp backing and hot water cabinet at the original plan anchors.
    p.box(.777,1.922,.072,.164,.344,.147,c,'wood',bevel=.011)
    p.box(.777,1.922,.144,.14,.308,.018,trim,bevel=.005)
    heater(p,style)
    # Video intercom including speaker slots, smoked lens, ring and call button.
    x=-.882
    p.box(x,1.331,.048,.156,.23,.073,trim,bevel=.011)
    p.box(x,1.379,.084,.13,.091,.022,BLACK,bevel=.005)
    p.pipe((x,1.38,.095),(x,1.38,.108),.033,0x515652,n=10)
    p.pipe((x,1.38,.108),(x,1.38,.112),.023,0x233133,n=10)
    p.box(x,1.262,.087,.094,.041,.015,0xC8C6AF,bevel=.004)
    p.pipe((x-.006,1.39,.111),(x-.006,1.39,.115),.005,0xACC1BF,n=8)
    p.box(x,1.262,.096,.029,.006,.003,0x736F67)
    for j in range(3):
        p.box(x,1.3+.009*j,.087,.103,.004,.005,BLACK)
    badge(p.local((x,1.702,0)),style)
    # Mail slot below the family tile.
    p.box(.946,1.151,.047,.38,.114,.097,trim,bevel=.009)
    p.box(.946,1.151,.098,.333,.048,.012,BLACK)
    p.tilt((.946,1.186,.092),.69).box(0,-.027,.0,.34,.068,.016,tone(trim,1.53),bevel=.004)
    canopy(p, 2.224 if style['id'] == 10 else 1.926, style)
