"""Waterwheel railway shoulder and river meadow, optional high-detail layer.

Run from the project root after the original woodland, paving, bank, houses
and grain have been made. No town geometry, signals or collisions are edited.

制作与核验（沿用 woodland 的 Python、NumPy、OpenCV、Pillow 和 Three.js）
    python -B tools/town-art/commute/nature/bankside.py
    python -B tools/town-art/commute/nature/bankside_verify.py

读取 assets/life3d 下的 plan.json、town.glb、ultra-woodland.glb、
ultra-paving.glb、ultra-bank.glb、ultra-grain.glb、commute-homes.glb、
commute-roads.glb。只写 ultra-bankside.glb，生成后再随河湾更新射线索引。
全部 21 张内嵌贴图逐字节复用河湾资产。没有新增第三方素材。

树位范围 x=[-679,-574]、z=[-14,124]，扣除 x<=-628 且 z>=52 的已有林区。
bankside-layout.ts 依照同一范围识别 31 株树、24 处副冠和 2 组附生花，
保留河柳、轨道、原道口信号与交通。种植以实际路面和旧植被覆盖为界。
贴地层 WoodlandEarthBank 采用 WoodlandEarthMat 渐变并接收阴影。叶片
与枝干沿用河湾材质。固定节点由 millFiles 中的资源清单校验。

静态检查包含两个道口的活动空间、树冠最低点、线缆和两户近檐。建议实拍
bankCross、lowCross、closeRoot、bankStone 和 bankLamp，并走动复核。
单帧与离线几何核对不能验证闪烁。
"""
import os
import sys

if __name__=='__main__':
    for option in ('OMP_NUM_THREADS','MKL_NUM_THREADS','OPENBLAS_NUM_THREADS','OPENCV_FOR_THREADS_NUM'):
        os.environ[option] = '1'
    if os.name=='nt':
        import ctypes
        ctypes.windll.kernel32.SetPriorityClass(ctypes.c_void_p(-1),0x40)

from collections import defaultdict
from math import cos, sin, pi
from random import Random

import numpy as np

from bankside_land import Bank, DATA, Assembly, roots, LO, HI
from build import Forest
from herbs import island_world, lawn, sedge, runners, plumes, fan
from lawns import strong_blades, plantain, fleabane, ribbed
from nature.gltf import Geometry, ORIGIN, local, transform, unit
from nature.soil import mix
from terrain import finish
from trees import Tree, direction, frill, UP, PHI, grid


def materials(asset):
    source = Assembly(DATA/'ultra-woodland.glb')
    keys = ('WoodlandEarthMat','WoodlandBark','WoodlandBroadleaf','WoodlandFern',
            'WoodlandFernSedge','Lawn blades')
    mats = {k:finish(asset,source,k,k) for k in keys}
    del source
    # Split, weathered stone from the same material family as the road.
    road = Assembly(DATA/'commute-roads.glb')
    mats['Grit'] = finish(asset,road,'GardenMasonry','WoodlandEarthStone')
    return mats


class BankTree(Tree):
    def flush(self,p,angle,n,scale,level,high=False):
        # The riverward shoulders are airy. A few twigs curl out of the
        # older forks; do not add another shell of disconnected foliage.
        super().flush(p,angle,n,scale,level,high)
        if n!=5 or self.r.random()>.536:
            return
        yaw = angle+self.r.uniform(-.926,.677)
        side = direction(yaw)
        elbow = p+side*scale*.238+UP*.022
        tip = p+side*scale*.721+UP*(.251 if high else -.063)
        self.pipe([p,elbow,tip],[.0094,.0062,.0024],5,.869)
        for j in range(3):
            d = yaw+(j-1)*1.194
            length = scale*self.r.uniform(.478,.732)
            frill(self.shoots,tip,d,length,length*.873,self.r.uniform(-.219,.681),
                  self.r.uniform(.471,.912),self.r.uniform(-.92,.92),self.colour(level+.057),
                  self.r.randrange(3),self.r.uniform(-.415,.485))


def train(tree,x,yaw):
    # Shape the whole connected crown, including limb centres and petioles.
    # Two roots need clearance at the overhead feed and River 04's deep eave.
    if x==-656.20029:
        away, drift, ratio = [.949,-.315], .654,.438
    elif x==-609.4714:
        away, drift, ratio = [-.667,-.745], .362,.29
    else:
        return
    direction_local = np.array([[cos(yaw),-sin(yaw)],[-sin(yaw),-cos(yaw)]])@unit(np.array(away))
    for g in (tree.branches,tree.shoots):
        p = g.p[0]
        t = mix((p[:,2]-.974)/2.779)
        delta = drift-ratio*(p[:,:2]@direction_local)
        p[:,:2] += np.outer(t*delta,direction_local)


