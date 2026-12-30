"""Registered outdoor athletic facilities. Coordinates in metres, Y up."""
from math import pi, cos, sin, atan2, ceil
import random
import numpy as np
from workshop import PLAN, tone, Batch, Frame, tube, rivet, top, laminate, retain, poses
from wing import parts

TEAL=0x477578
MOSS=0x5b8787
STEEL=0x97a9a9
IRON=0x385255
GASKET=0x2d3c40
CREAM=0xfff8e7
BLUE=0x426b86
AMBER=0xe1ab53
LINEN=0xe5e1ca

R=PLAN['oval']['inside']
W=PLAN['oval']['lane']
L=PLAN['oval']['straight']
CX=PLAN['oval']['x']
CZ=PLAN['oval']['z']


def arc(p,r0,r1,y,c,key):
    """A complete lane or stripe. Consecutive bands share matching cut edges."""
    for s in (-1,1):
        a=pi if s<0 else 0.
        def xy(i,r):
            t=a+pi*i/192
            return r*cos(t),y,L*.5*s+r*sin(t)
        for i in range(192):
            pts=[xy(i,r0),xy(i+1,r0),xy(i+1,r1),xy(i,r1)] if r0>0 else [
                (0,y,s*L*.5),xy(i+1,r1),xy(i,r1)]
            p.face(pts,c,key)
        a0,b0=r0*s,r1*s
        p.face([(a0,y,-L*.5*s),(a0,y,L*.5*s),(b0,y,L*.5*s),(b0,y,-L*.5*s)],c,key)


def athletic(p,v):
    # Inside lane measured on its 300 mm line. Keep all 8 starts, relay marks,
    # painted lane numerals, penalty boxes and the exact soccer pitch anchors.
    assert abs(L*2+2*pi*(R+.3)-400)<.0001 and W==1.22
    arc(p,0,R,.021,0x83a66e,'turf')
    shades=(0xbb6851,0xbd6d55,0xbb674f,0xb9624c,0xbc6a54,0xbf6b53,0xb96952,0xc37158)
    for j in range(9):
        r=R+W*j
        arc(p,r,r+.062,.024,CREAM,'lane')
        if j<8:
            # The paint and rubber meet edge to edge at a common height.
            arc(p,r+.062,r+W,.024,shades[j],'track')
    arc(p,R+8*W+.062,46.361,.024,0xad6048,'track')
    # Staggered mower passes. The grass is cut in alternating directions
    # rather than painted over with a 100 m repeating colour map.
    for k in range(18):
        z=-48.79+5.74*k
        c=(0x89aa6e,0x8aae72,0x86a76e,0x92b373)[k%4]
        for j in range(4):
            x=(j-1.5)*15.5
            top(p,x,.031,z,15.5,5.74,c,'turf',(.173*k,.439*k),along=bool(k%2),
                shade=[.988,.987,1.006,1.007] if k%2 else [1.007,1.006,.987,.988])
    d=parts('athletics')
    y=d['centre'][d['piece'],1]
    markers=(y>.036)&(y<.056)
    assert markers.sum()==3112
    # A running track marking is paint, not a hovering plate. Keep the
    # original numbers and x/z extent but seat each piece at its substrate.
    points=d['p']
    track=abs(points[:,0])>R
    points[track,1]=.025+.19*(points[track,1]-.048)
    # Reduce the height of the pitch paint without changing its winding.
    points[~track,1]=.0313+.143*(points[~track,1]-.033)
    retain(p,d,markers,'lane')


