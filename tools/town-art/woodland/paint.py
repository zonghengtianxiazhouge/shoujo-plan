"""Original botanical shoots and seamless relief for the Waterwheel forest.

Every lamina has its own orientation, curvature, veins, colour and normal.
All coordinates in a tile run from the petiole at (0.5, 0) up to its tip.
"""
from math import cos, pi, sin
from random import Random

import cv2
import numpy as np
from PIL import Image

from nature.gltf import bleed, unit

SIZE = 1024
WAX = np.array([223., 231., 216.])
GRAIN = np.array([187., 193., 167.])


def byte(a):
    return np.clip(a + .5, 0, 255).astype('u1')


class Shoot:
    def __init__(self, seed):
        self.r = Random(seed)
        self.colour = np.zeros((SIZE, SIZE, 4), 'u1')
        self.surface = np.full_like(self.colour, [128, 128, 255, 174])

    def stem(self, a, b, width, colour=GRAIN):
        p = lambda v: (round(v[0]*SIZE), SIZE-1-round(v[1]*SIZE))
        for scale, value, shift in [(1., .72, 0), (.59, 1., width*.135)]:
            offset = np.array([shift, 0.])
            cv2.line(self.colour, p(a+offset), p(b+offset),
                     (*byte(colour*value).tolist(), 255), max(1, round(width*SIZE*scale)))
            cv2.line(self.surface, p(a+offset), p(b+offset),
                     (130, 124, 255, 207), max(1, round(width*SIZE*scale)))

    def leaf(self, a, b, breadth, tint, kind='elm'):
        """Shade curved blades in the tile plane before the panel itself is bent."""
        d = b-a
        length = np.linalg.norm(d)
        if length < 1.e-6:
            return
        d /= length
        shift = self.r.uniform(-.28, .28)
        curl = self.r.uniform(-.29, .29)
        n = np.array([-d[1], d[0]])
        margin = abs(n)*breadth*.78+.002
        i, j = np.maximum(0, np.floor((np.minimum(a, b)-margin)*SIZE)).astype(int)
        end, top = np.minimum(SIZE, np.ceil((np.maximum(a, b)+margin)*SIZE)).astype(int)
        if i>=end or j>=top:
            return
        y, x = np.ogrid[j:top, i:end]
        x = x.astype('f')/SIZE-a[0]
        y = y.astype('f')/SIZE-a[1]
        f = np.clip(x*float(d[0]/length)+y*float(d[1]/length), 0, 1)
        v = x*float(n[0]*2/breadth)+y*float(n[1]*2/breadth)-4*f*(1-f)*shift
        profile = 4*f*(1-f)
        if kind=='needle':
            radius = profile**.64*(1.17-.47*f)
        elif kind=='petal':
            radius = profile**.44*(.54+.84*f)
            radius *= 1.-.063*np.cos(15*f)
        elif kind=='fern':
            radius = profile**.58*(1.22-.52*f)*(1-.095*np.sin(f*29)**2)
        else:
            radius = profile**.74*(1.218-.428*f)
            if kind=='elm':
                radius *= .984+.016*np.sin(98*f+2.2*v)
        valid = np.abs(v)<radius
        if not np.any(valid):
            return
        u, v, radius = f[valid], v[valid], radius[valid]
        fold = v / np.maximum(radius, .005)
        # A folded lamina has two muted planes with a sharp midrib between.
        ridge = np.exp(-np.square(v*16.))
        shoulders = np.tanh(v*14.)
        level = .858+.159*u+.066*shoulders+.121*ridge-.048*fold**2
        if kind in ('elm', 'camphor', 'petal'):
            vein = ((u-.203*np.abs(v)+.073*v*v)*6.65)%1.
            secondary = np.exp(-np.square((vein-.48)*10.))*(1.-np.abs(fold))
            level += secondary*.072+.018*np.cos(vein*2*pi)
        if kind=='petal':
            level += .046*np.cos(fold*10.)+.032
        level += .053*np.exp(-np.square((np.abs(fold)-.962)*21))
        shade = level[:, None]*tint
        c = self.colour[SIZE-top:SIZE-j, i:end][::-1]
        # A tiny contact gradient breaks up overlap between adjacent shoots.
        c[valid, :3] = byte(shade)
        c[valid, 3] = 255
        cross = .24*shoulders-.44*fold+curl*(u-.22)
        along = .14*(u-.35)+.11*np.sin(5*u)
        xy = along[:, None]*d+cross[:, None]*n
        z = np.sqrt(np.maximum(.005, 1.-(xy*xy).sum(1)))
        optical = self.surface[SIZE-top:SIZE-j, i:end][::-1]
        optical[valid, :3] = byte(127.5+127.5*np.column_stack([xy, z]))
        optical[valid, 3] = byte(177.-30*u+12*fold**2-21*ridge)

    def petal(self, centre, size):
        a = self.r.random()*pi
        for j in range(4):
            offset = a+pi*.5*j+self.r.uniform(-.16, .16)
            q = centre+size*self.r.uniform(.9, 1.13)*np.array([cos(offset), sin(offset)])
            self.leaf(centre, q, size*self.r.uniform(.88, 1.14),
                      self.r.choice((np.array([266., 193., 195.]), np.array([272., 213., 216.]),
                                    np.array([257., 163., 184.]), np.array([269., 182., 193.]))), 'petal')
        self.stem(centre, centre+[0., .002], size*.263, np.array([204., 157., 93.]))
        for i in range(7):
            p = centre+size*.107*np.array([cos(i*2.399), sin(i*2.399)])
            self.stem(p, p+[0., .001], size*.09, np.array([242., 219., 157.]))

    def spray(self, style):
        r = self.r
        flowering = style==3
        bend = r.uniform(-.037, .037)
        nodes = [np.array([.5+bend*sin(4*t), .022+.801*t]) for t in np.linspace(0., 1., 11)]
        for j in range(10):
            self.stem(nodes[j], nodes[j+1], .016-.0013*j)
        segment = ('camphor', 'elm', 'elm', 'camphor')[style]
        for j, base in enumerate(nodes):
            for side in (-1, 1):
                f = j/10
                node = base if j==0 else base+(nodes[j-1]-base)*r.uniform(.06,.65)
                reach = (.315+.046*sin(pi*f)-.307*f**(2.46+style*.39))*r.uniform(.79, 1.063)
                if j==10 and side==1:
                    reach = .013
                tip = node+np.array([side*reach, r.uniform(.117, .21)*(1.-.84*f**2)])
                mid = .52*node+.48*tip+np.array([0., r.uniform(-.043, .018)])
                self.stem(node, mid, .0085-.0044*f)
                self.stem(mid, tip, .004)
                lateral = tip-node
                tangent = lateral/np.linalg.norm(lateral)
                normal = np.array([-tangent[1], tangent[0]])
                for k in range(7):
                    t = .043+.151*k
                    root = ((1-2*t)*node+2*t*mid if t<.5 else (2-2*t)*mid+(2*t-1)*tip)
                    angle = r.uniform(.48, 1.2)*(-1)**k if k<6 else 0.
                    direction = tangent*cos(angle)+normal*sin(angle)
                    length = r.uniform(.128, .173)*(1.-.205*f)
                    end = np.clip(root+direction*length, .02, .98)
                    tone = r.uniform(.88, 1.07)*(.923+.091*t+.04*f)
                    tint = WAX*[tone+.035*t, tone, tone-.04*t]
                    if flowering:
                        tint = [124., 154., 99.]
                    self.leaf(root, end, length*(.473 if style==1 else .577), np.asarray(tint), segment)
                if flowering:
                    for k in (.03, .46, .76):
                        centre = np.clip(node+lateral*(k+.119)+[0., r.uniform(-.037, .032)], .099, .901)
                        self.petal(centre, r.uniform(.048,.086))

    def frond(self, style, fern=False):
        """Asymmetrical, connected pinnae. A cedar bough has a second order of lace."""
        r = self.r
        stem = lambda t: np.array([.5+.043*sin(5*t+style), .021+t*.886])
        prev = stem(0.)
        steps = 13 if fern else 10+style%3
        for j in range(1, steps+1):
            f = j/steps
            node = stem(f)
            self.stem(prev, node, .022-.016*f)
            prev = node
            for side in (-1, 1):
                dx = side*r.uniform(.33, .398)*(1-f**2.26)**.69*(.82+.23*sin(f*pi))
                tip = node+[dx, .27*(1.-f*.72)*r.uniform(.82, 1.05)]
                if fern:
                    self.leaf(node, tip, .081*(1.-.47*f), WAX*r.uniform(.88,1.09), 'fern')
                    continue
                centre = (node+tip)*.5+[.032*side, -.018]
                self.stem(node, centre, .011-.006*f)
                self.stem(centre, tip, .006)
                direction = tip-node
                direction /= np.linalg.norm(direction)
                flank = np.array([-direction[1], direction[0]])
                # Interlocking sprays read as quills up close and coherent fans
                # at distance. Keep pinnae attached to the parent rachis.
                for k in range(15):
                    t = (k+.78)/15
                    p = ((1-2*t)*node+2*t*centre if t<.5 else (2-2*t)*centre+(2*t-1)*tip)
                    branch = direction*.8+flank*((-1)**k)*r.uniform(.5, .92)
                    extent = (.101+.022*sin(pi*t))*(1-.36*f)*r.uniform(.77,1.21)
                    q = np.clip(p+branch*extent, .019, .981)
                    colour = WAX*(.86+.103*t+.056*f)*r.uniform(.91,1.09)
                    self.leaf(p, q, .032*(1-.276*f), colour, 'needle')
                    for h in (.28, .61):
                        origin = p+(q-p)*h
                        tip2 = origin+.33*(q-p)+flank*((-1)**k)*(.019+.017*(1-h))
                        self.leaf(origin, np.clip(tip2, .018, .982), .014, colour*1.041, 'needle')

    def pictures(self):
        return Image.fromarray(self.colour), Image.fromarray(self.surface)

