"""Occupied upper floors with a weather-tight shell and full-depth window liners."""
from craft import *
from thresholds import style, FASCIA, ROOF, LIME
from openings import window
from rainworks import downspout, trough, gable_trim
from roofs import attic, seam_field, hip, flat


def shutter(p,w,h,c,inside=False):
    # Hinged plantation shutters. Each pitch has a curved fall, a rolled edge
    # and two end bearings tucked into the inner stiles.
    dark = tone(c,.717)
    p.rim(0,0,0,w,h,.046,.071,c,'wood',.005)
    p.rim(0,0,.033,w-.086,h-.086,.009,.011,tone(c,1.389),'wood',.002)
    p.box(0,0,-.034,w-.088,h-.091,.012,tone(c,.51),'wood')
    n = round((h-.115)/.078)
    for j in range(n):
        y = ((j+.5)/n-.5)*(h-.123)
        p.section(0,y,.022,w-.08,[(-.044,.041),(-.034,.042),
                                  (.013,.011),(.042,-.029),(.034,-.031),(-.017,.006)],
                  tone(c,.964+.058*sin(j*3.6)),'enamel')
    for s in (-1,1):
        x = (.5 if inside else -.5)*(w-.037)
        p.box(x,s*(h/2-.18),.044,.067,.039,.021,dark,bevel=.004)
        disk(p,x,s*(h/2-.18),.059,.008,.011,BRASS,'satin',8)
        column(p,x+(1 if inside else -1)*.028,s*(h/2-.18)-.047,.044,.013,.094,c,'metal',10)


def upper_bays(f,front,rear):
    if front:
        x = (1.292,2.48,2.1875,2.4375)[f.index]
        y = (4.24,4.117,4.21,4.253)[f.index]
        w = (1.766,2.811,2.181,1.922)[f.index]
        h = (1.573,1.743,1.817,1.383)[f.index]
        return [(s*x,y,w,h) for s in (-1,1)]
    if rear:
        x = f.width*.238
        return [(-x,4.138,1.366 if not f.index else 1.896,1.383),
                (x,4.251,1.442 if not f.index else 1.727,1.137)]
    w = (1.303,1.842,2.034,1.862)[f.index]
    return [(s*f.depth*.217,4.187+s*.038,w,1.311) for s in (-1,1)]


def elevation(q,f,side):
    """Fill around openings only. Each returns to a lit 831 mm parallax box."""
    front = side==0
    rear = side==2
    cuts = upper_bays(f,front,rear)
    span = f.width if not side%2 else f.depth-1.77
    assert cuts[0][0]-cuts[0][2]/2> -span/2
    assert cuts[-1][0]+cuts[-1][2]/2< span/2
    i = f.index
    st = style(f)
    trim = (0x634738,0x70462E,0xEFDFCE,0xEFDEC0)[i]
    st.update(frame=(0x75523C,0x73482F,0xAF8376,0x80644D)[i],trim=trim,
              glass=(0x99B1B5,0xADC0BE,0xB1BDC7,0x97AFB1)[i],
              cloth=(f.linen,IVORY,tone(f.paint,1.33)),blades=(0xB79F7E,0xC7A981,f.oak))
    color = (0xECE2D1,0xE7D5AD,0xEAC8C2,0xCECFB8)[i]

    def field(a,b,lo,hi):
        if b-a<.002:
            return
        x,y = (a+b)/2,(lo+hi)/2
        q.box(x,y,-.4425,b-a,hi-lo,.885,color,'wall')
        if i==3 and b-a>.065:
            # Lapped painted boards, trim cut around each real return.
            for k in range(23):
                bottom = max(lo,3.002+.111*k)
                top = min(hi,3.111+.111*k)
                if top-bottom<.009:
                    continue
                q.tilt((x,(top+bottom)/2,.008),-.087).box(0,0,0,b-a,top-bottom,.023,
                          tone(color,.923+.099*sin(k*3.16+2.4)),'wood',bevel=.002)
    left = -span/2
    for j,(x,y,w,h) in enumerate(cuts):
        a,b = x-w/2,x+w/2
        field(left,a,2.986,5.592)
        field(a,b,2.986,y-h/2)
        field(a,b,y+h/2,5.592)
        left = b
        m = q.local((x,y,.019 if i==3 else 0))
        pull = (.281,.077,.472,.34,.41,.24,.098,.415)[(3*i+side*2+j)%8]
        lit = (side,j) in (((0,1),(2,0)) if i!=3 else ((0,0),(3,1)))
        cover = 0 if front else (.321,.513,0,.31,.296,.456,.16,.31)[(i+side*2+j)%8]
        # Use ceramic and book sets upstairs. The planting is already represented
        # by the real window boxes and garden, so avoid double-sided card leaves.
        seed = 11*i+side*2+j
        if seed%3==0 or seed in (5,7):
            seed += 13 if seed!=5 else 14
        if seed%3==0:
            seed += 1
        room_style = dict(st,id=5,frame=st['frame']) if lit and i==1 and not front else st
        window(m,w,h,room_style,seed,cover,outside=bool(cover and not rear),
               pull=pull,light=lit,paper=i==1 and front and j==1,
               transom=True,mullions=front and i>=2)
        if front and i==3:
            for s in (-1,1):
                shutter(m.local((s*(w/2+.253),0,.113)),.328,h+.052,0x364E51,s==1)
            m.box(0,-.804,.245,2.376,.109,.511,FASCIA[i],bevel=.007)
            m.box(0,-.843,.488,2.399,.054,.052,tone(FASCIA[i],1.4),bevel=.007)
            m.box(0,-.777,.235,2.354,.065,.472,0x5E7877,bevel=.006)
            for s in (-1,1):
                u = s*.882
                m.box(u,-.89,.129,.094,.243,.173,FASCIA[i],'wood',bevel=.005)
                m.pipe((u,-.974,.146),(u,-.856,.379),.029,FASCIA[i],'wood',n=8)
        if front and i==1:
            for k in (-1,0,1):
                u = x+k*.971
                span_h = (.439 if x<0 else .763)+.179*cos(k*2.169+(-1 if x<0 else 1))
                sudare(q.local((u,5.083,.29)),span_h,f)
    field(left,span/2,2.986,5.592)
    if i==1:
        for x in (-span/2+.054,0,span/2-.054):
            q.box(x,4.215,.043,.106,2.506,.115,f.walnut,'wood',bevel=.005)
        q.box(0,5.296,.044,span,.081,.116,f.walnut,'wood',bevel=.004)


