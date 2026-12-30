"""Re-author the town's surveyed paving in metres, using its exact original heights.

The named road sheets are single-colour, horizontal meshes. Keep every outer
and inner ring (including the river cut-outs). Add a wear field that follows
the distance to each road edge, and split texture charts before half-float
UV conversion for the hardware ray tracer.
"""
from pathlib import Path
from struct import unpack
import argparse
import json
import numpy as np
import shapely as sg

from mesh import Model, rgb
from aggregate import PITCH, Aggregate, pixels, blur, dense_mix
from residential import network_fittings

ASSETS=Path(__file__).resolve().parents[4]/'assets/life3d'


def survey():
    with (ASSETS/'town.glb').open('rb') as f:
        header=unpack('<5I',f.read(20))
        doc=json.loads(f.read(header[3]))
        offset=f.tell()+8
        def attr(i):
            a=doc['accessors'][i]
            view=doc['bufferViews'][a['bufferView']]
            dtype=np.dtype({5126:'<f4',5123:'<u2',5125:'<u4'}[a['componentType']])
            dim={'VEC3':3,'SCALAR':1}[a['type']]
            assert view.get('byteStride',dim*dtype.itemsize)==dim*dtype.itemsize
            f.seek(offset+view.get('byteOffset',0)+a.get('byteOffset',0))
            return np.frombuffer(f.read(dim*a['count']*dtype.itemsize),dtype).reshape(-1,dim)
        roads={}
        for mesh in doc['meshes']:
            key=mesh['name'].removeprefix('roadSheet_')
            if key not in ('main','street','lane','foot','apron','mossYard','ground','dryBed0','dryBed1'):continue
            part,=mesh['primitives']
            xyz=attr(part['attributes']['POSITION'])
            assert np.ptp(xyz[:,1])<1.e-6
            tri=xyz[attr(part['indices']).reshape(-1,3)][:,:,[0,2]].astype('d')
            roads[key]=(float(xyz[0,1]),tri)
    return roads


def concrete():
    """Four by eight rows of pressed pavers. Recesses are low and rough."""
    a=Aggregate(2.56,2048,19373)
    z,x=np.mgrid[:a.n,:a.n].astype('f')/a.n
    u=x*4.+np.floor(z*8.)*.5
    v=z*8.
    joint=np.minimum(np.abs(u-u.round())*.64,np.abs(v-v.round())*.32)
    chips=a.noise(693)
    dist=joint-.00064*chips-.00089*a.noise(236)
    edge=np.clip((.0072-dist)/.0049,0,1)
    fillet=np.clip((.0093-dist)/.0068,0,1)
    foot=np.clip((.027-dist)/.021,0,1)
    pattern=a.rng.normal(size=(8,4))
    tile=pattern[np.int32(v),np.int32(u)%4].astype('f')
    mineral=a.noise(1161)
    holes=np.clip(-mineral-1.34,0,1)
    cloud=a.noise(25)
    stone=(191.+4.4*tile+4.7*cloud+5.6*chips+5.5*mineral-19.*holes+3.6*a.noise(218))
    stone=stone*(1.-.22*edge-.067*foot)+4.81*fillet
    warm=2.83*a.noise(37)+tile*2.01
    dye=pixels(np.dstack((stone+warm+3.5,stone,stone-warm-6.)))
    relief=blur(-2.26*edge-.93*fillet-.24*holes+.048*mineral+.066*cloud+.047*chips,.65)
    return a.maps('Cast walkway',dye,relief,189.+17.*edge+7.2*mineral+3.6*cloud)


