"""Registered condition survey for the two road arms, in metres.

A second set of UVs follows each road rather than repeating a rectangle. R is
conventional occlusion. G expresses the change in surface roughness, B the
exposure of the stone face through the binder. Both are neutral at 0.5.
"""
import cv2
import numpy as np
from PIL import Image

from finishes import encode

FIRE=(-211.417,-160.649,-.095)
JOIN=2.60
W,H=6144,1152
SPLIT=640


def map_uv(x,z,along,across,branch):
    u=np.where(branch,(z+158.)/25.,(x+242.)/61.44)
    v=np.where(branch,.5*(SPLIT+H)+100.*along,273.+100.*across)/H
    assert .004<u.min() and u.max()<.996
    assert np.all((v>.004)&(v<.996)) and np.all((v>SPLIT/H)==branch)
    return np.stack([u,v],axis=1)


def smooth(a,b,t):
    u=np.clip((t-a)/(b-a),0.,1.)
    return u*u*(3.-2.*u)


def axis_chart(branch):
    rows=H-SPLIT if branch else SPLIT
    scale=W/25. if branch else 100.
    lo=-158. if branch else -242.
    s=(np.arange(W,dtype='f')+.5)/scale+lo
    d=(np.arange(rows,dtype='f')+.5-(256. if branch else 273.))*.01
    return s[None,:],d[:,None]


def imprint(shape,s,d,branch):
    """A few documented small tars and abrasion spots in the registered charts."""
    # Whole, partial and longitudinal fine splits originating where two crews'
    # paving passes meet. Kerb washes are on the outside of the turning tyres.
    arcs=(
      [((-154.6,-1.57),(-154.477,-1.29),(-154.44,-1.27),(-154.37,-1.01),(-154.30,-.96),
        (-154.28,-.75),(-154.219,-.557),(-154.25,-.355)),
       ((-146.3,.94),(-146.09,.91),(-145.96,.77),(-145.847,.812),(-145.744,.632))]
      if branch else
      [((-230.94,-1.15),(-230.65,-1.12),(-230.57,-1.079),(-230.33,-1.09),(-230.2,-1.04)),
       ((-221.78,-.254),(-221.60,-.30),(-221.55,-.377),(-221.48,-.392),(-221.31,-.58),
        (-221.16,-.63),(-221.07,-.613),(-220.99,-.68)),
       ((-218.95,1.68),(-218.92,1.53),(-218.864,1.453),(-218.831,1.315),(-218.74,1.26)),
       ((-207.411,1.74),(-207.33,1.56),(-207.24,1.54),(-207.12,1.409),(-207.065,1.397),
        (-206.971,1.301),(-206.84,1.259),(-206.719,1.263),(-206.55,1.211)),
       ((-201.36,-1.767),(-201.19,-1.657),(-201.15,-1.445),(-201.,-1.423),(-200.76,-1.26)),
       ((-193.45,-.019),(-193.22,-.045),(-193.02,-.124),(-192.77,-.045),(-192.53,-.055),
        (-192.37,-.104),(-192.26,-.092),(-191.98,-.15))])
    wear=np.zeros(shape,dtype='u1')
    contact=np.zeros(shape,dtype='u1')
    def point(pos):
        return round((pos[0]-s[0,0])/(s[0,-1]-s[0,0])*(W-1)*8),round((pos[1]-d[0,0])*800)
    for path in arcs:
        for i,(a,b) in enumerate(zip(path,path[1:])):
            strength=round(202*np.sin((i+.66)*np.pi/(len(path)-1))**.53)
            cv2.line(wear,point(a),point(b),strength,1 if i in (0,len(path)-2) else 2,cv2.LINE_AA,3)
    for start,across,length in ([
            (-153.52,1.543,.43),(-147.72,-1.49,.465),(-141.03,-1.485,.344)]
            if branch else [
            (-230.79,1.737,.426),(-225.,1.75,.528),(-219.25,1.71,.448),(-213.96,-1.713,.352),
            (-210.85,1.744,.362),(-209.08,-1.72,.408),(-203.264,1.693,.462),(-202.281,-1.695,.50)]):
        cv2.ellipse(contact,point((start,across)),(round(length*800),103),0.,0.,360.,188,-1,cv2.LINE_AA,3)
    return cv2.GaussianBlur(wear,(0,0),.62).astype('f')/255.,cv2.GaussianBlur(
        contact,(0,0),11.).astype('f')/255.


