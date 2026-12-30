"""Powder-coated steel, signal lens fluting, cast metal and reflective enamel."""
from math import pi
import cv2
import numpy as np
from model import GLB,FINISH


COATS={
    'coat': ('SignalPaint','coat',.456,.086,.356),
    'cast': ('SignalGear','cast',.525,.263,.219),
    'alloy': ('SignalZinc','alloy',.375,.792,.239),
    'plate': ('SignalPlate','plate',.421,.067,.286),
    'lens': ('SignalLens','lens',.253,.038,.228),
    'gasket': ('SignalRubber',None,.769,0.,.21),
    'foot': ('SignalConcrete','foot',.86,0.,.413),
}
FINISH.update(COATS)
cv2.setNumThreads(1)
cv2.ocl.setUseOpenCL(False)


def textures(key):
    n=512 if key in ('coat','lens','foot','cast') else 256
    rng=np.random.default_rng(112893)
    y,x=(np.mgrid[:n,:n].astype('f')+.5)/n
    def grain(dx,dy=None):
        dy=dy or dx
        v=rng.standard_normal((dy,dx),dtype='f')
        return cv2.remap(v,x*dx,y*dy,cv2.INTER_CUBIC,borderMode=cv2.BORDER_WRAP)
    fine=grain(n)
    pores=grain(87)
    body=grain(6)
    pock=(grain(126)-1.62).clip(0,1.)
    hue=.81*body
    if key=='lens':
        # A dark, unlit, prismatic lens, with a concentric circular pattern
        # behind the existing flashing blinker. No emission or daytime bloom.
        r=np.hypot(x-.5,y-.5)
        rib=np.sin(2*pi*r*35)
        flute=(.5+.5*np.cos(2*pi*x*24))**2
        shade=219+13*rib+21*(1-2*r)+17*flute+2.3*fine
        relief=.39*rib+.49*flute+.011*fine
        rough=226+12*flute+6*rib
        hue=6*rib
    elif key=='plate':
        cell=np.cos(x*2*pi*64)*np.cos(y*2*pi*64)
        shade=245+4.8*cell+1.8*body+1.7*fine
        relief=.037*cell+.007*fine
        rough=221+12*cell+8*fine
    elif key=='foot':
        shade=227+9*body+7*pores+12*fine-41*pock
        relief=.039*pores+.12*fine-.354*pock+.07*body
        rough=239+13*pores+7*fine
        hue=3*body+4*pores
    elif key=='cast':
        shade=239+4*body+3*pores+4*fine-6.*pock
        relief=.039*pores+.036*fine-.057*pock
        rough=226+13*pores+8*fine
    elif key=='alloy':
        satin=grain(7,157)
        shade=244+4*satin+2*body+2.5*fine
        relief=.023*satin+.006*fine+.029*pores
        rough=221+19*satin+9*body
    else:
        shade=244+2*body+1.2*pores+2*fine-11*pock
        relief=.014*pores+.012*fine-.024*pock
        rough=228+10*body+6*pores+7*fine
    def byte(x):return np.clip(x+.5,0,255).astype('uint8')
    pigment=np.stack([byte(shade+hue),byte(shade),byte(shade-hue*.83)],axis=2)
    u=np.roll(relief,1,1)-np.roll(relief,-1,1)
    v=np.roll(relief,-1,0)-np.roll(relief,1,0)
    norm=127.5/np.sqrt(1+u*u+v*v)
    bump=np.stack([byte(128+u*norm),byte(128+v*norm),byte(128+norm)],axis=2)
    mr=np.full_like(pigment,255)
    mr[:,:,1]=byte(rough)
    return pigment,bump,mr


class Cabinet(GLB):
    def material(self,key):
        if key not in self.materials:
            name,pattern,rough,metal,period=COATS[key]
            mr=dict(roughnessFactor=rough,metallicFactor=metal)
            rec=dict(name=name,pbrMetallicRoughness=mr)
            if pattern:
                color,bump,wear=textures(pattern)
                mr['baseColorTexture']=self.texture(color,name+'Finish',pigment=True)
                rec['normalTexture']=self.texture(bump,name+'Normal')
                mr['metallicRoughnessTexture']=self.texture(wear,name+'Wear')
            self.materials[key]=self.append('materials',rec)
        return self.materials[key]