def grove(asset,mats):
    rng = Random(730116)
    bins = defaultdict(list)
    for k,x,z,a in roots():
        unique = x in (-656.20029,-609.4714)
        variant = 26 if unique else 18+(rng.randrange(3) if k in (8,9,11) else 0)
        bins[k,variant].append((x,z,a))
    for j,((k,v),items) in enumerate(sorted(bins.items())):
        tree = BankTree(k,v)
        if v==26:
            (x,_,yaw), = items
            train(tree,x,yaw)
        suffix = '' if not j else str(j)
        instances = [transform(local(x,z),a) for x,z,a in items]
        asset.mesh('BanksideTrunks'+suffix,mats['WoodlandBark'],*tree.branches.points(),instances=instances)
        tree.shoots.emit(asset,'BanksideCrown'+suffix,mats['WoodlandBroadleaf'],instances,.333)


def ground(asset,sites,mat):
    nx,nz = np.ceil((sites.hi-sites.lo)/.219).astype(int)
    xx,zz = np.meshgrid(*(np.linspace(a,b,n+1) for a,b,n in zip(sites.lo,sites.hi,(nx,nz))))
    x,z = xx.ravel(), zz.ravel()
    q = sites.field(x,z)
    # Keep the ground level, colour and lay coherent with the south-facing
    # grass verge already in the neighbouring asset. The two surfaces never
    # share a triangle. Edge opacity falls away before the last strip.
    veil = q['margin']*mix((q['gap']-.102)/.306)
    tri = grid(*xx.shape)[:,::-1]
    active = (veil[tri].max(1)>.012)&(q['gap'][tri].min(1)>.067)
    ids, faces = np.unique(tri[active],return_inverse=True)
    dry = .181+.29*q['swath']+.134*q['wave']+.211*q['trim']-.193*q['water']-.214*q['wood']
    tint = [.145,.282,.105]+np.outer(dry,[.128,.039,-.029])
    tint *= (1.+.173*q['drift']-.114*q['wood']+.044*q['blade'])[:,None]
    weather = np.clip(.85*q['loam']+.19*q['trim']+.37*q['tie'],0.,1.)
    clay = np.array([.246,.183,.096])*(.991+.157*q['wave'])[:,None]
    tint += (clay-tint)*weather[:,None]
    ballast = np.array([.256,.238,.197])*(1.+.179*q['blade'])[:,None]
    tint += (ballast-tint)*q['tie'][:,None]
    alpha = veil*(.813+.073*q['blade']+.086*q['tie'])
    colour = np.column_stack([tint,alpha])
    uv = np.column_stack([q['a']+.321*q['b'],.321*q['a']-q['b']])/2.64
    p = np.column_stack([x-ORIGIN[0],ORIGIN[2]-z,q['grade']])
    asset.mesh('WoodlandEarthBank',mat,p[ids],faces.reshape(-1,3),colour[ids],uv[ids])


