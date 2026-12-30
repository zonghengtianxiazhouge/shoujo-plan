"""Western hillside street. Only public grass between the finished pavements.

Build after the home and courtyard GLBs. World coordinates, metres, Y up.
No logical objects, collisions or replacements are authored here.
"""
import os
import sys

if __name__ == '__main__':
    for option in ('OMP_NUM_THREADS', 'MKL_NUM_THREADS', 'OPENBLAS_NUM_THREADS',
                   'OPENCV_FOR_THREADS_NUM'):
        os.environ[option] = '1'
    if sys.platform=='win32':
        import ctypes
        ctypes.windll.kernel32.SetPriorityClass(ctypes.c_void_p(-1), 0x40)

from functools import lru_cache
import json
from math import pi
from random import Random

import cv2
import numpy as np

from build import Forest, DATA, HERE
from sites import Sites, old_surfaces, original, plan, rotate
from terrain import finish
from rays import Assembly, transform
from nature.gltf import Geometry, ORIGIN, unit
from nature.herbage import cuticle, sickle
from nature.soil import mix
from trees import PHI, UP, direction, grid
from herbs import island_world, lawn, orchard_grass, runners, sedge


def objects(source, key):
    """Flatten only the required nodes, including pole and hedge instances."""
    doc = source.glb

    def visit(index, parent):
        node = doc['nodes'][index]
        name = node['name']
        assert 'matrix' not in node
        local = transform(node.get('translation',[0,0,0]),node.get('rotation',[0,0,0,1]),
                          node.get('scale',[1,1,1]))[0]
        base = parent[:,:3]@local
        base[:,3] += parent[:,3]
        for child in node.get('children',[]):
            yield from visit(child,base)
        if 'mesh' not in node:
            return
        ext = node.get('extensions',{}).get('EXT_mesh_gpu_instancing')
        if ext:
            fields = ext['attributes']
            copies = transform(*(source.attr(fields[k]) for k in ('TRANSLATION','ROTATION','SCALE')))
            copies = base[:,:3]@copies
            copies[:,:,3] += base[:,3]
        else:
            copies = base[None]
        for prim in doc['meshes'][node['mesh']]['primitives']:
            p = source.attr(prim['attributes']['POSITION'])
            faces = source.attr(prim['indices']).reshape(-1,3)
            yield name, copies, p, faces

    for i in doc['scenes'][doc['scene']]['nodes']:
        name = doc['nodes'][i]['name']
        if key=='ultra-yards' and not name.startswith(('YardBed','YardAnnex','YardPole',
                'YardLateral','YardGround','YardHosta','YardLiriope','YardTrunks')):
            continue
        if key=='commute-homes' and not name.startswith('HomeHill'):
            continue
        yield from visit(i,np.eye(3,4))


