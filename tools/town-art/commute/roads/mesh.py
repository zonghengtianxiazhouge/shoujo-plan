"""Small batch builder for the commute road furniture. glTF units are metres, Y up."""
from functools import lru_cache
from math import cos, sin, sqrt, tau
from pathlib import Path
from struct import pack
import json
import numpy as np


def add(a, b): return (a[0]+b[0], a[1]+b[1], a[2]+b[2])
def sub(a, b): return (a[0]-b[0], a[1]-b[1], a[2]-b[2])
def mul(a, k): return (a[0]*k, a[1]*k, a[2]*k)
def dot(a, b): return a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
def unit(a): return mul(a, 1/sqrt(dot(a,a)))
def cross(a, b):
    return (a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0])


X,Y,Z = (1.,0.,0.), (0.,1.,0.), (0.,0.,1.)


class Frame:
    def __init__(self, origin, yaw=0, pitch=0, axes=None):
        self.origin=origin
        self.x,self.y,self.z=axes or (
            (cos(yaw),0,-sin(yaw)),
            (sin(yaw)*sin(pitch),cos(pitch),cos(yaw)*sin(pitch)),
            (sin(yaw)*cos(pitch),-sin(pitch),cos(yaw)*cos(pitch)))

    def __call__(self,x,y,z):
        return add(self.origin, add(mul(self.x,x),add(mul(self.y,y),mul(self.z,z))))


@lru_cache(None)
def rgb(code):
    def linear(x): return x/12.92 if x<.04045 else ((x+.055)/1.055)**2.4
    return tuple(linear(int(code[j:j+2],16)/255) for j in (0,2,4))


def tint(code, scale=1.):
    return tuple(min(1,max(0,q*scale)) for q in (rgb(code) if isinstance(code,str) else code))


class Batch:
    def __init__(self, name, roughness=.8, metal=0., maps=None, normal_scale=1., glow=None):
        self.name=name
        self.v=[]; self.f=[]; self.index={}
        self.maps=maps or {}
        self.uv1=None
        self.placements=None
        self.cell_size=None
        self.normal_scale=normal_scale
        self.material={'name':name, 'pbrMetallicRoughness':dict(
            roughnessFactor=roughness,metallicFactor=metal)}
        if glow: self.material['emissiveFactor']=glow

    def face(self, coords, color, outward=None, uv=None, normals=None, shades=None, alpha=None):
        """Emit a convex triangle/quad or cap, optionally orienting its front side."""
        normal=cross(sub(coords[1],coords[0]),sub(coords[2],coords[0]))
        if dot(normal,normal)<1e-21: raise ValueError(('collapsed face',self.name,coords))
        normal=unit(normal)
        reverse=outward is not None and dot(normal,outward)<0
        if reverse: normal=mul(normal,-1)
        if self.maps and uv is None:
            # Box projection for cast parts too small to need designed islands.
            axis=max(range(3),key=lambda k:abs(normal[k]))
            uv=[(p[(axis+1)%3]/.67,p[(axis+2)%3]/.67) for p in coords]
        idx=[]
        c=rgb(color) if isinstance(color,str) else color
        for i,p in enumerate(coords):
            n=normal if normals is None else normals[i]
            u=uv[i] if uv is not None else (0.,0.)
            key=(*p,*n,*u,*(c if shades is None else tint(c,shades[i])),
                 1. if alpha is None else alpha[i])
            if key not in self.index:
                self.index[key]=len(self.v)
                self.v.append(key)
            idx.append(self.index[key])
        if reverse: idx.reverse()
        for j in range(1,len(idx)-1): self.f += [idx[0],idx[j],idx[j+1]]


