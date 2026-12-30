"""Built-in school storage, library circulation and individual reading lights."""
from math import sin, cos, pi
import random

from workshop import tube, laminate, tone, top, rivet, retain
from wing import parts
from study import parquet, case
from seating import book, SPINES

COLOURS=SPINES+(0xc5ad81,0x7a9793,0xbfb993,0x814245,0xdcd5b4,0x364b5e,
                0x778b77,0x487266,0xc39358,0x6c7181,0xdfccaa,0xabae9b,0xaa6648)


def volumes(p,x,y,z,w,rng,level):
    # Bound groups with matching cloth, edition bands and separate index tabs.
    # Open space between groups gives the sloping last volume room to rest.
    left=x-w*.5+.017
    right=x+w*.5-.03
    n=0
    while right-left>.03:
        c=rng.choice(COLOURS)
        group=rng.choice((1,1,2,3,4))
        thick=rng.uniform(.034,.063)
        height=rng.uniform(.209,.296)
        for j in range(group):
            if left+thick>right:break
            h=height+rng.uniform(-.008,.008)
            depth=rng.uniform(.197,.247)
            xx=left+thick*.5
            f=p.local((xx,y,z+rng.uniform(-.018,.012)))
            ink=tone(c,rng.uniform(.91,1.04))
            f.box(0,h*.5,-depth*.5,thick-.001,h,depth,ink,'fabric',
                  bevel=.0023,shade=[.643,.68,1.012,1])
            top(f,0,h+.0003,-depth*.5,thick-.008,depth-.013,0xe9d9bc,'paper')
            stripe=0xf1e8c8 if level%2 else 0xe9ddb6
            if n%7!=0:
                f.plane(0,.051,.0007,thick-.003,.031,stripe,'paper')
                f.plane(0,.058,.001,thick-.009,.004,SPINES[level%len(SPINES)],'print')
            if (n+level)%3:
                f.plane(0,h-.029,.0007,thick-.003,.006,0xcaa254,'print')
                f.plane(0,h-.077,.0007,thick*.35,.046,0xe3cc94,'print')
            else:
                f.plane(0,h*.627,.0007,thick-.014,.103,0xdccfa9,'paper')
                for k in range(3):
                    f.plane(0,h*.627+.017*k,.001,thick*.2,.008,0x7c664e,'print')
            n+=1
            left+=thick+.001
        if left+thick>right:break
    if right-left>.045:
        f=p.roll((left+.014,y+.004,z),-.093)
        f.box(0,.115,-.11,.027,.23,.22,0x566d76,'fabric',bevel=.002)
    # Enamel L-shaped bookend.
    p.box(right+.009,y+.065,z-.114,.007,.13,.192,0x889894,'enamel',bevel=.002)


def bookcase(p,v,edition):
    rng=random.Random(519+edition*71+v)
    c=(0x8e563d,0x985d41,0x92613f)[edition]
    p.box(0,1.011,-.187,2.389,1.924,.031,0x694832,'trim')
    p.box(0,.049,0,2.393,.098,.373,0x694027,'trim',bevel=.005)
    for j in range(4):
        x=(j-1.5)*.777
        p.box(x,1.018,-.006,.051,1.939,.413,c,'trim',bevel=.005)
        p.box(x,1.018,.203,.059,1.941,.028,tone(c,1.167),'trim',bevel=.004)
        p.box(x,1.018,.222,.026,1.926,.013,tone(c,.86),'trim',bevel=.003)
    for k in range(5):
        y=.101+.378*k
        for j in range(3):
            x=(j-1)*.777
            p.box(x,y,.008,.727,.032,.389,0xae7950,'trim',bevel=.003)
            p.box(x,y,.202,.725,.043,.018,tone(c,1.09),'trim',bevel=.002)
            if j==1 and k in ((v+edition)%4,4):
                for i in range(5):
                    book(p,x-.172,y+.017+i*.045,.022,.271,.043,.292,
                         COLOURS[(i*3+v+edition+k)%len(COLOURS)])
                volumes(p,x+.161,y+.018,.153,.365,rng,k)
            else:volumes(p,x,y+.018,.156,.717,rng,k)
            if (j+k+edition)%3==0:
                p.box(x,y,.215,.128,.034,.008,0xb09457,'brass',bevel=.002)
                p.box(x,y,.22,.112,.022,.003,0xeee4c8,'paper')
    p.box(0,1.969,0,2.402,.054,.424,tone(c,.84),'trim',bevel=.004)
    laminate(p,0,2.024,0,2.476,.075,.472,.025,c,'trim',.006)
    p.box(0,1.997,.233,2.423,.009,.011,0xca9958,'brass',bevel=.002)