class West(Sites):
    lo = np.array([-335.,-206.])
    hi = np.array([-242.,-140.])
    ppu = 32.
    shape = tuple(((hi-lo)*ppu).astype(int)[::-1])

    def disk(self, mask, x, z, radius):
        cv2.circle(mask,tuple(self.pixels([x,z])),round(radius*self.ppu),1,-1)

    def road(self, fixed):
        world = Assembly(DATA/'ultra-paving.glb')
        for label,copies,p,f in objects(world,'ultra-paving'):
            if label=='GreenGround':
                continue
            if len(copies)==1 and np.allclose(copies[0],np.eye(3,4)):
                self.tiles(self.moss if label=='GreenMossYard' else fixed,p[:,[0,2]][f])
                continue
            span = np.linalg.norm(p,axis=1).max()
            for m in copies:
                centre = m[[0,2],3]
                if (centre>self.lo-span).all() and (centre<self.hi+span).all():
                    self.tiles(fixed,(p@m[[0,2],:3].T+centre)[f])
        # The original sand areas are compacted yards, not exposed lawn.
        for key in ('sandYard','stoneYard','earth'):
            self.tiles(fixed,old_surfaces(key))

    def buildings(self, key, fixed, flares):
        source = Assembly(DATA/(key+'.glb'))
        for label,copies,p,f in objects(source,key):
            for m in copies:
                if label.startswith(('YardLateral','YardGround','YardHosta','YardLiriope')):
                    self.disk(fixed,m[0,3],m[2,3],.222 if label.startswith('YardLateral') else .147)
                    continue
                x,y,z = (p@m[:,:3].T+m[:,3]).T
                if x.min()>=self.hi[0] or x.max()<=self.lo[0] or z.min()>=self.hi[1] or z.max()<=self.lo[1]:
                    continue
                root = label=='YardTrunks'
                hh = y[f]
                take = (hh.min(1)<(.12 if root else .24))&(hh.max(1)>-.05)
                if take.any():
                    self.tiles(flares if root else fixed,np.column_stack([x,z])[f[take]])

    def __init__(self):
        cv2.setNumThreads(1)
        cv2.ocl.setUseOpenCL(False)
        source = plan()
        fixed, flares, shade, entry, self.moss = [np.zeros(self.shape,'u1') for _ in range(5)]
        self.road(fixed)
        self.lane = self.gap(fixed)
        for key in ('ultra-yards','ultra-home','commute-homes'):
            self.buildings(key,fixed,flares)
        # Use the exact as-built footings, including the newer sloped entries.
        annex = json.loads((HERE.parent/'commute/roads/outbuildings-walls.json').read_bytes())
        for _,x,z,w,d,a in source['blocks']:
            if -345<x<-232 and -216<z<-130:
                self.box(fixed,x,z,w,d,a)
        # A trunk is an obstacle to a blade, but not to the underlying soil.
        # Keep its clearance separate to avoid a bright square at the foot.
        planted = cv2.dilate(flares,np.ones((7,7),'u1'))
        trees = {(x,z) for name,x,y,z,_ in source['items'] if name.startswith('tree') and y==0.
                 and self.lo[0]<=x<=self.hi[0] and self.lo[1]<=z<=self.hi[1]}
        for x,z,w,d,lo,hi,a in source['walls'] + annex:
            if -345<x<-232 and -216<z<-130 and lo<.26 and hi>-.02:
                self.box(flares if (x,z) in trees else fixed,x,z,w,d,a)

        @lru_cache(None)
        def footprint(name):
            data = original(name)
            p,tri = data['p'],data['tri']
            return p[:,[0,2]][tri[p[tri,1].min(1)<.24]]

        self.trees = []
        for n,x,y,z,a in source['items']:
            if not (-340<x<-237 and -211<z<-135 and y<.25):
                continue
            if n.startswith('tree') and (x,z) in trees:
                self.trees.append((x,z,a))
                self.disk(shade,x,z,.185)
                self.disk(flares,x,z,.224)
                # Non-renovated trunks have wider roots than the fourteen
                # courtyard trees. Keep the original flares on these only.
                if not self.at(planted,np.array(x),np.array(z)):
                    self.tiles(flares,footprint(n)@rotate(a)+[x,z])
            elif n in ('flagstones','drive','herbBed','fernFence','climber','gate1','gate2',
                       'streetGate','airCabinet','lamp','wirepole','rainTank','wallAc','planterWall',
                       'cedarFence','car1','car2','potBlue','pot0','pot1','pot2','pot3'):
                self.tiles(fixed,footprint(n)@rotate(a)+[x,z])
                if n=='flagstones':
                    self.box(entry,x,z,1.37,5.918,a,0.,3.1)
                elif n=='drive':
                    self.box(entry,x,z,2.641,4.737,a,0.,1.623)
            elif n.startswith('cycle'):
                self.box(fixed,x,z,1.93,.611,a)
            elif n.startswith('hedge'):
                self.disk(fixed,x,z,.338)
        # Service door of the little wood workshop and the side gates.
        for u,w in ((-.223,1.86),(-3.26,.69),(3.26,.69)):
            self.box(entry,-265.87,-150.62,w,2.35,3.12,u,2.848)
        self.shade = self.gap(shade)
        self.entry = self.gap(entry)
        self.foot = self.gap(fixed)
        self.hard = self.gap(fixed|flares)


    def field(self, x, z):
        """Long mowing arcs and shorter runners share the same soil cues."""
        margin = np.minimum.reduce([x-self.lo[0],z-self.lo[1],self.hi[0]-x,self.hi[1]-z])
        crack = self.at(self.foot,x,z)
        kerb = self.at(self.lane,x,z)
        trunk = self.at(self.shade,x,z)
        access = self.at(self.entry,x,z)
        # Widen dry runs across the pavement edge only at the street gates.
        toe = (1.-mix(access/.435)) * (1.-mix((kerb-.22)/.84))
        yard = self.at(self.moss,x,z)*self.ppu
        # Warp both the colour and UV courses. There is no regularly spaced
        # blade grid or repeated shadow patch beneath the different trees.
        a = x+.31*np.cos(.55*z-.131*x)+.14*np.sin(.941*x+.74*z)
        b = z+.39*np.sin(.354*x+.167*z)-.11*np.cos(.715*x+1.032*z)
        swath = (.487*np.cos(1.71*a+.428*b)+.263*np.sin(1.171*b-.619*a)
                 +.251*np.cos(.49*a-.37*b))
        shoot = (.387*np.cos(3.42*b-.96*a)+.363*np.cos(5.93*a-2.149*b)
                 +.25*np.sin(3.4*a+6.13*b))
        chop = .39*np.sin(9.43*x+7.32*z)+.19*np.cos(12.4*z-7.83*x)
        shade = 1.-mix((trunk+.28*shoot+.38*swath-.269)/2.816)
        bare = 1.-mix((trunk+.116*shoot+.18*swath-.238)/.649)
        edge = 1.-mix((crack-.115-.068*shoot)/.449)
        brush = .56*swath+.37*shoot+.25*chop
        grade = -.0056+.0025*swath+.0018*shoot+.0014*chop+.002*shade-.001*edge
        grade = np.maximum(grade,self.grass_y(x,z)+.0043)
        use = mix((margin-.15-.217*swath)/1.643)
        # Uniform mowing height near the street steps, waving patches on
        # the terraces beyond. Keep a light centre on patches in full sun.
        cut = np.clip(.147*(1.-mix(kerb/1.23))+.353*edge+.23*yard+.66*toe,0.,.9)
        return dict(margin=margin, gap=crack, grade=grade, edge=edge, cut=cut, toe=toe, use=use,
                    swath=swath, shoot=shoot, brush=brush, shade=shade, bare=bare, uv=(a,b))


