"""Loam, forest duff, meadow nap and bank closure on the surveyed support planes."""
from copy import deepcopy
from math import pi

import numpy as np
import shapely as sh

from block import Assembly, ASSETS
from nature.gltf import Geometry, local, ORIGIN, transform, unit
from nature.herbage import cuticle
from nature.soil import mix
from sites import old_surfaces
from trees import grid


def finish(asset, source, old, name):
    """Move authored colour, normals and roughness without recompression."""
    glb = source.glb
    mat = deepcopy(next(m for m in glb['materials'] if m['name']==old))
    mat['name'] = name
    for table in (mat,mat['pbrMetallicRoughness']):
        for key,row in table.items():
            if not key.endswith('Texture'):
                continue
            image = deepcopy(glb['images'][glb['textures'][row['index']]['source']])
            if image['name'] not in asset.textures:
                image['bufferView'] = asset.view(source.buffer(image['bufferView']))
                reference = asset.add('textures',dict(source=asset.add('images',image)))
                asset.textures[image['name']] = dict(index=reference)
            row.update(asset.textures[image['name']])
    return asset.add('materials',mat)


def extra_materials(asset, mats):
    forest = Assembly(ASSETS/'commute.glb')
    mats['Garden'] = finish(asset,forest,'volunteer-crown-018','WoodlandBroadleafGarden')
    mats['Root'] = finish(asset,forest,'Mulched roots','WoodlandEarthRoot')
    del forest
    road = Assembly(ASSETS/'commute-roads.glb')
    mats['Mat'] = finish(asset,road,'GardenLawn','WoodlandEarthMat')
    asset.doc['materials'][mats['Mat']]['alphaMode'] = 'BLEND'
    mats['Clay'] = finish(asset,road,'GardenMasonry','WoodlandCeramic')
    del road
    stone = deepcopy(asset.doc['materials'][mats['Root']])
    stone.pop('alphaMode',None)
    stone.update(name='WoodlandEarthBund',doubleSided=True)
    mats['Bund'] = asset.add('materials',stone)
    mats['Petal'] = asset.material('Hydrangea petals',rough=.727)
    mats['Blade'] = cuticle(asset,'Lawn blades')


def terrain(asset, sites, material):
    """Carry long, slow colour variation through the shaded parts. A low
    blanket of broken stems picks up the lay of the planted blades.
    """
    left,top = sites.lo+1
    right,bottom = sites.hi-1
    xx,zz = np.meshgrid(np.arange(left,right,.301),np.arange(top,bottom,.301))
    x,z = xx.ravel(),zz.ravel()
    gap = sites.at(sites.hard,x,z)
    wood,home,meadow = sites.light(x,z)
    # The translucent edge always fades *before* a kerb or doorway.
    weight = mix((gap-.264)/.548)*mix(np.maximum.reduce([wood,home,meadow]))
    faces = grid(*xx.shape)[:,::-1]
    faces = faces[weight[faces].max(1)>.027]
    ids, index = np.unique(faces,return_inverse=True)
    x,z,gap,wood,home,meadow,weight = [v[ids] for v in (x,z,gap,wood,home,meadow,weight)]
    slow = .38*np.sin(1.14*x+.374*z)+.27*np.sin(.83*z-.717*x)+.21*np.sin(.531*x-.327*z)
    tilt = .41*np.cos(3.14*x-1.39*z)+.27*np.sin(2.63*z+2.94*x)+.32*np.sin(4.63*x+3.16*z)
    shingle = mix((gap-.36)/1.49)
    warm = .341+.217*slow+.093*tilt+.34*meadow-.24*wood+.118*(1.-shingle)
    colour = [.118,.259,.091]+np.outer(warm,[.17,.042,-.027])
    colour *= (1.046+.147*slow+.052*tilt)[:,None]
    opacity = weight*(.715+.14*slow+.047*tilt)
    colour = np.column_stack([colour,opacity])
    y = -.006+.002*tilt+.002*slow
    p = np.column_stack([x-ORIGIN[0],ORIGIN[2]-z,y])
    uv = np.column_stack([x+.321*z, .321*x-z])/2.64
    asset.mesh('WoodlandEarthMat',material,p,index.reshape(-1,3),colour,uv)