def bark():
    """Fissures bend around broad knots. Use the same relief for normals and gloss."""
    w = h = 1536
    y, x = np.mgrid[:h, :w].astype('f')
    r = np.random.default_rng(75579)

    def noise(nx, ny):
        return cv2.remap(r.standard_normal((ny, nx), dtype='f'), x*(nx/w), y*(ny/h),
                         cv2.INTER_CUBIC, borderMode=cv2.BORDER_WRAP)

    distortion = 19.*noise(8, 4)+5.*noise(23, 11)+1.78*noise(66, 27)+.91*noise(268, 162)

    def stream(nx, ny, strength=1.):
        return cv2.remap(r.standard_normal((ny,nx),dtype='f'), (x+strength*distortion)*(nx/w),
                         y*(ny/h), cv2.INTER_CUBIC, borderMode=cv2.BORDER_WRAP)

    broad = stream(31, 6)
    grain = stream(141, 21)
    pore = stream(373, 77, .86)
    specks = noise(664, 641)
    cracks = np.exp(-np.square((broad+.19*grain+.046*pore-.265)*5.))
    splits = np.maximum(0., (-grain-.82)*.55+.18*pore)
    scales = np.maximum(0., stream(88, 36)-.52)
    weather = noise(7, 9)*.58+noise(34, 57)*.3+noise(188, 146)*.16+specks*.14
    crust = np.clip((weather-.77)*2.8, 0., 1.)
    lichen = stream(47, 85)*.27+noise(284,301)*.22+crust
    pits = np.maximum(0.,-pore-.56)*np.maximum(0.,.876+grain)
    grey = 135.+14*broad+9*grain+5.4*pore+5.6*specks-32*cracks-24*splits+8*scales-8*pits+8*lichen
    pigment = byte(grey[..., None]*[1.10, .98, .872]+crust[..., None]*[13., 26., 18.])
    relief = 2.4*broad+.81*grain+.35*pore+.12*specks-2.5*cracks-1.5*splits+.63*scales+.43*crust
    slope = np.stack([np.roll(relief,1,1)-np.roll(relief,-1,1),
                      np.roll(relief,-1,0)-np.roll(relief,1,0),
                      np.full_like(relief,2.4)],axis=2)
    surface = byte(127.5+127.5*unit(slope))
    rough = byte(197+12.*cracks+19.*crust+5.*grain)
    return [Image.fromarray(a) for a in (pigment, surface, rough)]


