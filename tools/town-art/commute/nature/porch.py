"""Three occupied details. Call porch(asset) after plant(asset) in backyards.py.

Author in the R44f frame. Keep the pots inside the service strip, the plant
exchange in the occupied footprint of the bulletin and the vine on its wall.
"""
import numpy as np
from PIL import Image

from .gltf import Geometry, local, unit
from .meadow import TAU, UP, direction
from .wood import leaf, tube


def glaze(asset):
    """A wheel-thrown body, a slow run in the glaze, and a few iron flecks."""
    size = 384
    v,u = np.mgrid[1.:0.:complex(size),0.:1.:complex(size)]
    throwing = np.sin(TAU*(18.*v+.074*np.sin(TAU*3.*u)+.22*u))
    run = np.sin(TAU*(6.*u+.084*v))+.583*np.cos(TAU*(11.*u-.13*v))
    run *= np.maximum(0.,v-.18)**.65
    rng = np.random.default_rng(493)
    fleck = np.zeros_like(v)
    for x,y,r in rng.uniform([.008,.01,.0019],[.992,.99,.006],(195,3)):
        col = slice(int(x*size)-3,int(x*size)+4)
        row = slice(int(y*size)-3,int(y*size)+4)
        fleck[row,col] += np.exp(-((u[row,col]-x)**2+((v[row,col]-y)*.52)**2)/r**2)
    luma = 236.+2.6*throwing+6.1*run-39.*fleck
    relief = .088*throwing+.81*run-.15*fleck
    y,x = np.gradient(relief)
    normal = unit(np.stack([-1.18*x,2.13*y,np.ones_like(x)],2))
    def layer(name,a):
        bitmap = Image.fromarray(np.clip(a+.5,0.,255.).astype('u1'))
        return asset.texture('Porch '+name,bitmap=bitmap,quality=95)
    mat = asset.material('Porch glaze',layer('ironstone',luma),
                         layer('turning',127.5*(normal+1.)),strength=.51,rough=1.)
    pbr = asset.doc['materials'][mat]['pbrMetallicRoughness']
    pbr['metallicRoughnessTexture'] = layer('glaze',111.-11.*run+17.*fleck+5.*throwing)
    return mat


def pot(g, soil, origin, radius, height, body, rim):
    """Thrown foot, belly, undercut, painted band, outward lip and return."""
    profile = ((.615,0.,.48),(.68,.026,.691),(.685,.087,.747),(.74,.098,.821),
               (.81,.214,.93),(.9,.568,1.),(.922,.732,1.),(.918,.759,1.),
               (.933,.775,-.88),(.936,.802,-1.),(.932,.814,.977),(.934,.839,1.),
               (.987,.854,-.824),(1.,.882,-1.),(1.,.965,-1.),(.977,.993,-1.06),
               (.941,1.,-1.09),(.916,.994,-.95),(.89,.964,-.77),(.874,.751,.42))
    n = 40
    a = np.arange(n+1)*TAU/n
    around = np.stack([np.cos(a),np.sin(a),np.zeros_like(a)],1)
    points,faces,colors,uv = [],[],[],[]
    for j,(r,t,shade) in enumerate(profile):
        points.extend(origin+radius*r*around+UP*(height*t))
        hue = np.asarray(body if shade>0 else rim)*abs(shade)
        colors.extend(np.broadcast_to(hue,(n+1,3)))
        uv.extend(np.column_stack([a/TAU,np.full(n+1,t*.939+.029)]))
        if j:
            start = (j-1)*(n+1)
            for k in range(start,start+n):
                faces.extend([(k,k+1,k+n+1),(k+1,k+n+2,k+n+1)])
    g.add(points,faces,colors,uv)
    centre = origin+UP*height*.855
    # Keep loose soil inside the returned lip.
    rim = centre+around[:-1]*radius*.889
    soil.add([centre+UP*.004,*rim],[(0,k+1,(k+1)%n+1) for k in range(n)],
             [.083,.052,.035])
    return centre


