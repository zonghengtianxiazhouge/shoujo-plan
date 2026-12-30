"""Level client projection of the registered R45b erosion, pigment and litter field."""
import cv2
import numpy as np
from PIL import Image


ORIGIN = np.array([5.6, 12.])
SPAN = np.array([11.67, 24.], dtype='f')


def trail(x, y):
    return x - (.72 + .65 * np.sin(y * .34) + .25 * np.sin(y * .85))


def mix(t):
    a = np.clip(t, 0., 1.)
    return a * a * (3. - 2. * a)


def east_kerb(y):
    return np.interp(y, [-11.4, -7.2, 8.8, 10.8, 11.7], [6.01, 5.693, 4.92, 4.799, 4.74])


def north_kerb(x):
    return np.interp(x, [-5.5, -3.9, 1.3, 4.35, 4.84], [11.03, 11.145, 11.472, 11.568, 11.57])


def margin(x, y):
    # Correspond to the inner edge of the new paving. Leave its rounded corner exposed.
    east = east_kerb(y) - x
    north = north_kerb(x) - y
    arc = .77 - np.hypot(np.maximum(.77 - east, 0), np.maximum(.77 - north, 0))
    arc = np.where((east < .77) & (north < .77), arc, 20.)
    return np.minimum.reduce([x + 5.49, 11.39 + y, north, east, arc])


def height(x, y):
    # Sub-centimetre ripples, a worn strip and small tussock banks. Feet remain on the flat map.
    t = trail(x, y)
    h = .003 + .005 * np.sin(2.03 * x + y * .77) * np.cos(1.75 * y) + .003 * np.cos(6.2 * x + 3 * y)
    h += .009 * np.exp(-((abs(t) - 1.07) / .53) ** 2) - .004 * np.exp(-(t / .7) ** 2)
    # Low root cushions survive in sheltered patches. The footfall line stays
    # smooth and the grade returns to the measured level at the pavement.
    tuft = .5+.21*np.sin(8.1*x+2.8*y)+.19*np.cos(7.03*y-1.23*x)+.1*np.sin(5*x-9.7*y)
    h += .021*tuft**2*mix((abs(t)-.38)/.87)
    h += .0052*np.exp(-((abs(t)-.54-.084*np.sin(1.04*y))/.22)**2)
    h -= .0021*np.exp(-((t-.073*np.cos(.97*y))/.192)**2)
    return -.006 + (h + .006) * mix(margin(x, y) / .6)


def chart(asset, points, dimensions):
    """Resample measured colours with a weighted splat so the non-rectangular rim can fade."""
    width, height = dimensions
    p = asset.src['soilpos']
    x, y = np.rint((p[:, :2] + ORIGIN) / SPAN * [width - 1, height - 1]).astype('i').T
    src = np.column_stack([asset.src['cover'][:, :2], asset.src['tint'][:, :3], np.ones(len(x))])
    im = np.zeros((height, width, 6), dtype='f')
    np.add.at(im, (y, x), src)
    im = cv2.GaussianBlur(im, (9, 9), 1.55)
    field = im[:, :, :-1] / np.maximum(1.e-7, im[:, :, -1:])
    fringe = (im[:, :, -1] < .02)[:, :, None]
    xx, yy = points[:, 0].reshape(height, width), points[:, 1].reshape(height, width)
    fallback = .67 - .64 * np.exp(-(trail(xx, yy) / .79) ** 2)
    shoulder = np.minimum(east_kerb(yy) - xx, north_kerb(xx) - yy)
    fallback -= (.26 + .13 * np.sin(3.3 * yy + 4.7 * xx)) * np.exp(-(shoulder / .23) ** 2)
    extrapolated = np.dstack([fallback, fallback * 0., .137 - .11 * fallback,
                              .092 - .012 * fallback, .054 - .046 * fallback])
    return np.where(fringe, extrapolated, field).astype('f')


def contacts(asset, w, h):
    """Narrow contact and an irregular straw bed around the actual root knots."""
    hit = np.zeros((h,w),'f')
    plants = np.vstack([asset.src['00'],asset.src['R45b']])
    pos = plants[:,:2]
    q = np.rint((pos+ORIGIN)/SPAN*[w,h]).astype('i')
    press = mix((np.abs(trail(*pos.T))-.24)/.84)
    force = np.minimum(1.,plants[:,5]*.61)*press
    px = w/float(SPAN[0])
    for (x,y),s in zip(q,force):
        if s>.07:
            a = .52+.48*np.sin(x*.0042)+.41*np.cos(y*.007)
            radii = (round(px*(.022+.041*s)),round(px*(.014+.024*s)))
            cv2.ellipse(hit,(int(x),int(y)),radii,np.degrees(a),0,360,float(s),-1)
    return cv2.GaussianBlur(hit,(0,0),.022*px),cv2.GaussianBlur(hit,(0,0),.065*px)


