"""Reconstruct the wearing course on the measured T, including its repair cuts.

A single connected triangulation carries the crown, compaction and hot seals.
The original three crop boundaries keep their separate transparent transitions.
"""
from math import tau

import numpy as np
import shapely as sg

from aggregate import PITCH
from roadwear import FIRE, JOIN, map_uv, envelope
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
    # Ragged stone release on the outside of an otherwise saw-cut profile.
    # Use measured units here so the weld stays centimetres wide at the T.
    def chip(cut):
        xz=np.asarray(cut.exterior.segmentize(.049).coords)[:-1]
        x,z=xz.T
        dev=np.stack((.0037*np.cos(37.*x+17.7*z)+.00178*np.sin(68.*z),
                      .0032*np.sin(23.*x-39.33*z)+.0021*np.cos(47.*x)),axis=1)
        shell=sg.Polygon(xz+dev)
        assert shell.is_valid
        return shell
    return [chip(lid),chip(shoulder),chip(collar)]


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
        for margin in (-.094,-.033,-.009,.008,.026,.096):
            # The two inner rims carry the actual physical repair. Extra
            # variation traces the stone line left behind by a hand pour.
            rim=cut.buffer(margin,quad_segs=1).exterior.simplify(.0027)
            coords=np.asarray(rim.segmentize(.049).coords)[:-1]
            if abs(margin)<.011:
                x,z=coords.T
                coords=coords+np.column_stack((.0024*np.sin(23.*x-40.*z),.0021*np.cos(17.*z+47.*x)))
            extra+=coords.tolist()
    for cx,cz,r in [(*p[:2],.396) for p in LIDS]+[(*FIRE[:2],.305)]:
        d=np.linalg.norm(inside-[cx,cz],axis=1)
        mask&=(d<r-.075)|(d>r+.103)
        t=np.arange(91)*tau/91.
        for j in (-.039,-.004,.012,.041,.082):
            rim=r+j+.004*np.sin(8*t+cx)+.003*np.cos(13*t+cz)
            extra+=np.column_stack((cx+rim*np.cos(t),cz+rim*np.sin(t))).tolist()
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
    m.asphalt.maps['occlusion']=envelope()
    patchiness=sin(.861*x-.216*z)*cos(1.693*z+.42*x)
    chips=sin(4.57*x+3.17*z)*sin(.99*x-5.39*z)
    weather=sin(.333*x-1.416*z)*cos(.298*z-.937*x)
    # The north side ends at the pre-existing gate. Do not invent a continuing
    # seal where there is no longer a concrete channel beside the pavement.
    drain=1.-smooth(-227.94,-228.33,x)*smooth(-.1,-.84,across)
    toe=offset+.0047*chips+.0087*patchiness+.0047*sin(14.32*x-15.92*z)
    seam=drain*smooth(.247,.222,toe)
    polish=course*(.992+.158*patchiness+.085*chips)+.046
    value=(.983+.068*weather+.050*patchiness+.018*chips+
           .022*cos(.776*x-3.011*z)+.009*sin(5.249*x+1.943*z))
    value-=.232*course+.036*course*sin(5.2*across+.527*x)
    value*=1.-.133*smooth(.718,.251,toe)-.142*drain*smooth(.389,.249,toe)
    value*=1.-.338*seam
    # Barely raised centre and shallow tracks, with smooth falloff at cover
    # frames and old pavement. The underlying surveyed road stands at 12 mm.
    crown=smooth(.215,1.953,offset)
    lift=(.0058*crown-.0021*course+.00066*weather+.00048*chips)*smooth(.233,.532,offset)
    lift-=.00082*seam
    warmth=1.21*weather+1.19*patchiness+.86*chips+2.96*smooth(.73,.237,toe)
    for cx,cz,r in [(*c[:2],.396) for c in LIDS]+[(*FIRE[:2],.305)]:
        d=np.hypot(x-cx,z-cz)
        lift*=smooth(r+.024,r+.254,d)
        a=np.arctan2(z-cz,x-cx)
        disturbed=d-r-.004*sin(8.*a+cx)-.003*cos(13.*a+cz)
        lip=smooth(.061,.002,disturbed)
        rim=smooth(.029,.007,disturbed)
        polish=polish*(1.-lip)+.578*lip
        warmth+=lip*2.8
        value*=1.-lip*.237-.271*rim
        lift+=.0011*rim
    seal=np.zeros(len(faces),dtype=bool)
    cut_ids=np.zeros(len(points),dtype='i')
    for i,cut in enumerate(cuts):
        weld=sg.distance(cut.exterior,p)
        weld[sg.contains_xy(cut,x,z)]*=-1
        fill=smooth(.007,-.008,weld)
        joint=smooth(.024,.005,np.abs(weld))
        surround=smooth(.103,.016,np.abs(weld))
        sides=weld[faces]<0.
        seal|=sides.any(1)&~sides.all(1)
        value*=1.-(.191,.157,.224)[i]*fill
        value*=1.-.127*joint-.049*surround
        polish=polish*(1.-.545*fill)+joint*.331
        warmth+=fill*(1.45,-1.19,.87)[i]
        lift+=.00122*joint-.00051*surround
        cut_ids[weld<0]=i+1
    # The existing end strips are slightly warmer than the new, dark binder.
    value+=.153*(1.-interior)
    warmth+=2.52*(1.-interior)
    tone=np.array(rgb('a6a6a4'))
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
    assert not (seal&~body).any()
    for batch,ids in ((m.asphalt,faces[body&~seal]),(m.edge,faces[~body]),(m.mastic,faces[seal])):
        # Split only the UVs at welded cuts. The two sides retain identical
        # positions and normals; there are no decals or stacked offset planes.
        mark=np.where((cut_ids[ids]>0).sum(1)>=2,cut_ids[ids].max(1),0)
        branch=across[ids].mean(1)>JOIN
        mark+=4*branch
        key,index=np.unique((ids+mark[:,None]*len(data)).ravel(),return_inverse=True)
        row=key%len(data)
        verts=data[row].copy()
        if batch is m.mastic:
            # Replace the cut free edges with real sealant faces. All three
            # materials share vertices along the joint, with no overlay plane.
            stain=.83+.131*chips[row]+.067*weather[row]+.067*sin(37.*x[row]-23.9*z[row])
            verts[:,8:11]=np.array(rgb('5b5956'))*stain[:,None]
            verts[:,11]=1.
            verts[:,6:8]=uv[row]*4.37
            batch.v=verts
            batch.f=index.tolist()
            continue
        batch.uv1=map_uv(x[row],z[row],along[row],across[row],(key//len(data))>=4)
        for j,(angle,scale) in enumerate(((.727,1.173),(-.53,1.251),(.42,1.096)),1):
            r=(key//len(data))%4==j
            transform=np.array([[cos(angle),-sin(angle)],[sin(angle),cos(angle)]])
            verts[r,6:8]=verts[r,6:8]@transform*scale
        # Only the opaque batch carries compaction in A. The end strip uses A
        # exclusively for its blend into the original live road material.
        if batch is m.edge:verts[:,11]=opacity[key%len(data)]
        batch.v=verts
        batch.f=index.tolist()