def cubbies(p,v):
    rng=random.Random(8371+v)
    p.box(0,.517,-.213,2.49,1.034,.039,0x935b3b,'trim')
    for k in range(4):
        y=.037+.331*k
        p.box(0,y,0,2.493,.039,.48,0xb47a4c,'trim',bevel=.003)
        p.box(0,y,.242,2.467,.038,.013,0xd8ae78,'birch',bevel=.003)
    for j in range(7):
        x=(j-3)*.394
        p.box(x,.522,0,.039,1.014,.476,0xbc8854,'trim',bevel=.004)
        if j in (0,6):
            p.box(1.223*(1 if j else -1),.52,-.004,.044,1.035,.47,0xb0784e,'trim',bevel=.005)
        if j==6:continue
        for k in range(3):
            f=p.local((x+.197,.056+.331*k,0))
            f.box(0,-.018,.252,.118,.039,.009,0xa68e60,'brass',bevel=.002)
            f.box(0,-.018,.257,.106,.028,.003,0xefe5c9,'paper')
            f.box(-.038,-.017,.259,.011,.019,.002,SPINES[(v+j+k)%7],'print')
            if (j+k)%3==1:
                for i in range(2):
                    shade=(0x47677d,0x81887a,0x335572,0x6f737c)[(i+k+v)%4]
                    laminate(f,0,.049+.098*i,.006,.302,.096,.335,.026,shade,'fabric',.009,3)
                    f.box(0,.052+.098*i,.171,.221,.031,.013,tone(shade,1.35),'fabric',bevel=.004)
            elif j==2 and k==1:
                for i in range(4):book(f,0,.002+i*.04,.013,.253,.039,.285,SPINES[(i+v)%7])
            else:
                volumes(f,0,.002,.159,.348,rng,j+k)


def lamp(p,v):
    # Small reading lamp with a spun green base, brass stem and rolled hoops.
    for y0,y1,r,c,m in [(.003,.019,.119,0x315147,'rubber'),(.019,.039,.114,0x467263,'enamel'),
                        (.039,.046,.091,0x487165,'enamel'),(.044,.057,.04,0xc9a268,'brass'),
                        (.051,.297,.012,0xd1ab68,'brass'),(.26,.286,.023,0xbe935b,'brass')]:
        tube(p,[(0,y0,0),(0,y1,0)],r,c,m,24)
    for i in range(40):
        a,b=i*pi/20,(i+1)*pi/20
        def pt(t,y,r):return cos(t)*r,y,-sin(t)*r
        p.face([pt(a,.269,.143),pt(b,.269,.143),pt(b,.405,.094),pt(a,.405,.094)],
               0xffdda7,'tube',shade=[.91,.95,1.0,.93])
    for y,r in ((.269,.145),(.405,.096)):
        tube(p,[(0,y-.005,0),(0,y+.005,0)],r,0xa4794a,'brass',32)
    for a in (0,2*pi/3,4*pi/3):
        tube(p,[(0,.273,0),(.128*cos(a),.277,.128*sin(a))],.0028,0xa38954,'brass',6)
    tube(p,[(.044,.042,.038),(.044,.056,.038)],.009,0xd4b369,'brass',10)


def cart(p,v):
    # Registered origins differ by room. Wheel offsets are supplied by the build.
    wheel=(.027,.063,.059)[v]
    for s in (-1,1):
        x=.48*s
        p.box(x,.537,0,.046,.806,.486,0x607f7a,'enamel',bevel=.005)
        path=[(x,.874,-.203),(x,.994,-.203),(x,1.029,-.188),(x,1.042,-.157),
              (x,1.042,.157),(x,1.029,.188),(x,.994,.203),(x,.874,.203)]
        tube(p,path,.0145,0xaebfb3,'metal',12)
        tube(p,[(x,1.042,-.13),(x,1.042,.13)],.019,0x506e6b,'rubber')
        for t in (-1,1):
            z=.161*t
            tube(p,[(x-.037,wheel,z),(x+.026,wheel,z)],.065,0x384248,'rubber',16)
            tube(p,[(x-.039,wheel,z),(x+.032,wheel,z)],.037,0x7a9496,'metal',14)
            p.box(x+.023*s,(.158+wheel)*.5,z,.011,.172-wheel,.044,0x98a9ab,'metal',bevel=.003)
    for j in range(3):
        h=.176+.382*j
        laminate(p,0,h,0,.988,.047,.519,.017,0x8a9f9d,'enamel',.004)
        p.box(0,h+.033,-.252,.966,.042,.014,0x768f8b,'enamel',bevel=.002)
        p.box(0,h-.004,.256,.956,.015,.013,0x607470,'rubber')


