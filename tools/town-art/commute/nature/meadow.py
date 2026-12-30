"""Low cover for the R45 plot, in metres. Every blade, seed and petal has a bent profile."""
import numpy as np

from .gltf import Geometry, transform
from .herbage import cuticle, sickle, strip, trifoliate
from .soil import east_kerb, height, margin, mix, north_kerb, trail

UP = np.array([0., 0., 1.])
TAU = 2 * np.pi


def direction(angle):
    return np.array([np.cos(angle), np.sin(angle), 0.])


def blade(g, root, azimuth, reach, rise, width, color, twist=.5, arch=.0):
    d = direction(azimuth)
    points = []
    for t, taper in ((0., .74), (.43, 1.), (.79, .64), (1., 0.)):
        mid = root + d * reach * t ** 1.77 + UP * (rise * t + arch * np.sin(np.pi * t))
        span = direction(azimuth + np.pi / 2 + twist * t) * width * taper
        points.extend([mid - span, mid + span] if taper else [mid])
    # Keep the adaxial side facing the sky along the arch.
    faces = [[0, 2, 1], [1, 2, 3], [2, 4, 3], [3, 4, 5], [4, 6, 5]]
    tones = np.asarray([.51, .53, .91, .96, 1.17, 1.25, 1.49])
    g.add(points, faces, np.asarray(color) * tones[:, None])


def tuft(seed, tone, density, leggy=False):
    rng = np.random.default_rng(seed)
    g = Geometry()
    for _ in range(density):
        a = rng.uniform(0., TAU)
        out = rng.uniform(.06, 1.) ** .72
        r = direction(a) * (.047 * out) + direction(rng.uniform(0., TAU)) * rng.uniform(.003, .025)
        rise = rng.uniform(.111, .193) * (1.19 - .888 * out) * (1.34 if leggy else 1.)
        tint = rng.uniform(.76, 1.16) * np.array(tone)
        if rng.random() < .088:
            tint = np.array([.545, .387, .125])
        reach = rng.uniform(.081, .167) * (.31 + .76 * out)
        bend = rng.uniform(.034, .081) * (.7 + .41 * out)
        blade(g, r - UP * .007, a + rng.normal(0, .44), reach, rise,
              rng.uniform(.0037, .0079), tint, rng.uniform(-1.09, 1.11), bend)
    if seed % 3 == 1:
        # Rounded ground-hugging rosettes fill the gaps under wiry taller summer stalks.
        for k in range(7):
            blade(g, [.022, -.014, -.005], 2.4 * k, rng.uniform(.057, .102), rng.uniform(.02, .073),
                  rng.uniform(.009, .016), [.155, .302, .081], .25, .023)
    if leggy:
        # Narrow seed heads and fine bracts break up sunlit silhouettes.
        for _ in range(3):
            a = rng.uniform(0., TAU)
            p = direction(a) * .02
            size = rng.uniform(.19, .33)
            stalk = direction(a) * .048 + UP * size
            blade(g, p, a, .048, size, .00125, [.29, .33, .085], twist=.65)
            for j in range(7):
                blade(g, p + stalk * (.86 + j * .019), a + j * 2.4, .008, .021, .0023,
                      [.596, .456, .187], .1)
    return g


