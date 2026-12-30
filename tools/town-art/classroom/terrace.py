"""Weathered garden furniture and botany on the original science club roof."""
import random
from math import sin, cos, pi, tau
import numpy as np
from workshop import Frame, tube, rivet, tone, poses, retain, top, laminate
from field import CREAM, TEAL, STEEL, IRON, BLUE, GASKET, hopper
from wing import parts

MINT=0x669784
LEAVES=(0x639057,0x517843,0x749847,0x53874f,0x82a84e,0x678d49)
STEM=0x588044
ROSETTES=((0x85a8dd,0x9bb6e3,0xa5bcdd),(0xaea8df,0xa5a2db,0xb4b3db),
          (0xe598b5,0xd799b3,0xe6a3b3),(0x96b9db,0x91b1ce,0xc4d8cf))


def lamina(p,pos,heading,length,width,pitch,c):
    """Curving, paired leaves with a shallow valley and lifted shoulders."""
    f=p.yaw(pos,heading).tilt((0,0,0),-pitch)
    rows=[]
    for t,r in ((1.,.024),(.771,.569),(.472,.969),(.294,1.),(.114,.623),(0.,.094)):
        arch=(t*(1.-t)*.883-.093*t*t)*length
        rows.append([((width*r*s,arch+abs(s)*width*r*.219,t*length),
                      .738+.317*t+.117*s) for s in (-1,0,1)])
    f.patch(rows,c,'leaf',uv=lambda q:(.5+q[0]/(2*width),q[2]/length))


def bloom(p,pos,angle,radius,tint,rng):
    """Flattened hydrangea corymb. Distinct four-sepal florets sit on a
    curved dome instead of facing a fixed camera direction."""
    f=p.yaw(pos,angle).tilt((0,0,0),.311)
    for j in range(24):
        a=j*2.39996
        u=(j+.18)/24
        r=radius*u**.5
        h=radius*(.616-u*.808)
        flower=f.yaw((r*sin(a),h,r*cos(a)),a).tilt((0,0,0),u*1.675)
        size=radius*rng.uniform(.213,.319)
        colour=tone(rng.choice(tint),.756+.258*(1-u))
        if j%3==1:
            tube(f,[(0,-radius*.48,0),(r*sin(a),h,r*cos(a))],.0019,STEM,'petal',4,False)
        for k in range(4):
            q=flower.yaw((0,0,0),k*pi*.5+.246*j).tilt((0,0,0),-.19-.094*(k%2))
            w=size*.69
            q.face([(0.,0.,0.),(-w,0.,size*.522),(-w*.768,0.,size*.901),
                    (.006*w,0.,size),(w*.785,0.,size*.904),(w*.908,0.,size*.592)],
                   colour,'petal',shade=[.614,.863,1.088,1.121,1.018,.938])
        q=flower.local((0,.002,0))
        top(q,0,.0001,0,size*.384,size*.39,0xefd6a5,'petal')


def leaf_spray(p,pos,k,rng,n=6,l=.126):
    for i in range(n):
        angle=k+i*2.39996
        length=l*rng.uniform(.704,1.16)
        lamina(p,pos,angle,length,length*rng.uniform(.263,.398),
               rng.uniform(-.39,.338)+i*.055,rng.choice(LEAVES))


def hydrangea(p,v,kind):
    rng=random.Random(17728+v*13+kind*61)
    for j in range(2):
        angle=v*.488+j*pi+.619
        x,z=sin(angle)*.069,cos(angle)*.071
        y=.037 if j==0 else -.018
        root=(0,-.139,0)
        tube(p,[root,(x*.728,-.087,z*.731),(x,y-.026,z)],.0045,STEM,'leaf',6)
        leaf_spray(p,(x*.739,-.083,z*.739),angle,rng,4,.132)
        bloom(p,(x,y,z),angle,.098 if j==0 else .081,ROSETTES[kind],rng)


