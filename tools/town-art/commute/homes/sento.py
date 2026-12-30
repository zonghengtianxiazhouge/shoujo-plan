"""A single closed-front Sakurayu, authored over its registered plan footprint."""
from math import pi, sin, cos

from district_roof import yosemune
from envelope import boards
from fittings import condenser, heater
from model import Frame, tone
from openings import reveal
from rainworks import downspout
from sento_portico import hood, gate
from sento_street import forecourt
from sento_signs import OAK, WALNUT, BRASS, PATINA, CHIMNEY, highlights

W,D,H = 10.672,7.837,5.77
ST = dict(width=W,depth=D,height=H,id=5,lime=0xEAD9B3,upper=0xF3E6C5,
          trim=0x435055,frame=WALNUT,wood=OAK,roof=0x465563,crest=0x658275,base=0xB6AC9C)


def brick_stack(p):
    """Tapered coal chimney in staggered courses at the original crest height."""
    cx,cz=CHIMNEY
    q=p.local((cx,0,cz))

    def ring(y,end,r,top,col,mat='metal',count=48):
        for i in range(count):
            a,b=i*2*pi/count,(i+1)*2*pi/count
            q.face([(sin(t)*v,u,cos(t)*v) for t,u,v in ((a,y,r),(b,y,r),(b,end,top),(a,end,top))],
                   col,mat,shade=(.889,.938,1.01,.974))

    def cap(y,r,small,c):
        for j in range(48):
            a,b=j*pi/24,(j+1)*pi/24
            q.face([(sin(t)*v,y,cos(t)*v) for t,v in ((a,r),(b,r),(b,small),(a,small))],c,'clay')

    def rad(y):
        return 1.074-.0251*(y-2.663)

    ring(5.711,14.953,rad(5.711)-.012,rad(14.953)-.012,0x8B7365,'stone')
    for j in range(41):
        lo=6.042+j*.216
        hi=lo+.202
        radius=rad(lo)
        n=23
        for k in range(n):
            a=(k+.5*(j%2))*2*pi/n
            b=a+2*pi/n-.013
            c=tone(0xB57455,.857+.147*sin(k*5.132+j*3.1)+.085*sin(j*.354))
            for start,stop in ((a,(a+b)/2),((a+b)/2,b)):
                q.face([(sin(t)*v,y,cos(t)*v) for t,y,v in
                        ((start,lo,radius),(stop,lo,radius),(stop,hi,rad(hi)),(start,hi,rad(hi)))],
                       c,'clay',shade=(.87,.903,1,.964))
                q.face([(sin(t)*v,hi,cos(t)*v) for t,v in
                        ((start,rad(hi)),(stop,rad(hi)),(stop,rad(hi)-.023),(start,rad(hi)-.023))],
                       tone(c,.867),'clay')
        if j%10==6:
            q.pipe((0,lo,0),(0,lo+.081,0),radius+.024,0x554940,n=48)
            for k in range(8):
                m=q.yaw((0,lo+.041,0),k*pi/4)
                m.box(0,0,radius+.024,.091,.087,.043,0x53483C,bevel=.005)
                m.pipe((0,0,radius+.039),(0,0,radius+.052),.015,BRASS,'satin',n=7)
    # Cylindrical plaster panel behind the untouched wrapped lettering.
    q.pipe((0,14.879,0),(0,15.021,0),.826,PATINA,'enamel',n=48)
    ring(15.006,17.405,.807,.807,0xEFDFC6,'wall',count=80)
    q.pipe((0,17.384,0),(0,17.477,0),.816,0x755A4D,'enamel',n=48)
    ring(17.47,17.809,.792,.782,0xAF6B4D,'clay')
    ring(17.792,17.942,.851,.828,0x744C38,'clay')
    ring(17.941,18.024,.829,.797,0x926853,'clay')
    cap(18.024,.797,.616,0x957865)
    ring(18.024,17.351,.616,.609,0x3E3635,'stone')
    # Ladder follows the taper, with a standoff at each binding.
    for s in (-1,1):
        q.pipe((s*.245,5.981,-1.124),(s*.245,17.688,-.856),.024,0x655447,n=8)
        for y in (6.927,9.067,11.236,13.391,15.529,17.341):
            z=-1.124+.02289*(y-5.981)
            q.pipe((s*.245,y,z),(s*.245,y,z+.224),.019,0x53463E,n=8)
    for j in range(37):
        y=6.331+.311*j
        z=-1.124+.02289*(y-5.981)
        q.pipe((-.272,y,z),(.272,y,z),.018,0x564942,n=8)