class Model:
    def __init__(self):
        self.batches=[]

    def batch(self,*args,**kwargs):
        q=Batch(*args,**kwargs); self.batches.append(q)
        return q

    def save(self,output,scene_extras=None):
        data=bytearray()
        g={k:[] for k in ('meshes','nodes','materials','bufferViews','accessors','images','textures')}
        g.update(asset={'version':'2.0','generator':'Aoniwa / commute roads'},scene=0,
                 scenes=[{'nodes':[]}], samplers=[{'magFilter':9729,'minFilter':9987,
                                                 'wrapS':10497,'wrapT':10497}])
        def bind(key,value):
            i=len(g[key]);g[key].append(value);return i

        def view(buf):
            q=bind('bufferViews',dict(buffer=0,byteOffset=len(data),byteLength=len(buf)))
            data.extend(buf)
            data.extend(bytes((-len(data))%4))
            return q

        def attr(v,kind):
            a=dict(bufferView=view(v.tobytes()),count=len(v),type='SCALAR' if v.ndim==1 else f'VEC{v.shape[1]}',
                   componentType={'f':5126,'H':5123,'I':5125,'L':5125,'B':5121}[v.dtype.char])
            if kind=='POSITION': a.update(min=v.min(0).tolist(),max=v.max(0).tolist())
            if kind=='COLOR_0': a.update(normalized=True)
            return bind('accessors',a)

        image_pool={}
        for b in self.batches:
            if not b.f: continue
            v=np.array(b.v,dtype='<f4')
            assert np.isfinite(v).all() and (abs(np.linalg.norm(v[:,3:6],axis=1)-1)<.0001).all()
            f=np.array(b.f,dtype='<u2' if len(v)<65535 else '<u4')
            pos=v[f.astype(np.int32),:3].reshape(-1,3,3).astype(np.float64)
            area=np.linalg.norm(np.cross(pos[:,1]-pos[:,0],pos[:,2]-pos[:,0]),axis=1)
            if np.min(area)<1e-12: raise ValueError(('zero area after float32',b.name,pos[np.argmin(area)]))
            att={'POSITION':attr(v[:,:3],'POSITION'),'NORMAL':attr(v[:,3:6],'NORMAL'),
                 'COLOR_0':attr(np.round(255*np.clip(v[:,8:12],0,1)).astype('u1'),'COLOR_0')}
            if b.maps: att['TEXCOORD_0']=attr(v[:,6:8],'TEXCOORD_0')
            if b.uv1 is not None:
                uv1=np.asarray(b.uv1,dtype='<f4')
                assert uv1.shape==(len(v),2) and np.isfinite(uv1).all()
                att['TEXCOORD_1']=attr(uv1,'TEXCOORD_1')
            mat=b.material
            for usage,(label,mime,encoded) in b.maps.items():
                if label not in image_pool:
                    image_idx=bind('images',dict(bufferView=view(encoded),name=label,mimeType=mime))
                    image_pool[label]=bind('textures',dict(source=image_idx,sampler=0))
                info={'index':image_pool[label]}
                if usage=='normal': mat['normalTexture']=dict(info,scale=b.normal_scale)
                elif usage=='occlusion':
                    assert b.uv1 is not None
                    mat['occlusionTexture']=dict(info,texCoord=1)
                else: mat['pbrMetallicRoughness'][usage+'Texture']=info
            prim=dict(attributes=att,indices=attr(f,'indices'),material=bind('materials',mat))
            mesh_idx=bind('meshes',dict(name=b.name,primitives=[prim]))
            nodes=[]
            if b.placements is None:
                nodes.append(dict(name=b.name,mesh=mesh_idx))
            else:
                # Share one surveyed set of transforms across all materials
                # on the same part. The ray and raster paths use this TRS.
                ext='EXT_mesh_gpu_instancing'
                g['extensionsRequired']=g['extensionsUsed']=[ext]
                rows=np.asarray(b.placements,dtype='<f4')
                assert rows.ndim==2 and rows.shape[1] in (4,5) and np.isfinite(rows).all()
                # Separate frustum bounds while sharing vertex and index buffers.
                cells=[rows]
                if b.cell_size:
                    ids=np.floor(rows[:,[0,2]]/b.cell_size)
                    cells=[rows[(ids==q).all(axis=1)] for q in np.unique(ids,axis=0)]
                for j,p in enumerate(cells):
                    half=.5*p[:,3]
                    zero=np.zeros_like(half)
                    q=np.column_stack((zero,np.sin(half),zero,np.cos(half)))
                    scale=np.ones_like(p[:,:3])
                    if p.shape[1]==5:scale[:,1]=p[:,4]
                    attributes={'TRANSLATION':attr(p[:,:3],'t'),'ROTATION':attr(q,'q'),
                                'SCALE':attr(scale,'s')}
                    nodes.append(dict(name=b.name+('_'+str(j) if j else ''),mesh=mesh_idx,
                                      extensions={ext:dict(attributes=attributes)}))
            for node in nodes:g['scenes'][0]['nodes'].append(bind('nodes',node))
            print(f'{b.name:18s} {len(v):7,d} vertices {len(f)//3:7,d} tris')
        g['buffers']=[dict(byteLength=len(data))]
        if scene_extras is not None:
            g['scenes'][0]['extras']=scene_extras
        header=json.dumps(g,separators=(',',':')).encode()
        header+=b' '*((-len(header))%4)
        glb=pack('<4sIIII',b'glTF',2,28+len(header)+len(data),len(header),0x4e4f534a)
        glb+=header+pack('<II',len(data),0x004e4942)+data
        out=Path(output)
        out.write_bytes(glb)
        print(f'{out.name} {len(glb)/1048576:.2f} MiB')