def pottery(p,v,kind):
    r=.194 if kind==2 else .221
    glaze=(0xb67759,0x967762,0x91a89b,0x52787a)[kind]
    tube(p,[(0,-.005,0),(0,.028,0)],r*.712,0x685748,'grit',28)
    hopper(p,glaze,'ceramic',.021,.284,r*.669,r,36)
    for y,h,radius,c in ((.237,.019,.988,tone(glaze,.76)),(.251,.052,1.041,glaze),
                          (.282,.008,1.043,0xf4dfb5),(.302,.006,1.02,glaze)):
        tube(p,[(0,y,0),(0,y+h,0)],r*radius,c,'ceramic',36)
    tube(p,[(0,.307,0),(0,.309,0)],r*.923,0x684938,'grit',26)
    rng=random.Random(5743+kind+v)
    for j in range(9):
        a=j*2.39996+v
        tip=(sin(a)*.129,rng.uniform(.344,.426),cos(a)*.129)
        tube(p,[(tip[0]*.424,.307,tip[2]*.424),tip],.004,STEM,'leaf',6)
        leaf_spray(p,tip,a,rng,5,.128)


def chest(p,w,d,h,slats):
    """Outdoor cedar frame supported on non-marking rubber feet."""
    for s in (-1,1):
        f=p.yaw((0,0,0),pi if s<0 else 0)
        for j in range(slats):
            y=.079+j*(h-.103)/slats
            dy=(h-.103)/slats
            hue=(0xaf6f42,0xbe8456,0xad7550,0x9b663f)[j%4]
            f.box(0,y+.36*dy,d*.5-.026,w-.018,dy-.005,.047,hue,'batten',bevel=.004)
            f.box(w*.5-.028,y+.36*dy,0,.056,dy-.005,d-.068,hue,'batten',bevel=.004,grain='z')
        f.box(0,h-.005,d*.5-.019,w+.057,.059,.079,0xc28752,'trim',bevel=.006)
        f.box(w*.5-.016,h-.005,0,.081,.059,d-.121,0xbb7f48,'trim',bevel=.005,grain='z')
        for q in (-1,1):
            x=q*(w*.5-.098)
            f.box(x,h*.51,d*.5+.002,.059,h-.029,.031,IRON,'metal',bevel=.004)
            f.box(x,.046,d*.5-.029,.086,.061,.086,TEAL,'enamel',bevel=.005)
            f.box(x,.011,d*.5-.029,.089,.033,.088,GASKET,'rubber',bevel=.006)
            for y in (.116,h-.061):rivet(f,x,y,d*.5+.017,.008)
    p.box(0,h*.5,0,w-.062,h-.093,d-.069,0x634338,'grit')
    top(p,0,h-.045,0,w-.108,d-.102,0x644730,'grit')
    rng=random.Random(712)
    for j in range(31):
        x,z=rng.uniform(-.5,.5)*(w-.17),rng.uniform(-.5,.5)*(d-.15)
        g=p.yaw((x,h-.045,z),rng.random()*pi)
        g.box(0,0,0,rng.uniform(.016,.046),.011,.018,rng.choice((0x795242,0x926a50,0x573a30)),'grit')


def planter(p,v):
    chest(p,1.341,.482,.461,5)
    rng=random.Random(8965+v)
    for i in range(25):
        x=.091*(i%13-6)
        z=(1 if i<13 else -1)*rng.uniform(.06,.155)
        y=rng.uniform(.473,.54)
        tube(p,[(x*.95,.413,z*.74),(x,y,z)],.004,STEM,'leaf',6)
        leaf_spray(p,(x,y,z),i*2.39,rng,5,.138)


def ellipse(p,pos,radii,c,key,n=12):
    x,y,z=pos
    rx,ry,rz=radii
    rows=[]
    for j in range(9):
        a=(j/8-.5)*(pi-.048)
        rows.append([((x+rx*cos(t)*cos(a),y+ry*sin(a),z-rz*sin(t)*cos(a)),
                      .947+.113*sin(a)) for t in (i*tau/n for i in range(n+1))])
    p.patch(rows,c,key)