def casing(q,w,h,deep=False):
    """Frosted glass, narrow wood counterframe and cedar weather grating."""
    z=-.154 if deep else -.107
    q.plane(0,0,z-.036,w,h,0x889E9E,'enamel',shade=(.526,.567,.849,.865))
    q.plane(0,0,z,w-.092,h-.092,0x8EA9AB,'glass',shade=(.718,.751,1,.989))
    q.rim(0,0,-.057,w,h,.063,.112,WALNUT,'wood',.004)
    q.rim(0,0,.014,w+.108,h+.108,.067,.083,OAK,'wood',.006)
    q.box(0,0,-.016,.033,h-.109,.076,WALNUT,'wood',bevel=.004)
    for s in (-1,1):
        q.box(0,s*h*.267,.058,w+.074,.043,.059,tone(OAK,.902),'wood',bevel=.004)
    n=round(w/(.128 if deep else .118))
    for j in range(n):
        x=(j-(n-1)/2)*w/n
        q.box(x,0,.079,.032,h-.036,.061,tone(WALNUT,1.096+.113*sin(j*2.138)),
              'wood',bevel=.004)
    q.box(0,-h/2-.068,.064,w+.233,.074,.247,WALNUT,'wood',bevel=.006)
    q.box(0,-h/2-.031,.092,w+.251,.019,.228,PATINA,bevel=.004)
    top=q.tilt((0,h/2+.135,.019),.137)
    top.box(0,0,.19,w+.289,.062,.434,WALNUT,'wood',bevel=.007)
    top.box(0,.039,.196,w+.347,.023,.456,0x596567,'enamel',bevel=.004)
    top.box(0,.01,.411,w+.371,.059,.033,PATINA,bevel=.005)
    for s in (-1,1):
        x=s*(w/2-.112)
        q.box(x,h/2+.009,.131,.056,.113,.267,OAK,'wood',bevel=.007)


def service(q,w,h):
    q.plane(0,0,-.187,w,h,0x493934,'wood')
    q.rim(0,0,.007,w+.125,h+.105,.078,.156,WALNUT,'wood',.007)
    q.rim(0,0,-.045,w,h,.067,.062,0x876042,'wood',.005)
    q.box(0,-.648,-.073,w-.103,.905,.078,OAK,'wood',bevel=.007)
    q.box(0,.362,-.086,w-.107,1.103,.027,0x839799,'enamel',bevel=.004)
    q.plane(0,.361,-.067,w-.137,1.076,0x829DA1,'glass')
    for j in range(7):
        q.box((j-3)*.141,.363,-.02,.029,1.087,.067,WALNUT,'wood',bevel=.004)
    for y in (-.194,.933):
        q.box(0,y,-.015,w-.116,.062,.081,WALNUT,'wood',bevel=.004)
    q.box(0,.992,-.068,w-.115,.092,.059,OAK,'wood')
    for y in (-.287,-.095):
        q.pipe((.389,y,-.041),(.389,y,.098),.013,BRASS,'satin',n=10)
    q.pipe((.389,-.307,.098),(.389,-.077,.098),.018,BRASS,'satin',n=10)
    q.tilt((0,h/2+.159,.02),.142).box(0,0,.337,w+.421,.097,.763,PATINA,bevel=.009)


