"""Metric school furniture tooling. Y up, +Z faces the pupil."""
from pathlib import Path
from math import sin, cos, pi, hypot, sqrt, atan2
import json
import sys

import numpy as np
from wing import DATA

sys.path.insert(1, str(Path(__file__).resolve().parents[1]/'commute'/'homes'))
from model import (GLB, FINISH, Frame, Batch, rgb, tone, X,Y,Z,O, dot, cross,
                   unit, add, mul, sub)
from surface import layers, textures

FINISH.update(layers)
EXT = 'EXT_mesh_gpu_instancing'
PLAN = json.loads((DATA/'plan.json').read_text('utf8'))


def in_scope(k,x,y,z):
    if y==.136 and z==-87.26:
        if k=='schoolAgenda':return x in (52.78835,59.21165)
        if k=='schoolClubs':return x==70.195
    if 16 <= x <= 96 and -98 < z < -84 and 0 <= y < 7.2:
        # Classroom books and pots stay original. Only the independent roof
        # collection below is replaced alongside the main interior.
        return k in ('stairHand','schoolLight','pleat','drinkSink','shoeLockers','umbrellaRack',
                     'homeroom','classDesk','classChair','satchel','chalkFront','cubbies',
                     'libraryRoom','bookshelf0','bookshelf1','bookshelf2','readingDesk','smallLamp',
                     'messHall','canteenTable','chairA','returnCart','kitchenBay',
                     'artRoom','photoClub','staffRoom','medRoom','broadcastRoom')
    if 47<x<79 and -97<z<-87 and 7.21<y<8.:
        return k in ('bench','backpack','dailyBooks','deckTable','streetPlanter','pot0','pot1','pot2','pot3',
                     'trough0','trough1','trough2','hydrangea0','hydrangea1','hydrangea2','hydrangea3')
    if 53 < x < 101 and -158 < z < -125 and 0<=y<9:
        return k in ('gymHall','gymTruss','Glass4498x2399','sportsLight','scoreboard','hoop') or (
            k=='bench' and y==.053 and z==-127.569)
    if 120 < x < 230 and -218 < z < -38 and 0 <= y < .9:
        if k in ('clubBag','bibs','teaBucket','waterStation'):return True
        if y>=.1:return False
        if k=='bench':return y==0 and x in (124.215,227.239)
        if k=='lamp':return y==0 and x==121.614
        return k in ('athletics','roadOval','spotTower','fieldStand','goalNet','landingMat','distancePins',
                     'dugout','smallGoal','trackMarker','hurdleCart')
    return False


ITEMS = [(k,x,y,z,t) for k,x,y,z,t in PLAN['items'] if in_scope(k,x,y,z)]


def poses(name):
    group = [tuple(p) for k,*p in ITEMS if k==name]
    assert group, name
    return group


