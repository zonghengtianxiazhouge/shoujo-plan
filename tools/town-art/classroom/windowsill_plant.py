"""Hydrangeas and blue-pot greens, drawn at their size in the school plan."""
from math import cos, sin, pi, tau, sqrt
from random import Random
from workshop import add, mul, sub, unit, tone, tube


GREENS=(0x45714c,0x497747,0x508148,0x5b824e,0x739550,0x558855)
BLOSSOM=(
    (0xffb67b,0xf6b379,0xf4a467,0xffce85,0xf5a566),  # art room
    (0x9eaff1,0xa9a8e6,0x8d99dc,0xb0b0ef,0x9a99d8),  # homeroom
    (0xf0a0b7,0xea9aa5,0xf8afbc,0xd886a0,0xee9daa),  # library
)
GREENBUD=0x9fb864
STEM=0x648245
YOUNG=0x90ac57


def surface(p,rows,c,key):
    st=iter([uv for row in rows for _,_,uv in row])
    p.patch([[(pt,tone) for pt,tone,_ in row] for row in rows],
            c,key,uv=lambda _:next(st))


def lamina(p,base,azimuth,length,incline,c,rng,juvenile=False):
    """Leaf with paired lateral veins, twisting shoulders and a nodding apex."""
    q=p.yaw(base,azimuth)
    width=rng.uniform(.256,.37) if not juvenile else rng.uniform(.21,.293)
    bend=rng.uniform(-.127,.122)
    curl=rng.uniform(.148,.381)
    twist=rng.uniform(-.14,.168)
    rows=[]
    cuts=10 if not juvenile else 7
    for j in range(cuts,-1,-1):
        t=j/cuts
        edge=sin(pi*t**.923)
        w=width*(.016+edge**.712)*(1.094-.161*t)
        wave=t*(1-t)
        row=[]
        for k in (-1.,-.421,0.,.421,1.):
            serrate=.034*sin(9*pi*t+1.162*k) if abs(k)==1. else 0.
            x=bend*t*t+w*k*(1+serrate)
            y=t*incline+wave*(curl*2.2)-.162*t**4
            y+=w*(.231*abs(k)-.166*abs(k)**3+twist*k*t)+.051*serrate*edge
            z=t+.041*abs(k)*edge+.016*k*t*edge
            pt=mul((x,y,z),length)
            shade=.811+.249*t+.094*(1.-abs(k))+.068*k
            row.append((pt,shade,(.5+.483*k,.027+.944*t)))
        rows.append(row)
    surface(q,rows,c,'leaf')


def cluster(p,base,angle,radius,kind,rng):
    """Corymb with radial pedicels. Each sepal has a shallow coloured cup."""
    q=p.yaw(base,angle).tilt((0,0,0),rng.uniform(.15,.54))
    tint=BLOSSOM[kind]
    n=round(16+radius*68)
    # A slightly asymmetric dome helps retain the individual flowers' profiles.
    for j in range(n):
        a=2.3999632*j+rng.uniform(-.053,.053)
        t=(j+rng.uniform(.187,.667))/n
        r=radius*sqrt(t)
        h=radius*(.751-.61*t-.317*t*t+rng.uniform(-.047,.041))
        x,z=r*sin(a),r*cos(a)
        tip=(x,h,z)
        tube(q,[(0,0,0),(x*.493,h*.397,z*.493),tip],.00134,STEM,'stalk',4,False)
        floret=q.yaw(tip,a).tilt((0,0,0),sqrt(t)*1.387)
        size=radius*rng.uniform(.222,.287)
        warm=kind==0
        c=tone(rng.choice(tint),1.119-t*.234)
        if j%13==7:
            # A smaller, still partly furled flower amongst the open sepals.
            k=.57
            angle0=.824
            c=tone(c,.943)
        else:
            k=1.
            angle0=rng.uniform(.012,.161)
        for i in range(4):
            f=floret.yaw((0,0,0),i*pi*.5+.178*j+rng.uniform(-.089,.089))
            L=size*rng.uniform(.868,1.152)*k
            w=rng.uniform(.535,.688)
            rows=[]
            for v,width,shade in ((1.,.456,1.076),(.711,1.,1.108),
                                  (.365,.684,.937),(.019,.088,.675)):
                row=[]
                for u in (-1,0,1):
                    y=angle0*v+.139*v*v+.109*abs(u)*width+.062*v*u*(1 if i%2 else -1)
                    z=v*(1-.074*abs(u)**3)
                    row.append((mul((w*width*u,y,z),L),shade,(.5+.46*u,.04+.92*v)))
                rows.append(row)
            surface(f,rows,tone(c,1.-.052*(i%2)),'petal')
        # A raised seed eye catches a warm, directional sun fleck.
        stem_colour=0xf5d48c if warm or j%3 else 0xe9eecc
        b=size*.143
        tube(floret,[(0,-b*.42,0),(0,b*1.29,0)],b,stem_colour,'stalk',6)
    # A few barely open lateral buds break the perimeter's even rhythm.
    for i in range(4):
        a=i*2.431+.708
        t=(radius*.914*sin(a),radius*.131,radius*.911*cos(a))
        tube(q,[(0,0,0),t],.0017,STEM,'stalk',4,False)
        f=q.yaw(t,a).tilt((0,0,0),1.233)
        tube(f,[(0,0,0),(0,.006,0)],.0041,GREENBUD,'stalk',5)
        tube(f,[(0,.004,0),(0,.01,0)],.0037,rng.choice(tint),'stalk',6)