def maps(asset, field):
    """Resample R44f scans on one continuous island. Give the exposed earth
    its own compacted band, granular shoulders and a bed of pressed dry stems.
    Use strips so increasing ground detail does not multiply peak memory.
    """
    w, h = 1984,4096
    rng = np.random.default_rng(45028)
    px = w/float(SPAN[0])
    fields = {}
    for key in ('dirt','sparse-grass'):
        for channel in ('color','relief'):
            with Image.open(asset.root/('ecology-'+key+'-'+channel+'.webp.raw')) as im:
                src = np.asarray(im)
            # Integrate each sample over its footprint in the scan. Retain the
            # measured roughness in A separately from the OpenGL relief.
            sigma = 1.51 if channel=='color' else 1.36
            fields[key,channel] = cv2.GaussianBlur(src,(0,0),sigma)
    cover = cv2.resize(field[:,:,:2],(w,h),interpolation=cv2.INTER_CUBIC)
    knot,mat = contacts(asset,w,h)
    # Organic changes of scale follow the meander, with longitudinal wear
    # where feet disturb the gravel and more humid pockets off the path.
    def noise(u,v):
        return cv2.resize(rng.standard_normal((v,u),dtype='f'),(w,h),interpolation=cv2.INTER_CUBIC)
    broad = noise(13,21)
    banks = noise(42,63)
    grain = noise(148,313)
    wear = noise(69,48)
    pigment = np.empty((h,w,3),dtype='u1')
    normal = np.empty_like(pigment)
    polish = np.empty((h,w),dtype='u1')
    def raw(a):
        return np.clip(a+.5,0,255).astype('u1')
    for start in range(0,h,144):
        rows = slice(start,min(h,start+144))
        x = (np.arange(w,dtype='f')[None,:]+.5)*(float(SPAN[0])/w)-5.6
        y = (np.arange(rows.start,rows.stop,dtype='f')[:,None]+.5)*24./h-12.
        macro,fine = broad[rows],grain[rows]
        verge = banks[rows]
        t = trail(x,y)
        u = (x+.055*macro+.014*verge)*2048./2.78
        v = (-y+.037*wear[rows]+.014*macro)*2048./2.78
        def sampled(key,channel):
            return cv2.remap(fields[key,channel],u,v,cv2.INTER_LINEAR,
                             borderMode=cv2.BORDER_WRAP).astype('f')
        dirt = sampled('dirt','color')
        sod = sampled('sparse-grass','color')
        earth_relief = sampled('dirt','relief')
        sod_relief = sampled('sparse-grass','relief')
        # Keep the original R45b register. Bare ground is a continuous warm
        # mineral surface, not a green cast wherever the grass thins out.
        footprint = np.abs(t+.06*verge+.024*fine)
        centre = (1.-mix((footprint-.046)/.56))*(.88+.12*np.tanh(wear[rows]))
        live = np.clip(cover[rows,:,0],0.,1.)
        felt = mix((live-.18+.039*macro+.047*verge+.025*fine)/.61)
        felt *= 1.-.96*centre
        mass = np.clip(mat[rows]*1.9,0.,1.)
        shoots = mix((.72*felt+.53*mass-.16)/.83)
        litter = np.clip(cover[rows,:,1],0.,1.)
        # Desaturate scan chroma separately from luminance. The original
        # straw scan contains a very yellow channel and scattered green dots.
        earth = 1.06*(dirt[:,:,1]-153.)+.24*(dirt[:,:,0]-167.)
        fibre = .48*(sod[:,:,0]-150.)+.29*(sod[:,:,1]-133.)
        moss = np.clip(.46+.12*macro-.10*verge+.26*mass,.04,.95)
        path = np.array([166.,142.,107.],dtype='f')+earth[...,None]
        path += centre[...,None]*[12.,12.,13.]
        straw = np.array([142.,143.,94.],dtype='f')+fibre[...,None]
        straw += moss[...,None]*[-22.,-1.,4.]
        color = path + (straw-path)*felt[...,None]
        color += shoots[...,None]*[-10.,-2.,-3.]
        color += (2.8*macro+2.1*verge+1.7*fine-12.*litter)[...,None]
        color *= (1.-.115*knot[rows]-.048*mass)[...,None]
        pigment[rows] = raw(color)
        # Use the actual union of the two normal fields; worn centres are
        # flatter, exposed quartz is rougher than compacted fine soil.
        xy = earth_relief[:,:,:2]-127.5
        xy *= (1.04-.37*centre)[...,None]
        xy += ((sod_relief[:,:,:2]-127.5)*.76-xy)*felt[...,None]
        xy = np.clip(xy,-96.,96.)
        inv = 127.5/np.sqrt(127.5**2+(xy*xy).sum(2))
        normal[rows,:,:2] = raw(127.5+xy*inv[...,None])
        normal[rows,:,2] = raw(127.5+127.5*inv)
        rough = earth_relief[:,:,3]+(sod_relief[:,:,3]-earth_relief[:,:,3])*felt
        polish[rows] = raw(np.clip(213.+.62*(rough-178.)-24.*centre+14.*felt-
                                   12.*mass+6.*verge,155.,249.))
    def texture(name, array, quality):
        return asset.texture(name,bitmap=Image.fromarray(array[::-1]),quality=quality)
    return (texture('trail',pigment,94),texture('trail relief',normal,92),
            texture('trail wear',polish,91))