def sod_blades(seed, pigment, clover=False):
    """The same five neighbouring tillers at the cut verge and in the
    understorey of the meadow. Each tuft has young and mature leaves.
    """
    rng = np.random.default_rng(seed)
    g = Geometry()
    for j in range(5):
        centre = direction(2.4*j+rng.uniform(-.44,.44))*rng.uniform(.018,.081)
        main = rng.normal(0.,.38)
        length = rng.uniform(.036,.066)
        for k in range(3+(j%2)):
            a = main+(k-1.3)*rng.uniform(.38,.58)+rng.uniform(-.22,.22)
            root = centre+direction(rng.uniform(0.,TAU))*rng.uniform(.002,.018)-UP*.004
            age = rng.uniform(.08,.77) if k else rng.uniform(.67,1.)
            tint = np.array(pigment)*rng.uniform(.88,1.11)
            if age>.84:
                tint = tint*.61 + np.array([.312,.292,.101])*.39
            sickle(g,root,a,.019+.043*age,length*(1.24-.69*age),
                   rng.uniform(.0038,.0057), .003+.013*age,
                   rng.uniform(-.21,.21),rng.uniform(-.54,.61),tint,True)
    if clover:
        for j in range(3):
            p = direction(j*2.4)*.04-UP*.004
            v = direction(j*2.4+TAU*.25)*.00142
            bud = p+UP*rng.uniform(.038,.064)+direction(j*2.4)*.02
            g.add([p-v,p+v,bud], [[0,2,1]], [.13,.21,.046],
                  [(.02,.01),(.98,.01),(.5,.94)])
            trifoliate(g,bud,j*1.3,rng.uniform(.021,.029),[.128,.287,.105])
    return g


def daisy(seed, tone):
    rng = np.random.default_rng(seed)
    g = Geometry()
    for j in range(11):
        a = j * 2.4
        blade(g, np.zeros(3), a, rng.uniform(.042, .101), rng.uniform(.027, .084),
              rng.uniform(.006, .013), [.13, .241, .052], .36, .027)
    for j in range(4):
        a = j * 2.4
        p = direction(a) * rng.uniform(.03, .083)
        rise, reach = rng.uniform(.136, .224), rng.uniform(.025, .084)
        blade(g, p, a, reach, rise, .0016, [.245, .287, .087])
        head = p + direction(a) * reach + UP * rise
        x = direction(a) * .81 + UP * .59
        y = direction(a + np.pi / 2)
        z = np.cross(x, y)
        for k in range(10):
            b = k * TAU / 10
            d = x * np.cos(b) + y * np.sin(b)
            v = np.cross(z, d) * .0058
            tip = head + d * rng.uniform(.017, .026) + z * rng.uniform(.001, .006)
            m = (tip + head) * .5 + z * .002
            g.add([head, m - v, m + v, tip - v * .59, tip + v * .59],
                  [[0, 1, 2], [1, 3, 2], [2, 3, 4]], np.array(tone) * rng.uniform(.78, 1.04))
        ring = [head + .008 * (x * np.cos(b) + y * np.sin(b)) + z * .002 for b in np.arange(8) * TAU / 8]
        g.add([head + z * .009] + ring, [[0, k + 1, (k + 1) % 8 + 1] for k in range(8)], [.96, .5, .064])
    return g


def basal_rosette(seed, trifoliate_patch=False):
    """Plantain along the track, white clover where the grass stays lower."""
    rng = np.random.default_rng(seed)
    g = Geometry()
    for j in range(16):
        a = j*2.39996+rng.uniform(-.26,.26)
        d, v = direction(a), direction(a+TAU*.25)
        age = (j+.5)/16.
        reach = rng.uniform(.07,.113)*(.46+.64*age)
        rise = rng.uniform(.063,.096)*(1.-.8*age)
        width = rng.uniform(.012,.02)
        color = np.array([.155,.303,.092])*rng.uniform(.86,1.07)
        if trifoliate_patch and j%2==0:
            p = -UP*.006
            tip = d*reach + UP*(rise+.023)
            g.add([p-v*.00158,p+v*.00158,tip],[[0,2,1]],color,
                  [(.014,.012),(.986,.012),(.5,.99)])
            trifoliate(g,tip,a,rng.uniform(.024,.036),color*[.81,.94,1.18])
            continue
        # Four ribbed quarters across a long spoon-shaped blade, on a petiole.
        p,tri,tones,uv = [],[],[],[]
        for row,(t,w) in enumerate(((0.,.12),(.21,.18),(.36,.59),(.6,.94),
                                    (.74,1.),(.90,.64),(.984,.075))):
            mid = d*reach*t+UP*(-.007+rise*t+(.014+.016*age)*4.*t*(1.-t))
            for u in (-1.,-.43,0.,.43,1.):
                p.append(mid+v*width*w*u+UP*width*w*(.31*u*u+.084*(u==0.)))
                tones.append(color*(.54+.62*t+.17*(u==0.)+.052*abs(u)))
                uv.append((.5+.487*u,max(.006,t)))
            for j0 in range(4):
                if row:
                    b = (row-1)*5+j0
                    tri.extend([(b,b+5,b+1),(b+1,b+5,b+6)])
        g.add(p,tri,tones,uv)
    return g