def hydrangea(p,variant,kind,soil,compact=False):
    rng=Random(7581+variant*503+kind*137)
    count=4 if compact else (6 if variant%3 else 5)
    skew=rng.uniform(.004,.39)
    for j in range(count):
        # Shield the umbrella rack on local -X. The narrow head of each
        # ceramic vase fans along its long axis, inside the old pot's canopy.
        if compact:
            pos=((.032,.291,-.119),(.041,.214,.124),(.017,.327,.019),
                 (.057,.189,-.024))[j]
            a=j*pi*.5+.39
            R=(.068,.066,.081,.063)[j]
        else:
            a=j*2.39996+skew
            r=.038 if j==0 else rng.uniform(.129,.16)
            pos=(r*sin(a),.317 if j==0 else rng.uniform(.19,.284),r*cos(a))
            R=rng.uniform(.089,.105) if j else .11
        x,dy,z=pos
        tip=(x,soil+dy,z)
        root=(x*.187,soil-.012,z*.187)
        axis=[root,(x*.51,soil+.049,z*.534),(x*.87,soil+dy*.559,z*.778),
              (x*.984,soil+dy*.786,z*.88),tip]
        tube(p,axis,.0042,STEM,'stalk',7,False)
        cluster(p,tip,a if not compact else pi/2,R,kind,rng)
        for i in range(6):
            height=i//2
            origin=axis[1+height]
            angle=a+(1 if i%2 else -1)*(1.17+height*.72)
            if compact:
                angle=pi/2+(1 if i%2 else -1)*rng.uniform(.639,1.589)
            advance=.017
            base=add(origin,(sin(angle)*advance,.011,cos(angle)*advance))
            tube(p,[origin,base],.00257,STEM,'stalk',5,False)
            L=rng.uniform(.071,.118) if compact else rng.uniform(.102,.16)
            lamina(p,base,angle,L,rng.uniform(-.16,.29)+height*.126,
                   tone(rng.choice(GREENS),.761+.12*height),rng)
    # Lower, opposed green sprays arch over the lip instead of a flat skirt.
    n=6 if compact else 10
    for j in range(n):
        a=j*tau/n+skew
        s=(.032 if compact else .132)*sin(a)
        z=(.111 if compact else .127)*cos(a)
        origin=(s,soil+rng.uniform(.058,.109),z)
        tube(p,[(s*.42,soil-.007,z*.41),(s*.81,soil+.032,z*.719),origin],
             .0032,STEM,'stalk',6,False)
        for k in (-1,1):
            angle=a+k*rng.uniform(.269,.808)
            if compact:
                angle=pi/2+(k*1.53 if s<0 else k*.97)
            L=rng.uniform(.075,.104) if compact else rng.uniform(.106,.159)
            lamina(p,origin,angle,L,rng.uniform(-.18,.18),rng.choice(GREENS),rng)


def houseplant(p,variant,soil):
    # Original Aoniwa small blue pots hold foliage without flowers.
    rng=Random(635+variant*109)
    for j in range(13):
        a=2.39996*j+.628*variant
        t=j/13
        L=.119-.041*t
        s=.061*(1.-.587*t)
        root=(.016*sin(a),soil-.004,.016*cos(a))
        middle=(s*.628*sin(a),soil+.036+.066*t,s*.557*cos(a))
        tip=(s*sin(a),soil+.064+.137*t,s*cos(a))
        tube(p,[root,middle,tip],.0023,STEM,'stalk',5,False)
        c=rng.choice(GREENS)
        lamina(p,middle,a-.85,L*.819,.264+.618*t,tone(c,.938),rng,True)
        lamina(p,tip,a+.167,L,.169+.848*t,tone(c,1.06+.11*t),rng,True)
