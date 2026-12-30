"""Tree growth in a local Z-up frame. Each attachment is on a parent centreline."""
from functools import lru_cache
from math import cos, pi, sin
from random import Random

import numpy as np

from nature.gltf import Geometry, normals, unit

UP = np.array([0., 0., 1.])
PHI = 2.39996323
# Measured top and spread of the eight woodland trees, then the four street
# companions. The blossom tree keeps its own palette and bracts in spring.
HEIGHT = (6.80, 7.40, 6.31, 10.75, 10.30, 8.61, 9.81, 13.50, 6.65, 7.20, 6.02, 8.34)
RADIUS = (3.36, 4.13, 3.55, 4.91, 5.58, 4.83, 2.72, 3.32, 3.24, 3.60, 3.29, 4.12)
RIND = (.20, .216, .19, .231, .238, .214, .212, .244, .165, .174, .157, .189)
# Lower cool boughs, mid planes, sunlit leaders. Tinted against a neutral
# albedo so the true light direction still determines the bright face.
PAL = (
    ('41684f', '678c52', '96ac55'), ('5a7944', '82a14c', 'aabb63'),
    ('597b49', '909c49', 'beb263'), ('365b4c', '4b754c', '81984d'),
    ('47704e', '709651', 'abba5e'), ('5d784b', '8e9f50', 'b8a558'),
    ('325348', '447256', '719455'), ('304e42', '406950', '698652'),
    ('3f6749', '5f8948', '8aad50'), ('547847', '799b49', 'a2b954'),
    ('527149', '769351', '9eb361'), ('32554b', '477957', '68945e'),
)
TONE = np.array([[list(bytes.fromhex(c)) for c in p] for p in PAL])/np.array([206., 212., 196.])


def direction(a):
    return np.array([cos(a), sin(a), 0.])


def lerp(a, b, t):
    return a+(b-a)*t


def along(line, f):
    t = max(0., min(1., f))*(len(line)-1)
    i = min(len(line)-2, int(t))
    return lerp(line[i], line[i+1], t-i)


@lru_cache(maxsize=None)
def grid(rows, cols):
    i = (np.arange(rows-1)[:,None]*cols+np.arange(cols-1)).reshape(-1,1)
    return np.vstack((i+[0,1,cols], i+[cols,1,cols+1]))


class Limbs(Geometry):
    """Seam normals are averaged after any bespoke clearance pruning."""
    def __init__(self):
        super().__init__()
        self.seams, self._opposite = [], []

    def pipe(self, line, widths, sides, tint, phase, flute=.054):
        line = np.asarray(line)
        k = len(line)
        tangent = unit(np.gradient(line, axis=0))
        fixed = tangent.mean(0)
        anchor = np.eye(3)[np.argmin(np.abs(fixed))]
        a = unit(np.cross(tangent, anchor))
        b = np.cross(tangent, a)
        u = np.linspace(0.,1.,sides+1)[None, :]
        v = np.r_[0., np.cumsum(np.linalg.norm(np.diff(line,axis=0),axis=1))][:,None]
        angles = phase+u*(2*pi)+.145*np.sin(v*1.471+phase)
        radial = np.cos(angles)[...,None]*a[:,None]+np.sin(angles)[...,None]*b[:,None]
        uneven = .7*np.sin(3*angles)+.28*np.cos(7*angles+.64*v)
        radius = np.asarray(widths)[:,None]*(1+flute*uneven)
        p = line[:,None]+radial*radius[...,None]
        light = .973+.076*uneven+.041*radial[...,2]
        c = light[...,None]*np.broadcast_to(tint, (k,3))[:,None]
        uv = np.empty((k,sides+1,2))
        uv[:,:,0] = u+phase
        uv[:,:,1] = v/(.79+2.93*max(widths))
        self.seams.extend(self.count+np.arange(k)*(sides+1))
        self.add(p, grid(k,sides+1), c.reshape(-1,3), uv.reshape(-1,2))
        # Record both sides of a UV seam. A new radial frame is shared by
        # all faces along the corresponding section of the same limb.
        self._opposite.extend(self.count-k*(sides+1)+np.arange(k)*(sides+1)+sides)

    def points(self):
        p, f = np.vstack(self.p), np.vstack(self.i)
        n = normals(p, f)
        n[self.seams] = n[self._opposite] = unit(n[self.seams]+n[self._opposite])
        return p, f, np.vstack(self.c), np.vstack(self.uv), n


# The four longitudinal sections let each painted stem curve between nodes.
# Neither the frame nor the vertex normals depend on the view.
F = np.array([[0.], [.315], [.672], [1.]])
ACROSS = np.array([[-1., 0., 1.]])
FACE = grid(4, 3)[:, ::-1]
UV = np.stack(np.broadcast_arrays(.5+.499*ACROSS, F), axis=-1).reshape(-1,2)


