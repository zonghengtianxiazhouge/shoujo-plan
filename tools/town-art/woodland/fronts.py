"""Hydrangeas on the four original herb beds and six gate-side pots."""
from math import pi, sin, cos, tau
from random import Random
import numpy as np

from nature.gltf import Geometry, R, local, transform
from nature.hydrangea import hedge, flower, floret
from nature.wood import tube, leaf
from mesh import Batch, Frame, Y, turn
from planters import herb_bed, CLAY
from trees import PHI, UP, direction
from sites import SENTO_POTS, plan, yards


class Petals(Geometry):
    """Texture coordinates tied to the folded petal instead of a world plane."""
    def add(self, points, faces, color, uv=None):
        if len(points)==14:
            uv = [( .5,.006)]+[(x,t) for t in (.234,.518,.742,.917)
                                for x in (.063,.5,.937)]+[(.5,.994)]
        else:
            uv = [(.5,.52)]+[(.5+.434*cos(a),.5+.434*sin(a))
                              for a in np.arange(len(points)-1)*tau/(len(points)-1)]
        super().add(points,faces,color,uv)


def offsets(parent, children):
    _,x,y,z,yaw = parent
    rot = transform([0.,0.,0.],yaw)[:3,:3]
    table = []
    for key,px,py,pz,a in children:
        p = (local(px,pz)-local(x,z)+UP*(py-y))@rot
        table.append((key,p,a-yaw))
    return table


def small_plant(stems,leaves,flowers,rows,style):
    r = np.random.default_rng(41568+style)
    for j in range(22):
        a = j*PHI
        d = direction(a)
        base = d*r.uniform(.03,.079)+UP*.294
        end = d*r.uniform(.046,.174)+UP*r.uniform(.386,.471)
        tube(stems,[base, end],[.0041,.0029],[.482,.62,.241],5)
        for k in range(3):
            b = a+k*1.542
            reach = direction(b)*r.uniform(.072,.137)+UP*r.uniform(-.054,.042)
            w = direction(b+pi*.5)*r.uniform(.029,.055)+UP*r.uniform(-.023,.021)
            tint = np.array([.218,.331,.529])*r.uniform(.71,1.27)
            leaf(leaves,.11*k*base+(1.-.11*k)*end,reach,w,UP*.035,tint,k)
    palette = np.array([[.993,.51,.162],[.429,.477,.843],[.941,.524,.631],[.827,.887,.744]])
    for _,o,a in rows:
        root = direction(a)*.067+UP*.294
        middle = root*.528+o*.472+direction(a+.56)*.021
        tube(stems,[root,middle,o],[.0062,.0048,.0034],[.398,.584,.239],6)
        for j in range(36):
            angle = PHI*j+r.uniform(-.142,.142)
            v = 1.-(j+.5)/36*1.549
            n = direction(angle)*np.sqrt(1.-v*v)+UP*v
            p = o+n*r.uniform(.089,.102)
            tube(stems,[o,p],[.0016,.0011],[.397,.692,.227],4)
            floret(flowers,p,n,r.uniform(.028,.039),palette[style]*r.uniform(.849,1.126),r)


def pot(batch,stone,i):
    radius = .194 if i==2 else .227
    colour = ['b77050','a7836c','98a697','5a7884'][i]
    warm = ['a45136','67463b','546561','365963'][i]
    # Thrown foot, catch saucer, slack wall, rolled lip, inside and soil.
    turn(batch,(0.,0.,0.),Y,[(-.014,.726*radius),(-.009,.756*radius),
        (.003,.821*radius),(.014,.823*radius),(.018,.792*radius),
        (.015,.758*radius),(.003,.719*radius)],warm,40,tex=.476)
    turn(batch,(0.,0.,0.),Y,[(.001,.661*radius),(.022,.693*radius),(.034,.727*radius),
        (.044,.71*radius),(.108,.803*radius),(.187,.912*radius),(.244,.959*radius),
        (.25,radius),(.254,radius+.008),(.281,radius+.008),(.284,radius+.014,'ece5c8'),
        (.291,radius+.014),(.295,radius+.011),(.301,radius+.007),(.304,radius-.004),
        (.302,radius-.009),(.299,radius-.014),(.274,radius-.019)],colour,48,tex=.487)
    turn(stone,(0.,0.,0.),Y,[(.286,radius-.02),(.294,radius-.021),(.299,radius*.476)],
         '9d805b',32,tex=.37)


def publish(asset,batch,name,material,copies):
    fields = np.asarray(batch.v)
    if not len(fields):
        return
    uv = fields[:,6:8]*[1,-1]+[0,1]
    asset.mesh(name,material,fields[:,:3]@R,np.array(batch.f).reshape(-1,3),
               fields[:,8:11],uv,fields[:,3:6]@R,copies)


def fronts(asset,mats):
    """Authored at each plan socket. All four beds have identical attachment
    coordinates in their own local frame. Keep the ceramic palette per pot.
    """
    active = {}
    for parent,children in yards(plan()):
        n,x,y,z,a = parent
        group,template = active.setdefault(n,([],offsets(parent,children)))
        for (first,p,_),(second,q,_) in zip(template,offsets(parent,children)):
            assert first==second and np.linalg.norm(p-q)<.001
        # A 14 mm catch saucer sinks into the turf at the normal lots.
        # Its lower face rests exactly on the two new bathhouse landings.
        if x in SENTO_POTS:
            y = .118+.014
        group.append(transform(local(x,z)+UP*y,a))
    blade = asset.doc['materials'][mats['Blade']]
    petal = asset.doc['materials'][mats['Petal']]
    petal['pbrMetallicRoughness'] = {**blade['pbrMetallicRoughness'],'roughnessFactor':.927}
    petal['normalTexture'] = {**blade['normalTexture'],'scale':.32}
    for label,(copies,template) in active.items():
        stems, foliage, petals = Geometry(), Geometry(), Petals()
        batch = lambda: Batch(label,maps=True)
        clay, earth, sprouts = batch(),batch(),batch()
        if label=='herbBed':
            from types import SimpleNamespace
            # Maintain the original threshold and collision width; the return
            # beside the stone footway stops at x=1.664 m.
            holder = SimpleNamespace(cast=clay,clay=clay,dark=clay,pebble=earth,foliage=sprouts)
            herb_bed(holder,Frame((0.,0.,0.)),Random(217),CLAY)
            rng = np.random.default_rng(46515)
            bases = []
            for key,position,a in template:
                if key.startswith('hedge'):
                    bases += hedge(stems,foliage,position,a,key=='hedge1',rng,False)
            for key,position,a in template:
                if key.startswith('hydrangea'):
                    flower(petals,stems,foliage,position,a,key,rng,bases)
        else:
            style = int(label[-1])
            pot(clay,earth,style)
            small_plant(stems,foliage,petals,template,style)
        publish(asset,clay,'WoodlandCeramic'+label,mats['Clay'],copies)
        publish(asset,earth,'WoodlandBedSoil'+label,mats['Bund'],copies)
        publish(asset,sprouts,'WoodlandSedum'+label,mats['Blade'],copies)
        stems.emit(asset,'WoodlandTwigs'+label,mats['Bark'],copies)
        foliage.emit(asset,'WoodlandHedge'+label,mats['Garden'],copies,tilt=.16)
        petals.emit(asset,'WoodlandFlowers'+label,mats['Petal'],copies,tilt=.09)
