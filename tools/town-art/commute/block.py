"""Small resident exteriors for every quality setting, with their shared wall survey.

Only read the project's authored binary GLBs. Retain the source triangles of
each significant surface. In particular, never close a door reveal, narrow
the passage through a carport or replace an open shelter by a solid box.
"""
import json
import struct
import sys
from io import BytesIO
from pathlib import Path

import numpy as np
from PIL import Image

HERE=Path(__file__).resolve().parent
ASSETS=HERE.parents[2]/'assets/life3d'
sys.path.insert(0,str(HERE/'roads'))
from mesh import Model, pin, tint
from outbuildings import basic
from backyards import TREES, BORDERS, leaders, survey
from nature.gltf import R, ORIGIN

SOURCES=[('infill','homes'),('courts','roads'),('cycle','courtyard'),('gardens','nature'),
         ('outbuildings','roads')]


class Assembly:
    def __init__(self, file):
        s=file.read_bytes()
        magic,v,total,n,kind=struct.unpack_from('<5I',s)
        assert magic==0x46546c67 and v==2 and total==len(s) and kind==0x4e4f534a
        self.glb=json.loads(s[20:20+n])
        self.data=memoryview(s)[28+n:]
        self.palette={}

    def buffer(self,i):
        row=self.glb['bufferViews'][i]
        start=row.get('byteOffset',0)
        return self.data[start:start+row['byteLength']]

    def attr(self,i):
        row=self.glb['accessors'][i]
        stride=self.glb['bufferViews'][row['bufferView']].get('byteStride')
        n={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[row['type']]
        t=np.dtype({5121:'u1',5123:'<u2',5125:'<u4',5126:'<f4'}[row['componentType']])
        a=np.ndarray((row['count'],n),dtype=t,buffer=self.buffer(row['bufferView']),
                     offset=row.get('byteOffset',0),strides=(stride or n*t.itemsize,t.itemsize))
        return a.astype('f')/np.iinfo(t).max if row.get('normalized') else a

    def plain(self,pbr):
        colour=np.asarray(pbr.get('baseColorFactor',[1.,1.,1.,1.]))[:3]
        if 'baseColorTexture' not in pbr:
            return colour
        idx=self.glb['textures'][pbr['baseColorTexture']['index']]['source']
        if idx not in self.palette:
            image=self.glb['images'][idx]
            with Image.open(BytesIO(self.buffer(image['bufferView']))) as tile:
                texels=np.asarray(tile.convert('RGB'),dtype='f')[::4,::4]/255.
                self.palette[idx]=np.mean(np.power(texels,2.2),axis=(0,1),dtype='d')
        return colour*self.palette[idx]

    def parts(self):
        def visit(i,shift,rot):
            node=self.glb['nodes'][i]
            assert 'matrix' not in node and 'scale' not in node
            shift=shift+np.array(node.get('translation',(0.,0.,0.)))@rot
            x,y,z,w=node.get('rotation',(0.,0.,0.,1.))
            assert x==z==0
            c,s=1-2*y*y,2*y*w
            rot=np.array([[c,0,-s],[0,1,0],[s,0,c]])@rot
            for child in node.get('children',[]):
                yield from visit(child,shift,rot)
            if 'mesh' not in node:
                return
            assert 'EXT_mesh_gpu_instancing' not in node.get('extensions',{})
            for q in self.glb['meshes'][node['mesh']]['primitives']:
                fields=q['attributes']
                points=self.attr(fields['POSITION'])@rot+shift
                normals=self.attr(fields['NORMAL'])@rot
                material=self.glb['materials'][q['material']]
                colors=self.attr(fields['COLOR_0'])[:,:3]*self.plain(material['pbrMetallicRoughness'])
                indices=self.attr(q['indices']).reshape(-1,3)
                yield material['name'],points,normals,colors,indices
        for i in self.glb['scenes'][0]['nodes']:
            yield from visit(i,np.zeros(3),np.eye(3))


def shell(model,source,name):
    for label,points,normals,colors,idx in source.parts():
        if label in ('HomeFoliage','HomeFabric'):
            continue
        if label in ('YardAggregate','YardPaving','CourtPath'):
            surface=model.paving
        elif label in ('CourtRoof','YardPolycarbonate','HomeGlass'):
            surface=model.glass
            if label=='HomeGlass':
                colors[:]=[.095,.174,.225]
        else:
            surface=model.stone
        a,b,c=points[idx].transpose(1,0,2)
        area=.5*np.linalg.norm(np.cross(b-a,c-a),axis=1)
        # Skip the smallest fasteners, individual spokes and bevels. The
        # canopy ribs and the bicycle silhouettes need a finer threshold.
        keep=.00033 if name=='cycle' else .00126
        if label in ('CourtRubber','CourtEnamel'):
            keep=.00016
        if label in ('HomeLime','HomeGlass','HomeTile','YardPolycarbonate','CourtRoof'):
            keep=.00012
        faces=idx[area>=keep]
        if not len(faces):
            continue
        ids,indices=np.unique(faces.ravel(),return_inverse=True)
        vertices=np.column_stack((points[ids],normals[ids],np.zeros((len(ids),2)),
                                  np.clip(colors[ids],0,1),np.ones(len(ids))))
        surface.f.extend((indices+len(surface.v)).tolist())
        surface.v.extend(vertices)


def garden(out,rows):
    """Even in distant views keep the actual branches and hedge openings."""
    assert rows==survey()
    def point(q):
        return tuple(R@q+ORIGIN)
    def crown(p,w,h,d,a,hue,rng):
        side=10
        color=tint(hue,rng.uniform(.82,1.11))
        rings=[]
        for t in (-1.2,-.47,.13,.79,1.27):
            ring=[]
            for j in range(side):
                b=j*np.pi*2/side+t*.26
                r=np.cos(t)*rng.uniform(.91,1.09)
                u,v=r*w*np.cos(b),r*d*np.sin(b)
                ring.append((p[0]+u*np.cos(a)+v*np.sin(a),p[1]+h*np.sin(t),
                             p[2]+v*np.cos(a)-u*np.sin(a)))
            if rings:
                low=rings[-1]
                for j in range(side):
                    pts=[low[j-1],ring[j-1],ring[j],low[j]]
                    out.garden.face(pts,color,shades=[.81+t*.33,1.+t*.33,1.+t*.33,.81+t*.33])
            rings.append(ring)
        out.garden.face(rings[0],tint(color,.52),(0,-1,0))
        out.garden.face(rings[-1],tint(color,1.41),(0,1,0))
    rng=np.random.default_rng(106)
    for i,(x,z,h,r,style) in enumerate(TREES):
        for start,fork,tips in leaders(x,z,h,r,style,np.random.default_rng(236+i)):
            pin(out.stone,point(start),point(fork),h*.017,'5d5042',6,h*.011)
            for tip in tips:
                pin(out.stone,point(fork),point(tip),h*.011,'63584b',5,.016)
                crown(point(tip),r*.53,r*.38,r*.47,rng.uniform(0,6),
                      '517033' if style else '426634',rng)
    for x,z,w,d,h,a,style in BORDERS:
        n=max(1,round(w/.53))
        for j in range(n):
            t=(j+.5)/n-.5
            y=h*(1.-t*t)*rng.uniform(.91,1.03)
            p=(x+w*t*np.cos(a),y*.5,z-w*t*np.sin(a))
            crown(p,w*.83/n,y*.52,d*.49,a,'637936' if style else '436331',rng)


def build(target,sources=SOURCES):
    out=Model()
    out.stone=out.batch('BlockSolid',.75)
    out.glass=out.batch('BlockGlass',.39)
    out.glass.material['doubleSided']=True
    out.paving=out.batch('BlockPath',.89)
    out.garden=out.batch('BlockGarden',.86)
    walls=[]
    for name,folder in sources:
        rows=json.loads((HERE/folder/(name+'-walls.json')).read_bytes())
        for x,z,w,d,low,high,yaw in rows:
            assert (-245<x<-175 and -186<z<-131) or (-329<x<-260 and -189<z<-147)
            assert 0<w<18 and 0<d<18
            assert -2<low<high<18 and abs(yaw)<7
        walls.extend(rows)
        if name=='gardens':
            garden(out,rows)
        elif name=='outbuildings':
            basic(out,rows)
        else:
            shell(out,Assembly(ASSETS/('commute-'+name+'.glb')),name)
    assert 3<=len(walls)<1024
    out.save(target,{'courts':walls})


if __name__=='__main__':
    build(ASSETS/'commute-block.glb')