def soil(asset, sites, material):
    nx,nz = np.ceil((sites.hi-sites.lo)/.163).astype(int)
    xx,zz = np.meshgrid(*(np.linspace(a,b,n+1) for a,b,n in zip(sites.lo,sites.hi,(nx,nz))))
    x,z = xx.ravel(), zz.ravel()
    q = sites.field(x,z)
    a,b = q['uv']
    fade = q['use'] * mix((q['gap']-.054)/.213)
    tri = grid(*xx.shape)[:,::-1]
    # No triangle extends over the rolled kerb or sits on the front slabs.
    # Drop the closing strip entirely when there is less than a pixel left.
    active = (fade[tri].max(1)>.027)&(q['gap'][tri].min(1)>.026)
    ids, faces = np.unique(tri[active],return_inverse=True)
    dry = .234+.271*q['swath']+.165*q['shoot']+.196*q['edge']+.317*q['toe']-.229*q['shade']
    tint = [.133,.279,.103]+np.outer(dry,[.142,.031,-.049])
    tint *= (1.+.195*q['brush']-.137*q['shade'])[:,None]
    # The irregular inner skirt catches the trunk flares without a dark ring.
    earth = np.clip(.88*q['bare']+.25*q['edge']+.27*q['toe'],0.,1.)
    source = np.array([.256,.182,.079])*(.97+.168*q['shoot'])[:,None]
    tint += (source-tint)*earth[:,None]
    opacity = fade*(.84+.058*q['brush']+.071*q['bare'])
    colour = np.column_stack([tint,opacity])
    uv = np.column_stack([.857*a+.518*b,.518*a-.857*b])/2.428
    p = np.column_stack([x-ORIGIN[0],ORIGIN[2]-z,q['grade']])
    asset.mesh('WoodlandEarthWest',material,p[ids],faces.reshape(-1,3),colour[ids],uv[ids])