def beam(g,start,end,axis,width,depth,bevel,tone):
    """Small eased lumber, shelf supports and seed markers."""
    v = unit(end-start)
    q = unit(np.cross(v,axis))
    u = np.cross(q,v)
    a,b = .5*width,.5*depth
    ring = np.array([(a-bevel,b),(-a+bevel,b),(-a,b-bevel),(-a,-b+bevel),
                     (-a+bevel,-b),(a-bevel,-b),(a,-b+bevel),(a,b-bevel)])
    offsets = np.outer(ring[:,0],u)+np.outer(ring[:,1],q)
    for j in range(8):
        x,y = offsets[j],offsets[(j+1)%8]
        c = np.asarray(tone)*(1. if j%2==0 else .967)
        g.add([start+x,start+y,end+y,end+x],[(0,1,2),(0,2,3)],c)
    for origin,sign in ((start,-1),(end,1)):
        g.add(origin+offsets[::sign],[(0,j,j+1) for j in range(1,7)],np.asarray(tone)*.84)


def cubic(p,q,r,s,n=9):
    t = np.linspace(0.,1.,n)[:,None]
    return p*(1.-t)**3+q*(3.*t*(1.-t)**2)+r*(3.*t*t*(1.-t))+s*t**3


def planter(g, ground, shoots, leaves):
    # Home7, side facing the street. Between the wall return at u=3.954
    # and the slab edges at u=4.166 and 4.213, below the 85 cm windowsill.
    start = local(-201.18017,-152.04057)
    across = direction(3.02359)
    along = direction(3.02359-TAU*.25)
    rng = np.random.default_rng(13893)

    def sit(u,v,r,h,tone,rim):
        return pot(g,ground,start+u*across+v*along+UP*.002,r,h,tone,rim)

    indigo = [.061,.147,.223]
    cream = [.685,.643,.514]
    rust = [.494,.209,.102]
    root = sit(4.078,-3.286,.107,.233,indigo,cream)
    # Narrow Nandina. Young copper-green leaves occupy the upper tips.
    for j in range(5):
        sign = 1. if j%2 else -1.
        high = [.54,.437,.358,.309,.398][j]
        foot = root+along*(j-2)*.009
        tip = foot+UP*high+along*sign*rng.uniform(.016,.097)
        path = cubic(foot,foot+UP*high*.379,tip+along*sign*.024-UP*.142,tip)
        tube(shoots,path,np.linspace(.0056,.00164,9),[.514,.552,.317],6)
        for k in (3,5,6,8):
            a = path[k]
            lateral = sign if k%2 else -sign
            u = along*lateral
            d = u*rng.uniform(.083,.128)+UP*rng.uniform(.016,.052)
            bend = across*rng.uniform(-.042,.036)
            twig = cubic(a,a+.31*d+UP*.028,a+.706*d+bend+UP*.016,a+d+bend,7)
            tube(shoots,twig,np.linspace(.0022,.00086,7),[.549,.679,.423],5)
            for m in (1,3,5):
                for s in (-1.,1.):
                    width = u*.0127+across*s*.0074
                    length = u*.043-across*s*rng.uniform(.026,.049)+UP*rng.uniform(-.042,.022)
                    shade = [.793,.406,.419] if j<2 and k==8 else [.236,.442,.581]
                    leaf(leaves,twig[m],length,width,UP*.011,np.array(shade)*rng.uniform(.86,1.14),m%3)
            leaf(leaves,twig[-1],u*.067-UP*.021,across*.014,UP*.014,
                 [.361,.532,.692],1)

    for j,(p,size) in enumerate(((sit(4.059,-2.86,.09,.151,cream,indigo),.135),
                                 (sit(4.072,-3.666,.083,.126,rust,[.315,.129,.062]),.113))):
        rosette(leaves,p,along,across,size,rng,j)


