"""Original seamless surfaces. The numbers in layers are maximum roughness,
metal fraction and the world size in metres. Pigment is modulated by vertex colour.
"""
from math import pi
import cv2
import numpy as np

cv2.setNumThreads(1)
cv2.ocl.setUseOpenCL(False)

layers={
    'birch': ('ClassBirch','birch',.429,.0,1.03),
    'maple': ('ClassMaple','oak',.259,.0,1.838),
    'stripe': ('ClassPaintedLine','coat',.369,.0,.449),
    'leather': ('ClassPebbledLeather','leather',.681,0,.202),
    'track': ('ClassTrack','track',.884,0,1.29),
    'turf': ('ClassTurf','turf',.899,0,1.77),
    'lane': ('ClassFieldChalk','track',.68,0,1.29),
    'grit': ('ClassHardscape','terrazzo',.85,0,2.43),
    'flood': ('CampusOpal',None,.294,0,1),
    'net': ('ClassNet',None,.874,0,1),
    'oak': ('ClassOak','oak',.36,.0,1.838),
    'batten': ('ClassGymBattens','oak',.686,.0,1.838),
    'leaf': ('CampusLeafTerrace','leaf',.702,0,1),
    'petal': ('CampusPetalsTerrace','paint',.736,0,.462),
    'trim': ('ClassWalnut','oak',.551,.0,1.838),
    'terrazzo': ('ClassTerrazzo','terrazzo',.336,0,1.846),
    'tile': ('ClassPorcelain','terrazzo',.429,0,1.846),
    'wall': ('ClassLime','paint',.86,0,.812),
    'acoustic': ('ClassAcoustic','acoustic',.94,0,.91),
    'enamel': ('ClassEnamel','coat',.416,.078,.449),
    'ceramic': ('ClassVitreous','coat',.219,.013,.449),
    'metal': ('ClassSteel','steel',.334,.79,.327),
    'brass': ('ClassBrass','steel',.363,.926,.327),
    'rubber': ('ClassRubber','paint',.764,.01,.812),
    'fabric': ('ClassCanvas','twill',.869,0,.418),
    'curtain': ('ClassCurtain','twill',.926,0,.418),
    'chalk': ('ClassSlate','chalk',.78,.015,2.818),
    'paper': ('ClassBook','paint',.744,0,.812),
    'plates': ('ClassGuide','plates',.587,0,1),
    'print': ('ClassInk',None,.718,0,1),
    'tube': ('ClassOpal',None,.327,.0,1),
}