class School(GLB):
    def __init__(self):
        super().__init__()
        self.doc['asset']['generator'] = 'Aoniwa / high school interior'
        self.doc['extensionsRequired'] = self.doc['extensionsUsed'] = [EXT]
        self.authored = self.instances = 0
        self.placed = {}

    def material(self, key):
        if key in self.materials:
            return self.materials[key]
        name, pattern, rough, metal, period = layers[key]
        mr = dict(metallicFactor=metal,roughnessFactor=rough)
        mat = dict(name=name,pbrMetallicRoughness=mr)
        if pattern=='plates':
            from printing import atlas
            mr['baseColorTexture']=self.texture(atlas(),name+'Ink',pigment=True)
        elif pattern:
            if pattern not in self.finishes:
                a,n,r = textures(pattern)
                self.finishes[pattern] = (
                    self.texture(a, name+'Colour',pigment=True),
                    self.texture(n, name+'Relief'),
                    self.texture(r, name+'Wear'))
            colour, relief, wear = self.finishes[pattern]
            mr.update(baseColorTexture=colour, metallicRoughnessTexture=wear)
            mat['normalTexture'] = relief
        if key in ('tube','flood'):
            mat['emissiveFactor']=[.94,.948,.883]
        if key in ('curtain','fabric','petal','leaf'):
            mat['doubleSided']=True
        self.materials[key]=self.append('materials',mat)
        return self.materials[key]

    def send(self, root, frame, positions):
        assert positions, root
        w = np.asarray(positions)
        q = np.zeros((len(w),4))
        q[:,1],q[:,3] = np.sin(.5*w[:,3]),np.cos(.5*w[:,3])
        trans = dict(translation=w[0,:3].tolist(),rotation=q[0].tolist())
        if len(w)>1:
            inst = dict(TRANSLATION=self.attr(w[:,:3]),ROTATION=self.attr(q),
                        SCALE=self.attr(np.ones_like(w[:,:3])))
            trans = dict(extensions={EXT:dict(attributes=inst)})
        while frame.batches:
            key,b = frame.batches.popitem()
            v = np.asarray(b.vertices,dtype='f')
            i = np.asarray(b.indices,dtype=np.uint32).reshape(-1,3)
            assert len(i) and np.isfinite(v).all(),(root,key)
            assert np.allclose(np.linalg.norm(v[:,3:6],axis=1),1,atol=.0001),(root,key)
            tri = v[i,:3]
            area = np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0])
            outward = (area*v[i,3:6].mean(axis=1)).sum(1)
            assert np.all(outward>0),(root,key,np.sum(outward<=0),tri[np.argmin(outward)])
            color = np.rint(np.clip(v[:,8:11],0,1)*255)
            attrs = dict(POSITION=self.attr(v[:,:3],bounds=True),NORMAL=self.attr(v[:,3:6]),
                         COLOR_0=self.attr(np.c_[color,np.full(len(v),255)],5121,normalized=True))
            if layers[key][1]:
                attrs['TEXCOORD_0']=self.attr(v[:,6:8])
            primitive = dict(attributes=attrs,material=self.material(key),
                             indices=self.attr(i.ravel(),5123 if len(v)<65535 else 5125))
            name = root + '_' + key
            mesh = self.append('meshes',dict(name=name,primitives=[primitive]))
            node = self.append('nodes',dict(name=name,mesh=mesh,**trans))
            self.doc['scenes'][0]['nodes'].append(node)
            self.authored += len(i)
            self.instances += len(i)*len(w)

    def furnish(self, name, builder, variants=1, *args):
        pos = poses(name)
        self.placed[name]=len(pos)
        for v in range(variants):
            p = Frame()
            builder(p,v,*args)
            self.send(name+str(v),p,pos[v::variants])


def laminate(p,x,y,z,w,h,d,r,c,key='birch',bevel=.003,steps=5,*,shift=(0,0),edge=None):
    """Machined slab, circular corners and eased upper/lower arrises."""
    assert min(w,d)>2*r and h>0
    edge = edge or c
    b = min(bevel,h*.43,r*.78)
    scale = layers[key][4]
    rings = []
    for inset,dy,shade in [(b,-h/2,.72),(0,-h/2+b,.84),(0,h/2-b,.98),(b,h/2,1.03)]:
        ring=[]
        for j,(sx,sz) in enumerate(((1,-1),(-1,-1),(-1,1),(1,1))):
            for i in range(steps+1):
                a = -(j+i/steps)*pi*.5
                q = x+sx*(w*.5-r)+cos(a)*(r-inset),y+dy,z+sz*(d*.5-r)+sin(a)*(r-inset)
                ring.append(q)
        rings.append((ring,shade))
    uv=lambda u:((u[0]+shift[0])/scale,(u[2]+shift[1])/scale)
    p.face(rings[-1][0],c,key,uv=[uv(u) for u in rings[-1][0]])
    p.face(rings[0][0][::-1],tone(c,.87),key)
    for (a,l),(b,hue) in zip(rings,rings[1:]):
        length=0
        for j in range(len(a)):
            d0 = length
            length+=hypot(a[j][0]-a[j-1][0],a[j][2]-a[j-1][2])
            uv=[(t/scale,-v[1]/scale) for t,v in ((d0,a[j-1]),(length,a[j]),(length,b[j]),(d0,b[j-1]))]
            p.face([a[j-1],a[j],b[j],b[j-1]],edge,key,shade=[l,l,hue,hue],uv=uv)


