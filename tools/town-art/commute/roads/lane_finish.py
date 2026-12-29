"""Reconstruct the wearing course on the measured T, including its repair cuts.

A single connected triangulation carries the crown, compaction and hot seals.
The original three crop boundaries keep their separate transparent transitions.
"""
from math import tau

import numpy as np
import shapely as sg

from aggregate import PITCH
from mesh import rgb

LIDS=((-222.25,-159.11,-.16),(-215.41,-145.54,-.87))


def smooth(lo,hi,a):
    t=np.clip((a-lo)/(hi-lo),0.,1.)
    return t*t*(3.-2.*t)


def repairs():
    """Cold-cut utility bay, a short east-side infill, and a relaid circular rim."""
    lid=sg.Polygon([(-222.871,-159.594),(-221.787,-159.679),(-221.648,-158.734),
                    (-221.677,-158.524),(-222.755,-158.45)]).buffer(.051,quad_segs=3)
    shoulder=sg.Polygon([(-205.736,-157.683),(-204.452,-157.536),(-204.336,-157.422),
                         (-202.859,-157.246),(-202.934,-156.752),(-205.808,-157.121)])
    shoulder=shoulder.buffer(.048,quad_segs=2)
    t=np.arange(46)*tau/46
    r=.543+.023*np.cos(4*t+.1)+.017*np.cos(7*t-.36)+.011*np.sin(13*t)
    x,z,_=LIDS[1]
    collar=sg.Polygon(np.stack((x+r*np.cos(t),z+r*np.sin(t)),axis=-1))
    return [lid,shoulder,collar]


def vertices(poly,boundary,cuts):
    west,north,east,south=poly.bounds
    grid=np.mgrid[west:east:.168,north:south:.168].reshape(2,-1).T
    # A slight deterministic stagger avoids reflecting a regular square lattice.
    grid+=.019*np.sin(grid[:,::-1]*4.77+grid*.84)
    inside=grid[sg.contains_xy(poly,*grid.T)]
    mask=sg.distance(boundary,sg.points(inside))>.439
    extra=[]
    for cut in cuts:
        assert poly.contains(cut) and cut.distance(boundary)>.31
        mask&=sg.distance(cut.exterior,sg.points(inside))>.112
        for margin in (-.101,-.037,-.010,.010,.035,.104):
            rim=cut.buffer(margin,quad_segs=1).exterior.simplify(.005)
            extra+=list(rim.segmentize(.081).coords)[:-1]
    for line in boundary.geoms:
        for offset in (.196,.219,.230,.249,.285,.337,.424):
            rim=sg.offset_curve(line,-offset,quad_segs=3)
            extra+=[p for p in rim.segmentize(.145).coords if
                    sg.contains_xy(poly,*p) and min(p[0]-west,east-p[0],south-p[1])>.046]
    v=sg.MultiPoint(list(poly.exterior.segmentize(.16).coords)+list(inside[mask])+extra)
    t=sg.get_parts(sg.delaunay_triangles(v))
    t=t[sg.contains(poly,sg.centroid(t))&(sg.area(t)>1e-8)]
    assert abs(sg.area(t).sum()-poly.area)<.0001
    p=sg.get_coordinates(t).reshape(-1,4,2)[:,:3]
    pts,ids=np.unique(p.reshape(-1,2),axis=0,return_inverse=True)
    return pts,ids.reshape(-1,3)


def axes(points,edges):
    """Signed offsets from the two traffic axes, including the open mouth of the T."""
    x,z=points.T
    north=np.asarray(edges[2])[::-1]
    slope=np.gradient(north[:,1],north[:,0])
    normal=np.sqrt(1.+np.interp(x,north[:,0],slope)**2)
    across=(z-np.interp(x,*north.T))/normal-2.052
    west,east=np.asarray(edges[0])[-3:],np.asarray(edges[1])[:4][::-1]
    ch=np.interp(z,west[:,1],west[:,0])+np.interp(z,east[:,1],east[:,0])
    along=x-.5*ch+.048*np.maximum(0,-156.56-z)
    return along,across


def traffic(x,z,along,across):
    """Paired contact swathes on a shared carriageway with a lighter turning arc."""
    sin,cos=np.sin,np.cos
    def pair(d,s):
        center=d+.083*sin(s*.467)+.036*cos(.951*s-1.119*d)
        gap=.681+.034*sin(s*.727-1.14)+.013*cos(s*1.89)
        lateral=np.abs(center)-gap
        spread=.253+.028*cos(s*.431+d)+.03*sin(1.71*s+.43*d)
        tyre=np.exp(-(lateral/spread)**2)
        halo=np.exp(-(lateral/.492)**2)
        return (.53*tyre+.368*halo)*(.863+.119*sin(s*.75+d*2.8)+.067*cos(s*.345-d))
    through=pair(across,x)
    branch=pair(along,z)*smooth(1.61,4.18,across)
    bends=0.
    for sign in (-1.,1.):
        u,v=along*sign,across
        r=3.228+.24*sign
        arc=np.hypot(u-r,v-r)-r
        gate=(smooth(-.27,.63,u)*smooth(r+.817,r-.213,u)*
              smooth(-.331,.557,v)*smooth(r+.831,r-.125,v))
        bends=np.maximum(bends,pair(arc,u-v)*gate)
    return np.maximum.reduce((through,branch*.87,bends*.76))


