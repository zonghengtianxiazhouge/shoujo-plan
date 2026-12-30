"""Small parallax rooms for real recessed windows. All objects stay behind the glass."""
from math import sin, cos, pi, exp
from model import tone, add, mul, cross, unit


def curtain(p,w,h,c,seed,pull,lit):
    # The fold meanders with the weave. The gathered edge curves continuously
    # through the tie and opens again at the hem. The two leaves are independent.
    for s in (-1,1):
        gap=max(.0,pull*(1+.34*s*sin(seed*1.21)))
        folds=max(3,round(w*(.48-.35*gap)/.159))
        n=folds*6
        tied=gap>.149 and (s<0 or seed%3!=1)
        tie=.344+.032*sin(seed*1.76+s)
        def position(u,v):
            zeta=exp(-((v-tie)/.254)**2) if tied else 0
            bow=sin(pi*v)
            x=s*w*(.514-u*(.519-gap*(.366+.12*v+.175*zeta)))
            t=2*pi*(u*folds+.084*sin(u*7+seed)+.042*s*v+.16*zeta*(1-u))
            y=h*(v-.5)+.009*cos(t)*(1-v)+.012*bow*sin(u*4.2+s)
            z=-.326+.022*sin(t)+.005*sin(2*t)-.078*zeta*gap-.018*bow*gap
            if s<0:
                z-=.009
            f=(.83+.145*sin(t)+.037*sin(t*2))*(.704+.29*bow)
            # Soft crease in the seam and a little weight at the hem.
            f*=1-.18*exp(-((v-.061)/.025)**2)
            return (x,y,z),f
        steps=(0,.061,.117,.2,.282,.356,.42,.51,.622,.753,.884,1) if tied else (0,.061,.267,.497,.766,1)
        rows=[ [position((i if s<0 else n-i)/n,v) for i in range(n+1)] for v in steps ]
        # Peripheral emission is deliberately weak: a warm spill at night,
        # no flat self-illuminated fabric across the whole opening.
        def spill(a):
            x,y,z=a
            return .5+x/(w*1.33),min(.99,.756+abs(y/h+.129)*.316)
        p.patch(rows,c,'light' if lit else 'fabric',spill if lit else None)
        if tied and gap>.23 and seed%2==0:
            # Narrow woven tie, tucked at the free edge rather than floating.
            def end(i):
                u=(i if s<0 else 16-i)/16
                a,_=position(u,tie)
                bend=-.039*sin(pi*u)
                return (a[0],a[1]+bend,-.292-.024*u)
            band=[[(add(end(i),(0,r,.005*cos(i*.2))),.76+.15*sin(i*.714)) for i in range(17)]
                  for r in (-.021,.021)]
            p.patch(band,tone(c,.66),'fabric')
            a=end(15 if s<0 else 1)
            b=add(a,(.017*s,-.152,.004))
            p.pipe(a,b,.0053,0xB59873,'fabric',n=5)
            p.pipe(b,add(b,(0,-.048,0)),.014,0xC1AC84,'fabric',n=7)


def vessel(p,profile,c,mat='clay',segments=12):
    """Turned lamp bases, shades, earthenware, brass rings."""
    rows=[]
    for y,r in profile:
        rows.append([((r*cos(a),y,-r*sin(a)),1-.086*cos(a*2)) for a in
                     (2*pi*j/segments for j in range(segments+1))])
    if mat=='light':
        share=lambda a:(.5,.562+a[1]*.132)
    else:
        share=lambda a:(a[0]*2,a[1]*2)
    p.patch(rows,c,mat,share)


def lamp(p):
    vessel(p,[(0,.054),(.011,.056),(.018,.037),(.061,.044),(.089,.021),(.101,.019)],
           0x819D97)
    p.pipe((0,.097,0),(0,.272,0),.009,0xBA9865,n=8)
    vessel(p,[(.148,.135),(.155,.137),(.302,.078),(.312,.077)],0xEACB91,'light',20)
    p.pipe((0,.144,0),(0,.153,0),.138,0xA58052,'wood',n=20)
    p.pipe((0,.307,0),(0,.314,0),.079,0xBA915F,'wood',n=20)
    p.pipe((.058,.206,.021),(.058,.118,.021),.0027,0x8D713C,n=5)
    p.pipe((.058,.118,.021),(.058,.105,.021),.006,0xCAAA66,n=6)


def stack(p,seed):
    palette=(0x9E7451,0x627673,0x718297,0xBD946A,0x9E7452,0x986F59)
    for j in range(3):
        a=p.yaw((.014*sin(j+seed),j*.034,.016*cos(j)),sin(seed+j)*.135)
        width=.158+.021*j
        a.box(0,.016,0,width,.028,.115,0xCABE9E,'fabric')
        col=palette[(seed+j)%len(palette)]
        for y in (.002,.032):
            a.box(0,y,0,width+.006,.003,.122,col,'fabric')
        if j==0 or (j+seed)%3==0:
            a.box(0,.016,.06,width,.031,.007,col,'fabric',bevel=.003)
            a.box(-width*.308,.016,.064,.005,.025,.005,0xDFC193)
    for j in range(3):
        a=p.local((.137+j*.035,0,-.006))
        height=.19+.04*sin(j*2+seed)
        a.box(0,height/2,0,.032,height,.126,palette[(seed+j+2)%6],'fabric',bevel=.003)
        a.box(0,height*.708,.063,.02,.047,.003,0xCEC1A3,'fabric')
        a.box(0,height*.127,.063,.028,.007,.003,0xDEBE8A)


