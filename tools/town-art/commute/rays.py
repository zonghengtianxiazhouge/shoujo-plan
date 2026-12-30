"""Rebuild the street's two-level triangle index from its actual glTF parts.

Geometry and instance data are reused across rays, not across different props.
Every modeled triangle of the high-detail layers is indexed, including
the grass, leaves, roof interiors, fasteners and transparent surfaces. A hit
carries the original UV, vertex tint, normal and material. Colour images stay
in the GLBs and are bound directly by the renderer when the street is ready.
"""
import argparse
import gzip
from hashlib import sha256
import json
from pathlib import Path
import struct
import subprocess
from tempfile import NamedTemporaryFile

import numpy as np

from block import ASSETS, Assembly

ROOT = ASSETS.parents[1]
# A four-component integer texel per vertex or node row. Records zero to
# 255 are reserved for the UV rectangles of the shared GPU albedo atlas.
RESERVED = 256
HEADER = 32


def rgba(value):
    a = np.rint(255*np.clip(value,0.,1.)).astype('<u4')
    return a[:,0] | (a[:,1]<<8) | (a[:,2]<<16) | (a[:,3]<<24)


def encoded_normal(normals):
    # Signed, octahedral shading normal. Legacy vertex-painted neighbours
    # without authored normals use their exact geometric triangle normals.
    n = normals/np.maximum(np.abs(normals).sum(axis=1,keepdims=True),1e-12)
    upper = n[:, :2]
    lower = (1-np.abs(upper[:,::-1]))*np.where(upper<0,-1,1)
    pairs = np.where(n[:,2:]>=0,upper,lower)
    return np.rint(np.clip(pairs,-1,1)*32767).astype('<i2').view('<u4').ravel()


def transform(position, quaternion, scale):
    x,y,z,w = np.asarray(quaternion,'d').T
    matrix = np.stack([
        1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w),
        2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w),
        2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)
    ],axis=-1).reshape(-1,3,3)
    matrix = matrix*np.asarray(scale,'d').reshape(-1,1,3)
    return np.concatenate((matrix,np.asarray(position,'d').reshape(-1,3,1)),axis=2)