def tube(p,path,r,c,key='enamel',n=12,caps=True):
    """Parallel transported circular profile for bends, tubes, pulls and hems."""
    path=list(path)
    batch=p.batches.setdefault(key,Batch())
    tint=rgb(c)
    scale=layers[key][4]
    dist=0
    u=None
    for k,pt in enumerate(path):
        direction=unit(sub(path[min(k+1,len(path)-1)],path[max(0,k-1)]))
        if u is None:
            u=unit(cross(direction,X if abs(direction[0])<.88 else Y))
        else:
            u=unit(sub(u,mul(direction,dot(direction,u))))
            d=sub(pt,path[k-1])
            dist+=sqrt(dot(d,d))
        v=cross(direction,u)
        offset=len(batch.vertices)
        ring=[]
        for j in range(n+1):
            a=2*pi*(j%n)/n
            normal=add(mul(u,cos(a)),mul(v,sin(a)))
            xyz=add(pt,mul(normal,r))
            ring.append(xyz)
            batch.vertices.append((*p.point(xyz),*p.vector(normal),dist/scale,r*2*pi*j/n/scale,*tint))
            if k and j:
                m=offset+j
                batch.indices.extend((last+j-1,last+j,m,last+j-1,m,m-1))
        last=offset
        if caps and k in (0,len(path)-1):
            p.face(ring[:-1] if k else ring[:-1][::-1],c,key)


def rivet(p,x,y,z,r=.006):
    """Low dome with rolled washer and recessed hex socket facing +Z."""
    tube(p,[(x,y,z-.002),(x,y,z+.001)],r*1.32,0x566263,'metal',12,False)
    tube(p,[(x,y,z+.001),(x,y,z+.0035)],r,0xc6cccb,'metal',12)
    tube(p,[(x,y,z+.00346),(x,y,z+.00393)],r*.447,0x495151,'rubber',6)


def top(p,x,y,z,w,d,c,key='oak',shift=(0,0),along=False,shade=None):
    a,b=x-w/2,x+w/2
    f,g=z-d/2,z+d/2
    pts=[(a,y,g),(b,y,g),(b,y,f),(a,y,f)]
    s=layers[key][4]
    uv=[((x0+shift[0])/s,(z0+shift[1])/s) for x0,_,z0 in pts]
    p.face(pts,c,key,uv=[a[::-1] for a in uv] if along else uv,shade=shade)


def retain(p,d,mask,key):
    """Reproject original authored lettering and printed props. Keep per-vertex colour."""
    i=d['tri'][mask]
    xyz=d['p'][i]
    normal=np.cross(xyz[:,1]-xyz[:,0],xyz[:,2]-xyz[:,0])
    norm=np.linalg.norm(normal,axis=1)
    good=norm>1.e-11
    if not good.any():
        return
    normal=normal[good]/norm[good,None]
    xyz=xyz[good]
    ink=d['color'][i[good],:3]
    uv=np.empty((len(normal),3,2),'f')
    for j,axes in enumerate(((2,1),(0,2),(0,1))):
        q=np.argmax(np.abs(normal),axis=1)==j
        uv[q]=xyz[q][:,:,axes]
    uv/=layers[key][4]
    uv[:,:,1]*=-1
    v=np.concatenate([xyz,np.repeat(normal[:,None,:],3,axis=1),uv,ink],axis=2).reshape(-1,11)
    cols,inv=np.unique(v,axis=0,return_inverse=True)
    batch=p.batches.setdefault(key,Batch())
    batch.indices.extend(len(batch.vertices)+inv.ravel())
    batch.vertices.extend(cols)