def chart(branch):
    s,d=axis_chart(branch)
    h,w=d.shape[0],s.shape[1]
    rng=np.random.default_rng(14517 if branch else 711429)
    def grain(period_s,period_d):
        rows=max(2,round(h*.01/period_d))
        cols=max(2,round((25. if branch else 61.44)/period_s))
        noise=rng.standard_normal((rows,cols),dtype='f')
        return cv2.resize(noise,(w,h),interpolation=cv2.INTER_CUBIC)
    fleck=grain(.019,.018)
    plume=grain(.172,.106)
    run=grain(.563,.089)
    oxid=grain(.964,.371)
    scuff=grain(.082,.038)
    scatter=grain(.036,.043)
    fines=grain(.64,.022)
    # The pavement has followed the same rolling direction for years. Partial
    # groups of fresh, parallel tyre impressions live inside the wider polish.
    k=.681+.034*np.sin(.727*s-1.14)+.013*np.cos(s*1.89)
    center=d+.083*np.sin(.467*s)+.036*np.cos(.951*s-1.119*d)
    tyre=np.abs(center)-k+.012*plume
    width=.237+.039*np.cos(s*.43+d)+.014*run
    rub=np.exp(-(tyre/np.maximum(.105,width))**2)
    rubbed=rub*np.clip(.67+.24*oxid+.107*plume+.125*run,.09,1.18)
    lines=np.zeros((h,w),dtype='f')
    for sign in (-1.,1.):
        for _ in range(36 if not branch else 14):
            lo=rng.uniform(s[0,0],s[0,-1])
            length=rng.uniform(1.1,4.32)
            radius=rng.uniform(.063,.171)
            delta=rng.uniform(-.173,.173)
            sway=rng.uniform(-.021,.025)
            part=(s[0]>lo-length)&(s[0]<lo+length)
            i,j=np.flatnonzero(part)[[0,-1]]
            q=(s[:,i:j]-lo)/length
            local=(center[:,i:j]-sign*k[:,i:j]-delta+.056*q*q+sway*q)/radius
            live=np.clip(.86+.36*fines[:,i:j]+.26*scuff[:,i:j],.09,1.26)
            mask=live*smooth(1.,.25,abs(q))*smooth(1.063,.63,abs(local))
            lines[:,i:j]=np.maximum(lines[:,i:j],rng.uniform(.32,1.)*mask)
    stripe=np.clip(.54*rubbed+.62*lines,0.,1.)
    # Small longitudinal skips in the paver pass and sheltered run-off texture.
    split,drain=imprint((h,w),s,d,branch)
    edge=smooth(1.279,1.798,np.abs(d)-.038*plume)
    if branch:edge=smooth(1.17,1.604,np.abs(d)-.038*plume)
    else:edge=edge*np.maximum(smooth(1.91,.94,d),smooth(1.86,2.82,abs(s+216.)))
    dry=np.clip(.393*plume+.203*scatter+.214*scuff+.375*run+.267*oxid,-1.,1.)
    powder=edge*np.clip(.54+.30*dry+.12*scatter+.06*fleck,0.,1.)
    roll=smooth(.18,1.24,abs(run*.71+scuff*.3+.172*scatter))
    r=1.-.395*split-.48*drain-.092*powder-.054*np.maximum(0.,-.28-dry)
    g=.506-.142*stripe+.096*dry+.048*roll+.036*scatter-.234*split-.314*drain+.086*powder
    b=.499+.129*dry+.039*scatter+.031*fleck+.038*run+.016*fines-.088*stripe
    b+=.134*powder-.625*split-.238*drain
    # Return to neutral in the chart weld and on each fade to the old town road.
    if branch:
        envelope=smooth(-156.51,-155.87,s)*smooth(-134.93,-138.61,s)
    else:
        envelope=smooth(-240.75,-237.16,s)*smooth(-183.77,-188.21,s)
        envelope=envelope*np.maximum(smooth(2.38,1.72,d),smooth(2.54,3.56,abs(s+216.)))
    return np.dstack([np.uint8(np.clip(np.rint((base+(field-base)*envelope)*255),0,255))
                      for field,base in ((r,1.),(g,.5),(b,.5))])


def envelope():
    data=np.vstack([chart(False),chart(True)])
    return encode('Surveyed tyre wear',Image.fromarray(data))
