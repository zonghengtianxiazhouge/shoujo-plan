"""Cafeteria, faculty spaces, infirmary and special classes."""
from math import sin, cos, pi
import numpy as np

from workshop import tube, laminate, tone, top, rivet, retain
from wing import parts
from study import parquet, case
from seating import oak_chair, book, SPINES


def mess_hall(p,v):
    d=parts('messHall')
    # Original four suspended titles, prices and clock support.
    retain(p,d,(d['centre'][:,1]>1)[d['piece']],'print')
    w=23.811/40
    depth=10.328/18
    p.box(0,.011,0,23.811,.029,10.328,0xaa9f8b,'tile')
    for row in range(18):
        for col in range(40):
            x=(col-19.5)*w
            z=(row-8.5)*depth
            tint=(0xe0d6c4,0xd9d2c3,0xdcd5c5)[(row*3+col+row//4)%3]
            if row in (5,16):tint=0xa3b2a0
            if row in (6,15):tint=0xd8bc8d
            if col in (18,21) and row>5:tint=0xa2b7aa
            if col in (0,39):tint=0xa3b1a2
            top(p,x,.027,z,w-.0029,depth-.0029,tint,'tile',(row*.411,col*.993))
    tube(p,[(.018,3.307,-3.699),(.018,3.381,-3.699)],.034,0x476660,'enamel')
    tube(p,[(.018,3.346,-3.699),(.018,3.381,-3.699)],.086,0x354b48,'enamel',16)
    for j in range(4):
        x=-7.501+j*4.991
        for s in (-1,1):
            tube(p,[(x+1.118*s,3.354,-2.75),(x+1.118*s,3.384,-2.75)],
                 .056,0x536c69,'enamel',12)


def kitchen(p,v):
    d=parts('kitchenBay')
    x,y,z=d['centre'].T
    w,h,depth=(d['hi']-d['lo']).T
    # Retain the food, ticket lettering, stacked trays, service equipment and
    # the pot/steam table. Glass remains separately registered in the client.
    objects=((y>=1.084)&(y<1.42)&(z>-.8))|(z<-.8)
    face=objects[d['piece']]
    tag=d['tag'][d['tri'][:,0]]
    metal=face&(((z<-.8)|(depth>.82))[d['piece']]|(tag==11))
    retain(p,d,metal,'metal')
    retain(p,d,face&~metal,'ceramic')
    p.box(0,.073,0,4.657,.122,.881,0x415354,'rubber',bevel=.012)
    p.box(0,.577,.021,4.782,.902,1.042,0x729089,'enamel',bevel=.005)
    laminate(p,0,1.051,.139,4.836,.081,1.186,.034,0xc2c9c4,'metal',.006)
    p.box(0,.989,.531,4.76,.043,.093,0x647775,'metal',bevel=.003)
    for j in range(5):
        x=(j-2)*.926
        p.box(x,.566,.56,.913,.783,.037,0xc2cbc3,'enamel',bevel=.007)
        p.rim(x,.567,.58,.829,.681,.012,.008,0xb0beb5,'metal',.002)
        tube(p,[(x-.101,.791,.579),(x-.101,.791,.597),(x-.095,.791,.611),
                (x-.082,.791,.616),(x+.082,.791,.616),
                (x+.095,.791,.611),(x+.101,.791,.597),(x+.101,.791,.579)],
             .011,0x536562,'metal',10)
        for k in range(3):
            p.box(x,.288+.026*k,.583,.267,.009,.003,0x7b908d,'enamel')
        for side in (-1,1):
            p.box(x+.44,.569+.277*side,.58,.019,.065,.013,0x899b97,'metal',bevel=.003)
    for s in (-1,1):
        # Keep the working wall clock visible beyond the two middle hatches.
        # The uprights terminate at the underside of the top shelf.
        p.box(2.376*s,.92,.456,.077,1.765,.068,0x3b5050,'enamel',bevel=.006)
        p.box(2.376*s,1.151,.458,.085,.047,.078,0xa5b5ad,'metal',bevel=.003)
        tube(p,[(2.37*s,1.463,.46),(2.37*s,1.465,.751)],.019,0xa5b5ae,'metal')
    p.box(0,1.812,.604,4.843,.062,.514,0xd8e0d6,'enamel',bevel=.004)
    p.box(0,1.458,.724,4.741,.032,.035,0x839791,'metal',bevel=.003)
    tube(p,[(-1.989,1.761,.719),(1.989,1.761,.719)],.014,0xfdfef3,'tube')
    condiments(p,v)
    for q in range(3):
        z=.509+.092*q
        tube(p,[(-2.391,1.111,z),(2.391,1.111,z)],.014,0xd7e1dd,'metal',14)
        for j in range(5):
            x=(j-2)*1.079
            tube(p,[(x,1.084,z),(x,1.116,z)],.012,0xb3c1bf,'metal',9)


def office_desk(p,x,z,v,mode):
    f=p.local((x,0,z))
    laminate(f,0,.704,0,1.667,.04,.724,.022,0xe0bd87,'birch',.005)
    f.box(0,.59,-.251,1.503,.193,.032,0x889a92,'enamel',bevel=.004)
    for side in (-1,1):
        f.box(.75*side,.346,0,.061,.672,.57,0x9dadab,'enamel',bevel=.005)
        f.box(.75*side,.025,0,.071,.049,.592,0x4a5f60,'rubber',bevel=.004)
        f.box(.75*side,.674,0,.144,.026,.646,0x7a8985,'enamel',bevel=.003)
    f.box(.516,.389,.008,.371,.55,.545,0x8d9994,'enamel',bevel=.004)
    for j in range(3):
        y=.213+j*.177
        f.box(.517,y,.287,.359,.168,.021,0xabbcb6,'enamel',bevel=.004)
        f.box(.517,y+.042,.302,.131,.019,.016,0x58706f,'enamel',bevel=.003)
    chair=f.local((0,.004,.641))
    oak_chair(chair,v%3)
    # Original desk lamp positions. Reading surfaces remain clear below the
    # separate dailyBooks and bottle anchors.
    tube(f,[(-.569,.725,0),(-.569,.752,0)],.106,0x52766f,'enamel',20)
    tube(f,[(-.569,.74,0),(-.681,1.228,0),(-.667,1.252,0),
            (-.443,1.333,0),(-.416,1.306,0)],.012,0x577574,'enamel',12)
    tube(f,[(-.414,1.209,0),(-.414,1.292,0)],.115,0x436960,'enamel',20)
    tube(f,[(-.414,1.197,0),(-.414,1.209,0)],.098,0xfff3d3,'tube',16)
    if mode=='staff':
        f.box(-.39,.764,-.211,.221,.025,.144,0x38464d,'rubber',bevel=.004)
        f.box(-.39,.914,-.244,.064,.307,.052,0x596568,'enamel',bevel=.003)
        f.box(-.39,1.013,-.223,.474,.338,.058,0x344247,'rubber',bevel=.007)
        f.box(-.39,1.016,-.192,.425,.277,.009,0x516e7d,'ceramic',bevel=.002)
        f.box(-.326,.733,.178,.422,.018,.147,0x465758,'rubber',bevel=.004)
        for k in range(5):
            for i in range(13):
                f.box(-.512+.031*i,.744,.131+.022*k,.026,.009,.018,0x7f9290,'enamel',bevel=.001)
        book(f,.151,.724,.046,.277,.037,.307,0xb5664d)
    elif mode=='broadcast':
        f.box(-.057,.739,.171,.593,.031,.307,0x6b8081,'enamel',bevel=.004)
        for k in range(8):
            x=-.302+.067*k
            f.box(x,.756,.187,.012,.004,.141,0x253437,'rubber')
            f.box(x,.765,.196+.045*sin(4*k),.04,.019,.028,0xe1ded0,'enamel',bevel=.002)
            tube(f,[(x,.754,.067),(x,.777,.067)],.014,[0xd49472,0x34474f][k%2],'enamel',10)
        f.box(.531,1.033,-.149,.393,.513,.279,0x283743,'rubber',bevel=.007)
        for h,r in ((1.113,.104),(.913,.053)):
            tube(f,[(.531,h,-.014),(.531,h,.014)],r,0x69747a,'metal',22)
            tube(f,[(.531,h,.014),(.531,h,.019)],r*.91,0x253438,'fabric',22)
            tube(f,[(.531,h,.019),(.531,h,.027)],r*.34,0x354646,'rubber',18)
        tube(f,[(0,.724,-.193),(0,1.489,-.193)],.017,0x435354,'metal')
        tube(f,[(0,1.487,-.193),(.123,1.628,.107)],.048,0x313e45,'fabric',20)
    else:
        book(f,0,.724,0,.38,.032,.307,0x668786)
        for j in range(4):
            book(f,.539,.724+.039*j,0,.297,.038,.258,SPINES[j])
        # Low medical task desks have the same chair location as staff desks.


def faculty(p,v,mode):
    if mode=='staff':
        for i in range(3):
            for j in range(3):office_desk(p,(i-1)*3.11,-2.617+2.107*j,i+j,mode)
    elif mode=='broadcast':
        for i,x in enumerate((-2.011,2.011)):office_desk(p,x,0,i,mode)
        for s in (-1,1):
            for j in range(4):
                f=p.yaw((s*5.215,1.699,-2.22+j*1.52),-s*pi/2)
                f.box(0,0,0,1.124,1.456,.064,0x456160,'fabric',bevel=.015)
                f.rim(0,0,.03,1.121,1.452,.024,.026,0x71533c,'trim',.005)
    else:
        for i,x in enumerate((-3.944,2.992)):office_desk(p,x,1.409,i,'clinic')
        d=parts('medRoom')
        for n in range(3):
            x=-3.623+n*2.767
            # Keep the original sewn quilt and pillow, replace plinth, frame,
            # headboard, mattress and accordion screens.
            f=p.local((x,0,-2.628))
            f.box(0,.173,0,1.258,.326,2.117,0xbecdc2,'enamel',bevel=.013)
            f.box(0,.347,0,1.349,.066,2.194,0x8fa39f,'enamel',bevel=.011)
            laminate(f,0,.446,0,1.294,.171,2.124,.072,0xf4f3e2,'fabric',.029)
            f.box(0,.668,-1.034,1.299,.708,.083,0xd5e2cf,'enamel',bevel=.019)
            tube(f,[(-1.102,2.611,-1.358),(-1.102,2.612,1.863)],.021,0x95a5a0,'metal')
            for z in (-1.191,1.717):
                tube(f,[(-1.102,2.611,z),(-1.102,3.38,z)],.012,0x859893,'metal')
            grid=[]
            for k in range(10):
                row=[]
                t=k/9
                for j in range(53):
                    a=j*pi/3.11+.37*t
                    row.append(((-1.102+.041*sin(a),2.597-2.38*t,-1.395+.025*j),
                                .898-.123*cos(a)))
                grid.append(row)
            f.patch(grid,0xc9e1d3,'fabric',uv=lambda t:(t[2]*2,-t[1]*2))
        w,h,z=(d['hi']-d['lo']).T
        y=d['centre'][:,1]
        keep=(d['centre'][:,2]<-.87)&(((w<1)&(w>.88)&(z>.51)&(y>.53))|
                                          ((w>1.385)&(h>.61)&(z>1.46)))
        assert keep.sum()==6
        retain(p,d,keep[d['piece']],'fabric')


def photo(p,v):
    parquet(p,-3.922,3.922,-5.17,5.157,.02,.889,.167,8403)
    d=parts('photoClub')
    retain(p,d,d['piece']>0,'print')
    for k in range(2):
        h=2.323-.789*k
        for j in range(8):
            x=-2.97+j*.87
            p.rim(x,h,-4.526,.509,.401,.011,.035,0xa77653,'trim',.004)
            rivet(p,x,h+.219,-4.469,.0049)


def art(p,v):
    d=parts('artRoom')
    x,y,z=d['centre'].T
    # Keep the study objects, cloth, apples and lesson scene.
    obj=(abs(x)<1.04)&(z<-2.6)&(y>.8)&(d['hi'][:,0]-d['lo'][:,0]<1.42)
    retain(p,d,obj[d['piece']],'paper')
    case(p,0,.012,-3.424,1.336,.9,1.036,0xbf8b55)
    for s in (-1,1):
        f=p.yaw((3.62*s,0,.274),-s*pi/2)
        case(f,0,.012,0,7.987,.906,.521,0xa77c55)
        f.box(0,.936,-.243,7.945,.081,.046,0xb08458,'trim',bevel=.005)


def condiments(p,v):
    # Sparkling enamel bowls on the serving shelf. Slight differences between
    # each hatch are kept above reach of student animation and below the menu.
    for j in range(2):
        x=(-1 if v%2 else 1)*(1.191+.329*j)
        for k in range(3+(j+v)%3):
            h=1.844+k*.032
            tube(p,[(x,h,.598),(x,h+.014,.598)],.065,0x9db9b4,'ceramic',20)
            for t in range(20):
                def point(i,y,r):
                    a=i*pi/10
                    return x+cos(a)*r,h+y,.598-sin(a)*r
                p.face([point(t,.011,.063),point(t+1,.011,.063),
                        point(t+1,.066,.128),point(t,.066,.128)],0xeae6d4,'ceramic')
            tube(p,[(x,h+.064,.598),(x,h+.072,.598)],.129,
                 (0x669289,0x526b87,0xb68c61,0x628679)[v],'ceramic',20)
            tube(p,[(x,h+.071,.598),(x,h+.074,.598)],.118,0xeee7d6,'ceramic',20)
    p.box(0,1.839,.36,4.786,.051,.026,0x839896,'metal',bevel=.004)
    for j in range(3):
        x=(j-1)*1.501
        p.box(x,.944,.581,.181,.058,.009,0x667676,'metal',bevel=.002)
        p.box(x,.944,.586,.166,.041,.005,0xe8dcc7,'paper')
        for i in range(6):
            p.box(x-.056+i*.021,.944,.589,.012,.016-(i%2)*.005,.003,0x5c6559,'print')
