"""Build the school's static triangle hierarchy for secondary WebGL rays.

Store linear average pigments, not lighting. The GPU evaluates sky, sun
visibility and the first diffuse bounce under the current time and weather.
"""
import json
import struct
import cv2
import numpy as np

from block import ASSETS, Assembly

# The horizontal return map encodes reflectance over 96 x 64 metres. Do not
# turn the hand-shaped pavement into tens of thousands of sub-pixel ray tests.
CORNER = np.array([-252.,-192.])
STEP = 8
WIDTH, DEPTH = 768,512
COLUMNS = 1024


def landscape(earth, points, colors, indices):
    projected = np.rint((points[:,[0,2]]-CORNER)*STEP).astype('i')
    for triangle,c in zip(projected[indices],colors[indices].mean(axis=1)):
        cv2.fillConvexPoly(earth,triangle,tuple(float(v) for v in c))


def significant(points,colors,indices,cut):
    triangles = points[indices]
    a,b,c = triangles.transpose(1,0,2)
    area = .5*np.linalg.norm(np.cross(b-a,c-a),axis=1)
    keep = (area>cut)&(triangles[:,:,1].max(axis=1)>.084)
    return triangles[keep],colors[indices[keep]].mean(axis=1)


def surroundings():
    # The detailed blocks are already in world coordinates. Add the actual
    # neighbours across the street from the original plan and parked cars.
    town = Assembly(ASSETS/'town.glb')
    items = json.loads((ASSETS/'plan.json').read_bytes())['items']
    meshes = {m['name']:m['primitives'][0] for m in town.glb['meshes']}
    for name,x,y,z,yaw in items:
        if not (-254<x<-159 and -200<z<-120):
            continue
        if name.startswith('house'):
            if (int(name[5:]),round(x)) in {(1,-235),(7,-201),(10,-201),(3,-207),(5,-221),(11,-187),
                                         (1,-188),(1,-167)}:
                continue
        elif name=='car3' and x==-189.93318 and z==-160.57004:
            continue
        elif not (name=='shiori-home' or name.startswith('car') and name[3:].isdigit()):
            continue
        m=meshes[name]
        cosine,sine=np.cos(yaw),np.sin(yaw)
        rot=np.array([[cosine,0,-sine],[0,1,0],[sine,0,cosine]])
        p=town.attr(m['attributes']['POSITION'])@rot+[x,y,z]
        c=town.attr(m['attributes']['COLOR_0'])[:,:3]
        yield significant(p,c,town.attr(m['indices']).reshape(-1,3),.013 if name.startswith('car') else .054)


def planting(file):
    # A porous silhouette per group of shoots. The real leaves remain
    # visible in the main, planar and directional shadow views.
    src=Assembly(file)
    for node in src.glb['nodes']:
        name=node['name']
        m=src.glb['meshes'][node['mesh']]['primitives'][0]
        if name.startswith(('GardenTrunks','StreetTrunks')):
            p=src.attr(m['attributes']['POSITION'])
            c=src.attr(m['attributes']['COLOR_0'])[:,:3]*np.array([.205,.129,.082])
            yield significant(p,c,src.attr(m['indices']).reshape(-1,3),.007)
        elif name.startswith(('StreetLeaves','GardenLeaves')):
            attrs=node['extensions']['EXT_mesh_gpu_instancing']['attributes']
            pos=src.attr(attrs['TRANSLATION'])
            size=src.attr(attrs['SCALE'])
            # A negative red channel tags an analytic, porous ellipsoid.
            # Store min, max and centre until the bounding boxes are built.
            r=size*[.517,.337,.517]
            center=pos+size*[0,.118,0]
            vertices=np.stack((center-r,center+r,center),axis=1)
            pigment=np.array([.062,.149,.026])*(.67+.18*int(name[-1]))
            pigment[0]*=-1
            yield vertices,np.tile(pigment,(len(vertices),1))


