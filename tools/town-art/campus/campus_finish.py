"""Original Aoniwa exterior ceramics, stonework and glass. World UVs in metres."""
import numpy as np

from court_finish import Surface


def ceramic():
    """12 by 18 pieces of fine horizontal earthenware, 150 by 75 mm."""
    a=Surface(1536,1152,206356)
    x=a.x*12
    y=a.y*18
    i=x.astype('i')
    j=y.astype('i')
    face=a.rng.standard_normal((18,12),dtype='f')[j,i]
    dust=a.grain(111,76)
    grit=a.grain(1536,1152)
    pool=a.grain(33,21)
    pits=np.clip(.79*grit+.67*a.grain(491,419)-1.79,0,1)
    u=(.5-np.abs(x-i-.5)).astype('f')*150.
    v=(.5-np.abs(y-j-.5)).astype('f')*75.
    edge=np.minimum(u,v)+.12*dust+.087*grit
    bed=np.clip((2.35-edge)/1.25,0,1)
    lip=np.exp(-((edge-2.65)/.97)**2)
    clay=240.2+4.1*face+2.7*dust+1.75*pool+2.6*grit-11.*pits
    light=clay-42.*bed-3.4*lip
    height=.119*pool+.052*dust+.018*grit-.138*pits-.69*bed+.12*lip
    rough=157.+6.*dust+7.*pool+8.*grit+24.*pits+58.*bed+9.*face
    return a.maps('Aoniwa porcelain',(light+.7+1.2*face,light,light-1.3-1.6*face),
                  height,rough)


def cast():
    """Exposed fine aggregate with a restrained finish at pillars and returns."""
    a=Surface(1136,1136,1811837)
    fines=a.grain(1136)
    paste=a.grain(23)
    bleed=a.grain(146,13)
    grit=a.grain(414)
    pits=np.clip(.88*grit+.36*fines-1.57,0.,1.)
    flake=np.clip(.56*a.grain(208)+.75*a.grain(589)-1.12,0.,1.)
    salt=np.clip(.61*paste+.44*bleed+.38*grit-.96,0.,1.)
    light=237.6+3.67*paste+2.13*bleed+3.8*grit+5.48*fines-41.*pits+13.7*flake-12.*salt
    height=.052*fines+.069*grit+.082*flake-.337*pits+.073*paste
    return a.maps('Aoniwa cast stone',(light+1.7*salt,light,light-1.3-3.6*salt),
                  height,208.+6.4*paste+10.4*fines+22.*salt+28.*pits)


def footway():
    """Flamed granite flags, coursed at 600 x 300 mm. No imprinted shadows."""
    a=Surface(2048,1536,161393)
    y=12.*a.y
    j=y.astype('i')
    x=8.*a.x+.5*(j%2)
    i=x.astype('i')
    rise=a.rng.standard_normal((12,8),dtype='f')[j,i%8]
    rise=np.clip(rise,-1.65,1.5)
    tone=a.rng.standard_normal((12,8),dtype='f')[j,i%8]
    grain=a.grain(2048,1536)
    fines=a.grain(979,721)
    chip=a.grain(544,398)
    mantle=a.grain(55,37)
    cloud=a.grain(12,10)
    u=(.5-np.abs(x-i-.5)).astype('f')*600.
    v=(.5-np.abs(y-j-.5)).astype('f')*300.
    fractured=np.clip(.46*grain+.57*fines-.68*chip-1.43,0.,1.)
    dist=np.minimum(u,v)+.37*grain+.63*chip-2.37*fractured
    bed=np.clip((3.7-dist)/2.4,0.,1.)
    bevel=np.clip((6.7-dist)/4.1,0.,1.)
    wet=np.clip(.39*mantle-.43*rise+.23*chip-.41,0.,1.)
    quartz=np.clip(.6*fines+.65*chip+.47*grain-1.24,0.,1.)
    light=229.1+6.1*rise+2.71*mantle+4.3*grain+3.6*fines+3.4*chip+3.02*cloud
    light+=17.6*quartz-25.*fractured-42.*bed-6.4*bevel-10.*wet
    height=.079*fines+.074*chip+.044*grain+.092*quartz-.208*fractured
    height+=.12*rise-.81*bed-.37*bevel+.074*mantle
    rough=184.+7.7*mantle+13.*grain-8.1*rise+28.*bed+18.*fractured-25.6*quartz
    return a.maps('Campus granite flags',(light+1.5+tone*2.57,light,light-1.-tone*3.4),
                  height,rough)


def float_glass():
    """Fine rolling waviness. Never bake a fixed view of the outside onto glass."""
    a=Surface(768,512,143421)
    roll=a.grain(8,9)
    fall=a.grain(218,7)
    fine=a.grain(669,377)
    dust=np.clip(.379*fall+.36*roll+.43*fine-.69,0,1)
    light=251.-4.6*dust+1.17*roll
    return a.maps('Campus glazing',(light-3.4,light-1.2,light),.28*roll+.003*fine+.012*fall,
                  182.+33.*dust+5.*roll+11.*fine)


def ashlar():
    """Bush-hammered granodiorite at the gate. Warm feldspar with mica flecks."""
    a=Surface(1536,1152,631082)
    micro=a.grain(1536,1152)
    broken=a.grain(648,486)
    grain=a.grain(398,283)
    strata=a.grain(21,33)
    feldspar=a.grain(127,91)
    dx=.007*a.grain(8,7)+.001*grain
    dy=.024*a.grain(9,11)+.003*grain
    bed=a.grain(7,41,dx=dx,dy=dy)
    mica=np.clip(.88*broken+.31*grain+.27*micro+.31*strata-1.39,0.,1.)
    quartz=np.clip(.52*broken+.59*grain+.37*feldspar+.21*strata-.786,0.,1.)
    cloud=np.clip(.38*strata+.49*feldspar+.566*bed-.479,0,1)
    salt=np.clip(.61*micro-.57*broken-.39*grain-1.06,0.,1.)
    light=235.7+6.7*micro+5.17*broken+4.37*grain+3.68*feldspar+2.6*bed-66.*mica+21.*quartz-14.*salt-14.*cloud
    height=.063*micro+.086*broken+.058*grain+.052*feldspar-.232*salt-.049*mica+.068*quartz
    rough=189.+11.*micro+15.*broken+8.2*strata+22.*salt-73.*mica-36.*quartz
    return a.maps('Gate granodiorite',(light+1.+3.7*cloud,light,light-.4-6.*cloud-2.14*strata),
                  height,rough)