def sunflower(p,v,x,z,h,rng):
    lean=rng.uniform(-.104,.089)
    def stem(t):return (x+lean*t*t,.405+t*h,z+.039*sin(t*pi))
    tube(p,[stem(k/7) for k in range(8)],.012,0x78934c,'leaf',8)
    for k in range(11):
        t=.047+.077*k
        a=k*2.399+x
        pt=stem(t)
        tip=(pt[0]+.076*sin(a),pt[1]+.061,pt[2]+.076*cos(a))
        tube(p,[pt,tip],.004,STEM,'leaf',5)
        l=.213*(1-.41*t)*rng.uniform(.794,1.09)
        lamina(p,tip,a,l,l*.41,rng.uniform(-.554,.164),rng.choice(LEAVES))
    flower=p.yaw(stem(1.),rng.uniform(-.615,.392)).tilt((0,0,0),-.096)
    for k in range(30):
        f=flower.roll((0,0,0),k*2.399963)
        l=(.116 if k<18 else .088)*rng.uniform(.922,1.181)
        w=l*.312
        rows=[]
        for t,r in ((0,.451),(.381,.954),(.654,.913),(.83,.603),(1.,.052)):
            z1=-.009+.031*sin(t*pi)-.021*t*t-.011*(k>=18)
            rows.append([((q*w*r,.082+l*t,z1+w*abs(q)*.21*r),.778+.312*t) for q in (-1,0,1)])
        f.patch(rows,rng.choice((0xf9b63c,0xf6c844,0xf1ae36,0xffcf4d)),'petal')
    ellipse(flower,(0,0,0),(.112,.111,.041),0x844824,'grit',18)
    for k in range(33):
        a=k*2.39996
        r=.091*(k/33)**.44
        pt=r*cos(a),r*sin(a),.041*(1-r*r/.0125)**.5
        tube(flower,[pt,(pt[0],pt[1],pt[2]+.007)],.009,
             rng.choice((0xad6c2f,0xd18731,0x995622)),'grit',6)