def meadow(sites):
    # One jittered pass chooses the first generation. Secondary plants take
    # over some of those sites instead of increasing the overall density.
    rng = np.random.default_rng(61117)
    step = .224
    xx,zz = np.meshgrid(*(np.arange(a+.112,b,step) for a,b in zip(sites.lo,sites.hi)))
    x = xx.ravel()+rng.uniform(-.11,.11,xx.size)
    z = zz.ravel()+rng.uniform(-.11,.11,zz.size)
    gap = sites.at(sites.hard,x,z)
    use = gap>.151
    x,z,gap = [t[use] for t in (x,z,gap)]
    q = sites.field(x,z)
    lamps = np.exp(-((x+633.)**2/246.+(z-79.)**2/227.))
    crossing = np.exp(-((x+659.)**2/147.+(z-19.)**2/278.))
    path = np.maximum.reduce([lamps,crossing,q['near']])
    drift = np.clip(q['drift']*1.18,-.88,.88)
    pocket = mix((drift+.387)/.782)
    # A mown centre between looser, longer tufts on the protected fringes.
    density = 2.47+2.881*pocket+path*(6.93+1.832*pocket)+1.35*q['blade']
    density *= q['margin']*(1.-.33*q['loam'])*(1.-.21*q['trim'])
    keep = rng.random(len(x))<density*step**2
    x,z,gap,path,pocket = [t[keep] for t in (x,z,gap,path,pocket)]
    q = {k:v[keep] for k,v in q.items()}
    current = .511*np.sin(x*.517-z*.238)+.37*q['swath']+.241*q['wave']
    yaw = current+rng.uniform(-1.472,1.472,len(x))
    vigor = np.clip(1.+.291*q['drift']+.14*rng.standard_normal(len(x)),.646,1.376)
    height = vigor*(.754-.331*q['trim']+.11*q['access']+.149*pocket+.217*q['wood'])
    span = rng.uniform(.889,1.251,len(x))*(1.+.089*q['swath']+.151*(1.-path))
    earth = sites.grass_y(x,z)
    y = earth+q['margin']*mix((gap-.121)/.373)*(q['grade']-earth)-.00183
    rows = np.column_stack([x,z,y,yaw,span,height])
    room = np.minimum.reduce([x-LO[0],z-LO[1],HI[0]-x,HI[1]-z,gap])-.089
    rr = rng.random(len(x))
    temp = q['swath']+.281*q['wave']+.437*q['shoulder']-.653*q['wood']-.29*q['water']
    n = np.digitize(temp+rng.normal(0.,.341,len(x)),[-.56,-.215,.164,.62])
    kinds = np.array([0,2,3,1,4])[n]
    kinds = np.where((rr<.083)&(q['wave']>.082),5,kinds)
    group = np.sin(3.57*x+2.63*z)+np.cos(2.87*z-1.826*x)+q['drift']*.715
    tall = ((q['wood']>.398)|(q['water']>.38)|(q['shoulder']>.183)|((pocket>.82)&(path<.531)))
    tall &= (q['access']<.536)&(q['trim']<.44)&(group>-.86)
    kinds = np.where(tall&(rr<.542),6,kinds)
    kinds = np.where(tall&(rr<.267),7,kinds)
    kinds = np.where(tall&(rr<.125),8,kinds)
    kinds = np.where(tall&(rr<.04)&(q['wood']<.43),9,kinds)
    kinds = np.where((group>1.17)&(rr<.029)&(path>.183)&(q['trim']<.22),10,kinds)
    kinds = np.where((q['wood']>.723)&(rr<.164),11,kinds)
    fine = (rr>.791)&(path>.147)
    return kinds,rows,room,fine


def plant(asset,sites,mats):
    k,rows,room,fine = meadow(sites)
    turf,leaf = mats['WoodlandFernSedge'],mats['Lawn blades']
    models = [(lawn(j),turf,'Sedge'+(str(j) if j else '')) for j in range(5)]
    models += [(runners(),leaf,'Clover'),(lawn(2,True),turf,'Willowy'),
               (sedge(0),leaf,'Mondo'),(plantain(),leaf,'Plantain'),(plumes(1),leaf,'Plumes'),
               (fleabane(),leaf,'Fleabane'),(fan(0,False),mats['WoodlandFern'],'Fern'),
               (strong_blades(),leaf,'Fine')]
    for i,(g,mat,name) in enumerate(models):
        use = (k==i) if i<12 else fine
        chosen = rows[use]
        p = np.vstack(g.p)
        r = np.linalg.norm(p[:,:2],axis=1).max()
        chosen[:,4] = np.minimum(chosen[:,4],room[use]/r)
        if i==12:
            chosen[:,3] += .837
        rail = np.abs(sites.track(chosen[:,0],chosen[:,1]))
        cap = np.where(rail<8.12,.267,.426)
        chosen[:,5] = np.minimum(chosen[:,5],cap/p[:,2].max())
        copies = island_world(chosen[chosen[:,4]>.298])
        if len(copies):
            g.emit(asset,'Bankside'+name,mat,copies,.514 if mat==turf else .374)


