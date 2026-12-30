"""The two small front gardens, registered to the existing hedge and fence boxes."""
from math import cos, sin, tau
from random import Random

import cv2
import numpy as np
from PIL import Image

from finishes import encode
from mesh import Frame, Y, add, box, dot, mul, pin, sub, tint, turn

PLACEMENTS={('herbBed',-232.28228,-153.59625):'ash',
            ('herbBed',-203.80668,-163.08674):'clay',
            ('fernFence',-237.56853,-154.92971):'fern'}
IRON='314849'
JADE='445f5c'
BRASS='c1a16e'
FIRE='a34431'
ASH=('beada0','c5b1a3','c4afa0','ae9c90','d1c2ae','bda99c')
CLAY=('c1906b','ae795e','bb856a','b68872','bb9479','ae8271')
QUARTZ=('b4b3a9','a2a199','b0aba0','a9a9a2','b3ac9d')
SLATE=('737772','777970','70736c','777872','72716a')


def fired_clay():
    # Vertical UV covers the whole plinth. A low, irregular damp front crosses
    # the bed joints rather than starting over on every brick.
    width,height=768,224
    rng=np.random.default_rng(7938)
    y,x=np.mgrid[:height,:width].astype('f')
    x/=width;y/=height
    def noise(w,h):
        data=rng.standard_normal((h,w),dtype='f')
        return cv2.remap(data,x*w,y*h,cv2.INTER_CUBIC,borderMode=cv2.BORDER_WRAP)
    grain=noise(width,height)
    damp=np.clip((y-.69+noise(16,2)*.078+noise(102,7)*.021+grain*.014)*3.,0.,1.)
    salts=np.clip(noise(84,18)*1.41+grain*.36-1.32,0,1)
    rough=noise(137,48)*4.9+grain*7.1+noise(6,3)*6.3
    light=230.+rough-salts*13.-np.maximum(0,grain-1.74)*30.
    color=np.dstack([light-damp*k for k in (48.,41.,54.)])
    return encode('Brick kiln and tide line',Image.fromarray(np.uint8(np.clip(color,0,255))))


def cedar():
    """Long-grain oil finish on the rail cap and letterbox pedestal."""
    rng=np.random.default_rng(543)
    y,x=np.mgrid[:192,:512].astype('f')
    t=x/512
    z=y/192+.018*np.sin(t*tau)+.007*np.sin(2*t*tau+.3)
    def fibers(w,h):
        return cv2.remap(rng.standard_normal((h,w),dtype='f'),t*w,z*h,
                         cv2.INTER_CUBIC,borderMode=cv2.BORDER_WRAP)
    soft=fibers(3,17)
    small=fibers(8,104)
    dark=np.clip(fibers(3,88)*1.18+.46*small-.68,0.,1.)
    bands=222+10*small+10*soft-27*dark+3.5*fibers(512,192)
    color=np.dstack([bands+4,bands-4,bands-13])
    height=.04*small+.07*soft-.184*dark
    dy=.5*(np.roll(height,-1,0)-np.roll(height,1,0))
    fac=127.5/np.sqrt(1+dy*dy)
    normal=np.dstack([np.full_like(fac,127.5),127.5+fac*dy,127.5+fac])
    def image(a):return Image.fromarray(np.uint8(np.clip(a,0,255)))
    return dict(baseColor=encode('Oiled cedar',image(color)),
                normal=encode('Saw marks',image(normal),True))


class Timber:
    """Project the grain along either an upright or a horizontal rail."""
    def __init__(self,wood,f,upright):
        self.wood=wood
        self.frame=f
        self.up=upright

    def face(self,pts,color,n):
        f=self.frame
        uv=[]
        for p in pts:
            r=sub(p,f.origin)
            x,y,z=dot(f.x,r),r[1],dot(f.z,r)
            u,v=(y,x) if self.up else (x,y)
            uv.append(((u+.23*z)/1.05,(v+.77*z)/.24))
        self.wood.face(pts,color,n,uv)