def fescue(seed, color, count, short, seeded):
    """Neighbouring shoots lean with the prevailing wind. The outer, older
    blades curl back towards the soil while the young centres stand upright.
    """
    rng = np.random.default_rng(seed)
    g = Geometry()
    for j in range(count):
        if j%4==0:
            a = j*.6+rng.uniform(-.39,.39)
            center = direction(a)*rng.uniform(.021,.081)
            heading = rng.normal(0.,.445)+np.sin(a)*.31
            length = rng.uniform(.127,.179)*(.75 if short else 1.)
            tint = np.array(color)*rng.uniform(.92,1.08)
        root = center+direction(rng.uniform(0.,TAU))*rng.uniform(.003,.017)-UP*.004
        angle = heading+(j%4-1.5)*rng.uniform(.31,.52)+rng.uniform(-.14,.14)
        # Vary growth within each tiller, keeping the crowns broad and soft.
        age = (.78,.35,.13,.59)[j%4]+rng.uniform(-.105,.16)
        reach = (.048+.114*age)*rng.uniform(.92,1.11)*(.81 if short else 1.)
        rise = length*(1.13-.865*age)*rng.uniform(.86,1.08)
        arch = (.008+.054*age)*rng.uniform(.75,1.05)
        colour = tint*[1.+.093*age,1.,1.07-.16*age]
        if age>.84:
            colour = colour*.54+np.array([.178,.136,.047])
        width = rng.uniform(.0045,.0063)*(.914+.147*age)
        sickle(g,root,angle,reach,rise,width,arch,rng.uniform(-.22,.22),
               rng.uniform(-.72,.79),colour)
    if seeded:
        # A continuous arched head with alternate glumes, avoiding detached
        # yellow dots at a distance. Its entire stalk remains rooted.
        for j in range(2):
            a = rng.uniform(-.41,.62)
            root = direction(a)*.037-UP*.004
            d,side = direction(a),direction(a+TAU*.25)
            top = rng.uniform(.223,.295)
            t = np.array([.006,.33,.57,.74,.79,.815,.841,.87,.90,.935,.968,.989])
            w = np.array([.00186,.00165,.00153,.00145,.0027,.0041,.0047,
                          .00435,.00487,.00398,.0028,.00117])
            p = root+np.outer(top*t,UP)+np.outer(.026*t+.078*t**3,d)
            lr = np.array([0.,0.,0.,0.,0.,-.18,.16,-.17,.15,-.13,.10,0.])
            hue = np.array([.235,.294,.088])+np.outer(mix((t-.739)/.095),[.24,.093,.076])
            strip(g,p-np.outer(w*(1.+lr),side),p+np.outer(w*(1.-lr),side),t,hue)
    return g


