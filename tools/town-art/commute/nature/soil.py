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
    h += .022*tuft**2*mix((abs(t)-.38)/.87)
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
    """Soft skylight occlusion under the measured roots. The grain is finest
    at the attachment and falls off across the laid outside leaves.
    """
    mask = np.zeros((h,w),'f')
    plants = np.vstack([asset.src['00'],asset.src['R45b']])
    pos = plants[:,:2]
    q = np.rint((pos+ORIGIN)/SPAN*[w,h]).astype('i')
    press = mix((np.abs(trail(*pos.T))-.24)/.84)
    force = np.minimum(1.,plants[:,5]*.61)*press
    for (x,y),s in zip(q,force):
        if s>.085:
            cv2.ellipse(mask,(int(x),int(y)),(int(2+5*s),int(2+3.8*s)),24,0,360,float(s),-1)
    soft = cv2.GaussianBlur(mask,(0,0),5.9)
    return np.clip(.148*cv2.GaussianBlur(mask,(0,0),2.4)+.081*soft,0.,.17)


def maps(asset, field):
    # Author a single non-repeating UV island. Slight domain warping breaks up scan tiling.
    w, h = 1344, 2880
    rng = np.random.default_rng(45028)
    def noise(width, height):
        return cv2.resize(rng.normal(size=(height, width)).astype('f'), (w, h),
                          interpolation=cv2.INTER_CUBIC)
    broad = noise(18, 36)
    detail = noise(148, 312)
    grain = noise(403, 956)
    tu = np.arange(w, dtype='f')[None, :] / w * SPAN[0]
    tv = -np.arange(h, dtype='f')[:, None] / h * SPAN[1]
    u = (tu + .047 * broad + .014 * detail) * 2048 / 2.78
    v = (tv + .043 * noise(14, 32) + .016 * grain) * 2048 / 2.78
    cover = cv2.resize(field[:, :, 0], (w, h))
    litter = cv2.resize(field[:, :, 1], (w, h))
    def sample(key, diffuse):
        with Image.open(asset.root / ('ecology-' + key + '.webp.raw')) as im:
            src = np.array(im.convert('RGB'))
        if diffuse:
            src = cv2.GaussianBlur(src, (5, 5), 1.1)
        return cv2.remap(src, u, v, cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP).astype('f')
    # Pebble rims, small flints, fine lashes of dried grass and a warm, compacted centre.
    dirt = sample('dirt-color', True)
    sod = sample('sparse-grass-color', True)
    dirt /= np.array([167,153,135],dtype='f')
    dirt = 1. + (dirt-1.)*1.68
    sod /= np.array([150,133,78],dtype='f')
    sod = 1. + (sod-1.)*.83
    # Broken green fringe and a cooler, moist felt beneath the tussocks.
    # Retain the original scan and decompress the edge of the scuffed soil.
    contact = contacts(asset, w, h)
    amount = mix((cover - .11 + broad * .078 + detail * .125 + grain * .055 + .44*contact)*1.47)
    tone = 1.+.047*broad+.046*detail+.027*grain-.31*litter-contact
    dirt *= np.array([180, 160, 129],dtype='f')
    sod *= np.array([134, 157, 101],dtype='f')
    amount = amount[:,:,None]
    base = (dirt*(1.-amount)+sod*amount)*tone[:,:,None]
    del contact, dirt, sod, tone, cover, litter
    def image(rgb):
        return Image.fromarray(np.clip(rgb[::-1], 0, 255).astype('u1'))
    pigment = asset.texture('trail', bitmap=image(base), quality=93)
    del base
    normal = sample('dirt-relief', False) * (1 - amount) + sample('sparse-grass-relief', False) * amount
    normal[:, :, :2] += np.stack([cv2.Sobel(grain, cv2.CV_32F, dx=1, dy=0),
                                  cv2.Sobel(grain, cv2.CV_32F, dx=0, dy=1)], axis=2) * 2.5
    return pigment, asset.texture('trail relief', bitmap=image(normal), quality=87)


def ground(asset):
    w, h = 145, 309
    x, y = np.meshgrid(np.linspace(-ORIGIN[0], SPAN[0] - ORIGIN[0], w), np.linspace(-12., 12., h))
    x, y = x.ravel(), y.ravel()
    p = np.column_stack([x, y, height(x, y)])
    uv = (p[:, :2] + ORIGIN) / SPAN
    field = chart(asset, p, (w, h))
    pigment, normal = maps(asset, field)
    mat = asset.material('Root mat and worn footpath', pigment, normal, strength=.72, rough=.94,
                         blend=True, double=False)
    t = field.reshape(-1, 5)
    # Apply the original macro values as gentle occlusion, with a cool shadow under live plants.
    gain = np.clip(.67 + t[:, 2:] * [1.15, 1.75, 1.73], .59, .96)
    gain *= 1. - t[:, 1:2] * .4
    for k in asset.src:
        if k.endswith('Barkworld') or (k.startswith('framework_') and k.endswith('world')):
            cx, cy = asset.src[k][:2, 3]
            d2 = (cx - x) ** 2 + (cy - y) ** 2
            gain *= (1. - .47 * np.exp(-d2 / .208))[:, None]
    # Small, soft contact marks anchor every scanned herb to the level client surface.
    roots = np.vstack([asset.src[key][:, :2, 3] for key in asset.src if key.endswith('roots')])
    support = np.zeros((h, w), 'f')
    coord = np.rint((roots + ORIGIN) / SPAN * [w - 1, h - 1]).astype('i')
    support[coord[:, 1], coord[:, 0]] = 1.
    strength = cv2.GaussianBlur(support, (7, 7), 1.18).ravel()[:, None]
    gain *= np.clip(1. - 2.87 * strength, .49, 1.)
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