def sward():
    """Three layers of curled, fine leaves on a periodic two-metre turf."""
    import cv2
    a=Aggregate(2.41,2048,42731)
    h=blur(.66*a.noise(324)+.21*a.noise(1247),.79)
    pigment=.47*h+.22*a.noise(37)+.16*a.noise(14)
    seed=a.rng
    # Draw over a margin and wrap it around all four edges. Each strand
    # gets an independent pigment, length, inclination and tip height.
    for k in range(3):
        count=(64000,47000,24000)[k]
        x,z=seed.uniform(0,a.n,(2,count))
        along=seed.normal(1.26,1.42,count)+.74*np.cos(x*.024+z*.013)
        length=seed.uniform(7,33,count)*(1.+k*.18)
        width=seed.uniform(.53,1.88,count)
        tip=seed.uniform(-5.,4.3,count)
        tint=seed.normal(.35+k*.09,.59,count)
        u,v=np.cos(along),np.sin(along)
        def point(d,e):
            return np.stack((x+u*d-v*e,z+v*d+u*e),axis=1)
        blades=np.int32(np.rint(np.stack((point(0.,0.),point(.48*length,width),
            point(length,tip),point(.48*length,-.54*width)),axis=1)))
        layer=np.zeros((a.n,a.n),dtype='f')
        for i,t in enumerate(blades):cv2.fillConvexPoly(layer,t,float(tint[i]))
        for dx,dz in ((1,0),(-1,0),(0,1),(0,-1),(1,-1),(-1,1),(1,1),(-1,-1)):
            wrap=(x+dx*a.n>-51)&(x+dx*a.n<a.n+51)&(z+dz*a.n>-51)&(z+dz*a.n<a.n+51)
            for i in np.flatnonzero(wrap):
                cv2.fillConvexPoly(layer,blades[i]+np.int32([dx*a.n,dz*a.n]),float(tint[i]))
        pigment+=.62*layer
        h+=layer*.88
    h=blur(h,.85)
    pigment=blur(pigment,.61)
    green=136.+29.9*pigment+5.4*a.noise(82)+2.23*a.noise(1130)
    straw=np.maximum(0.,a.noise(78)-.542)*12.
    dye=pixels(np.dstack((.802*green+straw,green+straw*.41,.528*green-.23*straw)))
    return a.maps('Clipped meadow',dye,h,195.+11.*h)


def remesh(source,step):
    # Split the same geometric edge into the same two halves, irrespective
    # of which adjacent face visits it first. No changed outline or T-joints.
    out=[]
    live=source.copy()
    for _ in range(40):
        d=live-np.roll(live,-1,axis=1)
        d2=np.sum(d*d,axis=2)
        done=np.max(d2,axis=1)<=step*step
        out.append(live[done])
        if np.all(done):break
        edges=d2[~done].argmax(1)
        v=live[~done]
        a,b,c=v[np.arange(len(v)),edges],v[np.arange(len(v)),(edges+1)%3],v[np.arange(len(v)),(edges+2)%3]
        m=.5*(a+b)
        live=np.concatenate((np.stack((a,m,c),axis=1),np.stack((m,b,c),axis=1)))
        assert len(live)<3000000
    else:raise AssertionError('Long edge left in paving')
    return np.concatenate(out)


def area(tri):
    a,b,c=tri.transpose(1,0,2)
    return np.abs((b[:,0]-a[:,0])*(c[:,1]-a[:,1])-(b[:,1]-a[:,1])*(c[:,0]-a[:,0])).sum()*.5


def edges_of(source):
    outline=sg.union_all(sg.polygons(source))
    assert outline.is_valid
    lines=sg.get_parts(outline.boundary)
    segments=[]
    for line in lines:
        v=np.asarray(line.coords)
        segments.append(np.stack((v[:-1],v[1:]),axis=1))
    return sg.linestrings(np.concatenate(segments))