def duff(asset,sites,mat):
    g = Geometry()
    rng = np.random.default_rng(12853)
    for x,z,a in sites.trees:
        n = rng.integers(25,48)
        yaw = a+PHI*np.arange(n)+rng.normal(0.,.21,n)
        radius = .255+rng.random(n)**1.216*1.387
        u,v = x+np.cos(yaw)*radius,z-np.sin(yaw)*radius
        q = sites.field(u,v)
        chosen = (q['gap']>.351)&(q['margin']>.92)&(radius>.368)
        for x0,z0,y in zip(u[chosen],v[chosen],q['grade'][chosen]):
            xz = local(x0,z0)+UP*(y+.0011)
            hue = np.array([.283,.209,.072]) if rng.random()<.61 else np.array([.397,.286,.105])
            length = rng.uniform(.038,.132)
            angle = rng.uniform(0.,pi*2.)
            ribbed(g,xz,direction(angle)*length+UP*.0014,direction(angle+pi*.5)*length*.23,
                   rng.uniform(.003,.014),hue*rng.uniform(.94,1.149))
    g.emit(asset,'BanksideLitter',mat,tilt=.329)


def ballast(asset,sites,mat):
    """Only the narrow, unswept shoulder of the existing stone embankment.
    Angular split chips taper off in drifting groups toward the grass verge.
    """
    rng = np.random.default_rng(49176)
    xx,zz = np.meshgrid(np.arange(LO[0],HI[0],.113),np.arange(-3.,57.,.113))
    x,z = xx.ravel(),zz.ravel()
    rail = np.abs(sites.track(x,z))
    use = (rail>2.095)&(rail<3.294)
    x,z = x[use]+rng.uniform(-.051,.051,use.sum()),z[use]+rng.uniform(-.051,.051,use.sum())
    q = sites.field(x,z)
    chance = (.214+.371*q['tie']+.23*q['wave']+.081*q['blade'])*q['tie']
    visible = (q['gap']>.164)&(q['margin']>.956)&(q['rail']>2.218)
    visible &= (rng.random(len(x))<chance)
    base = sites.grass_y(x,z)
    support = base+mix((q['gap']-.102)/.306)*(q['grade']-base)
    g = Geometry()
    tones = np.array([[.327,.284,.25],[.259,.25,.241],[.373,.343,.317],[.221,.215,.211],
                      [.283,.231,.211],[.309,.294,.267],[.351,.314,.269]])
    for x0,z0,y0,t in zip(x[visible],z[visible],support[visible],q['tie'][visible]):
        n = rng.integers(5,8)
        a = np.arange(n)*2.*pi/n+rng.uniform(-.213,.216,n)
        length = rng.uniform(.029,.069)*(.612+.475*t)
        skew = rng.uniform(.537,.946)
        d = length*rng.uniform(.792,1.124,n)
        footprint = np.column_stack([np.cos(a)*d,np.sin(a)*d*skew])
        yaw = rng.uniform(0.,pi*2.)
        footprint = footprint@np.array([[cos(yaw),sin(yaw)],[-sin(yaw),cos(yaw)]])
        h = length*rng.uniform(.291,.654)
        top = h*rng.uniform(.846,1.193,n)+footprint[:,0]*.064
        shell = np.stack([np.column_stack([footprint*.851,np.full(n,-.022)]),
                          np.column_stack([footprint,top*.42]),
                          np.column_stack([footprint*rng.uniform(.516,.868),top])])
        shell += local(x0,z0)+UP*y0
        centre = local(x0,z0)+UP*(y0+h*1.114)
        points = np.vstack([shell.reshape(-1,3),centre])
        faces = []
        for j in range(n):
            k = (j+1)%n
            for i in (0,n):
                faces.extend([(i+j,i+k,i+n+j),(i+n+j,i+k,i+n+k)])
            faces.append((2*n+j,2*n+k,3*n))
        hue = tones[rng.integers(len(tones))]*rng.uniform(.81,1.18)
        palette = np.outer(np.r_[np.repeat([.619,.846,1.013],n),1.127],hue)
        g.add(points,faces,palette,points[:,:2]/.549)
    g.emit(asset,'BanksideGravel',mat,tilt=.091)


def build():
    sites = Bank()
    asset = Forest()
    asset.doc['asset']['generator'] = 'Aoniwa / riverside railway meadow'
    mats = materials(asset)
    grove(asset,mats)
    ground(asset,sites,mats['WoodlandEarthMat'])
    plant(asset,sites,mats)
    duff(asset,sites,mats['Lawn blades'])
    ballast(asset,sites,mats['Grit'])
    expected = {'BanksideTrunks','BanksideCrown','BanksideSedge','WoodlandEarthBank'}
    assert expected<={n['name'] for n in asset.doc['nodes']}
    asset.save(DATA/'ultra-bankside.glb')


if __name__=='__main__':
    build()