def bouquet(p,seed):
    vessel(p,[(0,.053),(.008,.055),(.027,.061),(.058,.078),(.087,.071),(.12,.036),
              (.133,.033),(.145,.038)],0x8DA19B)
    for j in range(7):
        a=j*2.4+seed
        r=.092+.036*cos(j*1.3)
        tip=(r*cos(a),.284+.078*sin(a*.498),r*sin(a))
        p.pipe((.012*cos(a),.128,.012*sin(a)),tip,.0037,0x45593D,'fabric',n=4)
        for s in (-1,1):
            t=a+s*.96
            q=(.056*cos(t),.062,.062*sin(t))
            b=add(tip,(-tip[0]*.27,-.079,-tip[2]*.27))
            e=add(b,q)
            m=add(add(b,mul(q,.56)),(0,.024,0))
            half=mul(unit(cross(q,(0,0,1))),.021)
            for da,db,k in ((b,e,.81),(e,b,1.07)):
                edge=add(m,mul(half,1 if da==b else -1))
                p.face([da,edge,db],tone(0x667C49,k),'fabric')
                p.face([da,db,edge],tone(0x7E9763,k),'fabric')
        if j%3==0:
            for k in range(5):
                q=2*pi*k/5
                a0=add(tip,(.014*cos(q),.013*sin(q),0))
                p.pipe(a0,add(a0,(0,0,.011)),.012,0xEAC7A2,'fabric',n=5)


def room(p,w,h,family,seed,cloth,pull,light,paper, *, style=None):
    d=.831
    # Deep reveal and continuous back wall prevent leaks at grazing incidence.
    mat='light' if light else 'fabric'
    u=.5-.052*sin(seed)
    p.plane(0,0,-d,w,h,0x706659,mat,shade=[.59,.56,.34,.38],
            uv=[(u-.49,.786),(u+.49,.786),(u+.49,.978),(u-.49,.978)])
    for s in (-1,1):
        p.yaw((s*w/2,0,-(d+.083)/2),-s*pi/2).plane(0,0,0,d-.083,h,0x635748,'wood')
        p.tilt((0,s*h/2,-(d+.083)/2),s*pi/2).plane(0,0,0,w,d-.083,0x66584B,'wood')
    if style and (paper or (pull >= .245 and (light or p.at[1] < 2.62))):
        from habitable import interior
        interior(p, w, h, style, seed, cloth, pull, light, paper)
        return
    if paper:
        p.plane(0,0,-.36,w,h,0xDDCBA5,mat,shade=[.53,.49,.39,.41],
                uv=[(.213,.229),(.883,.229),(.883,.821),(.213,.821)])
        for i in range(1,8):
            p.box(w*(i/8-.5),0,-.344,.016,h,.021,0x745443,'wood')
        for i in range(1,6):
            p.box(0,h*(i/6-.5),-.34,w,.017,.026,0x725A47,'wood')
        return
    curtain(p,w,h,cloth,seed,pull,light)
    if pull<.072:
        return
    y=h*(-.263+.026*cos(seed+family))
    p.box(0,y,-.576,w*.83,.041,.347,0x855E42,'wood',bevel=.005)
    p.box(0,y-.207,-.612,w*.794,.397,.217,0x51443D,'wood',bevel=.009)
    # Each opening is a different room. A staggered cabinet and a paper lantern
    # in the older timber house; reading desk or pottery in its neighbours.
    if light and family==7:
        x=-.121*w
        origin=p.local((x,.041,-.607))
        origin.pipe((0,.218,0),(0,h*.49,0),.006,0x544B3F,n=6)
        vessel(origin,[(-.124,.048),(-.104,.091),(-.043,.122),(.01,.128),
                       (.063,.111),(.102,.076),(.119,.042)],0xEBC88C,'light',16)
        for a,r in ((-.128,.052),(.119,.049)):
            origin.pipe((0,a-.009,0),(0,a+.009,0),r,0x826345,'wood',n=10)
        bouquet(p.local((.113,y+.021,-.565)),seed)
        p.box(.097,y-.131,-.487,.57,.061,.038,0x8B684B,'wood',bevel=.005)
    elif light and (family==10 or seed in (5,7)):
        bouquet(p.local((-.187,y+.021,-.557)),seed)
        lamp(p.local((.152*w,y+.021,-.555)))
        p.rim(.056,.121,-.79,.291,.349,.019,.022,0x966D4D,'wood')
        p.plane(.056,.121,-.8,.271,.328,0x9C9A83,'fabric')
    elif light:
        lamp(p.local((-.103*w,y+.021,-.555)))
        stack(p.local((.103*w,y+.021,-.558)),seed)
        p.box(0,y-.145,-.487,w*.671,.194,.038,0x715745,'wood',bevel=.008)
        for a in (-.239,.239):
            p.box(a,y-.129,-.463,.076,.012,.027,0xAD9260,bevel=.004)
    elif seed%3==0:
        bouquet(p.local((.063*w,y+.021,-.55)),seed)
    elif seed%3==2:
        stack(p.local((-.092*w,y+.021,-.585)),seed)
    else:
        a=p.local((-.107*w,y+.021,-.581))
        vessel(a,[(0,.051),(.015,.068),(.101,.091),(.154,.059),(.184,.044),(.198,.049)],0xCCB494)
        b=p.local((-.107*w+.176,y+.021,-.543))
        vessel(b,[(0,.031),(.016,.052),(.071,.044),(.093,.03)],0x799993)
        p.box(.102,.117,-.78,.344,.409,.017,0x927356,'wood')
        p.plane(.102,.117,-.765,.303,.369,0x8A8E79,'fabric',shade=[.38,.46,.37,.31])