def rosette(leaves,p,along,across,size,rng,variety):
    # Hosta and a smaller, arching tuft of mondo grass. Keep the broad faces
    # in a fan along the facade so the service strip stays clear.
    n = 15 if not variety else 21
    for k in range(n):
        angle = k*2.39996+rng.uniform(-.24,.24)
        tilt = k/(n-1)
        span = np.cos(angle)*along+np.sin(angle)*across*.588
        side = -np.sin(angle)*along+np.cos(angle)*across*.589
        reach = (.2+.95*tilt)*size
        rise = size*(1.34-1.302*tilt)*rng.uniform(.8,1.082)
        length = reach*span+rise*UP
        width = size*(.076 if variety else .267)*rng.uniform(.87,1.07)
        tint = np.array([.262,.421,.553] if variety else [.348,.532,.624])
        leaf(leaves,p, length, width*side, UP*size*(.391 if variety else .232),
             tint*rng.uniform(.85,1.127),rng.integers(3))


def exchange(g,ground,shoots,leaves,joinery):
    """The gardening society's seedling swap is advertised on the board.
    A narrow, bracket-mounted shelf sits below the three posted notices.
    """
    origin = local(-215.26,-163.956)
    u,v = direction(-.036),direction(-.036-TAU*.25)
    def at(x,y,z=0.):
        return origin+x*u+z*v+y*UP
    timber,steel = [.294,.154,.078],[.068,.095,.09]
    beam(joinery,at(-.639,.453),at(.639,.453),UP,.033,.142,.004,timber)
    for side in (-1.,1.):
        a,b = side*.6345,side*.486
        beam(joinery,at(a,.288),at(a,.437),u,.009,.077,.002,steel)
        beam(joinery,at(a,.431),at(b,.431),UP,.012,.077,.002,steel)
        beam(joinery,at(a,.304),at(b,.424),UP,.012,.026,.002,steel)
    # A few cuttings of unequal ages. Small labels mark the rooted starts.
    rng = np.random.default_rng(81434)
    clay,slip,smoke = [.517,.221,.117],[.671,.591,.457],[.119,.224,.231]
    for j,(x,r,h,col) in enumerate(((-.47,.060,.108,slip),(-.258,.053,.082,clay),
                                    (-.064,.055,.087,clay),(.292,.064,.115,smoke),
                                    (.485,.048,.071,slip))):
        p = pot(g,ground,at(x,.4695),r,h,col,slip if j==3 else np.array(col)*.74)
        if j in (1,2,4):
            foot = p+v*.023-u*.026
            tip = foot+UP*.116-u*.019
            beam(joinery,foot,tip,u,.011,.003,.0007,slip)
            beam(joinery,tip-UP*.027,tip,u,.034,.0038,.0013,[.825,.798,.626])
        if j in (0,4):
            rosette(leaves,p,u,v,.083 if not j else .067,rng,int(j>0))
            continue
        for k in range(3):
            tip = p+u*(k-1)*.053+UP*rng.uniform(.088,.149)
            path = cubic(p,p+UP*.059,tip-UP*.046,tip,7)
            tube(shoots,path,np.linspace(.0028,.00131,7),[.486,.662,.359],5)
            for y in (2,4,6):
                for sign in (-1.,1.):
                    d = sign*direction(-.036+(y-4)*.53+k*.638)
                    length = d*rng.uniform(.025,.045)+UP*rng.uniform(-.007,.026)
                    width = np.cross(UP,d)*rng.uniform(.012,.021)
                    hue = [.449,.581,.667] if y==6 else [.271,.466,.578]
                    leaf(leaves,path[y],length,width,UP*.009,hue,rng.integers(3))