def block(mesh,f,x0,x1,z0,z1,bottom,top,bevel,color,vscale,seed):
    """Sawn return and corner bricks with a bevel on the exposed arrises."""
    def loop(inset):
        a,b=x0+inset,x1-inset
        c,d=z0+inset,z1-inset
        r=bevel-inset*.51
        return ((a+r,c),(b-r,c),(b,c+r),(b,d-r),(b-r,d),(a+r,d),(a,d-r),(a,c+r))
    profiles=(loop(bevel),loop(0.),loop(0.),loop(bevel))
    ys=(bottom,bottom+bevel,top-bevel,top)
    rings=[[f(x,h,z) for x,z in ring] for h,ring in zip(ys,profiles)]
    def vertical(h):return .925-.8*h/vscale
    for i in (0,3):
        mesh.face(rings[i],color,mul(Y,1 if i==3 else -1),
                  [(seed+x/1.17,.31+z*.63) for x,z in profiles[i]])
    for j in range(8):
        k=(j+1)%8
        a,b=profiles[1][j];u,v=profiles[1][k]
        out=add(mul(f.x,v-b),mul(f.z,a-u))
        for i in range(3):
            corners=((i,j),(i,k),(i+1,k),(i+1,j))
            colors=(.68,.92,1.,1.015)
            coords=[];uv=[];shade=[]
            for row,col in corners:
                x,z=profiles[row][col]
                h=ys[row]
                coords.append(rings[row][col])
                uv.append((seed+(x+z*.628)/1.17,vertical(h)))
                shade.append(colors[row])
            mesh.face(coords,color,out,uv,shades=shade)


def course(m,f,left,right,depth,lo,hi,stock,pattern,row,rng,bevel=.004):
    # The return units span the corner on alternate lifts. Recessed bedding
    # mortar stays visible through 4–6 mm joints even around the far ends.
    chamber=(right-left)
    n=round(chamber/(.394 if row!=3 else .511))
    top=.346 if pattern==QUARTZ or hi>.23 else .207
    mesh=m.clay
    for side in (-1,1):
        start=left+(stock if row==1 else 0.)
        stop=right-(stock if row==1 else 0.)
        center=side*(depth-stock*.5)
        z0,z1=center-stock*.5,center+stock*.5
        cuts=[start]
        cuts+=[start+(stop-start)*(i-.5*(row==1))/n for i in range(1,n+(row==1))]
        cuts+=[stop]
        for a,b in zip(cuts,cuts[1:]):
            block(mesh,f,a+.0023,b-.0023,z0,z1,lo,hi,bevel,
                  tint(rng.choice(pattern),rng.uniform(.95,1.033)),top,rng.random()*.15)
        x=left if side==-1 else right-stock
        outer=depth-(0 if row==1 else stock+.0025)
        count=1 if outer<.185 else 2
        for k in range(count):
            z=-outer+2*outer*k/count
            block(mesh,f,x,x+stock,z+.0023,z+2*outer/count-.0023,
                  lo,hi,bevel,rng.choice(pattern),top,rng.random()*.15)


def soil(m,f,left,right,d,y):
    coords=[f(x,y,z) for x,z in ((left,-d),(left,d),(right,d),(right,-d))]
    m.pebble.face(coords,'67523e',Y,[(x*.98,z*.98) for x,_,z in coords],shades=[.83,1.,.97,.85])


def sedum(m,f,x,z,rng):
    """A few low rosettes tucked below the hydrangeas, entirely within the bed."""
    root=f(x,.114,z)
    high=rng.uniform(.056,.099)
    angle=rng.random()*tau
    for j in range(8):
        a=angle+j*2.40
        d=.053-.0034*j
        c,s=cos(a),sin(a)
        h=high*(.83+j*.07)
        mid=f(x+.59*c*d,.121+h*.59,z+.59*s*d)
        tip=f(x+c*d,.124+h,z+s*d)
        delta=add(mul(f.x,-s*.014),mul(f.z,c*.014))
        bend=add(mid,(0,-.009,0))
        color=rng.choice(('829d58','78904c','68853f','94ab62','b1b469'))
        for side in (-1,1):
            wing=add(bend,mul(delta,side))
            m.foliage.face([root,mid,wing],color,Y,shades=(.48,.94,.89))
            m.foliage.face([mid,tip,wing],color,Y,shades=(.94,1.12,.89))