def sudare(p,h,f):
    p.box(0,0,-.082,.938,.052,.186,f.walnut,'wood',bevel=.005)
    n = round(h/.026)
    for j in range(n):
        y = -(j+.5)*h/n
        c = tone(f.oak,.889+.121*cos(j*2.16))
        p.pipe((-.46,y,0),(.46,y,0),.012,c,'reed',n=5)
    p.pipe((-.473,-h,0),(.473,-h,0),.043,f.oak,'reed',n=12)
    for u in (-.364,-.116,.116,.364):
        p.box(u,-h/2,.015,.009,h,.011,f.walnut,'fabric')
        p.pipe((u-.011,-h,0),(u+.011,-h,0),.046,0x856044,'reed',n=9)


def clerestory(q):
    """Shiori's cross gable with one recessed attic light."""
    c = FASCIA[3]
    cap = ROOF[3]
    ivory = 0xE2D4B5
    # Gable boards follow the actual roof pitch.
    for j in range(17):
        x = (j-8)*.18
        h = .793-.437*abs(x)
        q.box(x,h/2,.241,.179,h,.075,tone(ivory,.84+.069*cos(3.3*j)),'wood')
    q.box(0,.368,.296,1.169,.44,.095,0x374744,'wood')
    q.rim(0,.368,.36,1.134,.437,.051,.084,c,'wood',.004)
    q.plane(0,.368,.358,1.068,.357,0x86A1AA,'glass')
    for j in range(4):
        q.box((j-1.5)*.212,.368,.388,.023,.354,.031,ivory,'wood',bevel=.003)
    q.box(0,.138,.377,1.231,.043,.183,c,bevel=.005)
    for s in (-1,1):
        v = q.roll((0,.861,0),-s*.418)
        v.box(s*.906,-.079,-.863,1.825,.148,3.158,cap,bevel=.006)
        v.box(s*.91,-.123,.677,1.857,.205,.142,c,'wood',bevel=.005)
        v.box(s*.914,-.117,.752,1.841,.039,.023,ivory,'wood',bevel=.003)
        for j in range(4):
            v.box(s*(.199+.399*j),.006,-.861,.027,.043,3.151,tone(cap,1.31),bevel=.003)
    q.box(0,.877,-.845,.132,.056,3.209,cap,bevel=.01)


