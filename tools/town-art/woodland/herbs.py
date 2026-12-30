"""Sedge, clover, bracken and woodland understory in connected plant stands."""
from math import pi, tau
from random import Random

import cv2
import numpy as np
from PIL import Image

from nature.gltf import Geometry, bleed, local, transform, ORIGIN
from nature.herbage import sickle, trifoliate
from nature.wood import leaf
from nature.soil import mix
from trees import direction, UP, PHI, grid, frill


def orchard_grass(asset):
    """A complete set of bent blades. Use graduated wear on the outer tips.
    The pale paper colour is multiplied by the root-to-tip and stand tints.
    """
    size = 768
    rgb = np.zeros((2*size,2*size,4),'u1')
    bumps = np.full_like(rgb,[128,128,255,192])
    r = Random(15967)
    for k in range(4):
        c = rgb[size*(k//2):size*(k//2+1),size*(k%2):size*(k%2+1)]
        b = bumps[size*(k//2):size*(k//2+1),size*(k%2):size*(k%2+1)]
        # Curved fans whose upper silhouette changes with their orientation.
        for i in range(64):
            x = r.uniform(.056,.939)
            reach = r.uniform(-.274,.172)+.197*(x-.5)+.03*k
            y = r.uniform(.246,.916)*(.96-.37*abs(x-.5))
            mid = r.uniform(.72,1.16)
            half = r.uniform(.008,.015)
            v = r.uniform(.822,1.048)
            t = np.linspace(.001,.991,14)
            bend = np.clip(x+reach,.037,.963)-x
            blade = x+bend*t*(.28+t*.724)
            # Keep a tapered silhouette and clear transparent boundary.
            # Forcing blades against the tile edges leaves a rectangular
            # wall when looking along a mat from knee height.
            y *= 1.-.46*abs(x-.5)
            height = y*t*(1.+(mid-.846)*3.04*(1.-t))
            width = half*np.sqrt(1.-t*t)*(.7+.39*np.sin(t*3.475))
            for side in (-1,1):
                p = np.column_stack([np.r_[blade, (blade+width*side)[::-1]],
                                     np.r_[1.-height,(1.-height)[::-1]]])
                poly = np.rint(p*(size-1)).astype('i')
                l = min(.999,v*(1.+.071*side))
                cv2.fillPoly(c,[poly],(226*l,234*l,208*l+11,255))
                cv2.fillPoly(b,[poly],(128+32*side,134-22*reach,248,189+16*side))
    col = asset.texture('Orchard sward', bitmap=bleed(Image.fromarray(rgb)),alpha=True)
    normal = asset.texture('Sward relief', bitmap=Image.fromarray(bumps[:,:,:3]),quality=91)
    rough = asset.texture('Sward density', bitmap=Image.fromarray(bumps[:,:,3]).resize((768,768)),quality=89)
    mat = asset.material('WoodlandFernSedge',col,normal,strength=.52,rough=1.,cutoff=.32)
    asset.doc['materials'][mat]['pbrMetallicRoughness']['metallicRoughnessTexture'] = rough
    return mat


def lawn(k, high=False):
    rng = Random(751783+k)
    g = Geometry()
    origin = np.array([0.,0.,-.014])
    # Variable tilt and a folded centre prevent the Xs of old crossed cards.
    for j in range(5 if high else 4):
        a = rng.uniform(-.47,.49)+PHI*j
        axis = direction(a)
        lateral = direction(a+pi*.5)
        p = origin+axis*rng.uniform(.036,.171)
        height = rng.uniform(.217,.366) if high else rng.uniform(.097,.159)
        span = rng.uniform(.304,.511) if high else rng.uniform(.238,.39)
        t = np.array([0.,.349,.71,1.])[:,None]
        across = np.array([[-1.,0.,1.]])
        mid = p+UP*t*height+direction(a*.53)*height*t*t*.63
        lines = mid[:,None]+lateral*(across*span*(.367+.217*t))[...,None]
        lines += axis*(height*across**2*(.139+.477*t))[...,None]
        lines -= UP*(height*across**2*.196*t*t)[...,None]
        hue = ((.142,.288,.083),(.226,.327,.108),(.173,.316,.118),
               (.19,.312,.098),(.256,.353,.105),(.347,.388,.113))[k]
        tone = np.asarray(hue)*rng.uniform(.842,1.178)
        colours = (np.array([[.71],[.909],[1.209],[1.417]])+.073*across)[...,None]*tone
        uv = np.stack(np.broadcast_arrays(.5+.492*across,.008+.984*t),axis=-1)
        tile = rng.randrange(4)
        g.add(lines,grid(4,3)[:,::-1],colours.reshape(-1,3),
              (uv.reshape(-1,2)+[tile%2,1-tile//2])*.5)
    return g


def sedge(k):
    rng = Random(80419+k)
    g = Geometry()
    for j in range(13):
        a = k+PHI*j+rng.uniform(-.21,.167)
        size = rng.uniform(.143,.32)
        p = direction(a)*rng.uniform(.006,.078)-UP*.008
        tint = np.array([.217,.357,.097] if k else [.152,.316,.089])*rng.uniform(.784,1.21)
        sickle(g,p,a,size*rng.uniform(.53,.876),size*rng.uniform(.387,.97),.0126,
               size*.318,rng.uniform(-.292,.36),rng.uniform(-.678,.692),tint)
    return g


def runners():
    rng = Random(888)
    g = Geometry()
    for j in range(3):
        d = direction(PHI*j)
        size = rng.uniform(.029,.043)
        p = d*size*1.119-UP*.012
        sickle(g,p,PHI*j,.021,.069,.0032,.007,0.,.07,np.array([.115,.319,.092]),True)
        trifoliate(g,p+d*.021+UP*.067,PHI*j,size,[.177,.362,.117])
    return g


def plumes(k):
    """Three nodding, late-summer panicles on jointed peduncles."""
    rng = Random(1231+k)
    g = Geometry()
    for j in range(3):
        a = PHI*j+rng.uniform(-.36,.31)
        axis,side = direction(a),direction(a+pi*.5)
        p = axis*rng.uniform(.014,.072)-UP*.013
        h = rng.uniform(.231,.409)
        stalk = np.array([.271,.371,.093])
        sickle(g,p,a,h*.316,h,.0046,.018,.047,.027,stalk)
        sickle(g,p+UP*h*.217+axis*.015,a,h*.392,h*.217,.011,h*.26,.03,.27,stalk)
        origin = p+axis*h*.309+UP*(h-.016)
        tangent = (UP*.894+axis*.432)
        hue = np.array([.554,.502,.192]) if k else np.array([.484,.513,.158])
        for strip in (side,axis*.894-UP*.432):
            pts = []
            for n,w in enumerate((.001,.009,.011,.008,.001)):
                q = origin+tangent*n*.025+axis*n*n*.0012
                pts.extend([q-strip*w,q+strip*w])
            g.add(pts,grid(5,2),np.outer(np.repeat([.753,.87,1.,1.062,1.146],2),hue),
                  np.array([(u,t) for t in np.linspace(.03,.98,5) for u in (.07,.93)]))
    return g


def fan(seed, broad):
    g = Geometry()
    rng = Random(40843+seed)
    for j in range(11 if broad else 8):
        a = PHI*j+rng.uniform(-.316,.39)
        length = rng.uniform(.295,.544) if broad else rng.uniform(.19,.414)
        p = direction(a)*rng.uniform(.021,.123)-UP*.047
        scale = rng.uniform(.77,1.119)
        hue = np.array([.116,.259,.095]) if broad else np.array([.16,.337,.086])
        frill(g,p,a,length,length*(.793 if broad else .493),rng.uniform(.224,1.336),
              rng.uniform(.69,1.426),rng.uniform(-.882,.793),
              hue*scale, rng.randrange(3) if broad else -1,rng.uniform(-.47,.586))
    return g


def rosette():
    g = Geometry()
    rng = Random(970)
    for j in range(8):
        a = PHI*j
        d,side = direction(a),direction(a+pi*.5)
        size = rng.uniform(.129,.247)
        leaf(g,d*.028-UP*.019,d*size+UP*rng.uniform(.049,.217),
             (side+UP*rng.uniform(-.213,.271))*size*rng.uniform(.21,.307),
             UP*rng.uniform(.051,.131),np.array([.198,.292,.447])*rng.uniform(.76,1.23),j%3)
    return g


def fallen(k):
    g = Geometry()
    rng = Random(8205+k)
    for j in range(19):
        a = j*PHI
        reach = rng.uniform(.37,1.22)
        p = direction(a)*reach+UP*(.019-.011*mix((reach-.36)/.471))
        b = rng.uniform(0.,tau)
        d,side = direction(b),direction(b+pi*.5)
        length = rng.uniform(.039,.109)
        hue = rng.choice(([.371,.218,.082],[.313,.274,.098],[.397,.279,.111],[.262,.161,.091]))
        leaf(g,p,d*length-UP*.002,(side*length*.26+UP*.003),UP*rng.uniform(.003,.014),
             np.array(hue)*rng.uniform(.67,1.016),j%3)
    return g

def island_world(rows):
    x,z,y,yaw,spread,h = rows.T
    m = np.repeat(np.eye(4)[None],len(x),axis=0)
    m[:,0,0] = np.cos(yaw)*spread
    m[:,1,1] = np.cos(yaw)*spread
    m[:,1,0] = np.sin(yaw)*spread
    m[:,0,1] = -np.sin(yaw)*spread
    m[:,2,2] = h
    m[:,:3,3] = np.column_stack([x-ORIGIN[0],ORIGIN[2]-z,y])
    return m


def patches(sites):
    """Use the same spaces as the ground cover. A slow interleaved wave
    determines both the line of growth and where each succession takes over.
    """
    rng = np.random.default_rng(453089)
    step = .229
    x,z = np.meshgrid(np.arange(-763.,-570.,step),np.arange(36.,199.,step))
    x = x.ravel()+rng.uniform(-.104,.104,x.size)
    z = z.ravel()+rng.uniform(-.104,.104,z.size)
    gap = sites.at(sites.hard,x,z)
    wood,home,field = sites.light(x,z)
    edge = sites.at(sites.field,x,z)
    keep = (np.maximum.reduce([home,wood,field])>.06)&(gap>.105)&(edge>.312)
    x,z,wood,home,field,gap,edge = [v[keep] for v in (x,z,wood,home,field,gap,edge)]
    wave = (.48*np.cos(.973*x+.837*z)+.34*np.sin(1.809*x-.697*z)
            +.23*np.cos(2.761*z+3.157*x)+.15*np.sin(7.13*x-3.65*z))
    micro = .32*np.cos(6.71*x+2.12*z)+.27*np.cos(5.692*z-7.174*x)
    density = np.maximum.reduce([home*12.9,wood*(1.616+1.31*wave+.522*micro),field*13.87])
    keep = rng.random(len(x))<(density*(1.+.179*wave+.093*micro)*step**2)
    x,z,wood,home,field,gap,edge,wave,micro = [v[keep] for v in
        (x,z,wood,home,field,gap,edge,wave,micro)]
    base = sites.grass_y(x,z)+.006+.021*mix((.57-edge)/.295)
    vigor = np.clip(1.+.347*wave+.129*micro+.123*rng.standard_normal(len(x)),.621,1.293)
    height = vigor*(.91+.23*wood+.075*field-.08*home)*(.723+.343*mix((gap-.123)/.46))
    turn = .76*np.sin(x*.718-z*.323)+rng.uniform(-1.115,1.115,len(x))
    rows = np.column_stack([x,z,base,turn,rng.uniform(.826,1.183,len(x)),height])
    # Preserve a narrow shoulder beneath the 105 mm crop berm.
    room = np.minimum(gap-.066,edge-.19)
    choice = rng.random(len(x))
    hedgerow = (wood>.232)&(home<.26)&(field<.23)
    types = np.where(wave+.425*micro+rng.normal(0.,.29,len(x))>.11,1,0)
    kinds = np.where(hedgerow,3,types)
    kinds = np.where(hedgerow&(choice<.196),7,kinds)
    kinds = np.where(hedgerow&(choice<.102),8,kinds)
    kinds = np.where(hedgerow&(choice<.034),9,kinds)
    kinds = np.where((field>.212)&(home<.71),4+types,kinds)
    kinds = np.where((field>.26)&(choice<.184),6,kinds)
    kinds = np.where((field>.31)&(choice<.067),10,kinds)
    kinds = np.where((home>.355)&(choice<.183),2,kinds)
    kinds = np.where((home>.355)&(choice<.074),11,kinds)
    # The understory is taller and coarser where the bank is protected.
    rows[hedgerow,4] *= 1.36
    rows[(kinds==8)&(wave>.031),5] *= 1.216
    return kinds,rows,room


def plant(asset, sites, mats, roots):
    mats['Sedge'] = orchard_grass(asset)
    kinds,rows,room = patches(sites)
    models = [(lawn(0),'Sedge'),(lawn(1),'Sedge'),(lawn(2),'Sedge'),(lawn(3,True),'Sedge'),
              (lawn(4,True),'Sedge'),(lawn(5,True),'Sedge'),(sedge(1),'Blade'),(fan(3,False),'Fern'),
              (fan(5,True),'Broadleaf'),(rosette(),'Garden'),(plumes(1),'Blade'),(runners(),'Blade')]
    for j,(model,mat) in enumerate(models):
        selected = rows[kinds==j]
        size = np.linalg.norm(np.vstack(model.p)[:,:2],axis=1).max()
        selected[:,4] = np.minimum(selected[:,4],room[kinds==j]/size)
        copies = island_world(selected[selected[:,4]>.306])
        if len(copies):
            model.emit(asset,'WoodlandHerbs'+str(j),mats[mat],copies,tilt=.516 if j<6 else .31)
    # Independent curved blades bridge the lower fans, particularly when
    # seen edge-on along the woodland floor. Thin these on the mown verge.
    for index,children in ((0,(0,1,2)),(1,(3,4,5))):
        g = Geometry()
        rng = Random(17953+index)
        size = .125 if index==0 else .274
        for j in range(7):
            a = PHI*j+index*.42
            root = direction(a)*rng.uniform(.019,.138)-UP*.013
            l = size*rng.uniform(.78,1.067)
            sickle(g,root,a,l*.662,l*rng.uniform(.38,.921),l*.047,l*.246,
                   rng.uniform(-.233,.214),rng.uniform(-.612,.592),np.array([.179,.305,.096]))
        subset = np.isin(kinds,children)&(room>.541)
        copies = island_world(rows[subset][::3])
        g.emit(asset,'WoodlandFineSedges'+str(index),mats['Blade'],copies,.438)
    r = Random(781398)
    fallen_leaf = [[],[],[]]
    clumps = [[] for _ in range(4)]
    for k,x,z,a in roots:
        home = x in (-645.72135,-636.29774)
        if not home:
            fallen_leaf[k%3].append(transform(local(x,z),a,[.814,.814,1.]))
        count = 7 if home else r.randint(6,14)
        for j in range(count):
            yaw = a+PHI*j+r.uniform(-.32,.32)
            d = r.uniform(.314,.601) if home else r.uniform(.441,1.566)
            p = local(x,z)+direction(yaw)*d
            gap = sites.at(sites.foot,np.array(p[0]+ORIGIN[0]),np.array(ORIGIN[2]-p[1]))
            if gap<.272:
                continue
            idx = j%4
            u = r.uniform(.719,1.027)
            scale = min(u,(gap-.093)/.534)
            h = r.uniform(.717,1.026)*(.67 if home else 1.)
            clumps[idx].append(transform(p,yaw,[scale,scale,h]))
    for j,group in enumerate(fallen_leaf):
        fallen(j).emit(asset,'WoodlandEarthLitter'+str(j),mats['Blade'],group,.496)
    for j,(g,mat) in enumerate(((fan(1,False),'Fern'),(rosette(),'Garden'),
                               (sedge(0),'Blade'),(fan(0,True),'Broadleaf'))):
        g.emit(asset,'WoodlandRoots'+str(j),mats[mat],clumps[j],.286)