def ivy_leaf(g,p,side,tip,normal,size,hue):
    """Three-lobed ivy, slightly paler on the vein junction and young tips."""
    border = ((-.082,-.135),(-.385,-.11),(-.597,.126),(-.537,.254),
              (-.681,.47),(-.32,.462),(-.191,.726),(0.,1.),
              (.17,.754),(.304,.44),(.704,.492),(.56,.239),
              (.572,.147),(.411,-.068),(.267,-.149))
    points,colors,uv,faces = [p],[hue*1.172],[[.169,.441]],[]
    # Sample the interior of the same measured lamina used on trees. Geometry
    # alone describes the lobes, so a shrinking alpha mip cannot remove them.
    for j,(x,y) in enumerate(border):
        lift = .047*np.cos(3.14*x)-.104*y*y+.028*np.sin(9.4*y)
        points.append(p+size*(side*x+tip*y+normal*lift))
        colors.append(hue*(.872+.113*y+.041*abs(x)))
        uv.append((.169+.134*x,.441+.347*y))
        faces.append((0,j+1,(j+1)%len(border)+1))
    g.add(points,faces,colors,uv)


def vine(shoots,leaves):
    # House11 planterWall. The cap extends to ±.1055 at y=1.0335 m.
    # Grow from behind the wall, curve over the coping, trail down its face.
    root = local(-185.02484,-158.64911)
    u,v = direction(-.258),direction(-.258-TAU*.25)
    def at(x,y,z):
        return root+x*u+y*UP+z*v
    rng = np.random.default_rng(68916)
    root_x = 1.224
    stem = cubic(at(root_x,-.013,-.178),at(1.129,.405,-.164),
                 at(1.206,.566,-.159),at(1.093,.884,-.168))
    tube(shoots,stem,np.linspace(.012,.006,9),[.465,.572,.348],6)
    for j,(x,bottom,drift) in enumerate(((.608,.832,-.181),(.852,.579,-.108),
                                        (1.097,.713,.026),(1.298,.39,.2),(1.449,.768,.175))):
        top = at(x,1.069,-.079)
        path = cubic(stem[-1],stem[-1]+UP*.162,at(x,1.073,-.205),top)
        over = cubic(top,at(x-.023,1.085,.091),at(x+.035,1.081,.154),at(x,1.002,.156),7)
        hanging = cubic(over[-1],at(x+.036,.916,.167),at(x+drift-.056,bottom+.1,.154),
                        at(x+drift,bottom,.166),10)
        full = np.vstack([path,over[1:],hanging[1:]])
        tube(shoots,full,np.linspace(.0061,.00124,len(full)),[.531,.669,.423],6)
        # Alternate light-facing leaves, with the youngest tips a warmer green.
        count = int((1.08-bottom)/.049)+1
        for k in range(count):
            t = k/max(count-1,1)
            index = int(round(t*9))
            angle = (.77 if k%2 else -.77)+rng.uniform(-.286,.241)
            tip = np.sin(angle)*u-np.cos(angle)*UP
            side = np.cos(angle)*u+np.sin(angle)*UP
            point = hanging[index]
            neck = point+v*.014+tip*.022
            tube(shoots,[point,neck],[.0023,.0013],[.432,.631,.318],4)
            tone = np.array([.213,.375,.643])+np.array([.169,.164,.065])*t
            ivy_leaf(leaves,neck,side,tip,v,rng.uniform(.071,.109)*(1.-.23*t),tone)
        for k in range(5):
            p = over[k]
            sign = -1. if k%2 else 1.
            ivy_leaf(leaves,p,sign*v,sign*u,UP,rng.uniform(.072,.104),
                     np.array([.276,.428,.589])*rng.uniform(.785,1.122))


def porch(asset):
    """Append to the garden layer, reusing its measured bark, leaf and soil."""
    m = {item['name']:i for i,item in enumerate(asset.doc['materials'])}
    g,ground,shoots,leaves,joinery = (Geometry() for _ in range(5))
    planter(g,ground,shoots,leaves)
    exchange(g,ground,shoots,leaves,joinery)
    vine(shoots,leaves)
    g.emit(asset,'PorchCeramics',glaze(asset))
    ground.emit(asset,'PorchEarth',m['Garden soil'])
    shoots.emit(asset,'PorchStems',m['volunteer-zelkova'])
    leaves.emit(asset,'PorchLeaves',m['volunteer-crown-018'],tilt=.122)
    joinery.emit(asset,'PorchShelf',asset.material('Porch joinery',rough=.69))