def box(batch, frame, color, center, size, bevel=0.):
    """Chamfered rectangular stock with real bevels along all twelve edges."""
    half=tuple(v/2 for v in size)
    assert all(d>bevel for d in half)
    axes=(frame.x,frame.y,frame.z)
    def position(signs,expose):
        return frame(*(c+s*(h-(0 if i in expose else bevel)) for i,(s,c,h)
                       in enumerate(zip(signs,center,half))))
    ring=[(-1,-1),(1,-1),(1,1),(-1,1)]
    for i in range(3):
        j=(i+1)%3;k=(i+2)%3
        for s in (-1,1):
            signs=[0,0,0];signs[i]=s
            side=[]
            for u,v in ring:
                signs[j]=u;signs[k]=v
                side.append(position(signs,(i,)))
            batch.face(side,color,mul(axes[i],s))
        if not bevel: continue
        for u,v in ring:
            signs=[0,0,0];signs[j]=u;signs[k]=v
            side=[]
            for s,axis in ((-1,j),(-1,k),(1,k),(1,j)):
                signs[i]=s;side.append(position(signs,(axis,)))
            batch.face(side,color,add(mul(axes[j],u),mul(axes[k],v)))
    if bevel:
        for u,v in ring:
            for s in (-1,1):
                sign=(s,u,v)
                n=add(mul(axes[0],s),add(mul(axes[1],u),mul(axes[2],v)))
                batch.face([position(sign,(i,)) for i in range(3)],color,n)


def turn(batch, base, axis, profile, color, n=16, cap=True, smooth=True, start=0, tex=0):
    """Revolve (height,radius) knots. A knot may carry the next segment's colour."""
    a=unit(axis)
    w=unit(cross(a,X if abs(dot(a,X))<.75 else Z))
    u=cross(w,a)
    dirs=[add(mul(u,cos(i*tau/n+start)),mul(w,sin(i*tau/n+start))) for i in range(n)]
    points=[[add(add(base,mul(a,h)),mul(d,r)) for d in dirs] for h,r,*_ in profile]
    if cap:
        batch.face(points[0],color,mul(a,-1))
        batch.face(points[-1],color,a)
    for i in range(len(profile)-1):
        h,r,*col=profile[i];k,s=profile[i+1][:2]
        dy,dr=k-h,s-r
        ns=[unit(add(mul(d,dy),mul(a,-dr))) for d in dirs]
        for j in range(n):
            l=(j+1)%n
            uv=None
            if tex:
                tx=tau*max(r,s)/n/tex
                uv=((tx*j,-h/tex),(tx*(j+1),-h/tex),(tx*(j+1),-k/tex),(tx*j,-k/tex))
            batch.face((points[i][j],points[i][l],points[i+1][l],points[i+1][j]),
                       col[0] if col else color, ns[j], uv,
                       (ns[j],ns[l],ns[l],ns[j]) if smooth else None)


def pin(batch, p, q, r, color, n=10, end=None, smooth=True, cap=True):
    axis=sub(q,p)
    turn(batch,p,axis,[(0,r),(sqrt(dot(axis,axis)),end or r)],color,n,cap,smooth)


def pipe(batch, knots, radius, color, n=8, closed=False):
    """Sweep a service hose or rail with shared mitres at its intermediate knots."""
    lines=[unit(sub(q,p)) for p,q in zip(knots,knots[1:]+(knots[:1] if closed else []))]
    rings=[]; ns=[]
    for i,p in enumerate(knots):
        if not closed and i in (0,len(knots)-1): t=lines[0 if i==0 else -1]
        else: t=unit(add(lines[i-1],lines[i]))
        if i==0: u=X if abs(dot(t,X))<.75 else Z
        v=unit(cross(t,u));u=cross(v,t)
        normals=[add(mul(u,cos(j*tau/n)),mul(v,sin(j*tau/n))) for j in range(n)]
        ns.append(normals)
        rings.append([add(p,mul(d,radius)) for d in normals])
    for i in range(len(lines)):
        k=(i+1)%len(knots)
        for j in range(n):
            l=(j+1)%n
            batch.face((rings[i][j],rings[i][l],rings[k][l],rings[k][j]),color,ns[i][j],
                       normals=(ns[i][j],ns[i][l],ns[k][l],ns[k][j]))