def rooted(g, instances, clover=False):
    """Bury exposed roots on the downhill side of a tuft. Keep the measured
    planting plan and all scale and rotation components intact.
    """
    # Every blade starts with a pair of points at grade. For the trifoliate
    # clover count only stems, never the leaves attached at their tips.
    ends = np.vstack([p[:2] for k,p in enumerate(g.p) if not clover or k<17 or len(p)==3])
    matrices = np.array(instances)
    for start in range(0,len(matrices),256):
        m = matrices[start:start+256]
        centre = m[:,:3,3]
        p = ends[None] @ m[:,:3,:3].transpose(0,2,1) + centre[:,None,:]
        x,y,z = p.transpose(2,0,1)
        exposure = np.max(z-height(x,y),axis=1)
        inside = margin(centre[:,0],centre[:,1]) > .03
        centre[inside,2] -= np.clip(exposure[inside]+.0016,0.,.011)
    return matrices


def thatch(asset, meadow):
    """Low runners underneath the R45b clumps, laid parallel to the worn path."""
    rng = np.random.default_rng(31847)
    x,y = rng.uniform([-5.49,-11.39],[6.06,11.58],(8650,2)).T
    rim = margin(x,y)
    path = np.abs(trail(x,y))
    pressure = mix((path-.32)/.67)
    wave = .54*np.sin(3.78*x-1.26*y)+.38*np.cos(4.63*y+2.4*x)+.27*np.sin(2.14*y-.86*x)
    keep = (rim>.085)&(path>.37)&(rng.random(len(x))<(.69+.32*wave)*pressure)
    lay = .42+.71*np.sin(1.35*x+.84*y)+.32*np.cos(2.69*y-x*.24)
    lay = lay*pressure+(1.-pressure)*(TAU*.25-.21*np.cos(.34*y))
    z = height(x,y)
    groups = [[],[],[]]
    for j in np.flatnonzero(keep):
        p = np.array([x[j],y[j],z[j]-.003])
        s = min(rim[j]/.178, rng.uniform(.85,1.28))
        h = (.41+.59*pressure[j])*rng.uniform(.83,1.35)*(.95+.24*wave[j])
        k = int(rng.choice(3,p=[.43,.44,.13]))
        groups[k].append(transform(p,lay[j]+rng.normal(0,.34),[s,s,h]))
    for k,tint in enumerate(([.142,.248,.086],[.208,.285,.089],[.194,.286,.086])):
        g = sod_blades(69455+k,tint,k==2)
        g.emit(asset,'MeadowLow'+str(k),meadow,rooted(g,groups[k],k==2),tilt=.588)