def textures(pattern):
    N={'oak':2048,'terrazzo':2048,'birch':1536,'chalk':1536,
       'steel':768,'paint':768,'coat':512,'leaf':512,'leather':640,'track':1280,'turf':1536}.get(pattern,1024)
    seed=3712+sum((k+1)*ord(c) for k,c in enumerate(pattern))
    r=np.random.default_rng(seed)
    x=np.arange(N,dtype='f')[None,:]/N
    y=x.T
    def noise(a,b=0):
        src=r.standard_normal((b or a,a),dtype='f')
        return cv2.remap(src,np.broadcast_to(x*a,(N,N)),np.broadcast_to(y*(b or a),(N,N)),
                         cv2.INTER_CUBIC,borderMode=cv2.BORDER_WRAP)
    speck=r.standard_normal((N,N),dtype='f')
    hue=0
    if pattern in ('oak','birch'):
        # Tangent cut veneer. Drift the fibres together around a small off-axis
        # heart; sparse rays and pores run along the growth rings.
        floor=pattern=='oak'
        rings=147 if floor else 91
        q=np.sin(2*pi*x)
        w=y+.0048*noise(3,4)+.0067*np.sin(2*pi*(x+y*3))+.0012*noise(9,12)
        w+=.0023*q*np.sin(2*pi*(2*x+y*7))
        phi=w*rings*2*pi
        band=np.clip((np.cos(phi)+.06*noise(32,119)-.48)*1.92,0,1)**1.52
        fibre=cv2.remap(r.standard_normal((N,97 if floor else 68),dtype='f'),
                        np.broadcast_to(x*(97 if floor else 68),(N,N)),w*N,
                        cv2.INTER_LINEAR,borderMode=cv2.BORDER_WRAP)
        pore=np.maximum(0,fibre-1.06)*(.3+band)
        # Soft cathedral figuring in light maple and the longer quarter-cut
        # flecks in the waxed strip flooring survive the lower mip levels.
        quarter=np.cos(2*pi*(w*(41 if floor else 21)+noise(2,6)*.242))
        figure=quarter*3.1+np.minimum(0,quarter-.45)*3.6
        glow=noise(4,67)*5.6+noise(12,251)*2.9+fibre*3.7+noise(3,17)*5.8+figure
        rays=np.clip((noise(202,54)-1.54)*2,0,1)*np.maximum(0,noise(7,6))
        grain=glow+speck*1.29-band*11-pore*21+rays*8
        pigment=238+grain*(1.27 if floor else 1.31)
        hue=(grain*.37-1.1).clip(-11,6)
        height=grain*.0031-pore*.032
        rough=222-1.22*grain+noise(11,4)*7
    elif pattern=='terrazzo':
        # Honed marble and river-gravel chips in pale aggregate. Polished
        # chips and the soft binder have different roughness, same mean height.
        chips=np.zeros((N,N),np.float32)
        tint=chips.copy()
        for size,count in ((1.37,72820),(3.63,21031),(6.7,4790),(10,677)):
            pts=r.integers(0,N,(count,2))
            scale=r.uniform(.43,1,(count,1))*size
            base=r.random((count,1))*2*pi
            a=base+np.arange(5)*2*pi/5
            offsets=np.stack([np.cos(a)*scale,np.sin(a)*scale*r.uniform(.34,.9,(count,1))],axis=-1)
            polygons=np.rint(pts[:,None,:]+offsets*r.uniform(.66,1.21,(count,5,1))).astype('i')
            values=r.choice([-53.,-29.,-12.,14.,22.],count,p=[.051,.122,.195,.374,.258])
            colours=r.choice([-13.,-4.,.1,6.,16.],count)
            for poly,a,b in zip(polygons,values,colours):
                cv2.fillConvexPoly(chips,poly,float(a))
                cv2.fillConvexPoly(tint,poly,float(b))
        chips=cv2.GaussianBlur(chips,(5,5),.63)
        pigment=232+chips*1.28+noise(7,5)*3.34+noise(49)*1.77+speck*2.07
        hue=cv2.GaussianBlur(tint,(5,5),.89)
        height=chips*.0019+speck*.007
        rough=222-.34*chips-.84*abs(hue)+noise(9)*9+speck*4.6
    elif pattern=='leaf':
        # A single uncut leaf. The two rows of side veins leave the midrib
        # at alternate heights and curl as they approach the serrated edge.
        u=abs(x*2-1)
        phase=(y*6.5-u*1.356+.249*u**2+np.sign(x-.5)*.058)*2*pi
        vein=np.exp(-((1-np.cos(phase))*8.3))*(1-u*.6)
        mid=np.exp(-u*u*830)
        cells=noise(51)*1.83+noise(86)*1.48
        pigment=210+19*y+23*mid+17*vein+cells+speck*1.41
        height=.281*mid+.094*vein+.01*cells
        hue=3.5*noise(7)-7*mid
        rough=207-31*mid+17*vein+cells*2
    elif pattern=='leather':
        # Rounded knobs are formed into the ball casing, under the dark channels.
        g=2*pi*(x*63+.056*noise(23))
        h=2*pi*(y*71+.061*noise(27))
        dimples=np.maximum(0,np.maximum(np.cos(g)+np.cos(h),-np.cos(g)-np.cos(h))-.415)**.69
        pigment=230+dimples*14+speck*2
        height=dimples*.343+speck*.009
        rough=233-dimples*19+noise(23)*5
    elif pattern=='track':
        # Only a few mm across. Contrast comes from the size and depth of
        # exposed rubber chips, not uncorrelated salt and pepper pixels.
        chips=np.maximum(noise(296),noise(473)*.67)
        body=np.tanh(chips*1.75)
        pits=(1-body)*.5
        warm=noise(122)*.57+noise(66)*.38
        pigment=235-17*pits+7*body+3.86*warm+noise(8)*2.31+speck*1.88
        hue=warm*3.7-speck*1.2
        height=body*.093+chips*.059+speck*.014
        rough=224+21*pits-4*body+6*noise(71)
    elif pattern=='turf':
        # Combed pile has clumped shoots, a soft undercoat and two directions
        # of cut blades. The long wavelength mowing bands live in field.py.
        flow=(noise(4)+noise(13)*.34)*.393
        hx=np.sin(flow)*7.1
        hy=np.cos(flow)*7.1
        fine=np.zeros_like(speck)
        for direction in (1,-1):
            seeds=np.maximum(0,noise(568,443)-1.04)
            strokes=np.zeros_like(speck)
            for k in range(6):
                w=.2*k
                l=cv2.remap(seeds,x*N+(hx+1.76*direction)*w,y*N+hy*w,
                            cv2.INTER_LINEAR,borderMode=cv2.BORDER_WRAP)
                strokes=np.maximum(strokes,l*(.61+w*.42))
            fine+=strokes
        clumps=noise(89)*.45+noise(44)*.62+noise(172)*.59
        fine=np.tanh(fine*1.075)
        pigment=224+29*fine+clumps*6.32+noise(7)*3.01+speck*1.986
        hue=noise(43)*3.7+noise(212)*3.43-8*fine
        height=fine*.341+clumps*.119+speck*.037
        rough=234-18*fine+clumps*5+speck*3
    elif pattern=='acoustic':
        tx=np.minimum(x,1-x)
        ty=np.minimum(y,1-y)
        edge=np.minimum(tx,ty)
        groove=(1-(edge/.0028).clip(0,1))
        hole=((np.cos(2*pi*x*63)+np.cos(2*pi*y*63)-1.71)*4).clip(0,1)
        pigment=241-55*groove-34*hole+speck*2
        height=-groove*.39-hole*.31+speck*.011
        rough=231+noise(12)*5
    elif pattern=='twill':
        a,b=np.cos(2*pi*x*138),np.cos(2*pi*y*127)
        ridge=a+b+np.sin(2*pi*(x*23-y*21))
        pigment=237+ridge*3.33+noise(5,145)*3.37+noise(167,4)*2.7+speck*4.21
        height=ridge*.107+speck*.023
        rough=231-ridge*6+noise(31)*3
    elif pattern=='chalk':
        # Eraser tracks accumulate across broad circular sweeps, leaving the
        # actual lesson text as the separately registered coloured geometry.
        smear=np.zeros((N,N),'f')
        for n in range(58):
            pivot=tuple(map(int,r.integers(-N//6,7*N//6,2)))
            axis=int(r.integers(N//5,N))
            tilt=float(r.uniform(-35,35))
            for j in range(7):
                radius=axis+int(r.integers(-32,32))
                cv2.ellipse(smear,pivot,(radius,radius//2),tilt,40,126,
                            float(r.uniform(-9,17)),int(r.integers(3,25)))
        smear=cv2.GaussianBlur(smear,(15,15),3.2)*np.sin(pi*x)**.56*np.sin(pi*y)**.56
        pigment=228+smear+noise(3,7)*8+noise(9,157)*5+speck*5
        height=speck*.029+smear*.002
        rough=219-.62*smear+noise(17)*11
    else:
        strength={'steel':.72,'paint':.56,'coat':.46}[pattern]
        brush=noise(5,561) if pattern=='steel' else noise(76)
        pigment=246+strength*(brush*4.4+speck*2.5+noise(13)*1.82)
        height=strength*(speck*.014+brush*.027)
        rough=222+strength*(brush*12+speck*7+noise(19)*7)
    def byte(v):
        return np.clip(v+.5,0,255).astype('uint8')
    a=np.stack([byte(pigment-hue*.41),byte(pigment),byte(pigment+hue)],axis=-1)
    dx=np.roll(height,1,1)-np.roll(height,-1,1)
    dy=np.roll(height,-1,0)-np.roll(height,1,0)
    nz=127/np.sqrt(dx*dx+dy*dy+1)
    n=np.stack([byte(128+dx*nz),byte(128+dy*nz),byte(128+nz)],axis=-1)
    mr=np.full_like(a,255)
    mr[:,:,1]=byte(rough)
    return a,n,mr