def herb_bed(m,f,rng,pattern):
    # The right return stops just shy of the 1.77 m paved approach. The old
    # plant boxes were twice as deep as the actual hedge collision footprint.
    l,r=-1.815,1.652
    mid=(l+r)*.5
    box(m.cast,f,'73685b',(mid,.048,0),(r-l-.015,.128,.586),.005)
    for side in (-1,1):
        box(m.cast,f,'908273',(mid,.086,side*.259),(r-l-.028,.168,.070),.005)
        box(m.cast,f,'8b806f',((l+.044 if side<0 else r-.044),.086,0),(.059,.168,.561),.005)
    course(m,f,l,r,.303,.006,.079,.071,pattern,0,rng)
    course(m,f,l,r,.303,.084,.154,.071,pattern,1,rng)
    for side in (-1,1):
        box(m.dark,f,'514c46',(mid,.159,side*.268),(r-l,.012,.087),.002)
        box(m.dark,f,'544e49',((l+.036 if side<0 else r-.036),.159,0),(.081,.012,.45),.002)
    course(m,f,l-.012,r+.012,.318,.165,.199,.106,SLATE,3,rng,.005)
    soil(m,f,l+.058,r-.058,.239,.117)
    for i in range(17):
        sedum(m,f,l+.161+i*.193+rng.uniform(-.056,.056),rng.uniform(.119,.181),rng)


def postbox(m,f):
    # One small gatepost, protected red posting flap and a separate chime.
    # Camera and intercom at the original front door stay visible behind these.
    x=-1.583
    box(m.cast,f,'9c968b',(x,.355,0),(.363,.126,.285),.012)
    for s in (-1,1):
        box(m.paint,f,IRON,(x+s*.136,.585,0),(.047,.414,.213),.006)
    uprights=Timber(m.wood,f,True)
    for i in (-1,0,1):
        box(uprights,f,'af7851',(x+i*.077,.507,.022),(.072,.186,.144),.005)
    box(m.paint,f,'263738',(x,.732,.004),(.377,.308,.235),.013)
    # A folded seam and paired fasteners on the side facing the gate.
    box(m.paint,f,IRON,(x-.188,.726,.002),(.006,.233,.180),.002)
    for h in (.633,.813):
        pin(m.steel,f(x-.191,h,-.060),f(x-.194,h,-.060),.005,'778380',8)
    box(m.paint,f,'45625f',(x,.879,.004),(.387,.028,.281),.006)
    # A folded drip edge leaves a shadow reveal above the mail slot.
    box(m.steel,f,'b19c75',(x,.858,.130),(.361,.008,.017),.002)
    left=x-.038
    box(m.paint,f,FIRE,(left,.708,.123),(.272,.216,.018),.006)
    box(m.dark,f,'342d28',(left,.797,.131),(.249,.034,.010),.003)
    box(m.paint,f,'be5539',(left,.817,.136),(.264,.023,.025),.004)
    box(m.paint,f,'873426',(left,.773,.133),(.253,.009,.008),.002)
    for h in (.724,.744):
        box(m.paint,f,'fff0cf',(left,h,.133),(.058,.006,.004),.001)
    box(m.paint,f,'fff0cf',(left,.709,.133),(.008,.026,.004),.001)
    box(m.steel,f,'bcb295',(left-.021,.649,.133),(.141,.031,.005),.001)
    # Brass inset with an enamel sprig echoing the front door's garden motif.
    box(m.paint,f,IRON,(left-.021,.649,.136),(.133,.022,.003),.0007)
    for s in (-1,1):
        pin(m.steel,f(left-.021+s*.058,.649,.137),f(left-.021+s*.058,.649,.139),
            .002,BRASS,8)
        box(m.steel,f,BRASS,(left-.021+s*.031,.649,.1375),(.029,.0016,.001))
    for j in range(3):
        a=tau*j/3+.15
        points=[]
        for dx,dy in ((0,0),(.003,.005),(0,.009),(-.003,.005)):
            points.append(f(left-.021+dx*cos(a)+dy*sin(a),.649+dy*cos(a)-dx*sin(a),.138))
        m.steel.face(points,BRASS,f.z)
    turn(m.steel,f(left+.086,.652,.132),f.z,[(0,.014),(.004,.014),(.006,.010)],BRASS,12)
    box(m.dark,f,'383832',(left+.086,.652,.139),(.003,.012,.002))
    # Chime button with three grille slots, a recessed surround and pilot.
    cx=x+.141
    box(m.steel,f,'a6a697',(cx,.727,.124),(.059,.188,.011),.003)
    for i in range(3):
        box(m.dark,f,'38403f',(cx,.782+.007*i,.131),(.039,.003,.003))
    pin(m.paint,f(cx,.751,.129),f(cx,.751,.133),.005,'5eaa87',10)
    for z,r,c in ((.133,.021,IRON),(.137,.015,'e1d5b8')):
        pin(m.paint,f(cx,.693,z-.005),f(cx,.693,z),r,c,16)
    for xx in (-.155,.155):
        pin(m.steel,f(x+xx,.386,.142),f(x+xx,.386,.148),.008,BRASS,6,smooth=False)