def tomato(p,x,rng):
    tube(p,[(x,.397,0),(x,1.717,0)],.012,TEAL,'enamel',9)
    path=[(x+.027*sin(j*.87),.413+j*.089,.032*cos(j*.87)) for j in range(14)]
    tube(p,path,.008,STEM,'leaf',7)
    for j,pt in enumerate(path[1:-1]):
        a=j*2.399962-x
        def tip(t):
            return pt[0]+.138*t*sin(a),pt[1]+.059*t,pt[2]+.148*t*cos(a)
        tube(p,[pt,tip(1.)],.004,STEM,'leaf',5)
        for k in (-1,1):
            lamina(p,tip(.65),a+.88*k,.147,.041,rng.uniform(-.58,.386),rng.choice(LEAVES))
        lamina(p,tip(.979),a,.128,.042,rng.uniform(-.581,.269),rng.choice(LEAVES))
        if j%3!=1:continue
        fruit=tip(.725)
        for k in range(3):
            tone=(0xd74729,0xe67734,0x92a846)[min(2,(j//4+k)//2)]
            f=(fruit[0]+.065*cos(a+2*k),max(.461,fruit[1]-.094-.065*k),fruit[2]+.057*sin(a+2*k))
            tube(p,[fruit,(f[0],f[1]+.032,f[2])],.004,STEM,'leaf',5)
            ellipse(p,f,(.041,.044,.041),tone,'enamel',10)
            tube(p,[(f[0],f[1]+.039,f[2]),(f[0],f[1]+.045,f[2])],.014,STEM,'leaf',6)
    for y in (.832,1.32):
        tube(p,[(x,y,0),(x,y+.017,0)],.041,0xaa9465,'fabric',10,False)


def trough(p,v,kind):
    chest(p,1.767,.78,.451,3)
    rng=random.Random(3164+v*23+kind)
    if kind==0:
        for j in range(5):
            sunflower(p,v,(j-2)*.329,rng.uniform(-.098,.068),rng.uniform(.886,1.303),rng)
    elif kind==1:
        for j in range(3):tomato(p,(j-1)*.502,rng)
        for h in (.841,1.328):
            tube(p,[(-.608,h,0),(.608,h,0)],.009,MINT,'enamel',8)
    else:
        for j in range(21):
            x=(j%7-3)*.21
            z=(j//7-1)*.179
            height=rng.uniform(.508,.655)
            if z>0 and abs(x-.369)<.301:height=.494
            tip=x,height,z
            tube(p,[(x,.401,z),tip],.006,STEM,'leaf',6)
            leaf_spray(p,tip,j*2.399,rng,7,.149)
            if j%3==0 and height>.528:bloom(p,(x,height+.038,z),j,.059,ROSETTES[1],rng)
    # Keep each of the three original Japanese plant labels clear of the foliage.
    p.box(.369,.556,.279,.032,.303,.031,0x97613a,'trim',bevel=.004)
    p.box(.369,.69,.283,.347,.138,.038,0xf3e3bc,'birch',bevel=.006)
    d=parts('trough'+str(kind))
    x,y,z=d['centre'].T
    mask=(abs(z-.287)<.0001)&(abs(y-.69)<.036)&(abs(x-.369)<.14)
    assert mask.sum()>=4
    d['p'][:,2]+=.017
    retain(p,d,mask[d['piece']],'print')


def counter(p,v):
    # Match the lunch table height to the two roof counters in skydeck.py.
    for j in range(5):
        z=.364+j*.109
        c=(0xd89b61,0xc89363,0xce975d,0xd29f68,0xc48859)[j]
        laminate(p,0,.707,z,1.947,.059,.104,.011,c,'birch',.004,4)
        for s in (-1,1):
            x=.812*s
            tube(p,[(x,.736,z),(x,.738,z)],.009,STEEL,'metal',10)
    for s in (-1,1):
        x=.812*s
        for h in (.051,.653):
            tube(p,[(x,h,.321),(x,h,.869)],.025,TEAL,'enamel',12)
        for k in (-1,1):
            z=.585+.207*k
            tube(p,[(x,-.029,z),(x,.042,z)],.039,IRON,'rubber')
            tube(p,[(x+.016*k,.061,z),(x+.016*k,.644,.586-.182*k)],.019,MINT,'enamel',10)
        tube(p,[(x-.042,.351,.586),(x+.042,.351,.586)],.034,STEEL,'metal')
    tube(p,[(-.819,.351,.586),(.819,.351,.586)],.023,TEAL,'enamel')


def lunchbag(p,v):
    navy=0x304762
    lining=0x57758c
    body=p.tilt((0,.246,0),pi/2)
    laminate(body,0,0,0,.322,.173,.427,.047,navy,'fabric',.019,8)
    laminate(body,0,.087,.079,.293,.078,.193,.031,0x40607a,'fabric',.011)
    laminate(body,0,.126,.059,.267,.009,.131,.018,0x385570,'fabric',.002)
    p.box(0,.225,.131,.252,.011,.006,0xb3b2a3,'metal',bevel=.002)
    p.box(.087,.213,.135,.014,.039,.006,0xc9c5a8,'brass',bevel=.002)
    p.box(0,.342,.091,.105,.054,.011,0xe0ce9e,'fabric',bevel=.004)
    p.rim(0,.342,.097,.094,.045,.004,.003,0x756448,'trim',.001)
    for k in range(5):
        f=p.roll((0,.342,.099),k*tau/5)
        f.box(0,.01,0,.008,.012,.002,0x756448,'trim')
    for s in (-1,1):
        x=s*.102
        tube(p,[(x,.079,-.079),(x,.149,-.141),(x,.277,-.163),
                (x,.362,-.128),(x,.396,-.066)],.021,0x283951,'fabric',11)
        tube(p,[(x,.368,-.116),(x,.394,-.081)],.024,lining,'fabric',10)
        p.box(.157*s,.158,.004,.021,.195,.103,lining,'fabric',bevel=.008)
        p.box(.163*s,.239,.004,.019,.015,.109,navy,'fabric',bevel=.006)
        for j in range(2):
            tube(p,[(.159*s,.252,.019+j*.021),(.159*s,.404,.019+j*.021),
                    (.143*s,.438,.019+j*.021),(.101*s,.448,.019+j*.021),
                    (0,.448,.019+j*.021)],.0035,GASKET,'rubber',7)
        rivet(p,.119*s,.093,.134,.004)
    tube(p,[(-.063,.435,0),(-.058,.478,0),(-.04,.49,0),
            (.04,.49,0),(.058,.478,0),(.063,.435,0)],.011,IRON,'fabric')
    tube(p,[(.147,.425,.032),(.164,.399,.043),(.167,.358,.053)],.004,STEEL,'metal',8)


def notebooks(p,v):
    for j,c in enumerate((0x3d6781,0xbf7555,0xe5b66a)):
        f=p.yaw((0,.044*j,0),.124*sin(j*2.22))
        for h in (.003,.041):
            laminate(f,0,h,0,.203,.006,.272,.007,c,'fabric',.0016,3)
        f.box(0,.022,0,.193,.033,.264,0xf8ecd1,'paper',bevel=.003)
        f.box(-.098,.022,0,.013,.041,.274,c,'fabric',bevel=.004)
        for k in range(3):
            f.box(0,.012+.009*k,.132,.184,.001,.002,0xbca78a,'paper')
        if j==2:
            top(f,0,.0444,-.035,.139,.072,0xffe8c7,'paper')
            for k in range(3):
                top(f,0,.0447,-.056+.018*k,.103-.009*k,.004,0x8d6041,'paper')
            f.box(.061,.029,.147,.016,.002,.044,0x915e43,'fabric')


def pad(p):
    # The three untouched original registration heights range from 7.671
    # to 7.707. A thin weatherproof pad supports them on the same bench.
    laminate(p,0,.46,-.008,1.794,.055,.381,.026,0x658e89,'fabric',.014,5)
    for s in (-1,1):
        tube(p,[(-.866,.469,.18*s),(.866,.469,.18*s)],.004,0x95ada1,'fabric',7)
        for k in range(2):
            top(p,(.766+.034*k)*s,.488,-.009,.019,.344,0xe0dabe,'fabric')


def assemble(scene):
    for name,fn,v in (('deckTable',counter,2),('backpack',lunchbag,1),('dailyBooks',notebooks,1),
                      ('streetPlanter',planter,2)):
        scene.furnish(name,fn,v)
    p=Frame()
    pad(p)
    anchor=[q for q in poses('bench') if q[0]==49.021]
    assert len(anchor)==1
    scene.send('RoofLunchPad',p,anchor)
    # The original tea bottle and gardening signs remain independent.
    h=Frame()
    boxes=poses('streetPlanter')
    containers=boxes+sum([poses('pot'+str(k)) for k in range(4)],[])
    for kind in range(4):
        scene.furnish('pot'+str(kind),pottery,1,kind)
        scene.furnish('hydrangea'+str(kind),hydrangea,2,kind)
        if kind<3:scene.furnish('trough'+str(kind),trough,2,kind)
        for x,y,z,a in poses('hydrangea'+str(kind)):
            base=min(containers,key=lambda q:(x-q[0])**2+(z-q[2])**2)
            px,py,pz,_=base
            y0=py+(.399 if base in boxes else .305)
            assert y-.112>y0 and abs(x-px)<.511 and abs(z-pz)<.198
            if y-.123>y0+.01:
                tube(h,[(x-.021*sin(a),y0,z-.027*cos(a)),(x,y-.119,z)],.005,STEM,'leaf',6)
    scene.send('RoofGarden',h,[(0,0,0,0)])