def sliders(q,w,h):
    """Closed wooden panels in the original two tracks. The location has no live door."""
    q.plane(0,0,-.189,w,h,0x634D37,'wood')
    q.rim(0,0,.034,w+.151,h+.118,.079,.216,WALNUT,'wood',.009)
    for s in (-1,1):
        m=q.local((s*.896,0,.094+s*.019))
        m.plane(0,0,-.089,1.75,h-.087,0xABE1DA,'enamel',shade=(.416,.478,.764,.716))
        m.plane(0,0,-.039,1.648,h-.139,0x8BB2B3,'glass')
        m.rim(0,0,0,1.774,h-.044,.083,.093,OAK,'wood',.006)
        for j in range(15):
            x=(j-7)*.108
            m.box(x,.254,.087,.029,h-.711,.059,
                  tone(OAK,.981+.082*cos(3.881*j)),'wood',bevel=.003)
        boards(m,-.816,.816,-1.076,-.628,.004,.063,.123,WALNUT,s)
        for v in (-1.019,-.595,.389,1.078):
            m.box(0,v,.079,1.743,.068,.071,WALNUT,'wood',bevel=.007)
        x=-s*.838
        m.box(x,-.312,.069,.058,.296,.036,PATINA,bevel=.007)
        for y in (-.413,-.21):
            m.pipe((x,y,.066),(x,y,.133),.012,BRASS,'satin',n=9)
        m.pipe((x,-.436,.131),(x,-.184,.131),.016,BRASS,'satin',n=10)
    for z in (.073,.123):
        q.box(0,-h/2+.003,z,w-.018,.028,.027,BRASS,'satin',bevel=.004)


def tiles(p):
    """Sea-green glazed mosaic and inset pressed-glass privacy blocks."""
    colors=(0x528883,0x61918B,0x709895,0x6C9186,0x567675)
    glass=(0xA3C4C2,0xB1CDC7,0x99BABA,0x82A6A9,0x9DBAB7)
    for s in (-1,1):
        q=p.local((s*3.635,0,0))
        q.box(0,.546,.061,3.245,1.139,.103,0xCFC9B0,'stone',back=False)
        q.plane(0,1.74,-.147,3.204,1.184,0x526F70,'wall')
        for i in range(13):
            x=(i-6)*.246
            for j in range(5):
                a=(i*17+j*23+s*i*j)%5
                q.box(x,.114+.219*j,.103,.239,.213,.077,colors[a],
                      'clay',back=False,bevel=.006)
                m=q.local((x,1.278+.231*j,.079))
                m.box(0,0,-.069,.245,.23,.115,glass[a],
                      'enamel',bevel=.021,shade=(.52,.716,1.201,.785))
                m.rim(0,0,.023,.246,.231,.012,.062,0xB1C5B6,'clay',.004)
                m.plane(0,0,.016,.209,.199,0x9BC2C1,'glass',shade=(.72,.843,.982,.953))
        for y in (1.112,2.352):
            q.box(0,y,.148,3.286,.087,.219,WALNUT,'wood',bevel=.007)
            q.box(0,y+.042,.177,3.3,.021,.192,BRASS,'satin',bevel=.004)
        for x in (2.026,5.192):
            p.box(s*x,2.789,.105,.158,5.567,.223,WALNUT,'wood',bevel=.011)
            p.box(s*x,.211,.127,.186,.427,.249,PATINA,'slate',bevel=.007)
        p.box(s*3.635,3.567,.087,.112,2.372,.163,OAK,'wood',bevel=.007)
        p.box(s*3.635,5.455,.082,3.136,.118,.189,WALNUT,'wood',bevel=.009)