def fence(m,f,rng):
    l,r=-1.784,1.784
    box(m.cast,f,'736f65',(0,.148,0),(3.534,.317,.288),.007)
    for i in range(3):
        course(m,f,l,r,.154,.005+i*.084,.084+i*.084,.054,QUARTZ,i,rng,.004)
    box(m.dark,f,'525751',(0,.256,0),(3.551,.016,.306),.004)
    # The sloped shoulder is above the old wall and inside its planted hedge.
    box(m.cast,f,'979488',(0,.292,0),(3.57,.063,.438),.011)
    for side in (-1,1):
        box(m.dark,f,'53534a',(0,.322,side*.216),(3.54,.038,.085),.003)
    course(m,f,l,r,.269,.273,.347,.096,SLATE,3,rng,.007)
    soil(m,f,-1.392,1.733,.186,.335)
    postbox(m,f)
    stops=[-1.354,-.304,.731,1.721]
    for x in stops:
        box(m.paint,f,IRON,(x,.449,.241),(.051,.191,.049),.004)
        box(m.steel,f,'74847f',(x,.359,.241),(.077,.027,.076),.004)
        box(m.paint,f,JADE,(x,.544,.243),(.065,.019,.072),.004)
        pin(m.steel,f(x,.517,.267),f(x,.517,.275),.007,BRASS,6,smooth=False)
    for i,(a,b) in enumerate(zip(stops,stops[1:])):
        h=(a+b)*.5
        box(m.paint,f,IRON,(h,.387,.246),(b-a-.042,.019,.024),.003)
        box(m.paint,f,IRON,(h,.494,.246),(b-a-.042,.021,.028),.003)
        # Narrow, open metal balusters leave the entire flower crown in view.
        for j in range(1,7):
            x=a+(b-a)*j/7
            box(m.paint,f,JADE,(x,.444,.244),(.014,.105,.015),.002)
        box(m.paint,f,'3d5753',(h,.522,.245),(b-a-.043,.037,.047),.005)
        box(Timber(m.wood,f,False),f,('b07952','a26a47','ad744d')[i],
            (h,.539,.246),(b-a-.057,.014,.053),.003)


def check_bounds(m,f,counts,raised):
    # Ground skirts extend down into the terrain. Horizontal clearance follows
    # the two adjoining hedge colliders, not the much larger retired herbBed.
    for batch,n in counts:
        for record in batch.v[n:]:
            v=sub(record[:3],f.origin)
            x,y,z=abs(dot(f.x,v)),v[1],abs(dot(f.z,v))
            if not raised: valid=x<1.834 and z<.328 and y<.831
            elif y<.258: valid=x<1.8 and z<.1635
            else: valid=x<1.808 and z<.328 and y<1.032
            assert valid,(batch.name,x,y,z)


def build(m,plan):
    m.clay=m.batch('GardenMasonry',.98,0,{**m.cast.maps,'baseColor':fired_clay()},.69)
    m.wood=m.batch('GardenCedar',.69,0,cedar(),.74)
    found=set()
    for name,x,y,z,a,*_ in plan['items']:
        key=(name,x,z)
        if key not in PLACEMENTS:continue
        found.add(key)
        f=Frame((x,y,z),a)
        style=PLACEMENTS[key]
        starts=[(b,len(b.v)) for b in m.batches]
        rng=Random({'ash':122,'clay':125,'fern':306}[style])
        if style=='fern':fence(m,f,rng)
        else:herb_bed(m,f,rng,ASH if style=='ash' else CLAY)
        check_bounds(m,f,starts,style=='fern')
    assert found==PLACEMENTS.keys(),'the registered front garden frames changed'
