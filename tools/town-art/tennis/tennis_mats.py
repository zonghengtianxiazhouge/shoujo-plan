"""Weathered acrylic, nylon, linen and PVC-coated chain link, procedurally authored."""
from math import tau
import numpy as np
from PIL import Image
from court_finish import Surface
from finishes import encode


def acrylic():
    """1.78 m swatch at 1.16 mm/texel. Mineral and rubber grains are correlated
    across normal, diffuse and roughness. Long-wavelength wear lives on the mesh."""
    a=Surface(1536,1536,521798)
    grit=a.grain(1536)
    fines=a.grain(853)
    silica=a.grain(452)
    drag=a.grain(72,343)
    trough=a.grain(43,127)
    chips=np.clip(.6*fines+.73*silica+.221*grit-1.174,0.,1.)
    fleck=np.clip(-.71*grit-.47*fines-1.341,0.,1.)
    worn=np.clip(.527*drag+.37*trough+.311*silica-.873,0.,1.)
    tone=233.+5.72*grit+5.04*silica+3.55*fines+2.37*drag+1.79*trough
    tone+=9.7*chips-24.1*fleck-10.52*worn
    height=.121*grit+.128*fines+.104*silica+.027*drag-.106*worn+.088*chips-.205*fleck
    rough=207.+12.*grit+11.35*silica+9.75*drag-32.3*chips+19.8*fleck-22.44*worn
    return a.maps('Tennis silica',(tone+3.7*chips,tone,tone-5.*worn),height,rough)


def canvas():
    """Woven selvedge and towel. Yarn crossing phase repeats exactly in both axes."""
    a=Surface(512,512,1723)
    u,v=a.x*93.,a.y*86.
    fuzz=a.grain(512)
    cloud=a.grain(24,21)
    warp=np.cos(tau*(u+.045*cloud))
    weft=np.cos(tau*(v+.031*cloud))
    lift=.5+.5*np.sin(tau*(u+v))
    yarn=warp*lift+weft*(1.-lift)
    tone=234.+.88*cloud+6.7*fuzz+8.74*yarn
    return a.maps('Tennis canvas',(tone+1.,tone,tone-1.56),
                  .074*cloud+.158*fuzz+.17*yarn,217.+13.3*yarn+11.2*fuzz)


def weave(fence):
    """A fully coloured translucent weave, including RGB in the holes. Normal
    trilinear minification converges to the actual covered fraction per texel.
    Racket-height cords have raised knots. Fence diamonds lap and tuck at turns."""
    n=1024
    x=(np.arange(n,dtype='f')[None,:]+.5)/n
    y=x.T
    if fence:
        u,v=x*5.,y*4.
        # The twist at each join is horizontal, like a formed chain-link wire.
        slip=.037*np.sin(2*tau*v)
        a,b=u+v+slip,u-v-slip
        width=.045
    else:
        u,v=x*8.,y*8.
        a,b=u+.015*np.sin(tau*v),v+.011*np.sin(tau*u)
        width=.0505
    def stroke(t):
        d=t-np.round(t)
        mask=np.clip(.5+(width-np.abs(d))*120.,0.,1.)
        distance=np.clip(.5+.5*d/width,0.,1.)
        profile=.69+.36*np.sin(distance*3.14159265)+.09*np.sin(tau*distance)
        return mask,profile
    ma,sa=stroke(a)
    mb,sb=stroke(b)
    alpha=np.maximum(ma,mb)
    w=.5+.5*np.cos(tau*u)
    joint=ma*mb
    if fence:
        highlight=np.cos(tau*(u-v)*.5+tau*(u+v)*.5)
        tone=193.+39.*(w*sa+(1.-w)*sb)-26.*joint+11.*highlight
    else:
        knot=np.hypot(a-np.round(a),b-np.round(b))
        tie=np.clip(.5+(.089-knot)*112.,0.,1.)
        alpha=np.maximum(alpha,tie)
        tone=188.+41.*(ma*sa+(1.-ma)*sb)-32.*tie+15.*np.sin(9*tau*(a+b))
    cover=alpha.mean()
    assert .13<cover<.226,cover
    rgba=np.dstack((tone-.8,tone+.3,tone-1.4,255.*alpha)).clip(0,255).astype('u1')
    return dict(baseColor=encode('Tennis link' if fence else 'Tennis cord',
                                 Image.fromarray(rgba),True))


def drain_finish():
    """Machined tangential slots on one 0.98 by 0.157 m grate. Physical frames
    and keepers are modelled separately. No high-contrast subpixel slit geometry."""
    a=Surface(1024,192,321756)
    u=(a.x*26.+.5)%1.-.5
    v=np.abs(a.y-.5)
    dist=np.hypot(u*.03769,np.maximum(0.,np.abs(v-.235)-.115)*.157)
    dark=np.clip((.0063-dist)*850.,0.,1.)
    lip=np.exp(-((dist-.0066)/.0013)**2)
    scratch=a.grain(640,7)
    tone=213.-172.*dark+27.*lip+3.58*scratch+8.32*a.grain(913,172)
    return a.maps('Tennis sluice',(tone,tone+.4,tone+.9),.084*scratch-1.082*dark+.11*lip,
                  196.+44.*dark+7.7*scratch,205.-156.*dark)