def apartment_roof(p,st):
    """Short gable. End purlins and their pads are spaced off the actual run."""
    w,d,h = st['width'],st['depth'],st['height']
    c,trim,wood,roof = st['frame'],st['trim'],st['wood'],st['roof']
    pitch = .366
    run = (w/2+.441)/cos(pitch)
    rise = run*sin(pitch)
    length = d+1.024
    for s in (-1,1):
        r = p.roll((0,h+rise,-d/2),-s*pitch)
        r.box(s*run/2,-.078,0,run,.153,length-.031,tone(wood,.8),'wood')
        r.box(s*(run-.044),-.107,0,.113,.194,length+.012,c,'wood',bevel=.008)
        r.box(s*(run-.022),-.057,0,.078,.074,length+.053,trim)
        for j in range(3):
            r.box(s*(run-.156-.137*j),-.17,0,.132,.032,length-.076,
                  tone(wood,.92+.076*j),'wood',grain='z')
        for j in range(17):
            z = (j/16-.5)*(length-.291)
            r.box(s*(run-.384),-.198,z,.582,.097,.098,wood,'wood',bevel=.006)
            r.box(s*(run-.091),-.199,z,.029,.105,.118,tone(c,1.28),'wood')
        seam_field(r,s,run,length,roof)
        trough(p.yaw((s*(w/2+.409),h-.022,-d/2),s*pi/2),length+.029,st)
        u = p.yaw((0,h,0 if s>0 else -d),0 if s>0 else pi)
        top = rise-w/2*sin(pitch)/cos(pitch)
        u.face([(-w/2,-.077,0),(w/2,-.077,0),(w/2,top,0),(0,rise,0),(-w/2,top,0)],
               st['upper'],'wall',shade=[.74,.74,.61,.48,.61])
        u.box(0,-.043,.081,w+.191,.127,.162,c,'wood',bevel=.005)
        gable_trim(u,pitch,run,rise,st)
        for a in (-1,1):
            v = u.roll((0,rise,0),-a*pitch)
            v.box(a*(run/2-.005),-.089,.487,run+.069,.212,.107,c,'wood',bevel=.01)
            v.box(a*run/2,.024,.512,run+.137,.053,.154,roof,bevel=.007)
            v.box(a*run/2,-.049,.54,run+.066,.069,.046,tone(wood,1.16),'wood')
            for j in range(5):
                x = a*(j+.5)*run/5
                assert abs(x)+.048 < run
                v.box(x,-.172,.189,.093,.09,.466,tone(wood,.84),'wood')
            height = rise-1.356*sin(pitch)/cos(pitch)-.116
            u.box(a*1.356,height/2,.039,.098,height+.012,.106,wood,'wood',bevel=.006)
        u.box(0,rise*.304,.029,.138,rise*.64,.069,wood,'wood')
        attic(u.local((0,rise*.446,.059)),st)
        u.box(0,rise-.06,.267,.154,.311,.576,c,'wood',bevel=.007)
    p.box(0,h+rise+.055,-d/2,.284,.129,length+.216,roof,bevel=.013)
    p.box(0,h+rise+.111,-d/2,.316,.043,length+.232,tone(roof,1.14),bevel=.009)


def attics(f):
    p = f.facade
    w,d = f.width,f.depth
    st = style(f)
    i = f.index
    for side,(x,z) in enumerate(((0,0),(w/2,-d/2),(0,-d),(-w/2,-d/2))):
        elevation(p.yaw((x,0,z),side*pi/2),f,side)
    (apartment_roof,hip,flat,hip)[i](p,st)
    for s in (-1,1):
        if i==0:
            # Return the gable fascia to the finished upper cladding.
            p.box(s*(w/2-.041),4.287,.038,.115,2.597,.077,f.walnut,'wood',bevel=.004)
        v = p.yaw((s*w/2,0,-d*.5),s*pi/2)
        for t in (-1,1):
            m = v.local((t*(d*.5-.289),0,0))
            downspout(m,st,(.498,.509,.176,.509)[i])
        for z in (-.085,-d+.085):
            x = s*(w/2-.014)
            p.box(x,2.719,z,.157,5.447,.131,
                  (f.walnut,f.walnut,0xF8EDDC,0xEFDEC0)[i],'wood' if i!=2 else 'wall',
                  bevel=.008)
        for y,h in ((.348,.051),(2.957,.151),(5.402,.142)):
            v.box(0,y,.021,d-.092,h,.113,FASCIA[i] if i!=2 else 0xF3E8D9,
                  'wood' if i!=2 else 'wall',bevel=.005)
        if i==3:
            for j in range(19):
                v.box(0,.777+j*.111,.013,d-.303,.107,.051,tone(0x465958,.903+.07*sin(j*3.41)),
                      'wood',bevel=.004)
    if i==3:
        clerestory(p.local((-1.976,5.513,0)))
