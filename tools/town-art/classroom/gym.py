"""Aoniwa gymnasium, school play stage, roof and regulation basketball equipment."""
import random
from math import pi, sin, cos, ceil
import numpy as np

from workshop import Frame, top, laminate, tube, rivet, retain, tone, poses
from wing import parts
from study import case
from printing import print_card

HALL=(77.25,0,-141.5,0)
JADE=0x477674
WARM=0xc48551
SEAL=0x344e52
LIME=0xe9e9dd
ZINC=0xb8c2bb
IVORY=0xf2ebd9
RED=0xd05732
GOLD=0xe9bc6b


def court(p):
    # Varnished maple strips over a spring floor. Track the actual room bounds
    # and the two registered paint levels on the strip ends.
    rng=random.Random(612)
    p.box(0,-.0295,0,46.5,.115,31.75,0x9d6a46,'trim')
    grains=(0xebb979,0xe7b577,0xf1c283,0xe7ad6c,0xe5b176,0xf0c083,0xe6b475,0xedc58e)
    pitch=31.166/296
    for j in range(296):
        z=-15.583+(j+.5)*pitch
        x=-23.075
        end=23.075
        w=rng.uniform(.45,2.8)
        while x<end-.0001:
            if x+w>end-.36:w=end-x
            c=rng.choice(grains)
            top(p,x+w/2,.029,z,w-.00167,pitch-.00148,c,'maple',(rng.random()*2,rng.random()*2))
            x+=w
            w=rng.uniform(1.667,3.235)
    # Recover every original free throw arc, volleyball and basketball line.
    old=parts('gymHall')
    y=old['centre'][old['piece'],1]
    m=(y>.033)&(y<.041)&((old['hi']-old['lo'])[old['piece'],1]<.0002)
    assert m.sum()==842
    tri=old['tri']
    v=old['p'][tri]
    back=m&(np.cross(v[:,1]-v[:,0],v[:,2]-v[:,0])[:,1]<0)
    tri[back]=tri[back][:,::-1]
    retain(p,old,m,'stripe')
    # Quiet perimeter bands lie outside both original courts.
    for s in (-1,1):
        top(p,0,.031,8.06*s,29.06,.279,JADE,'stripe')
        top(p,0,.031,8.273*s,29.06,.047,0x9f583b,'stripe')
        top(p,14.397*s,.031,0,.266,15.84,JADE,'stripe')
        top(p,14.566*s,.031,0,.044,16.549,0x9f583b,'stripe')
        for k in range(6):
            # Flush sockets for the stored volleyball posts.
            x,z=-8.992+8.992*(k%3),s*(4.88+(k//3)*2.364)
            tube(p,[(x,.029,z),(x,.031,z)],.081,0x9d7a4b,'brass',20)
            tube(p,[(x,.031,z),(x,.032,z)],.067,0xc9a767,'brass',20)
            top(p,x,.0327,z,.069,.011,0x8d6943,'metal')
    # The five lobes refer to the school's folded copper gate crest. A muted
    # stain leaves centre-court markings visible on top, including the midline.
    for j in range(5):
        f=p.yaw((0,.032,0),j*pi*.4)
        for s in (-1,1):
            pts=[(0,0,.212),(.175*s,0,.398),(.275*s,0,.722),
                 (.21*s,0,.96),(0,0,1.137)]
            f.face(pts if s<0 else pts[::-1],0xbb8154 if s<0 else 0xd49358,'maple')
    tube(p,[(0,.029,0),(0,.032,0)],.147,0xb3784a,'maple',28)


def stage(p):
    f=p.yaw((18.015,0,0),-pi/2)
    f.box(0,.499,-2.446,19.761,.94,4.914,0x805337,'trim',bevel=.011)
    f.box(0,1.001,-2.406,19.863,.093,4.985,0xc79055,'birch',bevel=.007)
    for j in range(10):
        x=(j-4.5)*1.937
        f.box(x,.497,.024,1.89,.694,.045,0x784732,'trim',bevel=.009)
        f.rim(x,.497,.051,1.842,.655,.023,.024,0xa77249,'trim',.004)
        f.box(x,.497,.051,1.737,.562,.018,0x8d5236,'trim',bevel=.005)
        f.box(x,.497,.065,.113,.029,.018,0xbb9660,'brass',bevel=.003)
    f.box(0,.933,.079,19.827,.072,.069,0x9e6843,'trim',bevel=.006)
    f.box(0,1.021,.095,19.842,.018,.011,0xefe0ad,'enamel',bevel=.003)
    # Line the return behind the pleats so the stage stays enclosed even
    # looking upward from the court below the front rail.
    f.box(0,5.058,-4.497,19.884,8.14,.236,0x70432f,'batten')
    f.box(0,8.354,-2.169,19.911,.186,4.538,0x623329,'batten')
    for s in (-1,1):
        f.box(s*9.824,4.696,-2.388,.263,7.332,4.397,0x622f2e,'batten')
        for j in range(6):
            f.box(s*9.618,4.692,-.581-.706*j,.249,7.362,.693,0x7b3c3b,'fabric',bevel=.019)
    for j in range(91):
        x=(j-45)*.214
        f.box(x,4.739,-4.406,.202,7.427,.105,
              (0xba774b,0xb57248,0xbe8051,0xbf7a51)[j%4],'batten',grain='y',bevel=.002)
    # Original flag above the school lectern, pleated satin on the hanging rod.
    f.box(0,6.639,-3.875,2.976,.043,.055,0xab9059,'brass',bevel=.005)
    for s in (-1,1):
        tube(f,[(1.271*s,6.618,-3.875),(1.271*s,6.618,-4.398)],.018,0x8e8070,'metal')
    f.box(0,5.641,-3.846,2.81,1.854,.061,0xfffbee,'fabric',bevel=.002)
    tube(f,[(0,5.641,-3.819),(0,5.641,-3.811)],.514,0xc13939,'fabric',64)
    case(f,0,1.048,-1.18,1.564,1.228,.651,0x855034)
    f.box(0,1.689,-.787,.898,.291,.028,0x2f5756,'enamel',bevel=.005)
    print_card(f,0,1.689,-.771,.838,.151,(11,6,639,123))
    tube(f,[(-.559,2.273,-.991),(-.553,2.42,-1.019),(-.529,2.482,-1.065),
            (-.456,2.514,-1.126)],.011,0x425654,'metal')
    tube(f,[(-.487,2.504,-1.079),(-.417,2.539,-1.161)],.022,0x3d4d48,'fabric')
    for s in (-1,1):
        f.box(10.121*s,4.722,-1.106,.305,7.255,2.689,0x7a4632,'trim',bevel=.012)
        f.box(10.128*s,4.577,.229,.411,7.113,.166,0x814225,'trim',bevel=.009)
        for j in range(4):
            z=-.974
            x=(11.041-.294*j)*s
            h=.232*(j+1)
            f.box(x,h*.5+.018,z,.297,h,1.737,0x9a6740,'trim',bevel=.004)
            f.box(x,h+.018,z,.303,.025,1.755,0xd9a66f,'birch',bevel=.003)
            f.box(x+.121*s,h+.032,z,.028,.004,1.733,0xcbb277,'brass')
        # Full-height house curtains, caught back above the stairs.
        grid=[]
        for j in range(22):
            row=[]
            t=j/21
            for k in range(93):
                u=k/92
                a=u*18*pi+.27*sin(3*t)
                x=(7.512+2.458*u+.393*sin(pi*t)*(1-u))*s
                y=1.079+6.934*t+.027*sin(a)
                z=-.244+.139*cos(a)+.037*cos(a*.41+2*t)
                row.append(((x,y,z),.739+.218*cos(a)+.033*sin(t*4)))
            grid.append(row)
        f.patch(grid,0xb54c4a,'fabric',uv=lambda q:(q[0]*1.12,-q[1]*1.12))
        for t in (.018,.024):
            ring=[(x,y+t,z+.005) for (x,y,z),_ in grid[0]]
            tube(f,ring,.006,0xd5a452,'brass',6,False)
    f.box(0,8.13,-.145,20.462,.218,.674,0x774029,'trim',bevel=.013)
    grid=[]
    for k in range(7):
        row=[]
        t=k/6
        for j in range(297):
            u=j/296
            a=pi*32*u
            y=6.874+.215*cos(a)+t*(1.197-.215*cos(a))
            z=.124+.092*cos(4*a)+.044*cos(a+t*.5)
            row.append((((u-.5)*19.938,y,z),.793+.186*cos(a*4)+.069*cos(a)))
        grid.append(row)
    f.patch(grid,0x9d3741,'fabric',uv=lambda u:(u[0]*1.5,-u[1]*1.5))
    tube(f,[(x,y+.017,z+.017) for (x,y,z),_ in grid[0]],.018,GOLD,'brass',7,False)
    f.box(0,7.539,-.07,19.977,.863,.037,0x792c35,'fabric')


def bleachers(p):
    for j in range(6):
        x=-20.257+j*6.964
        left,right=max(-22.86,x-3.462),x+3.462
        x=(left+right)/2
        w=right-left
        for k in range(4):
            z=-12.062-k*.793
            y=.39+k*.607
            p.box(x,(y-.038)/2,z,w,y-.055,.796,0x8c5c40,'trim',bevel=.007)
            laminate(p,x,y-.039,z,w+.008,.078,.845,.019,0xc48b55,'birch',.006,3)
            p.box(x,y-.061,z+.423,w-.014,.017,.009,0xe1bf82,'brass',bevel=.002)
            if k:
                p.box(x,y-.347,z+.399,w-.027,.213,.012,0x523c30,'trim')
                for t in range(4):
                    p.box(x,y-.433+t*.056,z+.411,w-.061,.035,.026,0xa76e45,'batten',bevel=.003)
            for s in (-1,1):
                p.box(x+s*(w*.5-.048),y-.201,z+.408,.055,.359,.027,0x825133,'trim',bevel=.004)
            for t in range(5):
                p.box(x+(t-2)*w*.184,y-.071,z+.429,.181,.012,.006,0xb6a68c,'metal')
        # A few folded bench towels. All stay within the existing seating volume.
        if j in (1,3,4):
            towel=p.yaw((x+.7,.39,-12.1),j*.13)
            laminate(towel,0,.043,0,.45,.079,.28,.031,
                     0xebdec3 if j!=3 else 0x7ca0a1,'fabric',.012)
            for s in (-1,1):
                top(towel,.153*s,.083,0,.021,.251,0x6e9391,'fabric')


def gym_structure(p):
    # Tilt the actual long-span sheets, rather than a flat underside and an
    # independent painted gable. Purlins stay inside the pitch at both eaves.
    for s in (-1,1):
        f=p.tilt((0,9.669,7.976*s),s*.0724)
        f.box(0,0,0,47.88,.165,16.069,0x557875,'enamel')
        f.box(0,-.092,0,46.474,.028,15.781,0xe7e3d3,'acoustic')
        for j in range(49):
            f.box(-23.564+j*.982,.13,0,.061,.119,16.061,0x779388,'metal',bevel=.005)
        p.box(0,9.074,s*15.973,47.971,.433,.178,0x426967,'enamel',bevel=.008)
        p.box(0,8.891,s*16.058,47.959,.079,.188,0x8fa89b,'metal',bevel=.007)
        for k in range(9):
            z=.946+1.836*k
            p.box(0,10.105-.07254*z,s*z,46.353,.132,.089,0x78928e,'enamel',bevel=.004)
        # End walls and trimmed triangular gable returns.
        g=p.yaw((23.09*s,0,0),s*pi/2)
        g.box(0,4.51,0,31.744,9.046,.289,LIME,'wall')
        for q in (-1,1):
            zz=.108*q
            pts=[(-15.861,8.982,zz),(15.861,8.982,zz),(0,10.294,zz)]
            g.face(pts if q==1 else pts[::-1],0xe6e2d0,'wall')
        g.box(0,1.446,-.162,31.611,2.903,.083,0x9f7046,'trim')
        for j in range(126):
            x=(j-62.5)*.25
            g.box(x,1.459,-.214,.242,2.793,.026,
                  (0xbf814a,0xc98f5a,0xbd8452)[j%3],'batten',grain='y')
        for j in range(18):
            x=-14.329+j*1.686
            g.box(x,4.611,-.246,.097,8.984,.19,0xb4b9a9,'enamel')
        g.box(0,2.892,-.262,31.616,.105,.135,0x915d3e,'trim')
        for j in range(9):
            x=(j-4)*3.48
            g.box(x,4.483,.184,3.465,8.944,.091,0xe1ddcb,'wall',bevel=.007)
            for y in (.313,3.772,6.578,8.711):
                g.box(x,y,.241,3.469,.151,.07,0x8aa69e,'enamel',bevel=.009)
            if j%2==0:
                g.box(x,5.396,.248,2.433,.94,.066,0x4e6964,'enamel')
                g.rim(x,5.396,.307,2.487,1.004,.044,.086,ZINC,'metal',.006)
                for k in range(10):
                    g.tilt((x,4.982+k*.092,.299),-.32).box(0,0,0,2.412,.058,.113,0x718780,'enamel',bevel=.004)
        g.box(0,3.829,.292,31.622,.109,.122,JADE,'enamel',bevel=.005)
        g.box(0,.196,.252,31.688,.394,.174,0xa7a192,'terrazzo',bevel=.004)
    p.box(0,10.289,0,47.943,.241,.354,0x567e76,'enamel',bevel=.009)


def long_wall(p,s):
    f=p.yaw((0,0,s*15.713),0 if s>0 else pi)
    f.box(0,7.743,.033,46.503,2.721,.258,0xe1e2d7,'wall')
    f.box(0,3.841,.021,46.521,.327,.441,0xacb9b0,'enamel')
    f.box(0,6.471,.023,46.52,.164,.446,0x97aaa3,'enamel')
    f.box(0,8.711,.049,46.62,.153,.561,JADE,'enamel')
    f.box(0,6.19,-.406,46.324,.097,.815,0xbac7b9,'enamel')
    for k in range(3):f.box(0,6.289+.392*k,-.738,46.189,.04,.04,JADE,'enamel')
    for j in range(11):
        xx=-22.87+4.574*j
        f.box(xx,6.643,-.741,.055,1.046,.057,JADE,'enamel',bevel=.004)
        f.box(xx,4.576,.177,.186,9.042,.127,0xb4b8ac,'wall',bevel=.008)
        f.box(xx,3.842,.249,.209,.373,.061,0x678780,'enamel',bevel=.006)
        if j in (0,3,9,10):
            # The original cloister joins at x=86.048; no downpipe in its path.
            tube(f,[(xx,.127,.313),(xx,8.59,.313),(xx,8.717,.299),(xx,8.883,.193)],
                 .061,0x668582,'metal',14)
            for k in range(5):
                h=.61+1.881*k
                tube(f,[(xx,h,.313),(xx,h+.036,.313)],.073,JADE,'enamel')
    for j in range(10):
        xx=-20.583+4.574*j
        g=f.local((xx,0,0))
        # The twenty clear openings coincide with the original 4498 x 2399 panes.
        g.rim(0,5.18,0,4.577,2.479,.064,.136,JADE,'enamel',.006)
        g.rim(0,5.18,.067,4.459,2.361,.012,.026,ZINC,'metal',.002)
        for k in range(4):g.box((k-1.5)*.912,5.18,0,.036,2.396,.081,JADE,'enamel',bevel=.004)
        g.box(0,5.911,0,4.513,.05,.096,JADE,'enamel',bevel=.005)
        g.box(0,3.903,.135,4.526,.078,.367,0x75938e,'enamel',bevel=.005)
        g.box(0,6.436,.279,4.517,.081,.587,0x659084,'enamel',bevel=.005)
        g.box(0,6.421,-.268,4.518,.064,.07,0x94a19a,'metal')
        if j==6 and s==1:continue
        g.box(0,1.862,0,4.574,3.724,.297,0xdfdfd4,'wall')
        g.box(0,1.144,-.168,4.571,2.277,.048,0x7a533a,'trim')
        for k in range(24):
            g.box(-2.192+k*.1906,1.169,-.201,.186,2.171,.023,
                  (0xc7844b,0xb67c4f,0xc48952,0xc38755)[(k+3*j)%4],'batten',grain='y')
        for h in (.123,2.278):g.box(0,h,-.242,4.574,.092,.092,0x97643f,'trim')
        g.box(0,1.834,.156,4.428,3.579,.047,0xe6e0d2,'wall',bevel=.006)
        for k in range(16):
            g.box(0,.153+.214*k,.181,4.43,.013,.012,0xc0baa9,'terrazzo')
        for h in (.167,3.499):
            g.box(0,h,.209,4.476,.121,.13,0x668b83,'enamel',bevel=.006)
        if j in (0,3,8):
            g.box(0,.714,.19,1.451,.431,.032,SEAL,'metal')
            g.rim(0,.714,.219,1.504,.491,.029,.044,ZINC,'metal',.005)
            for k in range(5):
                g.box(0,.548+.081*k,.217,1.419,.041,.049,0x82958d,'enamel',bevel=.004)


def gym_door(p):
    f=p.local((6.861,0,15.715))
    f.box(0,3.031,0,4.574,1.328,.294,0xede8d6,'wall')
    f.box(0,2.401,.055,4.565,.091,.34,JADE,'enamel',bevel=.008)
    f.box(0,2.376,-.16,4.522,.052,.061,SEAL,'metal')
    f.box(0,.024,0,2.239,.017,.497,0x9f9b8b,'metal')
    for s in (-1,1):
        f.box(1.722*s,1.178,-.164,1.132,2.371,.146,JADE,'enamel',bevel=.007)
        f.box(1.723*s,1.457,-.239,.876,1.217,.029,0x6b968f,'enamel')
        # Both sides of the sliding pockets, keeping 86 mm clear for the
        # travelling stiles and their 73.5 mm-deep recessed pull.
        for side in (-1,1):
            f.box(1.112*s,1.188,.137*side,.217,2.374,.102,JADE,'enamel',bevel=.004)
            f.box(1.034*s,1.185,.091*side,.058,2.344,.017,SEAL,'rubber',bevel=.002)
            f.box(1.109*s,1.185,.187*side,.039,2.364,.029,0x91aaa1,'metal',bevel=.003)
        f.box(0,.034,.048*s,2.139,.007,.011,ZINC,'metal')
        f.box(1.731*s,1.177,.151,1.055,2.346,.081,0x88a49c,'enamel',bevel=.006)
        f.rim(1.731*s,1.464,.199,.933,1.253,.027,.047,JADE,'enamel',.004)
        f.box(1.731*s,1.464,.196,.879,1.167,.014,0x426561,'rubber')
        for k in range(12):
            g=f.tilt((1.731*s,.968+.09*k,.226),.885)
            g.box(0,0,0,.866,.016,.116,0x739a90,'enamel',bevel=.003)
            g.box(0,.001,.056,.862,.022,.016,0x99afa4,'metal',bevel=.003)
        for q in (-1,1):
            f.box(1.731*s+q*.429,1.464,.229,.024,1.197,.093,0x577d71,'enamel',bevel=.003)
            for h in (.895,2.023):rivet(f,1.731*s+q*.429,h,.277,.006)
    # Preserve the two different source signs including their original glyphs.
    d=parts('gymHall')
    x,y,z=d['centre'].T
    signs=(abs(x-6.861)<1.532)&(abs(y-2.818)<.49)&((z>15.898)|((z>15.383)&(z<15.505)))
    retain(p,d,signs[d['piece']],'print')
    f.box(0,2.818,.16,2.773,.625,.057,0x846648,'metal',bevel=.003)
    f.box(0,2.784,-.175,1.009,.331,.159,0x7c9692,'enamel')


def gym_truss(p,v):
    for s in (-1,1):
        # Flanged, bolted uprights and padded lower stays.
        p.box(0,4.664,15.474*s,.159,9.281,.263,0x9eb5ac,'enamel',bevel=.007)
        for k in (-1,1):
            p.box(0,4.623,15.474*s+.119*k,.312,9.152,.033,0x7f998e,'enamel',bevel=.005)
        laminate(p,0,.751,15.422*s,.512,1.446,.378,.037,0x51817a,'fabric',.009,4)
        for h in (.127,1.401):
            laminate(p,0,h,15.423*s,.517,.038,.382,.034,0x345d5b,'rubber',.004,4)
        tube(p,[(0,8.371,s*15.47),(0,9.417,s*13.04)],.081,JADE,'enamel',12)
        for h,w in ((9.211,.16),(10.133,.19)):
            p.tilt((0,h-.5675,s*7.8315),s*.072405).box(0,0,0,w,.144,15.724,
                                                    0x6e8d84,'enamel',bevel=.007)
        for j in range(10):
            z=j*1.566
            h=9.211-z*.07254
            if j or s>0:tube(p,[(0,h,s*z),(0,h+.921,s*z)],.03,0x7c988e,'enamel',9,False)
            tube(p,[(0,h+.92*(j%2),s*z),(0,h-.11+.92*(1-j%2),s*(z+1.566))],
                 .039,0x5a7b73,'enamel',10,False)
            if j%2==0:
                p.box(0,h+.029,s*z,.204,.238,.179,0x476766,'enamel',bevel=.008)
                for q in (-1,1):
                    tube(p,[(-.109,h+.019+q*.048,s*z),(.109,h+.019+q*.048,s*z)],.015,ZINC,'metal',8)
        p.box(0,8.299,15.374*s,.411,.333,.294,0x5a756c,'enamel',bevel=.012)


def gym_curtain(p):
    # The master faces the centre of the court. Half the curtain sets are
    # rotated pi for the opposite gallery, always keeping the drape inside.
    for s in (-1,1):
        grid=[]
        for j in range(16):
            t=j/15
            row=[]
            for k in range(57):
                u=k/56
                phase=10*pi*u+.37*sin(t*3.6)+.2*s
                x=(1.987-.457*u*(1-.134*sin(t*pi))) * s
                y=3.898+2.485*t+.015*sin(phase)*(.94-t)
                z=.245+.052*cos(phase)+.041*(1-t)
                row.append(((x,y,z),.798+.183*cos(phase)+.068*t))
            grid.append(row)
        p.patch(grid,0x6c9680,'fabric',uv=lambda u:(u[0]*1.42,u[1]*-1.42))
        tube(p,[(x,y+.061,z+.003) for (x,y,z),_ in grid[0]],.0038,0x537870,'fabric',5,False)
        tube(p,[(1.559*s,6.389,.29),(1.979*s,6.389,.29)],.021,0x849b96,'metal',8)
        for k in (-1,1):
            tube(p,[((1.733+k*.131)*s,6.389,.29),((1.733+k*.131)*s,6.426,.243)],
                 .015,0xa5b0aa,'metal',8)


def light(p,v):
    tube(p,[(0,-.041,0),(0,.645,0)],.047,0x658784,'enamel')
    tube(p,[(0,.582,0),(0,.644,0)],.103,0x739489,'metal',20)
    tube(p,[(0,-.094,0),(0,.097,0)],.132,0x76908b,'metal',20)
    for j in range(24):
        def at(i,y,r):
            a=i*pi/12
            return cos(a)*r,y,-sin(a)*r
        p.face([at(j,-.193,.343),at(j+1,-.193,.343),at(j+1,-.03,.131),at(j,-.03,.131)],
               0x5c827c,'enamel')
        p.face([at(j,-.193,.328),at(j,-.085,.083),at(j+1,-.085,.083),at(j+1,-.193,.328)],
               0xd9e5d8,'metal')
    tube(p,[(0,-.201,0),(0,-.178,0)],.341,ZINC,'metal',24,False)
    tube(p,[(0,-.227,0),(0,-.192,0)],.302,IVORY,'tube',24)
    for j in range(-2,3):
        w=(.294**2-(.106*j)**2)**.5
        tube(p,[(-w,-.233,.106*j),(w,-.233,.106*j)],.0052,SEAL,'metal',6,False)


def hoop(p,v):
    # Local +X faces the players. Hoop height is 3050 mm above the gym floor.
    f=p.yaw((0,0,0),pi/2)
    f.box(0,3.527,0,1.81,1.054,.061,0xf7f7ee,'enamel',bevel=.005)
    f.rim(0,3.527,.029,1.815,1.062,.033,.021,0x7b928b,'metal',.004)
    f.rim(0,3.325,.034,.631,.432,.041,.007,0xb34b37,'stripe',.001)
    f.box(0,2.992,-.001,1.859,.101,.151,0x406962,'rubber',bevel=.008)
    for q in (-1,1):
        f.box(q*.896,3.126,-.004,.051,.205,.12,JADE,'rubber',bevel=.006)
        f.box(.756*q,3.498,-.068,.063,1.087,.094,JADE,'enamel',bevel=.007)
        for h in (3.142,3.878):
            rivet(f,.755*q,h,.031,.011)
        # The hanging assembly bolts to the adjacent truss at local z=-.923.
        for z,w,h in ((-.13,.673,3.525),(-1.925,.942,6.399)):
            tube(f,[(q*w,h,z),(q*w,9.722,z)],.045,0x6a8982,'enamel',12)
            tube(f,[(q*w,9.615,z),(q*w,9.759,z)],.064,0x526b66,'metal')
        tube(f,[(q*.673,4.021,-.131),(q*.942,6.417,-1.925)],.042,0x83a29b,'enamel')
        tube(f,[(q*.673,8.331,-.131),(q*.942,9.718,-1.925)],.034,0x73938a,'enamel')
        f.box(q*.803,9.746,-1.01,.121,.135,2.087,JADE,'enamel',bevel=.006)
        for h in (4.036,6.416,8.29):
            tube(f,[(q*.673,h-.041,-.131),(q*.673,h+.046,-.131)],.058,SEAL,'metal')
        f.box(.09*q,3.074,.054,.049,.151,.038,0xd06a40,'enamel',bevel=.006)
        rivet(f,.09*q,3.123,.073,.0088)
        tube(f,[(q*.066,2.981,.082),(q*.122,3.044,.193)],.01,RED,'enamel')
    for h in (3.079,3.954,6.379,8.512):
        f.box(0,h,-.111,1.631,.077,.073,0x669186,'enamel',bevel=.005)
    f.box(0,3.046,.114,.138,.054,.166,RED,'enamel',bevel=.005)
    rim=[(.229*cos(k*pi/28),3.05,.383+.229*sin(k*pi/28)) for k in range(57)]
    tube(f,rim,.0113,0xdc4d28,'enamel',10,False)
    # Distinct loops link the rim to a tapered diamond knot net, with the
    # ends changing handedness at each row and a stitched last ring.
    def knot(i,j):
        a=2*pi*(i+.5*(j%2))/12
        r=(.225,.205,.18,.162,.149,.142,.146)[j]
        return (r*cos(a),3.035-.068*j,.383+r*sin(a))
    for k in range(12):
        a=pi*k/6
        tube(f,[(.229*cos(a),3.048,.383+.229*sin(a)),knot(k,0)],.0052,RED,'enamel',7)
        for j in range(6):
            for off in (0,1 if j%2 else -1):
                tube(f,[knot(k,j),knot(k+off,j+1)],.0039,IVORY,'net',6,False)
        tube(f,[knot(k,6),knot(k+1,6)],.0044,IVORY,'net',6,False)


def score(p,v):
    d=parts('scoreboard')
    x,y,z=d['centre'].T
    retain(p,d,((z>.133)&((y>.34)|(abs(y+.147)<.295)))[d['piece']],'print')
    p.box(0,0,-.031,5.751,2.253,.274,0x244049,'enamel',bevel=.023)
    p.rim(0,0,.107,5.677,2.185,.041,.057,0x91a29e,'metal',.007)
    for j in (-1,0,1):
        x=1.682*j
        p.box(x,-.146,.117,1.522,.842,.041,0x102633,'rubber',bevel=.009)
        p.rim(x,-.146,.132,1.531,.851,.021,.023,0x4e656c,'enamel',.003)
        for q in range(4):
            xx=x-.27+q*.18
            tube(p,[(xx,-.817,.098),(xx,-.817,.146)],.041,0x9b855e,'brass')
            tube(p,[(xx,-.817,.146),(xx,-.817,.157)],.026,0xf4be63,'ceramic')
    for s in (-1,1):
        p.box(s*1.379,0,-.333,.106,1.891,.47,0x71807b,'metal',bevel=.008)
        for t in (-1,1):
            rivet(p,s*2.78,t*1.04,.11,.019)
    p.box(0,-1.038,.124,4.919,.012,.007,0xb89559,'brass')


def bench(p,v):
    for j in range(5):
        laminate(p,0,.419,-.204+.088*j,1.918,.039,.081,.013,
                 0xcd9053,'birch',.003,3)
    for k in range(4):
        p.tilt((0,.595+k*.093,-.218-k*.015),-.159).box(0,0,0,1.888,.078,.037,
                                                      0xb37c4f,'trim',bevel=.006)
    for s in (-1,1):
        x=.726*s
        tube(p,[(x,-.013,.151),(x,.323,.149),(x,.357,.134),(x,.378,.079),
                (x,.378,-.17),(x,.406,-.207),(x,.917,-.289)],.023,JADE,'enamel',10)
        tube(p,[(x,-.013,-.196),(x,.388,-.173)],.023,JADE,'enamel',10)
        for z in (.151,-.196):
            tube(p,[(x,-.024,z),(x,.024,z)],.027,0x34434a,'rubber')
        for k in range(4):
            rivet(p,x,.595+k*.093,-.199-k*.015,.0067)


def orange(p,x,y,z):
    def xyz(a,b,r=.125):
        return x+cos(b)*r*cos(a),y+r*sin(b),z-cos(b)*r*sin(a)
    rows=[]
    for j in range(19):
        b=(j/18-.5)*(pi-.024)
        rows.append([(xyz(i*pi/14,b),.95+.081*sin(b)) for i in range(29)])
    p.patch(rows,0xd0763c,'leather')
    for q in (-1,1):
        tube(p,[xyz(k*pi/18,q*.322*cos(k*pi/9)+q*.445,.1253) for k in range(37)],
             .0025,0x52372c,'rubber',5,False)
    for angle in (0,pi/2):
        tube(p,[xyz(angle,k*pi/18,.1253) for k in range(37)],.0026,0x50312b,'rubber',5,False)


def ball_rack(p):
    f=p.local((13.171,0,13.941))
    laminate(f,0,.081,0,1.578,.071,1.237,.024,0x8aa29c,'enamel',.005)
    for s in (-1,1):
        for k in range(7):
            tube(f,[((k-3)*.252,.099,.606*s),((k-3)*.252,.487,.606*s)],.011,SEAL,'metal',8)
        for k in range(6):
            tube(f,[(.757*s,.094,(k-2.5)*.241),(.757*s,.481,(k-2.5)*.241)],.011,SEAL,'metal',8)
        f.box(0,.461,.606*s,1.541,.041,.054,JADE,'enamel',bevel=.005)
        f.box(.757*s,.461,0,.041,.041,1.217,JADE,'enamel',bevel=.005)
        for k in (-1,1):
            tube(f,[(.667*s,.04,.511*k),(.713*s,.04,.511*k)],.036,SEAL,'rubber')
    for j in range(9):
        x=-.459+.455*(j%3)
        z=-.377+.37*(j//3)
        b=f.yaw((x,.242,z),.84*j).tilt((0,0,0),j*.41)
        orange(b,0,0,0)


def assemble(scene):
    p=Frame()
    court(p)
    scene.send('GymCourt',p,[HALL])
    scene.placed['gymHall']=len(poses('gymHall'))
    for fn in (stage,bleachers,gym_structure,gym_door,ball_rack):
        p=Frame()
        fn(p)
        scene.send('Gym_'+fn.__name__,p,[HALL])
    p=Frame()
    long_wall(p,1)
    long_wall(p,-1)
    scene.send('GymSides',p,[HALL])
    p=Frame()
    gym_curtain(p)
    windows=poses('Glass4498x2399')
    assert len(windows)==20
    scene.send('GymCurtains',p,[(x,0,z,pi if z>-141 else 0) for x,y,z,a in windows])
    for name,fn in (('gymTruss',gym_truss),('sportsLight',light),('hoop',hoop),
                    ('scoreboard',score),('bench',bench)):
        scene.furnish(name,fn)