def grasses(asset, verge):
    rng = np.random.default_rng(46028)
    source = np.vstack([asset.src['00'], asset.src['R45b']])
    roots = source[:, :2]
    # Feather the registered edge towards, but never through, the new stone kerb.
    xx, yy = rng.uniform([-5.49, -11.39], [6.06, 11.58], (9900, 2)).T
    fringe = margin(xx, yy)
    curb = np.minimum(east_kerb(yy) - xx, north_kerb(xx) - yy)
    corridor = .58 + .29 * np.sin(1.4 * xx + yy * 2.6) + .17 * np.sin(3.2 * xx + yy * 4.1)
    prob = np.where(curb < 1.28, np.maximum(.37, corridor), mix(fringe / .9))
    sel = (fringe > .064) & (fringe < 1.23) & (rng.random(len(xx)) < prob)
    roots = np.vstack([roots, np.column_stack([xx[sel], yy[sel]])])
    strength = np.r_[source[:, 5] / 1.64, rng.uniform(.46, .83, sel.sum())]
    x, y = roots.T
    d = margin(x, y)
    path = abs(trail(x, y))
    wave = np.sin(x * 2.38 + y * .63) + np.sin(y * 2.14 - x * .56) * .72 + np.cos(y * 4.3 + x * .4) * .44
    curb = np.minimum(east_kerb(y) - x, north_kerb(x) - y)
    grade = mix((d - .03) / .97)
    grade = np.where(curb < 1.28, np.maximum(.45, mix((d + .16) / .92)), grade)
    grade = grade * (.2 + .8 * mix((path - .205) / .93))
    scale = strength * (.84 + .17 * wave) * (.15 + .85 * grade)
    shade = np.cos(1.28 * x - .73 * y) + .53 * np.sin(3.7 * y + x * .63) + rng.normal(0, .45, len(x))
    lay = .42+.71*np.sin(1.35*x+.84*y)+.32*np.cos(2.69*y-x*.24)
    # Compressed verge follows the curving track, open field follows the wind.
    pressed = 1.-mix((path-.36)/.67)
    lay = lay*(1.-pressed) + pressed*(TAU*.25-.21*np.cos(.34*y))
    sets = [[] for _ in range(6)]
    flowers = [[], [], []]
    for k in np.flatnonzero((d > .05) & (scale > .13) & (path > .24)):
        pos = np.array([x[k], y[k], height(x[k], y[k]) - .005])
        s = scale[k]
        size = .486 + .7 * min(s, 1.21)
        tint = shade[k]
        choice = 0 if tint < -.82 else 1 if tint < .09 else 2 if tint < .97 else 3
        if s < .48:
            choice = 4
        elif tint > .1 and s > .69 and rng.random() < .103:
            choice = 5
        size = min(size, d[k]/.267)
        sets[choice].append(transform(pos, lay[k] + rng.uniform(-.402, .402),
                                      [size, size * rng.uniform(.81, 1.11), s * 1.22]))
        if .42 < s < 1.38 and tint > .52 and wave[k] > -.17 and rng.random() < .14:
            variety = 0 if y[k] > 4 or tint > 1.2 else 1 if x[k] > 0 else 2
            flowers[variety].append(transform(pos, rng.uniform(0., TAU), rng.uniform(.63, 1.22)))
    for p, s in verge:
        sets[4].append(transform(p, rng.uniform(0., TAU), [.82, .82, s]))
    groundcover = [[], []]
    for key in sorted(k for k in asset.src if k.endswith('roots') and not k.startswith('shrub_04')):
        for x0, y0 in asset.src[key][:, :2, 3]:
            position = np.array([x0, y0, height(x0, y0) - .0038])
            stand = int(np.sin(.94*x0-.71*y0)+.4*np.cos(1.13*y0)>.41)
            groundcover[stand].append(transform(position,rng.uniform(0.,TAU),rng.uniform(.65,1.18)))
            for j in range(3):
                point = position + direction(j * 2.4) * rng.uniform(.025, .109)
                sets[4].append(transform(point, rng.uniform(0., TAU), [.58, .58, rng.uniform(.17, .42)]))
    meadow = asset.material('Fine fescue', rough=.87)
    wax = cuticle(asset,'Fescue cuticle')
    for j,name in enumerate(('MeadowRosette','MeadowTrifolium')):
        if groundcover[j]:
            basal_rosette(46093+j,j==1).emit(asset,name,wax,groundcover[j],tilt=.41)
    thatch(asset, wax)
    swatches = [([.103,.226,.093],28), ([.141,.271,.092],27), ([.207,.319,.103],26),
                ([.282,.345,.119],24), ([.156,.251,.077],18), ([.245,.321,.096],19)]
    for k, ((color, count), group) in enumerate(zip(swatches, sets)):
        for j,suffix in enumerate(('', 'B')):
            g = fescue(4610 + k + j*100, color, count, k == 4, k == 5)
            g.emit(asset, 'Meadow' + str(k) + suffix, wax, rooted(g,group[j::2]), tilt=.579)
    for k, tone in enumerate(([.96, .936, .785], [.985, .67, .128], [.769, .627, .917])):
        if flowers[k]:
            daisy(453 + k, tone).emit(asset, 'Flowers' + str(k), meadow, flowers[k], tilt=.12)
    return meadow


