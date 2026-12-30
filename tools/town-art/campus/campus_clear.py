"""Check the written coordinates, including instanced leaves, against the survey."""
import numpy as np

# Y up. Only vegetation is tested here. build.check covers the static structure.
WALKS=[
    (52.,.105,-71.052,60.,2.2,-36.512),
    (52.,.089,-83.874,60.,2.25,-71.05),
    (84.372,.093,-125.29,87.719,2.513,-98.331),
    (84.776,.087,-98.428,87.224,2.278,-97.661),
]
# Facade returns and gym glazing. Restrict X so the interior of the school
# and its counterpart across the court remain unobstructed.
WALLS=[
    (16.,.042,-98.312,96.,7.224,-83.678),
    (54.,.093,-136.,78.,7.883,-125.357),
    (225.721,.0,-78.285,226.283,9.,-77.736),
    (225.721,.0,-182.285,226.283,9.,-181.736),
]


def lamps():
    roots=[(x,z) for x in (50.514,61.486) for z in (-43.687,-56.997,-70.307)]
    roots.extend((121.614,z) for z in (-56.567,-92.771,-128.975,-165.179,-201.383))
    return [(x-w,h,z-w,x+w,k,z+w) for x,z in roots
            for w,h,k in ((.079,1.153,3.693),(.304,3.694,4.38),(.093,4.38,4.627))]


def values(asset,i):
    acc=asset.doc['accessors'][i]
    view=asset.doc['bufferViews'][acc['bufferView']]
    t={5126:'<f4',5125:'<u4',5123:'<u2',5121:'u1'}[acc['componentType']]
    length=view['byteLength']//np.dtype(t).itemsize
    return np.frombuffer(asset.blob,t,length,view['byteOffset']).reshape(acc['count'],-1)


def check_plantings(asset):
    count=0
    nodes=asset.doc['nodes']
    tests=np.array(WALKS+WALLS+lamps())
    for node in nodes:
        if node['name'].startswith('Campus'):continue
        assert not {'translation','rotation','scale','matrix'}.intersection(node)
        prim=asset.doc['meshes'][node['mesh']]['primitives'][0]
        p=values(asset,prim['attributes']['POSITION'])
        f=values(asset,prim['indices']).reshape(-1,3)
        v=p[f].astype('d')
        area=np.linalg.norm(np.cross(v[:,1]-v[:,0],v[:,2]-v[:,0]),axis=1)
        assert np.min(area)>1.e-12,(node['name'],np.min(area))
        low,high=tests[:,:3],tests[:,3:]
        if 'extensions' not in node:
            # Static pieces are already in world coordinates.
            groups=[p]
        else:
            attrs=node['extensions']['EXT_mesh_gpu_instancing']['attributes']
            t,r,s=[values(asset,attrs[k]) for k in ('TRANSLATION','ROTATION','SCALE')]
            assert len(s)==len(r)==len(t)>0
            assert (s>0).all() and np.max(np.abs(np.linalg.norm(r,axis=1)-1))<.0001
            # Include the small off-axis terms after float conversion near a half-turn.
            assert abs(r[:,[0,2]]).max()<1.e-5
            count+=len(t)
            radius=np.max(np.linalg.norm(p[:,[0,2]],axis=1))*s[:,[0,2]].max(1)+.0001
            lo=t+np.stack((-radius,s[:,1]*p[:,1].min(),-radius),axis=1)
            hi=t+np.stack((radius,s[:,1]*p[:,1].max(),radius),axis=1)
            near=np.zeros(len(t),bool)
            for a,b in zip(low,high):
                near|=((lo<b)&(hi>a)).all(1)
            if not near.any():continue
            groups=[]
            for offset,q,scale in zip(t[near],r[near],s[near]):
                x,y,z,w=q.astype('d')
                k=np.array([[0,-z,y],[z,0,-x],[-y,x,0]])
                mat=np.eye(3)+2.*(k@k+w*k)
                groups.append((p*scale)@mat.T+offset)
        for points in groups:
            lo,hi=points.min(axis=0),points.max(axis=0)
            for a,b in tests[((lo<high)&(hi>low)).all(1)].reshape(-1,2,3):
                hits=((points>a)&(points<b)).all(1)
                assert not hits.any(),(node['name'],a,b,hits.sum(),points[hits][:3])
    print(f'{len(nodes)} nodes. {count} instanced sockets checked against routes, lamps and eaves.')