def grass_sites(sites):
    rng = np.random.default_rng(2870221)
    step = .215
    def axis(i):
        return np.arange(sites.lo[i]+step*.5,sites.hi[i],step)
    xx,zz = np.meshgrid(axis(0),axis(1))
    x = xx.ravel()+rng.uniform(-.105,.105,xx.size)
    z = zz.ravel()+rng.uniform(-.105,.105,zz.size)
    gap = sites.at(sites.hard,x,z)
    usable = gap>.103
    x,z,gap = [t[usable] for t in (x,z,gap)]
    q = sites.field(x,z)
    # Modulate the few centimetres of unclipped growth, preserving the cool
    # shade run and occasional transparent patches among the warm mats.
    density = (13.24+4.82*q['brush']+1.41*q['shoot']+1.21*q['edge'])
    density *= q['use']*(1.-.46*q['bare'])*(1.-.53*q['toe'])
    choose = rng.random(len(x))<density*step**2
    x,z,gap = [t[choose] for t in (x,z,gap)]
    q = {k:v[choose] for k,v in q.items() if k!='uv'}
    scale = np.clip(1.+.246*q['brush']+.119*rng.standard_normal(len(x)),.738,1.371)
    height = (.957-.71*q['cut']+.159*q['shade'])*scale
    sway = .569*np.sin(x*.63-z*.271)+.386*q['swath']+.173*q['shoot']
    turn = sway+rng.uniform(-1.078,1.078,len(x))
    width = rng.uniform(.847,1.167,len(x))*(1.+.092*q['swath'])
    # The blade roots cross the actual support even where the veil has faded.
    grade = sites.grass_y(x,z)
    y = grade+mix((gap-.082)/.251)*q['use']*(q['grade']-grade)-.0015
    rows = np.column_stack([x,z,y,turn,width,height])
    room = np.minimum(gap,q['margin'])-.054
    # Consecutive generations of grass and low herbs in irregular pockets.
    temp = q['swath']+.312*q['shoot']-q['shade']*.69+.413*q['cut']
    kind = np.digitize(temp+.368*rng.standard_normal(len(x)),[-.536,-.247,.091,.514])
    kind = np.select([kind==0,kind==1,kind==2,kind==3],[0,2,3,1],default=4)
    rr = rng.random(len(x))
    shade = q['shade']
    clump = np.sin(3.68*x+2.89*z)+np.cos(2.64*z-2.327*x)+q['brush']
    sheltered = (q['cut']<.34)&(clump>.81)
    kind = np.where((rr<.084)&(clump>-.36),5,kind)
    kind = np.where((rr<.16)&(shade>.526)&(q['cut']<.43),6,kind)
    kind = np.where(sheltered&(rr<.124),7,kind)
    kind = np.where(sheltered&(clump>1.25)&(rr<.042)&(shade<.37),8,kind)
    # Behind the kerb, add folded individuals among the trimmed fans.
    fine = (rr>.804)|(room<.224)
    return kind,rows,room,fine



def strong_blades():
    """Arching seedling blades, including the clipped end of the cut turf."""
    rng = Random(24136)
    g = Geometry()
    for i in range(10):
        angle = PHI*i
        root = direction(angle)*rng.uniform(.009,.119)-UP*.011
        scale = rng.uniform(.072,.139)
        colour = np.array([.157,.294,.088])*rng.uniform(.82,1.21)
        sickle(g,root,angle,scale*.679,scale*rng.uniform(.38,.93),scale*.058,
               scale*.198,rng.uniform(-.287,.261),rng.uniform(-.727,.742),colour,i%3!=0)
    return g