def wheel_tracks(points,source,key):
    edges=edges_of(source)
    tree=sg.STRtree(edges)
    p=sg.points(points)
    nearest=tree.nearest(p)
    d=sg.distance(p,edges[nearest])
    x,z=points.T
    drift=.064*np.sin(.632*x+.823*z)+.037*np.cos(1.774*x-.902*z)
    distance={'main':(.835,2.429),'street':(.628,2.128),'lane':(1.232,)}[key]
    tread=np.maximum.reduce([np.exp(-((d-u+drift)/.26)**2) for u in distance])
    edge=np.exp(-(d/.187)**2)
    seal=np.exp(-(d/.073)**2)
    weather=(.027*np.sin(1.11*x-.753*z)+.028*np.sin(1.213*z+.3*x)
             +.041*np.sin(x*.246+z*.153)*np.cos(.47*z-.124*x))
    value=1.031+weather-.195*tread-.108*edge-.294*seal
    warmth=.46*weather+.047*edge-.012*tread
    tint=np.array(rgb({'main':'a4a6a8','street':'acaaa7','lane':'b3b0a9'}[key]))
    colors=value[:,None]*tint+warmth[:,None]*np.array((.83,.18,-.46))
    polish=np.clip(.082+tread*.85+.38*edge+.61*weather,0,1)
    return colors,polish


def surface(model,name,data,maps,key,pitch,tone,step=0.,cut=None):
    y,source=data
    uncut=source
    if cut is not None:source=cut
    faces=remesh(source,step) if step>0 else source
    assert abs(area(faces)-area(source))<.00002
    xy,index=np.unique(faces.reshape(-1,2).astype('f'),axis=0,return_inverse=True)
    index=index.reshape(-1,3)
    x,z=xy.T
    a,b,c=xy[index].transpose(1,0,2)
    ny=(b[:,1]-a[:,1])*(c[:,0]-a[:,0])-(b[:,0]-a[:,0])*(c[:,1]-a[:,1])
    assert np.min(np.abs(ny))>1.e-10
    index[ny<0]=index[ny<0,::-1]
    if step>0:
        cols,gloss=wheel_tracks(xy,uncut,key)
        u=.933*x+.36*z+.038*np.sin(.704*x+1.17*z)
        v=-.36*x+.933*z+.032*np.cos(1.114*x-.824*z)
    else:
        value=1.+.033*np.sin(.93*x+.47*z)+.033*np.sin(.71*z-.42*x)
        cols=np.array(rgb(tone))*value[:,None]
        gloss=np.ones_like(x)
        u,v=x,z
    uv=np.stack((u,v),axis=1)/pitch
    # Rebase texture islands on integer repeats. At the river bend the
    # world distance exceeds 600 m, but the ray UV step stays millimetric.
    tile=np.floor(uv[index].mean(1)/6.)*6.
    unique,ids=np.unique(np.column_stack((index.ravel(),np.repeat(tile,3,axis=0))),axis=0,return_inverse=True)
    original=unique[:,0].astype('i')
    batch=model.batch(name,1.,0.,maps,1.)
    buf=np.column_stack((x,np.full_like(x,y),z,np.zeros_like(x),np.ones_like(x),np.zeros_like(x),uv,cols,gloss))
    batch.v=buf[original]
    batch.v[:,6:8]-=unique[:,1:]
    batch.f=ids.reshape(-1).tolist()
    print(name,len(faces),len(unique),round(area(source),2),'m²',flush=True)


def build(output,check=False):
    data=survey()
    model=Model()
    plan=json.loads((ASSETS/'plan.json').read_text(encoding='utf-8'))
    cuts=network_fittings(model,plan,data,check)
    stone={} if check else dense_mix()
    for key,resolution in (('main',1.03),('street',.81),('lane',.53)):
        surface(model,'LaneAsphalt'+key.title(),data[key],stone,key,PITCH,None,resolution,cuts[key])
    chalk={} if check else concrete()
    for key,tone in (('apron','f6eee1'),('foot','f2e4c9')):
        surface(model,'Footway'+key.title(),data[key],chalk,key,2.56,tone)
    turf={} if check else sward()
    for key,tone in (('ground','c5ceac'),('mossYard','bac49d')):
        surface(model,'Green'+key[0].upper()+key[1:],data[key],turf,key,2.41,tone)
    if not check:model.save(output)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--check',action='store_true')
    parser.add_argument('--output',type=Path,default=ASSETS/'ultra-paving.glb')
    args=parser.parse_args()
    build(args.output,args.check)