def litter(asset):
    rng = np.random.default_rng(46171)
    g = Geometry()
    xy = asset.src['Windrows'][:, :2]
    # Windrows stay registered. A few mineral fragments wear through at the footpath edges.
    y = rng.uniform(-11, 11, 410)
    path = np.column_stack([trail(0., y) * -1 + rng.normal(0., .63, len(y)), y])
    xx = rng.uniform(-5.28, 4.29, 94)
    yy = rng.uniform(-10.62, 11.19, 191)
    flank = np.column_stack([east_kerb(yy) - rng.uniform(.058, .36, len(yy)), yy])
    top = np.column_stack([xx, north_kerb(xx) - rng.uniform(.052, .33, len(xx))])
    for k, (x, y) in enumerate(np.vstack([xy, path, flank, top])):
        if margin(x, y) < .064:
            continue
        root = np.array([x, y, height(x, y) + .001])
        a = rng.uniform(0., TAU)
        f, s = direction(a), direction(a + np.pi / 2)
        detail = rng.random()
        if detail < .56 and k < len(xy):
            length = rng.uniform(.035, .086)
            v, w = f * length, s * length * .24
            curl = UP * rng.uniform(.004, .013)
            colour = np.array([.345,.205,.083])*(.41+.665*rng.uniform(.44,1.36))
            colour *= [1.-.14*np.cos(a),1.,1.+.15*np.sin(a)]
            pts,faces,hues = [],[],[]
            for j,(t,width) in enumerate(((0.,.084),(.21,.763),(.42,1.),(.619,.853),(.784,.584),(1.,.056))):
                centre = root+v*(t-.5)+curl*(t-.5)**2*3.8
                for u in (-1.,0.,1.):
                    p = centre+w*(u*width+.145*np.sin(t*3.14))
                    pts.append(p+curl*(.26*abs(u)-.16*u*np.sin(t*5.)))
                    hues.append(colour*(.791+.265*t+.139*(u==0.)))
                if j:
                    for side in (0,1):
                        b = 3*(j-1)+side
                        faces.extend([(b,b+3,b+1),(b+1,b+3,b+4)])
            g.add(pts,faces,hues)
        elif detail < .68 and k < len(xy):
            v = f * rng.uniform(.062, .173) + UP * .006
            g.add([root, root + s * .006, root + UP * .007, root + v, root + v + s * .003],
                  [[0, 3, 2], [2, 3, 4], [1, 2, 4]], [.176, .107, .052])
        else:
            r = rng.uniform(.007, .036)
            radii = rng.uniform(.6,1.3,6)
            c = np.array([.342,.277,.205])*(.451+.476*rng.uniform(.53,1.76))
            c *= [1.+.094*np.cos(a),1.,1.+.136*np.sin(a)]
            # A buried flange, asymmetric shoulder and a small top plane.
            theta = np.arange(12)*TAU/12.
            scale = np.interp(np.arange(12)*.5,np.arange(7),np.r_[radii,radii[0]])
            shape = r*(.43+.57*scale)
            outline = np.outer(np.cos(theta)*shape,f)+np.outer(np.sin(theta)*shape,s)*(.65+.14*scale[0])
            peak = r*(.202+.19*(scale[3]-.6))
            pts,hues,faces = [],[],[]
            for j,(width,lift,light) in enumerate(((1.,-.31,.67),(.93,.31,.88),(.77,.797,1.),(.51,1.,1.036))):
                ring = root+width*outline+f*r*.085*j+UP*peak*lift
                ring += np.outer(.16*peak*np.sin(theta+.77*j),UP)
                if j==0:
                    ring[:,2] -= .0031
                pts.extend(ring)
                hues.extend(np.outer((.956+.044*scale)*light,c))
                for h in range(12):
                    if j:
                        u,v = (j-1)*12+h,(j-1)*12+(h+1)%12
                        faces.extend([(u,v,u+12),(u+12,v,v+12)])
            faces.extend([(36,h,h+1) for h in range(37,47)])
            g.add(pts,faces,hues)
    g.emit(asset,'Litter',asset.material('Windrows',rough=.874))