def pavers(p,d):
    # The 14 original pedestrian paths overlap at T junctions. Partition by
    # edge coordinates first, then cut the same stone bond through each cell.
    paths=[(float(a[0]),float(a[2]),float(b[0]),float(b[2]),float(b[1]))
           for a,b in zip(d['lo'],d['hi']) if b[1]<.023]
    assert len(paths)==14
    xs=sorted({x for a,b,c,e,h in paths for x in (a,c)})
    zs=sorted({z for a,b,c,e,h in paths for z in (b,e)})
    colours=(0xc0b9aa,0xc1b8a7,0xbbb6a5,0xbeb7a8,0xc4bcaa)
    for x,x1 in zip(xs,xs[1:]):
        for z,z1 in zip(zs,zs[1:]):
            h=max((h for a,b,c,e,h in paths if a<=x and x1<=c and b<=z and z1<=e),default=0.)
            if not h:continue
            top(p,(x+x1)*.5,h-.002,(z+z1)*.5,x1-x,z1-z,0x827f75,'grit')
            for iz in range(int(z//.563),ceil(z1/.563)):
                a,b=max(z,iz*.563+.004),min(z1,(iz+1)*.563-.004)
                if b-a<.001:continue
                shift=.364*(iz%2)
                for ix in range(int((x-shift)//.728),ceil((x1-shift)/.728)):
                    lo,hi=max(x,ix*.728+shift+.004),min(x1,(ix+1)*.728+shift-.004)
                    if hi-lo<.001:continue
                    tint=colours[(ix*13+iz*17+(ix*iz)%11)%len(colours)]
                    top(p,(lo+hi)/2,h,(a+b)/2,hi-lo,b-a,tint,'grit',(ix*.836,iz*.613))


def drains(p):
    radius=46.47
    h=pi*radius
    loop=2*(h+L)
    def at(u):
        u%=loop
        if u<h:
            a=pi+u/radius
            return radius*cos(a),radius*sin(a)-L/2
        if u<h+L:return radius,-L/2+u-h
        if u<2*h+L:
            a=(u-h-L)/radius
            return radius*cos(a),L*.5+radius*sin(a)
        return -radius,L*.5-(u-2*h-L)
    # 446 precast sections, 149 open drain channels with six raised ribs each.
    # Coordinates are the same centreline as the old registered roadOval.
    for j in range(446):
        w=loop/446
        ax,az=at(j*w-w*.5)
        bx,bz=at(j*w+w*.5)
        f=p.yaw(((ax+bx)*.5,0,(az+bz)*.5),atan2(az-bz,bx-ax))
        c=(0xc1bdaf,0xb9b8a9,0xb1ae9f)[j%3]
        f.box(0,.005,0,w-.008,.042,.269,c,'grit')
        for s in (-1,1):top(f,0,.027,.12*s,w-.017,.013,0x979a93,'grit')
        if j%3:continue
        top(f,0,.027,0,.522,.191,0x37464c,'rubber')
        for k in range(6):
            x=(k-2.5)*.082
            f.box(x,.028,0,.039,.004,.188,0x869092,'metal')
        for s in (-1,1):
            f.box(0,.028,.094*s,.522,.005,.015,IRON,'metal')
            for z in (-.061,.061):top(f,.247*s,.029,z,.014,.014,STEEL,'metal')


def jumps(p):
    # Keep the graduation ticks. A raked, shallow landing pit seats inside
    # the timber outer curb instead of a stack of crossing opaque rectangles.
    d=parts('roadOval')
    y=d['centre'][d['piece'],1]
    keep=(y>.0315)&(y<.039)|(y>.046)
    retain(p,d,keep,'lane')
    retain(p,d,(abs(y-.029)<.00001)|(abs(y-.031)<.00001),'track')
    cx,cz=21.614,-61.413
    rng=random.Random(578)
    for s in (-1,1):
        p.box(cx,.03,cz+s*1.655,9.266,.025,.111,0x9f886d,'trim',bevel=.003)
        p.box(cx+4.579*s,.03,cz,.108,.025,3.194,0x937a64,'trim',bevel=.003)
        for j in range(17):
            x=cx+(j-8)*.552
            tube(p,[(x,.0425,cz+s*1.655),(x,.044,cz+s*1.655)],.013,0x6f6b60,'metal',7)
    rows=[]
    for k in range(121):
        z=cz+1.604-k*3.208/120
        row=[]
        for j in range(56):
            x=cx-4.533+j*9.066/55
            rake=sin(k*pi*.836+j*.081)*.0017
            y=.041+rake+.0022*sin(j*.49-k*.086)+rng.uniform(-.0018,.0018)
            row.append(((x,y,z),.992+4*rake+rng.uniform(-.061,.041)))
        rows.append(row)
    p.patch(rows,0xe5c997,'track',uv=lambda pt:(pt[0]*1.691,-pt[2]*1.691))


def surface(scene):
    d=parts('roadOval')
    pos=poses('roadOval')
    assert pos==poses('athletics')==[(CX,0,CZ,0)]
    scene.furnish('athletics',athletic)
    scene.placed['roadOval']=1
    for name,fn in (('FieldWalk',lambda p:pavers(p,d)),('FieldDrains',drains),('FieldJumps',jumps)):
        p=Frame()
        fn(p)
        scene.send(name,p,pos)


def goal(p,v,practice=False):
    """Folded aluminium uprights with hemp cord perimeter and knitted mesh."""
    h,half,depth,nx,ny=(1.961,1.504,1.711,22,13) if practice else (2.413,3.66,1.879,56,16)
    r=.046 if practice else .056
    colour=0xe0dfc9
    def cable(x,y,z,y1,z1,r=.0051):
        tube(p,[(x,y,z),(x,y1,z1)],r,colour,'net',5,False)
    def behind(t):
        if practice:return .093+(h-.105)*t,-depth+(depth-.076)*t
        return .059+2.077*t,-depth+.742*t
    def vertex(i,j):
        u=i/nx
        x=(2*u-1)*half
        sag=sin(pi*u)
        if j<=ny:
            y,z=behind(j/ny)
            z-=.156*sag*sin(pi*j/ny)
        else:
            f=(j-ny)/8
            y=2.136+.268*f
            z=-1.137+1.124*f
            y-=.035*sag*sin(pi*f)
        return x,y-.069*sag*sin(pi*j/(ny if practice else ny+8)),z
    for s in (-1,1):
        x=half*s
        tube(p,[(x,-.004,0),(x,h+.029,0)],r,CREAM,'enamel',18)
        for a,b in ((.001,.159),(h-.134,h-.037)):
            tube(p,[(x,a,0),(x,b,0)],r+.006,0xe9e8db,'enamel',16)
            rivet(p,x,(a+b)*.5,r+.005,.007)
        p.box(x,.027,-.044,.178,.051,.266,STEEL,'metal',bevel=.007)
        tube(p,[(x,.065,-.021),(x,.069,-depth-.031)],.04,0x9aa6a3,'metal',12)
        if practice:
            tube(p,[(x,.069,-depth),(x,h-.023,-.041)],.04,LINEN,'enamel',12)
            tube(p,[(x-.061,.104,-1.54),(x+.061,.104,-1.54)],.089,GASKET,'rubber',16)
            tube(p,[(x-.069,.104,-1.54),(x+.069,.104,-1.54)],.037,STEEL,'metal',10)
        else:
            tube(p,[(x,.067,-depth),(x,2.144,-1.137)],.036,LINEN,'enamel',12)
            tube(p,[(x,2.143,-1.137),(x,h-.03,0)],.036,LINEN,'enamel',12)
            for j in range(1,8):
                f=j/8
                cable(x,.07,-depth*f,h-.268*f,-1.137*f)
        for j in range(1,ny+1):
            y,z=behind(j/ny)
            cable(x,y,-.04,y,z)
        if practice:
            for j in range(1,11):
                f=j/11
                cable(x,.077,-depth*f,h-(h-.094)*f,-depth*f)
    for y,z in ((.069,-depth),(h,0)):
        tube(p,[(-half-r*.62,y,z),(half+r*.62,y,z)],r,CREAM if z==0 else STEEL,'enamel',16)
    rows=ny if practice else ny+8
    for i in range(1,nx):
        path=[vertex(i,j) for j in range(rows+1)]
        tube(p,path,.0051,colour,'net',5,False)
    for j in range(1,rows):
        path=[vertex(i,j) for i in range(nx+1)]
        tube(p,path,.0052,colour,'net',5,False)


def tray(p,x,y,z,w,d,c,back):
    """Injection-moulded shell, rolled edge and shallow centre depression."""
    # u traces the shell from top back to downturned nose, v follows the row.
    rows=[]
    for q in (-1.,-.91,-.625,0.,.625,.91,1.):
        pts=[]
        edge=q**4
        for t,h,shade in ((-.97,back,.89),(-.934,back*.444,.881),
                (-.886,.029,.846),(-.803,.009,.803),(-.56,0,.91),(.49,0,1),
                (.87,-.007,1.),(.982,-.021,.963),(.99,-.063,.844),(.951,-.074,.793)):
            pts.append(((x+q*w*.5,y+h+edge*.011,z+t*d*.5*(1-.105*edge)),shade+.055*edge))
        rows.append(pts)
    p.patch(rows,c,'enamel')
    # A matching reverse shell supports the tray and gives a thick rolled rim.
    reverse=[[((a,b-.014,r-.012),s*.843) for (a,b,r),s in row[::-1]] for row in rows]
    p.patch(reverse,c,'enamel')
    for edge in (0,-1):
        tube(p,[(a,b-.006,r-.006) for (a,b,r),s in rows[edge]],.0094,c,'enamel',6,False)
        tube(p,[(a,b-.006,r-.006) for (a,b,r),s in [row[edge] for row in rows]],.0094,c,'enamel',6,False)


def fieldstand(p,v):
    for j in range(4):
        z=-j*.761
        y=.294+j*.306
        p.box(0,y*.5-.021,z,7.811,y+.042,.761,0xb6b5aa,'grit',bevel=.004)
        p.box(0,y-.064,z+.372,7.823,.094,.064,0x9b9f9b,'grit',bevel=.005)
        p.box(0,y-.019,z+.375,7.818,.028,.048,0xd7c58c,'lane',bevel=.004)
        p.box(0,y+.025,z+.076,7.664,.054,.234,IRON,'enamel')
        for k in range(13):
            x=-3.557+k*.591
            colour=(0x79a6a2,0x70a1a3,0x6d9b9f,0x527f84)[j]
            tray(p,x,y+.092,z+.046,.526,.439,colour,.163)
            for t in (-1,1):
                p.box(x+t*.174,y+.058,z+.067,.041,.059,.305,STEEL,'metal')
                tube(p,[(x+t*.174,y+.09,z+.031),(x+t*.174,y+.097,z+.031)],.01,STEEL,'metal',7)
    for s in (-1,1):
        x=s*3.854
        p.box(x,1.871,-2.767,.134,3.774,.164,0x708f8a,'enamel',bevel=.007)
        for k in (-1,1):
            p.box(x+.064*k,1.864,-2.767,.041,3.717,.207,TEAL,'enamel')
        p.box(x,.193,-2.772,.363,.405,.373,0xc5c2b6,'grit',bevel=.008)
        tube(p,[(x,2.597,-2.767),(x,3.768,-.381)],.054,TEAL,'enamel')
        p.box(x,2.572,-2.672,.172,.246,.089,IRON,'metal',bevel=.009)
        rivet(p,x,2.51,-2.63,.014)
        rail=[(x,.304,.269),(x,1.098,.269),(x,1.159,.228),(x,2.073,-2.231),
              (x,2.124,-2.428),(x,2.124,-2.767)]
        tube(p,rail,.029,TEAL,'enamel',10)
        for j in (1,2,3):
            z=.181-j*.761
            tube(p,[(x,.29+j*.306,z),(x,1.172-(z-.205)*.379,z)],.022,TEAL,'enamel')
        p.tilt((x,3.733,-.957),-.061).box(0,0,0,.115,.149,4.671,MOSS,'enamel',bevel=.005)
    for h in (1.524,1.848,2.132):
        tube(p,[(-3.854,h,-2.759),(3.854,h,-2.759)],.023,TEAL,'enamel',10)
    for j in (-1,0,1):p.box(j*1.884,1.689,-2.754,.062,.93,.072,TEAL,'enamel')
    roof=p.tilt((0,3.841,-.921),-.061)
    roof.box(0,0,0,7.967,.087,4.729,0x527774,'enamel',bevel=.005)
    roof.box(0,-.058,0,7.919,.031,4.689,0xb1c6b8,'enamel')
    for j in range(22):
        roof.box((j-10.5)*.372,.072,0,.057,.072,4.73,0x688f89,'enamel',bevel=.004)
    for z in (-2.308,-.944,.385,1.629,2.281):
        roof.box(0,-.126,z,7.977,.114,.084,MOSS,'enamel',bevel=.004)
    roof.box(0,-.051,2.369,7.99,.229,.076,TEAL,'enamel',bevel=.006)
    roof.box(0,-.012,2.409,7.958,.031,.012,0xe6d29b,'enamel')
    roof.box(0,-.078,-2.361,7.993,.153,.145,TEAL,'enamel',bevel=.008)


def dugout(p,v):
    def arch(x,k):
        a=k*pi/44
        return x,1.163+.916*sin(a),.236-.91*cos(a)
    for j in range(5):
        x=(j-2)*1.713
        if j%2==0:
            p.box(x,.622,-.683,.079,1.193,.072,TEAL,'enamel',bevel=.008)
            p.box(x,.035,-.683,.233,.07,.228,IRON,'metal',bevel=.007)
        tube(p,[arch(x,k) for k in range(23)]+[(x,2.073,.897)],.038,MOSS,'enamel')
    for j in range(4):
        x=(j-1.5)*1.713
        p.box(x,.632,-.689,1.711,1.197,.047,0x83a6a4,'enamel',bevel=.004)
        for k in range(4):p.box(x,.172+k*.293,-.663,1.704,.013,.016,0xa5bcaf,'enamel')
        for start,end in ((0,14),(14,22)):
            c=0x749b9b if start==0 else 0xc6d6c8
            rows=[[(arch(x+u,k),.879+k*.006) for k in range(start,end+1)] for u in (.8565,-.8565)]
            p.patch(rows,c,'enamel')
            inner=[[((a,b-(b-1.163)*.024,d+(.236-d)*.024),t) for (a,b,d),t in row[::-1]]
                   for row in rows]
            p.patch(inner,tone(c,.868),'enamel')
    p.box(0,2.078,.567,6.984,.037,.673,0xc8d9d2,'enamel')
    p.box(0,2.061,.912,7.061,.153,.076,TEAL,'enamel',bevel=.007)
    p.box(0,2.082,.953,7.021,.053,.012,0xe6ce8b,'enamel')
    for x in (-3.398,3.398):
        tube(p,[(x,.028,.715),(x,.705,.715),(x,.791,.695),(x,.833,.627),(x,.833,-.677)],
             .035,TEAL,'enamel')
        for z in (-.63,.716):
            p.box(x,.022,z,.169,.051,.189,IRON,'metal',bevel=.006)
    for j in range(8):
        x=-2.751+j*.791
        tray(p,x,.504,.119,.674,.571,0x4f878b if j%2 else 0x45787f,.463)
        for z in (-.068,.296):
            tube(p,[(x,-.011,z),(x,.449,z)],.047,IRON,'metal')
            tube(p,[(x,-.009,z),(x,.038,z)],.082,GASKET,'rubber')
            p.box(x,.45,z,.463,.056,.09,IRON,'metal',bevel=.005)



def hopper(p,c,key,h0,h1,r0,r1,n=18):
    """Turned shell. Use a different profile each side of the pole shoulder."""
    rows=[]
    for h,r in ((h0,r0),(h1,r1)):
        rows.append([((r*cos(2*pi*i/n),h,-r*sin(2*pi*i/n)),.94+.06*(h==h1)) for i in range(n+1)])
    p.patch(rows,c,key)


def pole(p,v):
    tube(p,[(0,-.021,0),(0,.068,0)],.188,IRON,'metal',16)
    tube(p,[(0,.058,0),(0,.382,0)],.139,TEAL,'enamel',16)
    hopper(p,MOSS,'enamel',.362,.421,.147,.088)
    hopper(p,IRON,'enamel',.394,3.863,.089,.047)
    for h in (.16,.352,3.765):
        r=.151 if h<1 else .089
        tube(p,[(0,h,0),(0,h+.023,0)],r,STEEL,'metal',16)
    tube(p,[(0,3.841,0),(0,3.931,0)],.277,TEAL,'enamel',16)
    hopper(p,0xfff1d6,'flood',3.903,4.348,.239,.291,12)
    tube(p,[(0,4.335,0),(0,4.366,0)],.385,IRON,'enamel',12)
    hopper(p,TEAL,'enamel',4.353,4.587,.408,.054,12)
    tube(p,[(0,4.579,0),(0,4.631,0)],.055,STEEL,'metal')
    for k in range(6):
        f=p.yaw((0,0,0),k*pi/3)
        tube(f,[(.244,3.872,0),(.292,4.352,0)],.02,IRON,'metal',8)
        tube(f,[(.398,4.361,0),(.063,4.586,0)],.009,MOSS,'enamel',6)
        tube(f,[(.161,.068,0),(.161,.082,0)],.012,STEEL,'metal',6)
    p.box(0,.247,.136,.104,.151,.018,IRON,'metal',bevel=.004)
    rivet(p,0,.292,.147)


def tower(p,v):
    tube(p,[(0,-.039,0),(0,.496,0)],.611,0xa6a79a,'grit',24)
    for j in range(12):
        f=p.yaw((0,0,0),j*pi/6)
        tube(f,[(.427,.54,0),(.427,.612,0)],.029,IRON,'metal',6)
    tube(p,[(0,.491,0),(0,.551,0)],.494,STEEL,'metal',24)
    hopper(p,0x818f90,'metal',.533,15.915,.291,.143)
    for h in (1.1,5.956,10.563,13.554,15.853):
        r=.311-.009*h
        tube(p,[(0,h,0),(0,h+.093,0)],r,0x586969,'metal',18)
    p.box(0,.927,.273,.337,.494,.166,STEEL,'metal',bevel=.009)
    p.rim(0,.927,.357,.299,.461,.022,.024,IRON,'metal',.003)
    rivet(p,.099,1.069,.357,.014)
    for s in (-1,1):
        p.box(.251*s,7.477,-.346,.046,12.838,.048,STEEL,'metal',bevel=.006)
        for j in range(8):
            p.box(s*.19,1.206+j*1.745,-.241,.135,.055,.229,IRON,'metal')
    for j in range(43):
        y=1.321+j*.301
        tube(p,[(-.262,y,-.347),(.262,y,-.347)],.018,0x7b908e,'metal',7)
    p.box(0,13.949,-.312,3.854,.097,1.074,0x697d7b,'metal')
    for q in (-1,0,1):
        p.box(q*1.832,14.511,-.816,.067,1.179,.064,STEEL,'metal')
        if q:
            tube(p,[(0,13.029,-.122),(q*1.462,13.955,-.417)],.048,IRON,'metal')
    for y in (14.526,15.083):p.box(0,y,-.821,3.754,.043,.044,STEEL,'metal')
    for j in range(2):
        h=14.69+j*.749
        p.box(0,h-.033,.064,3.686,.125,.151,IRON,'metal')
        for k in range(-2,3):
            f=p.tilt((k*.743,h,.143),.491)
            tube(f,[(0,0,-.19),(0,0,.037)],.228,STEEL,'metal',16)
            tube(f,[(0,0,.027),(0,0,.293)],.326,0x899b9b,'metal',20)
            tube(f,[(0,0,.273),(0,0,.326)],.349,IRON,'enamel',20)
            tube(f,[(0,0,.324),(0,0,.331)],.305,0xeee9cf,'flood',20)
            for s in (-1,1):
                tube(f,[(.297*s,0,.084),(.352*s,0,.084)],.057,MOSS,'metal',10)
                f.box(.319*s,0,-.041,.029,.061,.331,IRON,'metal')
                f.box(0,.097*s,.338,.547,.015,.012,0x98a7a4,'metal')
    tube(p,[(0,15.917,0),(0,16.547,0)],.021,STEEL,'metal')


def mat(p,v):
    laminate(p,0,.099,0,6.118,.198,3.739,.046,0x334d67,'fabric',.016)
    for j in range(4):
        x=(j-1.5)*1.509
        laminate(p,x,.42,0,1.497,.594,3.679,.063,
                 0x427393 if j%2 else 0x3e6d92,'fabric',.022)
        for s in (-1,1):
            f=p.yaw((x,0,s*1.838),pi if s<0 else 0)
            f.box(0,.421,.012,.364,.071,.023,0x233c4a,'fabric',bevel=.005)
            for q in (-1,1):
                h=.441
                f.box(q*.191,h,.013,.046,.137,.031,0x283d51,'fabric',bevel=.004)
                rivet(f,q*.191,.481,.028)
            tube(f,[(-.183,.423,.021),(-.157,.423,.031),(-.139,.418,.06),
                    (.14,.418,.06),(.158,.423,.031),(.182,.423,.021)],.014,0x223a46,'fabric',8)
    laminate(p,0,.766,0,6.142,.149,3.705,.064,0x6497ae,'fabric',.019)
    for s in (-1,1):
        for y,c in ((.166,0x344758),(.651,LINEN),(.748,0x466b80)):
            p.box(0,y,1.85*s,6.085,.031,.033,c,'fabric',bevel=.004)
        tube(p,[(-3.02,.827,1.844*s),(3.02,.827,1.844*s)],.009,0x51889a,'fabric',8)
        x=s*2.072
        laminate(p,x,.071,2.103,.347,.141,.571,.044,STEEL,'metal',.008)
        p.box(x,1.267,2.087,.079,2.433,.091,CREAM,'enamel',bevel=.004)
        p.box(x,1.258,2.081,.022,2.42,.139,STEEL,'metal')
        for j in range(17):
            p.box(x,.751+j*.101,2.146,.051 if j%5 else .072,.013,.016,IRON,'metal')
        p.box(x,1.248,2.167,.121,.058,.119,IRON,'enamel',bevel=.005)
        tube(p,[(x-.073,1.248,2.175),(x+.073,1.248,2.175)],.018,STEEL,'metal')
    p.box(0,.466,1.852,1.21,.179,.018,0x325475,'fabric',bevel=.006)
    d=parts('landingMat')
    x,y,z=d['centre'].T
    retain(p,d,((z>1.859)&(y>.3)&(y<.589)&(abs(x)<.581))[d['piece']],'print')
    tube(p,[(-2.184,1.302,2.183),(2.184,1.302,2.183)],.021,AMBER,'enamel')
    for x in (-2.061,-1.873,0,1.873,2.061):
        tube(p,[(x-.061,1.302,2.183),(x+.061,1.302,2.183)],.022,0xc94039,'enamel')


def pins(p,v):
    d=parts('distancePins')
    retain(p,d,(d['centre'][d['piece'],2]>.04),'print')
    for j in range(6):
        x=(j-2.5)*1.351
        p.box(x,.137,0,.363,.265,.076,0xf7efdb,'enamel',bevel=.006)
        for s in (-1,1):
            tube(p,[(x+s*.133,-.008,-.096),(x+s*.133,.243,-.048),
                    (x+s*.133,.265,-.029),(x+s*.133,.253,.013)],.011,IRON,'metal',8)
            rivet(p,x+s*.137,.208,.039,.005)
    p.box(.121,.058,-.243,1.281,.052,.079,0x825938,'trim',bevel=.004)
    for j in range(12):
        p.box(-.464+j*.105,.034,-.182,.018,.069,.144,0x9f865c,'birch',bevel=.003)
    tube(p,[(.123,.049,-.244),(.123,.04,-2.718)],.023,0x996c40,'trim')
    tube(p,[(.123,.049,-.249),(.123,.049,-.371)],.028,STEEL,'metal')


def marker(p,v):
    laminate(p,0,.012,0,.322,.051,.333,.027,GASKET,'rubber',.004,4)
    for k,(a,b) in enumerate(zip((.037,.181,.242,.317,.386),(.181,.242,.317,.386,.517))):
        hopper(p,0xe76132 if k%2==0 else CREAM,'rubber' if k%2==0 else 'stripe',
               a,b,.137-(a-.037)*.227,.137-(b-.037)*.227,24)
    for y,r,h in ((.049,.143,.018),(.511,.032,.013)):
        tube(p,[(0,y-.5*h,0),(0,y+.5*h,0)],r,0xc3502d,'rubber',24)
    tube(p,[(0,.515,0),(0,.519,0)],.018,0x6c352b,'rubber',16)


def cart(p,v):
    for s in (-1,1):
        p.box(0,.224,.939*s,1.29,.082,.053,0x447384,'enamel',bevel=.005)
        p.box(.612*s,.224,0,.067,.062,1.962,0x346176,'enamel',bevel=.005)
        p.box(.553*s,.252,0,.113,.029,1.932,0xb68552,'birch',bevel=.004)
        for q in (-1,1):
            x,z=.456*q,.788*s
            tube(p,[(x-.039,.095,z),(x+.039,.095,z)],.099,GASKET,'rubber',16)
            tube(p,[(x-.047,.095,z),(x+.047,.095,z)],.058,STEEL,'metal',12)
            tube(p,[(x-.063,.095,z),(x+.063,.095,z)],.021,IRON,'metal',10)
            for k in (-1,1):p.box(x+k*.052,.153,z,.015,.149,.049,STEEL,'metal',bevel=.003)
            p.box(x,.211,z,.167,.058,.183,TEAL,'metal',bevel=.004)
            p.box(.612*q,.574,.934*s,.036,.742,.046,0x41697c,'enamel',bevel=.004)
        tube(p,[(-.61,.903,.931*s),(-.61,.986,.931*s),(-.564,1.02,.931*s),
                (.564,1.02,.931*s),(.61,.986,.931*s),(.61,.903,.931*s)],.022,BLUE,'enamel')
    for j in range(10):
        z=.837-.135*j
        for s in (-1,1):
            x=.55*s
            p.box(x,.291,z,.038,.053,.119,STEEL,'metal')
            p.box(x,.562,z,.051,.541,.049,0x3e6c7c,'enamel')
            p.box(x,.989,z,.035,.306,.035,STEEL,'metal')
            p.box(x,.84,z,.058,.075,.061,0xe1e5d8,'enamel')
            rivet(p,x,.844,z+.031,.005)
        p.box(0,1.112,z,1.204,.082,.035,CREAM,'enamel',bevel=.005)
        for x in (-.368,0,.368):p.box(x,1.112,z,.193,.0825,.038,0x33445b,'enamel',bevel=.002)


def assemble(scene):
    surface(scene)
    margins(scene)
    for name,builder in (('goalNet',goal),('fieldStand',fieldstand),('dugout',dugout),
                         ('lamp',pole),('spotTower',tower),('landingMat',mat),('distancePins',pins),
                         ('trackMarker',marker),('hurdleCart',cart)):
        scene.furnish(name,builder)
    scene.furnish('smallGoal',goal,1,True)



def margins(scene):
    """Cut the grass backing below the annex, stand paths and the old gate.
    Follows the same -2.5 mm datum as the front lawn at the north cloister.
    """
    exclusions=[(53.97,-157.403,100.53,-125.617),(132.48,-57.101,138.897,-43.427)]
    for name,ox,oz,count in (('campusPaving',0,0,15),('roadOval',CX,CZ,14)):
        d=parts(name)
        at=np.argsort(d['centre'][:,1])[:count]
        for j in at:
            x,_,z=d['lo'][j]
            a,_,b=d['hi'][j]
            exclusions.append((float(x)+ox,float(z)+oz,float(a)+ox,float(b)+oz))
    # The eastern sports fence, two school walks and the tennis chain-link
    # edges bound these two strict plots. No grass is placed on the town road.
    plots=((115.14,-218.934,232.05,-37.162),(51.128,-166.071,115.14,-107.208))
    for number,(x0,z0,x1,z1) in enumerate(plots):
        def knots(lo,hi,cuts):
            q=sorted({lo,hi}|{float(t) for t in cuts if lo<t<hi})
            return np.r_[np.concatenate([np.linspace(a,b,int(ceil((b-a)/.758)),endpoint=False)
                                          for a,b in zip(q,q[1:])]),hi]
        xx=knots(x0,x1,[v for q in exclusions for v in q[0::2]])
        zz=knots(z0,z1,[v for q in exclusions for v in q[1::2]])
        xa=(xx[:-1]+xx[1:])[None,:]*.5
        za=(zz[:-1]+zz[1:])[:,None]*.5
        keep=np.hypot(xa-CX,np.maximum(0,abs(za-CZ)-L*.5))>45.885
        for a,b,c,d in exclusions:
            keep&=~((xa>a)&(xa<c)&(za>b)&(za<d))
        iz,ix=np.where(keep)
        n=len(xx)
        first=iz*n+ix
        triangles=first[:,None,None]+np.array([[0,n,1],[1,n,n+1]])
        used,index=np.unique(triangles.ravel(),return_inverse=True)
        x,z=xx[used%n],zz[used//n]
        t=.31*np.sin(.751*x+.518*z)+.27*np.cos(.441*x-.571*z)+.19*np.sin(1.615*x+.955*z)
        light=1+.041*np.cos(x*1.497+.3*z)+.058*t+.041*np.sin(.239*x-.17*z)
        soil=np.zeros_like(x)
        for name,px,_,pz,a in PLAN['items']:
            if not (x0-3<px<x1+3 and z0-3<pz<z1+3):continue
            if not (name.startswith('tree') or name in ('spotTower','bench','lamp')):continue
            near=(abs(x-px)<3)&(abs(z-pz)<3)
            dx,dz=x[near]-px,z[near]-pz
            if name=='bench':
                r=(dx*cos(a)-dz*sin(a))**2*.75+(dz*cos(a)+dx*sin(a))**2*1.13
            else:r=dx*dx+dz*dz
            light[near]-=.261*np.exp(-.824*r)
            soil[near]=np.maximum(soil[near],.852*np.exp(-r))
        soil=soil[:,None]
        green=np.array([.215,.337,.128])+t[:,None]*np.array([.027,.037,-.013])
        col=light[:,None]*((1-soil)*green+soil*np.array([.319,.26,.152]))
        h=x*0-.0025
        vec=np.column_stack([x,h,z,0*x,x*0+1,x*0,(x+.258*z)/1.77,(z-.258*x)/1.77,col])
        p=Frame()
        b=p.batches.setdefault('turf',Batch())
        b.vertices=vec
        b.indices=index.ravel()
        scene.send('FieldMargin'+str(number),p,[(0,0,0,0)])