def root_beds(asset, material, roots):
    """Uneven skirts that collect leaf litter at the root flares. Keep the
    contact just below the wood and let the outer margin break into moss.
    """
    rng = np.random.default_rng(261712)
    bins = [[] for _ in range(5)]
    for style,x,z,yaw in roots:
        k = 4 if x in (-645.72135,-636.29774) else rng.integers(4)
        scale = rng.uniform(.821,1.19) if k!=4 else .495
        bins[k].append(transform(local(x,z),yaw,[scale,scale,1.]))
    for k,copies in enumerate(bins):
        if not copies:
            continue
        steps = 31
        a = np.linspace(0.,2.*pi,steps+1)[None,:]
        t = np.array([.09,.228,.428,.652,.85,1.047,1.332,1.683,1.961])[:,None]
        radius = t*(1.+.104*np.sin(a*4+k)+.127*np.cos(a*3-.72*k)+.043*np.cos(a*9+k*t))
        x = radius*np.cos(a)
        y = radius*np.sin(a)*(.74+.079*k)
        scatter = np.cos(.92*k+a*7.+t*4.415)*np.sin(t*3.811-a)
        z = .001+.011*(1.-mix((t-.328)/.63))+.003*scatter
        flex = mix((t-.317-.141*scatter)/1.071)
        tint = [.421,.329,.193]+flex[...,None]*[-.141,.124,-.085]
        tint *= (.923+.083*scatter)[...,None]
        alpha = (1.-mix((t+.219*scatter-.463)/1.223))*.98
        mat = np.concatenate([tint,alpha[...,None]],axis=2)
        p = np.stack([x,y,z],axis=-1).reshape(-1,3)
        uv = p[:,:2]/1.836+[k*.142,k*.085]
        asset.mesh('WoodlandEarthRoot'+str(k),material,p,grid(len(t),steps+1)[:,::-1],
                   mat.reshape(-1,4),uv,instances=copies)


def rim(asset, sites, material):
    """Close the existing floating outer bund at 105 mm. Follow the actual
    boundary and leave all seven cultivated faces and their furrows intact.
    """
    sheets = []
    for key in ('dryBed0','dryBed1'):
        tri = old_surfaces(key)
        use = (tri.max(1)>=sites.lo).all(1)&(tri.min(1)<=sites.hi).all(1)
        sheets.append(sh.union_all(sh.polygons(tri[use]),grid_size=.001))
    body = sh.union_all(sheets,grid_size=.001).buffer(.179).buffer(-.179)
    bank = Geometry()
    for piece in sh.get_parts(body):
        if piece.area<3.:
            continue
        ring = sh.segmentize(piece.exterior,.213)
        points = np.asarray(ring.coords)[:-1]
        d = unit(np.roll(points,-1,axis=0)-np.roll(points,1,axis=0))
        normal = d[:,[1,0]]*[1.,-1.]*(1. if ring.is_ccw else -1.)
        points = np.vstack([points,points[0]])
        normal = np.vstack([normal,normal[0]])
        x,z = points.T
        width = np.clip((sites.at(sites.foot,x,z)-.082)/.466,0.,1.)[:,None]
        ridges = .57*np.sin(4.27*x+2.81*z)+.34*np.sin(7.09*z-1.53*x)
        spread = np.array([.047,.093,.124,.213,.346,.524])[None,:]
        spread = (.112+(spread-.112)*width)+.03*spread*ridges[:,None]
        line = points[:,None]+normal[:,None]*spread[...,None]
        x,z = line[:,:,0],line[:,:,1]
        y = np.array([.099,.103,.083,.038,.008,-.028])+ridges[:,None]*[0,.0006,.006,.012,.008,0.]
        p = np.stack([x-ORIGIN[0],ORIGIN[2]-z,y],axis=-1)
        tint = np.array([[.546,.463,.216],[.511,.439,.174],[.477,.367,.174],
                         [.411,.342,.132],[.324,.422,.121],[.276,.373,.112]])
        tint = tint[None]*(.971+.142*ridges)[:,None,None]
        faces = grid(*x.shape)
        keep = (np.repeat(width,6).ravel()[faces].min(1)>.104)
        faces = faces[keep]
        if not len(faces):
            continue
        a,b,c = p.reshape(-1,3)[faces].transpose(1,0,2)
        ok = np.linalg.norm(np.cross(b-a,c-a),axis=1)>1.e-7
        uv = np.stack([x/1.34,-z/1.34],axis=-1)
        bank.add(p,faces[ok],tint.reshape(-1,3),uv.reshape(-1,2))
    bank.emit(asset,'WoodlandEarthBund',material)
