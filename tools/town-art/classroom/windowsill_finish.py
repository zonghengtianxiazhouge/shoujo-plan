"""Small hand-turned pots, hydrangea sepals and the shaded leaves of each spray.

The botany is solid geometry. Colour, vein relief and glaze irregularities are
local UV fields. The leaf vein network follows an unfolded leaf from 0 to 1.
"""
from math import pi
import cv2
import numpy as np
from workshop import FINISH, School, layers


# Use existing classroom selectors. No special renderer is needed for the pots.
COATS = {
    'glaze': ('ClassPorcelain', 'stoneware', .335, .012, .27),
    'compost': ('ClassLoam', 'loam', .904, 0., .148),
    'leaf': ('CampusLeafWindow', 'veins', .651, 0., 1.),
    'petal': ('CampusPetalsWindow', 'silk', .715, 0., 1.),
    'stalk': ('ClassStem', None, .762, 0., 1.),
    'woodcase': ('ClassOak', 'wood', .516, 0., .714),
    'rivet': ('ClassBrass', None, .35, .744, 1.),
}


def maps(coat):
    n={'glaze':512,'leaf':512,'petal':256,'compost':256,'woodcase':512}[coat]
    rng=np.random.default_rng(30041+n)
    v,u=(np.mgrid[:n,:n].astype('f')+.5)/n
    def grain(x,y=None):
        # Periodic sampling at both edges of the cylindrical pieces.
        y=y or x
        src=rng.standard_normal((y,x),dtype='f')
        return cv2.remap(src,(u*x).astype('f'),(v*y).astype('f'),
                         cv2.INTER_CUBIC,borderMode=cv2.BORDER_WRAP)
    grit=grain(n)
    if coat=='glaze':
        rotation=grain(2,79)+.37*grain(4,193)
        spots=np.clip(grain(167)-1.82,0,1)
        pool=grain(9,5)
        pigment=241+2.5*pool+2.2*rotation+.92*grit-36*spots
        tint=1.4*pool+spots*9.
        height=.037*rotation-.171*spots+.0053*grit
        rough=218+5*rotation+10.*pool+28*spots+3*grit
    elif coat=='compost':
        clod=grain(24)+.64*grain(59)+.55*grain(136)
        perlite=grain(78).clip(1.22,2.36)-1.22
        pigment=188+23*clod+19*grit+57*perlite
        tint=5*clod
        rough=237+10*clod
        height=.623*clod+.179*grit+.637*perlite
    elif coat=='woodcase':
        stripe=grain(6,128)+.49*grain(13,246)
        bands=np.sin(2*pi*(v*19+grain(3,12)*.212))
        pigment=229+8.2*stripe+7*bands+4*grit+grain(7,11)*6
        height=.023*stripe+.031*bands+.009*grit
        rough=224+11*stripe+7*bands
        tint=4*stripe-3*bands
    elif coat=='leaf':
        # Main vein and asymmetric pairs of secondary veins originate along
        # its path, then turn outward towards the sawtooth margin.
        edge=np.abs(u*2-1)
        width=.014+.024*(1-v)
        center=np.exp(-(edge/width)**2)
        branch=6.32*(v-edge*(.132+.036*np.sqrt(v))-.068*edge**2)
        branch+=.027*grain(4,8)+.043*np.sign(u-.5)
        rib=np.exp(-((branch-np.round(branch))/.073)**2)*(1-.691*edge)
        fine=np.sin((branch+.024*grain(7,15))*pi*8)
        soft=grain(17)
        pigment=224+13*v-8*edge+31*center+17*rib+3*fine+3.5*soft+2.3*grit
        tint=9.2*center+6.7*rib+4*soft+4*v
        height=.49*center+.18*rib+.016*fine+.018*soft+.015*grit
        rough=223+17*center+11*rib+6*soft-3*grit
    else:
        offset=(u-.5)*(.7+.39*v)
        vein=np.cos(2*pi*(offset*8+.059*grain(4,2)))
        crease=(.52*vein+.64*grain(8,5))*(.91-.4*v)
        pigment=225+24*v+10*crease-5.*offset+grain(28)*1.8
        tint=4*crease-5*(1-v)
        height=.087*crease+.005*grit
        rough=233+7*crease+5*grit
    def byte(value):
        return np.clip(value+.5,0,255).astype(np.uint8)
    rgb=np.stack([byte(pigment+tint),byte(pigment),byte(pigment-.77*tint)],axis=2)
    gx=np.roll(height,1,axis=1)-np.roll(height,-1,axis=1)
    gy=np.roll(height,-1,axis=0)-np.roll(height,1,axis=0)
    nz=127.5/np.sqrt(1.+gx*gx+gy*gy)
    relief=np.stack([byte(128+gx*nz),byte(128+gy*nz),byte(128+nz)],axis=2)
    orm=np.full_like(rgb,255)
    orm[:,:,1]=byte(rough)
    return rgb,relief,orm


class Planters(School):
    def __init__(self):
        super().__init__()
        self.doc['asset']['generator']='Aoniwa / classroom windowsills'
        layers.update(COATS)
        FINISH.update(COATS)

    def material(self, key):
        if key in self.materials:
            return self.materials[key]
        name,paint,rough,metal,_=COATS[key]
        mr=dict(metallicFactor=metal,roughnessFactor=rough)
        info=dict(name=name,pbrMetallicRoughness=mr)
        if paint:
            pigment,normal,finish=maps(key)
            mr['baseColorTexture']=self.texture(pigment,name+'Colour',pigment=True)
            mr['metallicRoughnessTexture']=self.texture(finish,name+'Finish')
            info['normalTexture']=self.texture(normal,name+'Relief')
        if key in ('leaf','petal'):
            info['doubleSided']=True
        self.materials[key]=self.append('materials',info)
        return self.materials[key]