def hierarchy(offset, low, high, items, addresses=None):
    """Write a depth-first tree. Escape links point just beyond a subtree.

    A top-level leaf owns a single inverse transform and links to an earlier
    local tree. Bottom leaves store positions and vertex offsets, with no
    triangle quantization and no direction-dependent traversal cutoff.
    """
    n=len(low)
    top = addresses is not None
    mid = (low+high)*.5
    output = np.empty((n*(7 if top else 6)+4,4),dtype='<u4')
    bounds=output.view('<f4')
    limit=1 if top else 6
    def emit(ids,start,depth=0):
        assert depth<63
        count=len(ids)
        lo=low[ids].min(axis=0)
        hi=high[ids].max(axis=0)
        bounds[start,:3]=lo-.00014
        bounds[start+1,:3]=hi+.00014
        if count<=limit:
            end=start+2+3*count
            output[start+1,3]=addresses[ids[0]] if top else count
            output[start+2:end]=items[ids].reshape(-1,4)
        else:
            pts=mid[ids]
            a=pts.min(axis=0)
            span=pts.max(axis=0)-a
            axis=int(np.argmax(span))
            split=pts[:,axis]<(a[axis]+.5*span[axis])
            if min(split.sum(),count-split.sum()) < count*.14:
                left,right=np.split(ids[np.argpartition(pts[:,axis],count//2)],[count//2])
            else:
                left,right=ids[split],ids[~split]
            output[start+1,3]=0
            end=emit(right,emit(left,start+2,depth+1),depth+1)
        output[start,3]=offset+end
        return end
    return output[:emit(np.arange(n),0)]


class Writer:
    def __init__(self,stream):
        self.file=stream
        self.file.write(bytes(HEADER+RESERVED*16))
        self.tiles=[]
        self.images={}
        self.digests={}
        self.instances=[]
        self.triangles=self.placed=self.blocks=0

    def tell(self):
        return (self.file.tell()-HEADER)//16

    def vertices(self,file,glb,m):
        data=m['attributes']
        material=glb.glb['materials'][m['material']]
        pbr=material['pbrMetallicRoughness']
        kind=material['name']
        points=glb.attr(data['POSITION'])
        packed=np.zeros((len(points),4),dtype='<u4')
        color=np.ones((len(points),4),dtype='f')
        if 'COLOR_0' in data:
            c=glb.attr(data['COLOR_0'])
            color[:,:c.shape[1]]=c
        color*=pbr.get('baseColorFactor',[1,1,1,1])
        color[:,:3]=np.sqrt(np.maximum(0.,color[:,:3]))
        packed[:,0]=rgba(color)
        slot=0
        if 'baseColorTexture' in pbr:
            # Identical paint does not imply the same substrate: for example
            # a tile and a sheet of coated steel may share the colour image.
            def layer(item):
                if not item:return None
                assert item.get('texCoord',0)==0
                texture=glb.glb['textures'][item['index']]
                image=glb.glb['images'][texture['source']]
                view=image['bufferView']
                key=(file,view)
                if key not in self.digests:
                    self.digests[key]=sha256(glb.buffer(view)).digest()
                return self.digests[key]
            normal=material.get('normalTexture',{})
            digest=(layer(pbr['baseColorTexture']),layer(normal),layer(pbr.get('metallicRoughnessTexture')),
                    normal.get('scale',1.),pbr.get('roughnessFactor',1.),kind.startswith('LaneAsphalt'))
            if digest not in self.images:
                self.tiles.append([file,kind])
                self.images[digest]=len(self.tiles)
            slot=self.images[digest]
            assert slot<RESERVED
            uv=glb.attr(data['TEXCOORD_0'])
            assert np.isfinite(uv).all() and np.abs(uv).max()<65000
            packed[:,1]=uv.astype('<f2').view('<u4').ravel()
        flags=0
        if 'NORMAL' in data:
            packed[:,2]=encoded_normal(glb.attr(data['NORMAL']))
            flags|=1
        if material.get('alphaMode')=='MASK':
            assert slot and abs(material['alphaCutoff']-.32)<1e-5
            flags|=2
        if kind in ('HomeGlass','VanGlass','YardPolycarbonate','CourtRoof','YardAcrylic',
                    'CampusGlass','CampusCanopy','KioskGlass','HomeVoile') or kind.startswith('Glass'):
            flags|=4
        if kind in ('HomeLight','LampOpal','CampusOpal','ClassOpal','KioskOpal'):
            flags|=8
        if kind in ('ClassOpal','KioskOpal'):
            flags|=64
        if file=='ultra-home.glb' and kind=='HomeLight':
            flags|=128
        if kind in ('Fescue cuticle','Fine fescue','Lawn blades','Hydrangea petals','HomeVoile','GardenFoliage') or flags&2 or kind.startswith(('CampusLeaf','CampusBud','CampusPetals','CampusLawn','HomeFoliage','RipeWheat')):
            flags|=16
        if material.get('alphaMode')=='BLEND' and not flags&4:
            flags|=32
        # The authored maps describe the substrate. A smoother varnish
        # covers the finished timber and the sealed aggregate floors.
        coat={'ClassOak':.166,'ClassMaple':.145,'ClassTerrazzo':.195,'HomeFloor':.19,
              'ClassBirch':.241,'ClassWalnut':.239,'HomeCedar':.263,'HomeEnamel':.224,'ShioriCeramic':.192}
        rough=min(.53 if kind.startswith('LaneAsphalt') else coat.get(kind,1.),pbr.get('roughnessFactor',1))
        metal=pbr.get('metallicFactor',1)
        packed[:,3]=slot | round(255*rough)<<8 | round(255*metal)<<16 | flags<<24
        base=self.tell()
        self.file.write(packed)
        idx=glb.attr(m['indices']).reshape(-1,3)
        o=points[idx]
        rows=np.empty((*idx.shape,4),dtype='<u4')
        rows.view('<f4')[:,:,:3]=o
        rows.view('<f4')[:,1:,:3]-=o[:,:1]
        rows[:,:,3]=idx.astype('<u4')+base
        return o.min(axis=1),o.max(axis=1),rows

    def mesh(self,file,glb,primitives,transforms):
        if not primitives or not len(transforms):
            return
        start=self.tell()
        lo,hi,parts=[np.concatenate(batch,axis=0) for batch in
                     zip(*(self.vertices(file,glb,p) for p in primitives))]
        assert np.isfinite(lo).all() and np.isfinite(hi).all()
        self.triangles+=len(parts)
        self.placed+=len(parts)*len(transforms)
        self.blocks+=1
        index=self.tell()
        records=hierarchy(index,lo,hi,parts)
        self.file.write(records)
        box=records.view('<f4')[:2,:3]
        mat=transforms[:,:,:3]
        center=mat@box.mean(axis=0)+transforms[:,:,3]
        extents=np.abs(mat)@((box[1]-box[0])*.5)
        # Invert the local basis once offline. Keep the translation separate
        # for accurate world-to-local rays along thin, distant stems.
        inverse=np.linalg.inv(mat)
        basis=np.concatenate((inverse,transforms[:,:,3:]),axis=2).astype('<f4')
        assert np.isfinite(basis).all()
        self.instances.append((center-extents,center+extents,basis.view('<u4'),
                               np.full(len(transforms),index,'<u4')))
        assert start<index

    def finish(self):
        top=self.tell()
        lo,hi,items,addresses=[np.concatenate(q,axis=0) for q in zip(*self.instances)]
        self.file.write(hierarchy(top,lo,hi,items,addresses))
        end=self.tell()
        assert end<4096*16384
        tiles=json.dumps(self.tiles,ensure_ascii=False,separators=(',',':')).encode()
        # Direct array view for texImage2D, including the final partial row.
        self.file.write(bytes((-end % 4096)*16))
        self.file.write(tiles)
        self.file.seek(0)
        self.file.write(struct.pack('<4s7I',b'QTR2',end,top,self.triangles,self.placed,
                                    len(items),self.blocks,len(tiles)))
        print(self.triangles,'unique triangles,',self.placed,'placed,',len(items),'instances,',
              len(self.tiles),'albedo bindings,',end,'records')


def detail(writer, file):
    from collections import Counter
    glb=Assembly(ASSETS/file)
    doc=glb.glb
    base=writer.placed
    grouped={}
    references=Counter(n['mesh'] for n in doc['nodes'] if 'mesh' in n)
    instanced={}
    multiplicity=0
    def visit(index, parent):
        nonlocal multiplicity
        node=doc['nodes'][index]
        assert 'matrix' not in node
        local=transform(node.get('translation',[0,0,0]),node.get('rotation',[0,0,0,1]),node.get('scale',[1,1,1]))
        world=np.eye(4)
        world[:3]=local[0]
        world=parent@world
        for child in node.get('children',[]):
            visit(child,world)
        if 'mesh' not in node:
            return
        primitives=doc['meshes'][node['mesh']]['primitives']
        ext=node.get('extensions',{}).get('EXT_mesh_gpu_instancing')
        copies=1
        if ext:
            assert np.array_equal(world,np.eye(4))
            placement=transform(*(glb.attr(ext['attributes'][k]) for k in ('TRANSLATION','ROTATION','SCALE')))
            if references[node['mesh']]>1:
                instanced.setdefault(node['mesh'],[]).append(placement)
            else:
                writer.mesh(file,glb,primitives,placement)
            copies=len(placement)
        elif references[node['mesh']]>1:
            # A glTF node can also reuse a mesh without the GPU instancing
            # extension. Keep its entire placement and just one BLAS.
            instanced.setdefault(node['mesh'],[]).append(world[None,:3])
        else:
            grouped.setdefault(tuple(world[:3].ravel()),[]).extend(primitives)
        multiplicity+=copies*sum(doc['accessors'][m['indices']]['count']//3 for m in primitives)
    for index in doc['scenes'][doc.get('scene',0)]['nodes']:
        visit(index,np.eye(4))
    for mesh,groups in instanced.items():
        writer.mesh(file,glb,doc['meshes'][mesh]['primitives'],np.concatenate(groups))
    for placement,primitives in grouped.items():
        writer.mesh(file,glb,primitives,np.array(placement).reshape(1,3,4))
    assert writer.placed-base==multiplicity
    print(file,multiplicity,'triangles',flush=True)

def catalogue(area):
    # Use the same replacement registry as the runtime. Do not leave the
    # previous meshes behind replacements in shadow or reflection rays.
    script="""
    import fs from 'node:fs';
    import {commuteSlot,buildingSlot,commuteFiles,campusFiles,millFiles,network} from './src/life3d/walk/commute-layout.ts';
    const {items}=JSON.parse(fs.readFileSync('assets/life3d/plan.json'));
    const area={commute:commuteFiles,campus:campusFiles,mill:millFiles}[process.argv[1]];
    const files=[...area,network].map(v=>v.file);
    console.log(JSON.stringify([files,items.filter(([k,x,y,z])=>!commuteSlot(k,x,z)&&!buildingSlot(k,x,z,y))]));
    """
    return json.loads(subprocess.check_output(['node','--input-type=module','-e',script,area],cwd=ROOT))


def surroundings(writer,area,items):
    file='town.glb'
    x0,x1,z0,z1={'campus':(-15,260,-244,-10),'mill':(-818,-513,-11,248),
                 'commute':(-346,-148,-228,-113)}[area]
    glb=Assembly(ASSETS/file)
    meshes={m['name']:m['primitives'] for m in glb.glb['meshes']}
    groups={}
    for name,x,y,z,yaw in items:
        if name not in meshes or name.startswith(('distant','sky','cloud','hillTree','walkby','commuters')):
            continue
        if not (x0<x<x1 and z0<z<z1):
            # The road network and ground are authored in world coordinates.
            if (x,z)!=(0,0) or not name.startswith(('ground','road','wire_','sewer','grate','pavement')):
                continue
            a=glb.glb['accessors'][meshes[name][0]['attributes']['POSITION']]
            if a['max'][0]<x0 or a['min'][0]>x1 or a['max'][2]<z0 or a['min'][2]>z1:
                continue
        groups.setdefault(name,[]).append([x,y,z,yaw])
    count=writer.placed
    for name,rows in groups.items():
        xyz=np.asarray(rows)
        angle=xyz[:,3]*.5
        rot=np.zeros_like(xyz)
        rot[:,1]=np.sin(angle)
        rot[:,3]=np.cos(angle)
        writer.mesh(file,glb,meshes[name],transform(xyz[:,:3],rot,np.ones((len(rows),3))))
    print('Original neighbours',writer.placed-count,flush=True)


def publish(source,destination):
    # Keep the header and image directory directly addressable at build
    # time. Only the table of full-precision texels is losslessly compressed.
    folder=source.parent
    with source.open('rb') as stream, NamedTemporaryFile(dir=folder,delete=False,suffix='.bin') as packed:
        tmp=Path(packed.name)
        try:
            header=stream.read(HEADER)
            assert header[:4]==b'QTR2'
            payload=((struct.unpack_from('<I',header,4)[0]+4095)//4096)*65536
            packed.write(b'QTZ2'+header[4:])
            with gzip.GzipFile(filename='',mode='wb',compresslevel=4,fileobj=packed,mtime=0) as records:
                while payload:
                    data=stream.read(min(payload,1048576))
                    if not data:raise ValueError('Incomplete ray table')
                    records.write(data)
                    payload-=len(data)
            directory=stream.read()
            assert len(directory)==struct.unpack_from('<I',header,28)[0]
            packed.write(directory)
            packed.close()
            print('Lossless ray index:',tmp.stat().st_size,'bytes')
            tmp.replace(destination)
        finally:
            packed.close()
            tmp.unlink(missing_ok=True)


def build(area):
    dest=ASSETS/(area+'-rays.bin')
    files,items=catalogue(area)
    folder=ROOT/'dist'/'r46'
    folder.mkdir(parents=True,exist_ok=True)
    with NamedTemporaryFile(dir=folder,delete=False,suffix='.bin') as out:
        tmp=Path(out.name)
        try:
            writer=Writer(out)
            for file in files:
                detail(writer,file)
            surroundings(writer,area,items)
            writer.finish()
            out.close()
            publish(tmp,dest)
        finally:
            out.close()
            tmp.unlink(missing_ok=True)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('area',choices=['commute','campus','mill'],nargs='?',default='commute')
    build(parser.parse_args().area)