def ribbed(g,root,limb,half,curl,tint):
    """Glossy basal leaf with a pale centre rib, asymmetry and a raised tip."""
    t = np.array([.0,.119,.464,.726,.904,1.])[:,None]
    s = np.array([[-1.,0.,1.]])
    width = np.array([.041,.391,.918,1.,.632,.032])[:,None]
    mid = root+limb*t+UP*curl*4.*(1.-t)*t
    p = mid[:,None]+half*(s*width)[:,:,None]
    p += UP*((.018*np.linalg.norm(limb)+.156*curl)*width*s*s)[:,:,None]
    colours = (.63+.42*t+.091*(s==0)+.037*s)[:,:,None]*tint
    uv = np.stack(np.broadcast_arrays(.5+.483*s,.014+.968*t),axis=-1)
    g.add(p,grid(len(t),3)[:,::-1],colours.reshape(-1,3),uv.reshape(-1,2))


def plantain():
    rng = Random(16652)
    g = Geometry()
    for k in range(8):
        a = PHI*k+.53
        d = direction(a)
        size = .205-.011*k
        root = d*.006-UP*.009
        colour = np.array([.151,.317,.091])*rng.uniform(.77,1.127)
        ribbed(g,root,d*size+UP*(.051+.013*k),direction(a+pi*.5)*size*.23,
               rng.uniform(.039,.071),colour)
    return g


def fleabane():
    """Two pale flower heads and a discreet bud in an intergrown basal stand."""
    g = Geometry()
    rng = Random(5612)
    for k in range(7):
        a = PHI*k-.627
        d = direction(a)
        size = .113-.006*k
        ribbed(g,d*.008-UP*.013,d*size+UP*(.035+.009*k),direction(a+pi*.5)*size*.184,
               rng.uniform(.019,.036),np.array([.137,.294,.073]))
    for k in range(3):
        a = PHI*k
        d,v = direction(a),direction(a+pi*.5)
        length = [.199,.153,.134][k]
        u = UP*length+d*.045
        root = d*.013-UP*.013
        t = np.array([0.,.351,.657,.846,1.])[:,None]
        mid = root+t*u+d*.018*4.*t*(1.-t)
        # Joined, curved stem with a triangular cross-section, not a line.
        cross = np.array([d,-.5*d+.866*v,-.5*d-.866*v,d])
        p = mid[:,None]+.00236*cross
        uv = np.stack(np.broadcast_arrays(np.linspace(.017,.983,4),.017+.95*t),axis=2)
        g.add(p,grid(5,4),[.201,.353,.083],uv.reshape(-1,2))
        for index,sign in ((1,1),(2,-1)):
            ribbed(g,mid[index],.055*v*sign+UP*.024,-.008*d*sign,.008,[.195,.344,.091])
        axis = unit(UP+d*.38)
        b = np.cross(v,axis)
        middle = root+u
        size = [.024,.019,.012][k]
        for j in range(12):
            angle = pi*j/6.
            aim = np.cos(angle)*b+np.sin(angle)*v
            side = np.cos(angle)*v-np.sin(angle)*b
            edge = size*rng.uniform(.86,1.072)
            rise = rng.uniform(-.0025,.005) if k<2 else .009
            stem = middle+aim*size*.162
            points = np.array([stem, middle+aim*edge*.635+axis*.002,
                               middle+aim*edge+axis*rise])
            wing = np.array([.041,.16,.079])[:,None]*side*edge
            pts = np.stack([points-wing,points+wing],axis=1)
            white = np.asarray([.813,.791,.638]) if k<2 else np.asarray([.69,.717,.464])
            colour = np.outer([.676,.68,.949,.981,1.033,1.042],white)
            uv = np.array([(u,t) for t in (.02,.519,.896) for u in (.032,.97)])
            g.add(pts,grid(3,2)[:,::-1],colour,uv)
        # Domed, warm disc gives a single legible accent at walking distance.
        ring = np.linspace(0.,2*pi,11)
        spokes = np.cos(ring[:,None])*b+np.sin(ring[:,None])*v
        base = middle+spokes*size*.371
        cap = middle+spokes*size*.276+axis*.004
        pts = np.array([base,cap])
        tint = np.array([[.533,.331,.059],[.875,.594,.125]])
        uv = np.array([(u,t) for t in (.11,.67) for u in np.linspace(.08,.92,11)])
        g.add(pts,grid(2,11),np.repeat(tint,11,axis=0),uv)
        g.add(np.vstack([cap[:-1],middle+axis*.0053]),
              [(i,(i+1)%10,10) for i in range(10)],[.841,.552,.127],
              np.vstack([np.column_stack([np.cos(ring[:-1]),np.sin(ring[:-1])])*.4+.5,[.5,.5]]))
    return g