def collect(earth):
    yield from surroundings()
    for file in ('homes','infill','courts','cycle','roads'):
        src=Assembly(ASSETS/('commute-'+file+'.glb'))
        for name,p,_,c,q in src.parts():
            if name.startswith(('LaneAsphalt','KerbConcrete','GardenLawn','GardenEdge','CourtPath',
                                'GardenGravel','YardPaving','YardAggregate','GardenMulch')):
                landscape(earth,p,c,q)
                if p[:,1].max()<.126:
                    continue
            if name in ('HomeGlass','VanGlass','HomeFoliage','GardenFoliage'):
                # Rays may look through the glazing at the curtains or other side.
                continue
            limit=.042 if name in ('HomeLime','HomeMetal','HomeCedar','HomeStone') else .018
            if name.startswith('Van'):
                limit=.004
            yield significant(p,c,q,limit)
    field=Assembly(ASSETS/'commute.glb')
    m=next(row for row in field.glb['meshes'] if row['name']=='Soil')['primitives'][0]
    p=field.attr(m['attributes']['POSITION'])
    c=field.attr(m['attributes']['COLOR_0'])[:,:3]*[.226,.254,.094]
    landscape(earth,p,c,field.attr(m['indices']).reshape(-1,3))
    yield from planting(ASSETS/'commute.glb')
    yield from planting(ASSETS/'commute-gardens.glb')


def hierarchy(triangles,colors):
    """Depth-first nodes with escape offsets, no per-fragment traversal stack."""
    count=len(triangles)
    data=np.empty((7*count,4),dtype='<f')
    lo,hi=triangles.min(axis=1),triangles.max(axis=1)
    mid=(lo+hi)*.5
    faces=np.empty((count,3,4),dtype='<f')
    faces[:,:,:3]=triangles
    faces[:,1:,:3]-=triangles[:,:1,:]
    faces[:,:,3]=np.clip(colors,0,1)
    crown=colors[:,0]<0
    faces[crown,0,:3]=mid[crown]
    faces[crown,1,:3]=2/(hi[crown]-lo[crown])
    faces[crown,2,:3]=0.
    faces[crown,:,3]=colors[crown]
    def visit(ids,start):
        n=len(ids)
        data[start,:3]=lo[ids].min(axis=0)-.0004
        data[start+1,:3]=hi[ids].max(axis=0)+.0004
        if n<=5:
            end=start+2+n*3
            data[start+1,3]=n
            data[start+2:end]=faces[ids].reshape(-1,4)
        else:
            # Prefer shallow boxes and avoid cutting lots of long coplanar
            # surfaces at an arbitrary median. Break ties deterministically.
            pts=mid[ids]
            span=np.ptp(pts,axis=0)
            axis=int(np.argmax(span))
            split=(pts[:,axis].min()+pts[:,axis].max())*.5
            left=pts[:,axis]<split
            if min(left.sum(),n-left.sum())<n*.16:
                order=np.argsort(pts[:,axis],kind='stable')
                left=order.argsort()<n//2
            data[start+1,3]=0
            end=visit(ids[~left],visit(ids[left],start+2))
        data[start,3]=end
        return end
    end=visit(np.arange(count),0)
    return data[:end]


def build():
    cv2.setNumThreads(1)
    earth=np.full((DEPTH,WIDTH,3),[.122,.181,.065],dtype='f')
    parts=list(collect(earth))
    triangles,colors=[np.concatenate(rows,axis=0) for rows in zip(*parts)]
    tex=hierarchy(triangles,colors)
    assert np.isfinite(tex).all() and len(tex)<COLUMNS*2048
    # The trailing RGB samples use a square root for precision in shadows.
    land=np.rint(np.sqrt(np.clip(earth,0,1))*255).astype('B')
    target=ASSETS/'commute-rays.bin'
    with target.open('wb') as f:
        f.write(struct.pack('<4sIII',b'QTR1',len(tex),WIDTH,DEPTH))
        f.write(tex.tobytes())
        f.write(land.tobytes())
    count=np.count_nonzero(colors[:,0]<0)
    print(len(triangles)-count,'triangles,',count,'crowns,',len(tex),'records,',target.stat().st_size,'bytes')


if __name__=='__main__':
    build()
