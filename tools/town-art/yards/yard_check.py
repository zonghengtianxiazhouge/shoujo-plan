"""Walk clearances and utility/canopy intersections in household-local metres."""
import numpy as np

from campus_clear import values
from mesh import Frame
from outbuildings import HOME2


def no_hit(tris,lo,hi):
    # Separating-axis narrow phase for triangles crossing a thin post or
    # a long wall without necessarily putting a vertex inside that volume.
    near=((tris.max(1)>lo)&(tris.min(1)<hi)).all(1)
    v=tris[near]-(hi+lo)*.5
    if not len(v):return True
    extent=(hi-lo)*.5
    edges=v-np.roll(v,1,axis=1)
    keep=np.ones(len(v),bool)
    for n in [np.cross(edges[:,0],edges[:,1])]+[np.cross(e,b) for b in np.eye(3)
                                                            for e in edges.transpose(1,0,2)]:
        p=(n[:,None]*v).sum(2)
        size=abs(n)@extent
        keep &= ((p.min(1)<size)&(p.max(1)>-size))|(np.abs(n).sum(1)<1.e-11)
        if not keep.any():return True
    return False


def boxes(i):
    side=(2.936,4.56,4.01,4.478)[i]
    front=(1.13,1.52,1.389,1.112)[i]
    rows=[
        ('step',[-.811,-.038,-.1,.811,.106,.968]),
        ('entry',[-.811,.106,-.18,.811,2.37,.898]),
        ('porch',[-.68,-.038,.898,.68,2.42,1.18]),
        ('passage',[-.877,-.038,1.18,.877,2.42,4.199]),
        ('balcony',[-side,2.31,-9.28,side,6.188,front]),
        ('left gate',[-1.361,.0,3.15,-.911,1.57,3.73]),
        ('right gate',[.911,.0,3.15,1.361,1.57,3.73]),
    ]
    if i==0:
        rows.extend([('airbox',[-2.492,0.,.15,-1.606,.64,.667]),
                     ('lantern',[-6.839,.0,3.056,-5.989,4.62,3.907]),
                     ('street post',[9.354,.0,3.27,9.75,9.519,3.65]),
                     ('rail',[-2.61,.016,-7.94,2.61,1.09,-7.738]),
                     ('hanging pot',[1.4,.85,-8.27,2.46,1.156,-7.884]),
                     ('rear lamp',[-3.53,0.,-17.421,-2.62,4.61,-16.553])])
    if i==1:
        rows.extend([('basin',[-4.322,.0,1.088,-3.774,2.52,1.638]),
                     ('lantern',[7.313,.0,7.591,8.186,4.626,8.466]),
                     ('street post',[3.65,.0,7.68,4.07,9.501,8.12])])
    if i==2:
        rows.extend([('near wall',[-19.99,.0,9.216,-11.64,7.49,17.69]),
                     ('pole',[-5.693,.0,1.31,-5.366,9.501,1.638]),
                     ('columnL',[-.949,.0,.909,-.72,2.41,1.145]),
                     ('columnR',[.72,.0,.909,.949,2.41,1.145])])
    if i==3:
        rows.extend([('pole',[-2.318,.0,.996,-1.99,9.501,1.324]),
                     ('sash',[-3.91,.56,.1,-.926,2.46,.91]),
                     ('sill post',[-1.361,.0,.382,-1.26,.56,.488])])
    return rows


def clear(asset,houses):
    misses=[]
    probes=[]
    for h in houses:
        checks=boxes(h.index)
        a,b=np.array([q[1] for q in checks]).reshape(-1,2,3).transpose(1,0,2)
        probes.append((h.name,np.asarray(h.f.origin),np.array([h.f.x,h.f.y,h.f.z]).T,checks,a,b))
    # The north canopy stands on a rotated drive. Check the neighbour in its
    # own frame; Rina's axis-aligned approximation includes the parking bay.
    vehicle=Frame((-308.29664,.024,-185.32851),2.82259)
    for site,f,checks in [
            ('HomeHill03',HOME2,[
                ('front',[-4.733,-.015,-7.84,4.733,2.80,.088]),
                ('eave',[-5.305,2.80,-8.42,5.305,4.68,.58]),
                ('door',[-.86,.0,.0,.86,2.37,1.048]),
                ('ac',[-4.49,.0,.0,-2.57,.718,.60])]),
            ('car1',vehicle,[('car',[-.886,-.023,-1.753,.886,1.844,1.753])])]:
        a,b=np.array([q[1] for q in checks]).reshape(-1,2,3).transpose(1,0,2)
        probes.append((site,np.asarray(f.origin),np.array([f.x,f.y,f.z]).T,checks,a,b))
    examined=0
    for node in asset.doc['nodes']:
        name=node['name']
        prim=asset.doc['meshes'][node['mesh']]['primitives'][0]
        p=values(asset,prim['attributes']['POSITION'])
        idx=values(asset,prim['indices']).reshape(-1,3)
        tris=p[idx].astype('d')
        area=np.linalg.norm(np.cross(tris[:,1]-tris[:,0],tris[:,2]-tris[:,0]),axis=1)
        assert np.min(area)>1.e-12,(name,np.min(area),tris[np.argmin(area)])
        if 'extensions' not in node:
            groups=[p]
        else:
            attrs=node['extensions']['EXT_mesh_gpu_instancing']['attributes']
            t,r,s=[values(asset,attrs[k]) for k in ('TRANSLATION','ROTATION','SCALE')]
            assert len(s)==len(r)==len(t)>0
            assert (s>0).all() and np.max(np.abs(np.linalg.norm(r,axis=1)-1))<.0001
            assert abs(r[:,[0,2]]).max()<1.e-5
            examined+=len(t)
            groups=[]
            for offset,q,scale in zip(t,r,s):
                x,y,z,w=q.astype('d')
                k=np.array([[0,-z,y],[z,0,-x],[-y,x,0]])
                rot=np.eye(3)+2.*(k@k+w*k)
                groups.append((p*scale)@rot.T+offset)
        for points in groups:
            for site,origin,mat,checks,a,b in probes:
                if len(groups)>1 and np.linalg.norm(points[0]-origin)>21.:continue
                spots=(points-origin)@mat
                near=(spots.max(0)>a)&(spots.min(0)<b)
                for j in np.flatnonzero(near.all(1)):
                    if name.startswith('YardPole') and checks[j][0] in ('pole','street post'):continue
                    if not no_hit(spots[idx],a[j],b[j]):
                        misses.append((site,name,checks[j][0]))
    assert not misses,(len(misses),sorted(set(misses)))
    print(f'{len(houses)} addresses, {sum(len(p[3]) for p in probes)} clearances, {examined} placements checked.')