def library(p,v):
    old=parts('libraryRoom')
    y=old['centre'][:,1]
    retain(p,old,(y>1.)[old['piece']],'print')
    case(p,3.671,.02,4.046,4.177,.919,1.003,0x9a6748)
    parquet(p,-11.88,11.884,-5.165,5.158,.02,.901,.183,538)
    for j in range(9):
        x=-11.423+j*2.868
        x0=max(-11.84,x-.5)
        x1=min(11.86,x+.5)
        w=x1-x0
        x=(x0+x1)*.5
        p.box(x,.022,0,w,.004,10.239,0x829c94,'fabric')
        for s in (-1,1):
            top(p,x+s*(w*.5-.039),.0246,0,.031,10.221,0xb4b59a,'fabric')
            top(p,x+s*(w*.5-.081),.0246,0,.009,10.221,0xd4c09a,'fabric')
    for k in range(3):
        z=-3.29+2.628*k
        p.rim(-4.064,2.328,z+.046,1.156,.326,.009,.009,0xcdb579,'brass',.002)
        for s in (-1,1):
            x=-4.064+.48*s
            tube(p,[(x,3.274,z),(x,3.381,z)],.016,0x476660,'enamel')
            tube(p,[(x,3.355,z),(x,3.381,z)],.042,0x354b48,'enamel')
    for s in (-1,1):
        x=3.51+.963*s
        p.box(x,3.322,4.223,.041,.118,.041,0x476660,'enamel',bevel=.002)

    # Index boards on the outer shelf ends correspond to the original
    # three subject signs, not to the repeating bookshelf mesh number.
    from printing import print_card,illustration
    for j in range(3):
        z=-3.29+2.628*j-.266
        for x,side in ((-4.064,1),(-9.382,-1)):
            rack=p.yaw((x+1.192*side,0,z),side*pi/2)
            rack.box(0,1.229,.016,.764,1.333,.034,0x845439,'trim',bevel=.004)
            rack.rim(0,1.229,.041,.76,1.331,.026,.026,0xbd8d60,'trim',.003)
            print_card(rack,0,1.534,.035,.679,.672,(1536,j*512,2048,j*512+512))
            # Two picture books on a display lip below the index.
            for k in (-1,1):
                volume=rack.tilt((k*.165,.902,.078),-.096)
                volume.box(0,0,0,.279,.355,.04,SPINES[(2*j+k)%7],'fabric',bevel=.003)
                illustration(volume,0,.028,.021,.254,j+int(k>0))
                volume.box(0,-.134,.021,.172,.009,.002,0xe4d6a6,'paper')
            rack.box(0,.713,.085,.687,.024,.113,0xbc8459,'trim',bevel=.003)
            rack.box(0,.746,.139,.693,.051,.015,0xa47249,'trim',bevel=.003)
            for s in (-1,1):
                for y,z in ((.714,.043),(.714,.105)):
                    tube(rack,[(.298*s,.651,.043),(.298*s,y,z)],.007,0xb29155,'brass',8)
    for j in range(9):
        x=-11.423+j*2.868
        for n in range(19):
            z=(n-9)*.525
            for side in (-1,1):
                x0=x+side*.363
                if abs(x0)>11.734:continue
                band=p.yaw((x0,.0249,z),pi/4)
                top(band,0,0,0,.046,.046,0xc4b693,'fabric')
                top(band,0,.0004,0,.032,.032,0x7b9189,'fabric')
    # Base and return under the actual north window frames. The cart fits
    # through the clear opening between the book stacks and reading desks.
    p.box(0,.079,-5.166,23.741,.128,.061,0x8f6345,'trim',bevel=.004)
    p.box(0,.844,-5.158,23.744,.071,.076,0xb37951,'trim',bevel=.006)
    p.box(0,.867,-5.137,23.746,.039,.089,0xd7a96e,'birch',bevel=.003)
    for j in range(6):
        p.box(-10+4*j,.456,-5.162,.045,.686,.04,0xb6b6a2,'enamel',bevel=.004)