def frill(group, base, a, length, width, rise, arch, twist, tint, tile, curl):
    d = direction(a)
    side = direction(a+pi*.5)
    u = d*cos(rise)+UP*sin(rise)
    normal = UP*cos(rise)-d*sin(rise)
    mid = base+u*length*(F-.022)+normal*(length*arch*F*(1.-F))
    roll = twist+curl*(F-.45)
    flank = side*np.cos(roll)+normal*np.sin(roll)
    bend = normal*np.cos(roll)-side*np.sin(roll)
    p = mid[:,None]+flank[:,None]*(ACROSS*width*.5)[...,None]
    p -= bend[:,None]*(ACROSS**2*(.064+.061*F)*width)[...,None]
    v = (.805+.304*F+.046*ACROSS)*np.ones((4,3))
    rgb = v[...,None]*tint
    uv = UV if tile<0 else (UV+[tile%2, 1-tile//2])*.5
    group.add(p, FACE, rgb.reshape(-1,3), uv)


class Tree:
    def __init__(self, style, variant):
        self.style = style
        self.pine = style in (6,7)
        self.variant = variant
        self.r = Random(39371+style*401+variant*9809)
        self.h = HEIGHT[style]*self.r.uniform(.978,1.022)
        self.w = RADIUS[style]
        self.radius = RIND[style]
        self.angle = self.r.uniform(0.,2*pi)
        tone = np.array([.565,.518,.476]) if self.pine else np.array([.541,.536,.508])
        self.bark = tone*self.r.uniform(.85,1.07)
        self.branches = Limbs()
        self.shoots = Geometry()
        self.grow()

    def pipe(self, line, radii, sides, tone=1., rough=.068):
        colour = self.bark*self.r.uniform(.86,1.08)*np.asarray(tone)
        self.branches.pipe(line, radii, sides, colour, self.r.random(), rough)

    def trunk(self):
        r, rad = self.r, self.radius
        angle = self.angle
        h = self.h*(.978 if self.pine else .929)
        rise = np.r_[[-.094, .079, .266, .558],np.linspace(.86,h,13)]
        t = rise/h
        drift = direction(angle)*h*(.021 if self.pine else .052)
        wave = direction(angle+.5*pi)*(.047 if self.pine else .119)
        self.line = rise[:,None]*UP+drift*(t**2)[:,None]+wave*np.sin(8.2*t)[:,None]
        self.line += np.array([direction(angle+i*PHI)*r.uniform(.002,.023) for i in range(len(t))])
        radius = rad*np.maximum(.046, 1.-np.maximum(0.,t)**1.28)
        radius[:4] = rad*np.array([1.51,1.27,1.107,1.04])
        radius[-1] *= .55
        self.radii = radius
        # Mottled, moss-tinted flare dissipates into the drier bark.
        base = np.clip(1.-rise/.835, 0., 1.)[:,None]
        colour = 1.-base*[.283,.097,.22]
        self.pipe(self.line, radius, 16, colour, .103)
        for j in range(8):
            a = angle+j*pi*.25+r.uniform(-.184,.184)
            d, s = direction(a),direction(a+pi*.5)
            run = r.uniform(.447,.785)
            foot = self.line[2]+d*rad*.613
            fold = d*(rad*1.39)+UP*r.uniform(.038,.104)
            elbow = d*(run*.763)+s*r.uniform(-.092,.092)+UP*.006
            end = d*run+s*r.uniform(-.136,.136)-UP*.069
            self.pipe([foot,fold,elbow,end], rad*np.array([.528,.428,.213,.068]), 8,
                      [.826,.887,.758],.137)
            arm = direction(a+r.choice((-1,1))*r.uniform(.45,.97))
            self.pipe([lerp(fold,elbow,.42), elbow+arm*.119-UP*.034, elbow+arm*.28-UP*.061],
                      [.048,.025,.009],5,[.801,.897,.787])
        # Cut knees grow from a lower trunk bifurcation. No free-floating
        # leaf sprays on the bare standing height of the trunk.
        for j in range(3):
            q = self.line[4+j]+direction(angle+j*PHI)*rad*.474
            d = direction(angle+j*PHI)
            self.pipe([q,q+d*rad*.536+UP*.097,q+d*rad*.779+UP*.151],
                      rad*np.array([.357,.265,.082]),7,.793)

    def anchor(self, f):
        k = np.searchsorted(self.line[:,2],f*self.h)
        k = min(len(self.line)-1, max(1,k))
        a,b = self.line[k-1:k+1]
        return lerp(a,b,(f*self.h-a[2])/(b[2]-a[2]))

    def colour(self, t):
        r = self.r
        f = max(.02,min(.996,t+r.uniform(-.139,.138)))
        shade = along(TONE[self.style],f)
        hue = r.uniform(-.045,.047)
        return (shade*[1.+hue, 1., 1.-hue])**2.15*r.uniform(.866,1.13)

    def flush(self, p, angle, n, scale, level, high=False):
        r = self.r
        for j in range(n):
            a = angle+PHI*j+r.uniform(-.256,.244)
            rise = (r.uniform(.201,1.047) if high else
                    r.uniform(-.69,.36) if j%3==1 else r.uniform(-.099,.917))
            length = scale*r.uniform(.737,1.112)
            width = length*r.uniform(.769,1.13)
            roll = r.uniform(-1.05,.97)
            if j==0:
                roll *= .425
            flower = self.style==10 and (high or j%4!=1)
            tile = 3 if flower else r.randrange(3)
            colour = self.colour(level) if not flower else np.array([1.,.937,.946])*(.767+.22*level)
            frill(self.shoots,p,a,length,width,rise,r.uniform(.43,1.123),roll,
                  colour,tile,r.uniform(-.506,.475))

    def deciduous(self):
        r, h, w = self.r, self.h, self.w
        limb_count = 14 if w>4.0 else 12
        avg_leader = .229*w
        for j in range(limb_count):
            t = j/(limb_count-1)
            a = self.angle+j*PHI+r.uniform(-.271,.27)
            d, s = direction(a),direction(a+pi*.5)
            start = self.anchor(max(2.082/h,.217+.526*t+r.uniform(-.053,.037)))
            elevation = max(2.77,.386*h)+(.892*h-max(2.77,.386*h))*t
            variation = .12 if t>.84 else .278
            elevation += r.uniform(-variation,variation)
            # Camphor and dogwood spread over a broad shoulder. Hornbeam
            # leaders rise at one side of the bole, leaving the other open.
            shoulder = .188 if self.style in (1,2,4,9,10,11) else .091
            bias = .052*cos(a-self.angle-.943*self.variant)
            radius = w*(.489-.285*t**3.72+shoulder*sin(pi*t)+bias)*r.uniform(.798,1.133)
            end = d*radius+UP*elevation+direction(self.angle+1.43)*w*.15*t*t
            elbow = lerp(start, end, .341)+s*w*r.uniform(-.082,.089)+UP*h*r.uniform(-.027,.042)
            knot = lerp(elbow, end, .491)+s*w*r.uniform(-.062,.045)-UP*r.uniform(.002,.21)
            body = [start, elbow, knot, end]
            root = self.radius*(.491-.263*t)
            self.pipe(body, [root,root*.737,root*.481,.018], 8)
            # Radiate out of each fork in a loose fan. A darker, low limb
            # hangs beneath the canopy, while leaders turn up into the light.
            branches = 6 if j%3 else 7
            for m in range(branches):
                f = (m+.5)/branches
                side = (-1)**m
                angle = a+side*((1.-f)*1.58+r.uniform(-.166,.291))
                ray, flank = direction(angle),direction(angle+pi*.5)
                home = along(body, .467+.52*f+r.uniform(-.061,.033))
                reach = w*r.uniform(.165,.289)*(1.-.229*t)
                rise = w*r.uniform(-.148,.19)*(1.-.214*t)+(.094 if f>.49 else -.072)
                tip = home+ray*reach+UP*rise
                tip[2] = np.clip(tip[2], 2.45, h*.929)
                mid = lerp(home,tip,.527)+flank*side*r.uniform(.021,.159)-UP*r.uniform(.025,.135)
                self.pipe([home,mid,tip], [.039-.013*t,.021-.005*t,.007], 5, .865)
                shelf = angle-side*r.uniform(.827,1.47)
                fork = mid+direction(shelf)*reach*r.uniform(.43,.76)+UP*r.uniform(-.099,.276)
                fork[2] = np.clip(fork[2],2.35,h*.956)
                self.pipe([mid,fork], [.017,.005],4,.831)
                strength = t*.543+f*.231+.10
                scale = avg_leader*r.uniform(.788,1.165)*(1.-t*.115)
                self.flush(tip,angle,5,scale,strength, t>.74 and m%2==1)
                self.flush(fork,shelf,3,scale*.749,strength-.096)
            self.flush(end,a,5,avg_leader*1.002,.243+t*.512,t>.797)
        # A crest with three irregular leaders joins the central bole.
        for i in range(5):
            a = self.angle+i*PHI
            home = self.anchor(.823+i*.022)
            tip = home+direction(a)*w*r.uniform(.108,.224)+UP*r.uniform(.06,.41)
            self.pipe([home,tip],[.026,.008],6)
            self.flush(tip,a,5,avg_leader*.834,.913,True)

    def evergreen(self):
        r, h, w = self.r, self.h, self.w
        tiers = 11 if self.style==7 else 9
        j = 0
        for tier in range(tiers):
            t = tier/(tiers-1)
            count = (4 if tier%3 else 5) if t<.69 else 3
            for k in range(count):
                a = self.angle+j*PHI+r.uniform(-.209,.237)
                j += 1
                d, s = direction(a),direction(a+pi*.5)
                start = self.anchor(.384+.552*t+r.uniform(-.032,.041))
                length = w*(.835-.776*t**1.486)*r.uniform(.788,1.151)
                end = start+d*length+UP*(.195+t*.228-length*r.uniform(.25,.486))
                mid = lerp(start,end,.431)-UP*length*.033+s*r.uniform(-.076,.077)
                outer = lerp(mid,end,.616)-UP*length*.056
                line = [start,mid,outer,end]
                self.pipe(line,[.074-.047*t,.048-.028*t,.027-.016*t,.007],7)
                fan = w*(.368-.153*t)*r.uniform(.88,1.165)
                for i in range(7):
                    f = (i+.367)/7
                    side = (-1)**i
                    base = along(line, .223+f*.713)
                    ray = a+side*(1.491-.815*f)
                    elbow = base+direction(ray)*fan*.311-UP*fan*.119
                    twig = elbow+direction(ray-side*.37)*fan*.326+UP*fan*r.uniform(-.25,.178)
                    self.pipe([base,elbow,twig],[.023-.009*t,.013,.004],5,.958)
                    level = t*.517+f*.188+.126
                    for count, p in enumerate((elbow,twig)):
                        size = fan*r.uniform(.746,.963)
                        rise = r.uniform(-.846,-.144)+.762*t if count else r.uniform(-.099,.454)+.276*t
                        frill(self.shoots,p,ray-side*count*.476,size,size*.906,rise,
                              r.uniform(.217,.742),side*r.uniform(.095,.917),
                              self.colour(level),r.randrange(4),r.uniform(-.411,.327))
                for i,p in enumerate((mid,outer,end)):
                    scale = fan*r.uniform(.701,.973)
                    frill(self.shoots,p,a,scale,scale*.814,
                          r.uniform(-.562,.028)+.776*t if i==2 else r.uniform(.087,.526),
                          .541,r.uniform(-.461,.426),self.colour(.146+t*.636),
                          r.randrange(4), r.uniform(-.51,.43))
        # New growth above the last umbrella, following the main stem.
        for j in range(11):
            scale = w*r.uniform(.105,.198)
            frill(self.shoots,self.line[-1],self.angle+j*PHI,scale,scale*.793,
                  r.uniform(.681,1.457),.33,r.uniform(-1.188,1.122),
                  self.colour(.931),r.randrange(4),.327)

    def grow(self):
        self.trunk()
        if self.pine:
            self.evergreen()
        else:
            self.deciduous()
        limb = np.vstack(self.branches.p)
        canopy = np.vstack(self.shoots.p)
        bounds = np.vstack((limb,canopy))
        radius = np.max(np.linalg.norm(bounds[:,:2],axis=1))
        # Preserve the root footprint and adjust only the spread of the crown
        # and the terminal buds to the registered tree envelope.
        factor = self.h/bounds[:,2].max()
        outward = self.w/radius
        low = canopy[:,2].min()*factor
        lift = max(0.,2.028-low)
        for group, p in ((self.branches,limb),(self.shoots,canopy)):
            fade = np.clip((p[:,2]-.58)/1.55, 0.,1.)
            p[:,:2] *= (1.+(outward-1.)*fade)[:,None]
            p[:,2] *= 1.+(factor-1.)*fade
            if lift:
                z = p[:,2]
                z += lift*np.clip((z-.472)/(low-.472),0.,1.)*np.clip((3.842-z)/(3.842-low),0.,1.)
            group.p = [p]


def fern_bank():
    plants = Geometry()
    r = Random(37913)
    for j in range(4):
        a = j*PHI+r.uniform(-.34,.37)
        foot = direction(a)*r.uniform(.314,.497)-UP*.044
        for k in range(9):
            length = r.uniform(.216,.479)
            angle = a+r.uniform(-2.614,2.718)
            frill(plants,foot,angle,length,length*.512,
                  r.uniform(.283,1.289),r.uniform(.596,1.224),
                  r.uniform(-.77,.812),np.array([.172,.343,.113])*r.uniform(.718,1.234),
                  -1,r.uniform(-.49,.51))
    return plants