def ground(asset):
    w, h = 221, 453
    x, y = np.meshgrid(np.linspace(-ORIGIN[0], SPAN[0] - ORIGIN[0], w), np.linspace(-12., 12., h))
    x, y = x.ravel(), y.ravel()
    p = np.column_stack([x, y, height(x, y)])
    uv = (p[:, :2] + ORIGIN) / SPAN
    # Keep the surveyed erosion chart at its native density. Resample it
    # independently of the more finely tessellated walking surface.
    xx,yy = np.meshgrid(np.linspace(-ORIGIN[0],SPAN[0]-ORIGIN[0],145),
                        np.linspace(-12.,12.,309))
    field = chart(asset,np.column_stack([xx.ravel(),yy.ravel()]),(145,309))
    pigment, normal, wear = maps(asset,field)
    mat = asset.material('Root mat and worn footpath',pigment,normal,strength=.81,rough=1.,
                         blend=True,double=False)
    asset.doc['materials'][mat]['pbrMetallicRoughness']['metallicRoughnessTexture'] = wear
    t = cv2.resize(field,(w,h),interpolation=cv2.INTER_LINEAR).reshape(-1,5)
    # Apply the original macro values as gentle occlusion, with a cool shadow under live plants.
    gain = np.clip(.739 + t[:, 2:] * [1.06, 1.06, 1.37], .71, .96)
    gain *= 1. - t[:, 1:2] * .09
    for k in asset.src:
        if k.endswith('Barkworld') or (k.startswith('framework_') and k.endswith('world')):
            cx, cy = asset.src[k][:2, 3]
            d2 = (cx - x) ** 2 + (cy - y) ** 2
            # The canopy is shadowed by the client. Retain just the soft
            # contact immediately below the actual trunk, never a dark disk.
            gain *= (1. - .16*np.exp(-d2/.049))[:,None]
    # Small, soft contact marks anchor every scanned herb to the level client surface.
    roots = np.vstack([asset.src[key][:, :2, 3] for key in asset.src if key.endswith('roots')])
    support = np.zeros((h, w), 'f')
    coord = np.rint((roots + ORIGIN) / SPAN * [w - 1, h - 1]).astype('i')
    support[coord[:, 1], coord[:, 0]] = 1.
    strength = cv2.GaussianBlur(support, (7, 7), 1.18).ravel()[:, None]
    gain *= np.clip(1.-1.14*strength,.89,1.)
    d = margin(x, y)
    ragged = .1 * np.sin(6.5 * x + 1.7 * y) + .09 * np.cos(5.1 * y - 1.7 * x)
    # The paved edges can be fully covered up to the kerb. Opposite sides dissolve into the garden.
    feather = np.minimum(x + 5.49, y + 11.39)
    alpha = mix((feather + ragged - .18) / .88) * mix(d / .097)
    colors = np.column_stack([gain, alpha])
    k = np.arange(w * h).reshape(h, w)[:-1, :-1].ravel()
    triangles = (k[:, None, None] + [[0, 1, w], [w, 1, w + 1]]).reshape(-1, 3)
    triangles = triangles[alpha[triangles].max(1) > .001]
    asset.mesh('Soil', mat, p, triangles, colors, uv)