def litter(asset, sites, blade):
    """Dropped tips gather among the root flares. All tips follow the nap."""
    rng = np.random.default_rng(43941)
    g = Geometry()
    for x,z,a in sites.trees:
        count = rng.integers(21,43)
        heading = a+PHI*np.arange(count)+rng.normal(0.,.17,count)
        reach = .212+1.56*rng.random(count)**1.276
        rx,rz = x+np.cos(heading)*reach,z-np.sin(heading)*reach
        q = sites.field(rx,rz)
        gap = sites.at(sites.hard,rx,rz)
        keep = (gap>.321)&(q['use']>.82)&(reach<1.46)
        for sx,sz,y in zip(rx[keep],rz[keep],q['grade'][keep]):
            root = np.array([sx-ORIGIN[0],ORIGIN[2]-sz,y+.0017])
            hue = ([.411,.267,.087],[.315,.237,.086],[.353,.282,.111],[.295,.168,.063])[rng.integers(4)]
            angle = rng.uniform(0,2*pi)
            size = rng.uniform(.042,.113)
            ribbed(g,root,direction(angle)*size+UP*.0008,direction(angle+pi*.5)*size*.239,
                   rng.uniform(.003,.013),np.array(hue)*rng.uniform(.887,1.113))
    if g.count:
        g.emit(asset,'WestFallenLeaf',blade,tilt=.325)


def plant(asset,sites,fern,blade):
    kind, rows, room, fine = grass_sites(sites)
    names = ['WestTurf'+str(i) for i in range(5)]+['WestClover','WestSedge','WestPlantain',
                                                     'WestFleabane','WestFescue']
    models = [lawn(k) for k in range(5)]+[runners(),sedge(0),plantain(),fleabane(),strong_blades()]
    for i,(name,model) in enumerate(zip(names,models)):
        use = (kind==i) if i<9 else fine
        selected = rows[use]
        radius = np.linalg.norm(np.vstack(model.p)[:,:2],axis=1).max()
        selected[:,4] = np.minimum(selected[:,4],room[use]/radius)
        if i==9:
            selected[:,3] += .87
        copies = island_world(selected[selected[:,4]>.287])
        if len(copies):
            model.emit(asset,name,fern if i<5 else blade,copies,tilt=.531 if i<5 else .353)
    litter(asset,sites,blade)


def build():
    sites = West()
    asset = Forest()
    asset.doc['asset']['generator'] = 'Aoniwa / hillside street lawns'
    # The same byte-identical pigments can share atlas slots with the river
    # and commute. Colour, mowing direction and exposure are vertex features.
    mat = finish(asset,Assembly(DATA/'commute-roads.glb'),'GardenLawn','WoodlandEarthMat')
    asset.doc['materials'][mat]['alphaMode'] = 'BLEND'
    soil(asset,sites,mat)
    plant(asset,sites,orchard_grass(asset),cuticle(asset,'Lawn blades'))
    assert {'WoodlandEarthWest','WestTurf0','WestClover'}<={n['name'] for n in asset.doc['nodes']}
    asset.save(DATA/'ultra-lawns.glb')


if __name__=='__main__':
    build()
