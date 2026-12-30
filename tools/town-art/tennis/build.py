"""Author the surveyed Aoniwa High tennis club, 2026-12-30.
Run from the repository root. --check exercises geometry and clearance only.
"""
import argparse
import hashlib
from tennis_stock import BED,COURTS,DATA,MID,PLAN,ROWS,Site,Courts,cv2,np
from tennis_surface import END,PIT,RUN,PITS,ground
from tennis_mesh import nets
from tennis_fence import fence
from tennis_props import seating
from tennis_green import planting


def check(m):
    assert PLAN['visits']['tennis']==[19.,0,-134.,0]
    anchors=[r for r in ROWS if r[0]=='tennisCourt']
    assert anchors==[['tennisCourt',x,0,MID,0] for x in COURTS]
    W=[w for w in PLAN['walls'] if 6.419<=w[0]<=46.421 and -162.421<=w[1]<=-122.419
       and w[3] in (.084,.64,1.153,.092)]
    assert len(W)==44
    gates=[]
    for s in (-1,1):
        gates.append((16.42,MID+20*s,1.999,.092))
        gates.append((26.42+20*s,MID+2.,.092,1.999))
    gates.append((19.,-134.,.608,.608))
    for b in m.batches:
        vertices=np.asarray(b.v,dtype='f')
        indices=np.asarray(b.f).reshape(-1,3)
        assert np.isfinite(vertices).all()
        assert np.max(abs(np.linalg.norm(vertices[:,3:6],axis=1)-1.))<1.e-5
        pts=vertices[indices,:3].astype('d')
        n=np.cross(pts[:,1]-pts[:,0],pts[:,2]-pts[:,0])
        assert (np.sum(n*vertices[indices,3:6].mean(1),axis=1)>1.e-12).all(),b.name
        if b is m.acrylic:
            expect=4.*(len(COURTS)*END*RUN-len(PITS)*PIT*PIT)
            assert np.all(n[:,1]>0.) and abs(n[:,1].sum()*.5-expect)<.0015
        ids=np.unique(vertices[:,:3],axis=0,return_inverse=True)[1].ravel()
        assert len(np.unique(np.sort(ids[indices],axis=1),axis=0))==len(indices),b.name
        if b.maps:
            uv=vertices[indices,6:8].astype('d')
            assert abs(np.linalg.det(uv[:,1:]-uv[:,:1])).min()>1.e-12,b.name
        if b in (m.net,m.fence):
            assert b.material['doubleSided'] and b.material['alphaMode']=='BLEND'
            if b.maps:
                img=cv2.imdecode(np.frombuffer(b.maps['baseColor'][2],dtype='u1'),cv2.IMREAD_UNCHANGED)
                alpha=img[:,:,3]
                small=cv2.resize(alpha,(8,8),interpolation=cv2.INTER_AREA)
                assert np.ptp(small)<10 and 34.<alpha.mean()<55. and abs(small.mean()-alpha.mean())<1.
        # A pass-through test over ALL triangles includes the four entrances
        # and the exact original visit point on the west playing surface.
        lo,hi=pts.min(1),pts.max(1)
        for x,z,w,d in gates:
            hit=(hi[:,1]>.103)&(hi[:,0]>x-w)&(lo[:,0]<x+w)&(hi[:,2]>z-d)&(lo[:,2]<z+d)
            assert not hit.any(),(b.name,x,z,pts[hit][:1])
        p=vertices[vertices[:,1]>.098,:3].astype('d')
        if not len(p):continue
        # All hard fittings, seat backs, winches, wicket handles and the
        # contents of the hanging basket must lie inside the old footprints.
        inside=np.zeros(len(p),bool)
        for x0,z0,w,d,low,high,a in W:
            ii=np.where(~inside)[0]
            x,y,z=(p[ii]-[x0,0.,z0]).T
            u=x*np.cos(a)-z*np.sin(a)
            v=x*np.sin(a)+z*np.cos(a)
            inside[ii]=(abs(u)<w*.5+.00003)&(abs(v)<d*.5+.00003)&(y<high+.00003)
        assert inside.all(),(b.name,p[~inside][:1])
    ball=np.asarray(m.felt.v,dtype='f')
    contacts=ball[np.isclose(ball[:,1],BED)]
    for x in COURTS:
        for u,v in m.balls:
            r=np.hypot(contacts[:,0]-x-u,contacts[:,2]-MID-v)
            assert np.min(r)<.003
    print('44 hard footprints, four gates, visit point and 12 original balls checked.')


def canopy(asset):
    """Evaluate the exported instance matrices and root positions in world space."""
    doc=asset.doc
    def get(i):
        a=doc['accessors'][i]
        b=doc['bufferViews'][a['bufferView']]
        assert a['componentType']==5126
        return np.frombuffer(asset.blob,dtype='<f4',offset=b['byteOffset'],
                             count=b['byteLength']//4).reshape(a['count'],-1)
    for node in doc['nodes']:
        inst=node.get('extensions',{}).get('EXT_mesh_gpu_instancing')
        if inst is None and node['name']!='TennisTrunks':continue
        prim=doc['meshes'][node['mesh']]['primitives'][0]
        xyz=get(prim['attributes']['POSITION'])
        if inst is None:
            poses=[(np.zeros(3),np.array([0.,0.,0.,1.]),np.ones(3))]
        else:
            poses=zip(*(get(inst['attributes'][k]) for k in ('TRANSLATION','ROTATION','SCALE')))
        for at,rotation,scale in poses:
            a,b,c,w=rotation
            m=np.array([[1-2*(b*b+c*c),2*(a*b-c*w),2*(a*c+b*w)],
                        [2*(a*b+c*w),1-2*(a*a+c*c),2*(b*c-a*w)],
                        [2*(a*c-b*w),2*(b*c+a*w),1-2*(a*a+b*b)]])
            p=(xyz*scale)@m.T+at
            x,y,z=p.T
            fence=(abs(z+162.42)<.054)&(y<3.469)
            assert not fence.any(),(node['name'],p[fence][:2])
            if inst is not None:assert y.min()>2.347,node['name']
            else:
                low=(y<2.216)&(y>.019)
                assert np.hypot(x[low]-11.471,np.min(abs(z[low,None]+[163.919,156.161,149.789]),1)).max()<.238
    print('Surveyed trunks, foliage headroom and backstop checked.')


def build(check_only=False):
    m=Site(check_only)
    ground(m)
    nets(m)
    seating(m)
    fence(m)
    check(m)
    asset=Courts(m)
    planting(asset)
    canopy(asset)
    if not check_only:
        output=DATA/'ultra-tennis.glb'
        asset.save(output)
        print(hashlib.sha256(output.read_bytes()).hexdigest())


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check',action='store_true')
    build(parser.parse_args().check)