def asphalt(m,poly,edges,road_y):
    boundary=sg.MultiLineString(edges)
    cuts=repairs()
    points,faces=vertices(poly,boundary,cuts)
    x,z=points.T
    p=sg.points(points)
    west,_,east,south=poly.bounds
    # Measure the new eastern blend along the bend rather than cutting across
    # the road at constant world x. Give this sunlit exit a longer transition.
    x0,z0=edges[1][-1]
    x1,z1=edges[2][0]
    exit_dist=((x-x0)*(z1-z0)-(z-z0)*(x1-x0))/np.hypot(x1-x0,z1-z0)
    end=np.minimum.reduce((x-west,.692*exit_dist,south-z))
    opacity=smooth(.06,2.94+.36*np.sin(.95*z+.94*x),end)
    interior=smooth(2.94,4.57,end)
    offset=sg.distance(boundary,p)
    along,across=axes(points,edges)
    sin,cos=np.sin,np.cos
    course=traffic(x,z,along,across)
    patchiness=sin(.861*x-.216*z)*cos(1.693*z+.42*x)
    chips=sin(4.57*x+3.17*z)*sin(.99*x-5.39*z)
    weather=sin(.333*x-1.416*z)*cos(.298*z-.937*x)
    # The north side ends at the pre-existing gate. Do not invent a continuing
    # seal where there is no longer a concrete channel beside the pavement.
    drain=1.-smooth(-227.94,-228.33,x)*smooth(-.1,-.84,across)
    toe=offset+.0047*chips+.0087*patchiness
    seam=drain*smooth(.247,.222,toe)
    polish=course*(.944+.143*patchiness+.079*chips)+.051
    value=(.995+.063*weather+.042*patchiness+.029*chips+
           .025*cos(.776*x-3.011*z)+.014*sin(5.249*x+1.943*z))
    value-=.196*course+.036*course*sin(5.2*across+.527*x)
    value*=1.-.167*smooth(.718,.251,toe)-.11*drain*smooth(.389,.249,toe)
    value*=1.-.327*seam
    # Barely raised centre and shallow tracks, with smooth falloff at cover
    # frames and old pavement. The underlying surveyed road stands at 12 mm.
    crown=smooth(.215,1.953,offset)
    lift=(.0058*crown-.0021*course+.00066*weather+.00048*chips)*smooth(.233,.532,offset)
    lift-=.00082*seam
    for cx,cz,_ in LIDS:
        lift*=smooth(.417,.819,np.hypot(x-cx,z-cz))
    warmth=1.12*weather+.88*patchiness+1.07*chips+2.7*smooth(.73,.237,toe)
    cut_ids=np.zeros(len(points),dtype='i')
    for i,cut in enumerate(cuts):
        weld=sg.distance(cut.exterior,p)
        weld[sg.contains_xy(cut,x,z)]*=-1
        chip=.0048*sin(23.*x-19.3*z)+.0036*sin(41.*x+11.4*z)
        fill=smooth(.018,-.019,weld+chip)
        joint=smooth(.042,.004,np.abs(weld+chip))
        surround=smooth(.157,.018,np.abs(weld))
        value*=1.-(.201,.142,.218)[i]*fill
        value*=1.-(.392,.286,.326)[i]*joint-.048*surround
        polish=polish*(1.-.471*fill)+joint*.542
        warmth+=fill*(1.2,-1.71,.95)[i]
        lift+=.0007*joint-.00057*surround
        cut_ids[weld<0]=i+1
    # The existing end strips are slightly warmer than the new, dark binder.
    value+=.153*(1.-interior)
    warmth+=2.52*(1.-interior)
    tone=np.array(rgb('a9abae'))
    color=value[:,None]*tone+warmth[:,None]*np.array([.0041,.001,-.0033])
    y=road_y+lift*smooth(.24,1.965,end)
    pos=np.stack((x,y,z),axis=1)
    assert np.min(y)>.0137 and np.max(y)<.0227
    # The new field and its seam are one mesh. Average incident slopes to avoid
    # individual Delaunay triangles flashing in the low-angle reflection.
    normal=np.zeros_like(pos)
    a,b,c=pos[faces].transpose(1,0,2)
    n=np.cross(b-a,c-a)
    invert=n[:,1]<0
    faces[invert]=faces[invert,::-1]
    n[invert]*=-1
    for i in range(3):np.add.at(normal,faces[:,i],n)
    normal/=np.linalg.norm(normal,axis=1)[:,None]
    assert np.all(normal[:,1]>.975)

    # A rotated, lightly warped world projection avoids a repeating screen-door
    # pattern down the road. Each patch has a separate grading and paving angle.
    u=x+221.;v=z+154.
    uv=np.stack((.969*u+.247*v+.027*sin(.802*u+1.314*v),
                 -.247*u+.969*v+.039*cos(.965*u-.846*v)),axis=1)/PITCH
    data=np.column_stack((pos,normal,uv,color,np.clip(polish,0.,1.)*interior))
    body=opacity[faces].min(1)>=1.
    for batch,ids in ((m.asphalt,faces[body]),(m.edge,faces[~body])):
        # Split only the UVs at welded cuts. The two sides retain identical
        # positions and normals; there are no decals or stacked offset planes.
        mark=np.where((cut_ids[ids]>0).sum(1)>=2,cut_ids[ids].max(1),0)
        key,index=np.unique((ids+mark[:,None]*len(data)).ravel(),return_inverse=True)
        verts=data[key%len(data)].copy()
        for j,(angle,scale) in enumerate(((.727,1.173),(-.53,1.251),(.42,1.096)),1):
            r=key//len(data)==j
            transform=np.array([[cos(angle),-sin(angle)],[sin(angle),cos(angle)]])
            verts[r,6:8]=verts[r,6:8]@transform*scale
        # Only the opaque batch carries compaction in A. The end strip uses A
        # exclusively for its blend into the original live road material.
        if batch is m.edge:verts[:,11]=opacity[key%len(data)]
        batch.v=verts
        batch.f=index.tolist()