def wall(p,face):
    w=W if face in (0,2) else D
    holes=[]
    if face==0:
        holes.append((0,1.377,3.568,2.366,sliders))
        for s in (-1,1):
            holes.append((s*3.635,1.74,3.202,1.17,None))
            holes.append((s*3.604,4.612,2.675,1.191,casing))
    elif face==2:
        holes.append((0,1.194,1.182,2.238,service))
        for s in (-1,1):
            for y in (1.807,4.671):
                holes.append((s*W*.236,y,2.656,1.131,casing))
    else:
        s=1 if face==1 else -1
        for u in (.34,.768):
            for y in (1.804,4.683):
                x=(u-.5)*s*D
                if face==3 and u==.34 and y<2:
                    x=.385  # Shift the jamb away from the retained boiler axis.
                holes.append((x,y,1.331,1.081,casing))
    xs,ys={-w/2,w/2},{0,H,.226,.374,2.738,3.14,H-.377}
    for x,y,a,b,_ in holes:
        xs.update((x-a/2,x+a/2));ys.update((y-b/2,y+b/2))
    xs,ys=sorted(xs),sorted(ys)
    for l,r in zip(xs,xs[1:]):
        for b,t in zip(ys,ys[1:]):
            if any(abs((l+r)/2-x)<a/2 and abs((b+t)/2-y)<v/2 for x,y,a,v,_ in holes):
                continue
            def tint(u,v):
                return max(.21,min(1,.464+v*.896,.397+(H-v)*1.113,
                                 .646+1.256*(w/2-abs(u))))
            quad=[(l,b,0),(r,b,0),(r,t,0),(l,t,0)]
            p.face(quad,ST['lime'],'wall',shade=[tint(x,y) for x,y,_ in quad])
    for x,y,a,b,fn in holes:
        m=p.local((x,y,0))
        reveal(m,a,b,.211,tone(ST['lime'],.728),'wall')
        if fn==casing:
            casing(m,a,b,face==0)
        elif fn:
            fn(m,a,b)
    p.box(0,H-.153,.044,w+.069,.191,.162,WALNUT,'wood',bevel=.007)
    if face==0:
        tiles(p)
        for s in (-1,1):
            p.box(s*.969,4.759,.081,.161,1.612,.179,OAK,'wood',bevel=.009)
        p.box(0,5.461,.107,4.824,.126,.215,WALNUT,'wood',bevel=.008)
        p.box(0,4.983,.064,1.629,.686,.107,0x463932,'wood')
        for i in range(15):
            p.box((i-7)*.106,4.982,.155,.042,.701,.096,tone(OAK,.963+.083*sin(i)),'wood',bevel=.005)
        return
    spans=[(-w/2,-.662),(.662,w/2)] if face==2 else [(-w/2,w/2)]
    for l,r in spans:
        width=r-l
        x=(r+l)/2
        p.box(x,.161,.02,width,.394,.069,0x9E9884,'stone',bevel=.008)
        boards(p,l,r,.374,1.031,.004,.051,.15,OAK,face)
        p.box(x,.37,.037,width,.073,.08,PATINA,bevel=.005)
        p.box(x,1.076,.059,width,.093,.131,WALNUT,'wood',bevel=.006)
    p.box(0,2.993,.054,w+.067,.108,.139,WALNUT,'wood',bevel=.007)
    p.box(0,3.056,.057,w+.12,.028,.154,PATINA,bevel=.005)
    for s in (-1,1):
        x=s*(w/2-.045)
        p.box(x,2.919,.036,.11,5.484,.132,WALNUT,'wood',bevel=.008)
        if face in (1,3):
            downspout(p.local((s*(w/2-.289),0,0)),dict(ST,id=3),.501)
    if face==2:
        p.box(0,.028,.103,1.372,.116,.349,ST['base'],'slate',bevel=.008)
    else:
        p.box(-.374 if face==3 else .154,4.239,.033,.106,2.364,.097,OAK,'wood',bevel=.008)


def bathhouse():
    p=Frame()
    for i,(x,z) in enumerate(((0,0),(W/2,-D/2),(0,-D),(-W/2,-D/2))):
        wall(p.yaw((x,0,z),pi*i/2),i)
    # These pivots are the two original attached service entries. No street
    # point lights, plant pots or interaction volumes are relocated.
    condenser(p.yaw((W/2+.22-.377,.016,-D*.746),pi/2),dict(ST,width=0))
    heater(p.yaw((-W/2-.145+.201,-.034,-D*.313),-pi/2),dict(ST,width=0))
    gate(p)
    hood(p)
    highlights(p)
    yosemune(p,ST,'Sento')
    brick_stack(p)
    forecourt(p)
    return p