def painted_atlas(name):
    single = name=='Fern'
    extent = SIZE if single else 2*SIZE
    rgb = Image.new('RGBA',(extent,extent))
    physical = Image.new('RGBA',(extent,extent))
    for i in range(1 if single else 4):
        shoot = Shoot(8873+i*37)
        if name=='Broadleaf':
            shoot.spray(i)
        else:
            shoot.frond(i, single)
        c, s = shoot.pictures()
        offset = SIZE*(i%2), SIZE*(i//2)
        rgb.paste(c, offset)
        physical.paste(s, offset)
    return bleed(rgb), physical.convert('RGB'), physical.getchannel('A')


def materials(asset):
    result = {}
    for key in ('Bark', 'Broadleaf', 'Needles', 'Fern'):
        name = 'Woodland'+key
        wood = key=='Bark'
        pigment, normal, roughness = bark() if wood else painted_atlas(key)
        base = asset.texture(name+'Albedo', bitmap=pigment, alpha=not wood, quality=94)
        relief = asset.texture(name+'Relief', bitmap=normal, quality=91)
        rough = asset.texture(name+'Roughness', bitmap=roughness.resize(
            (roughness.width//2, roughness.height//2), Image.Resampling.BOX), quality=91)
        mat = asset.material(name, base, relief, strength=.69 if wood else .51,
                             rough=1., cutoff=0. if wood else .32, double=not wood)
        asset.doc['materials'][mat]['pbrMetallicRoughness']['metallicRoughnessTexture'] = rough
        result[key] = mat
        del pigment, normal, roughness
    return result
