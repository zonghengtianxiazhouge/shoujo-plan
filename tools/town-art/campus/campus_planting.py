"""Measured school planting and a single GLB for the masonry and shared sprays."""
from collections import Counter
from copy import deepcopy
import json
import struct

import numpy as np
from campus_stock import DATA
from nature.gltf import Asset
from nature.herbage import cuticle

FAMILIES=('tree','leafCrown','dogwoodSprays','hedge','hydrangea','streetPlanter','meadow','bench')


def gardens():
    plan=json.loads((DATA/'plan.json').read_bytes())
    rows=[]
    for item in plan['items']:
        name,x,y,z,a=item
        if y==0 and (
            (name.startswith(('tree','leafCrown')) and x in (119.483,229.514) and -211.<z<=-47.)
            or (x in (58.,63.,68.,73.) and ((z==-119.78 and name=='bench')
                or (z==-121.726 and name in ('tree1','leafCrown1'))))
        ):
            rows.append(item)
            continue
        if not (8.<=x<=93. and (-83.<z<-35. or -107.<z<-98.) and -.001<=y<1.18):
            continue
        if not name.startswith(FAMILIES):continue
        if name.startswith('hydrangea') and y<=.74 and not -82.15<z<-81.88:continue
        rows.append(item)
    counts=Counter(next(t for t in FAMILIES if name.startswith(t)) for name,*_ in rows)
    assert tuple(counts[k] for k in FAMILIES)==(81,81,4,94,848,8,25,21),counts
    for item in rows:
        name,*pose=item
        if not name.startswith('tree'):continue
        assert ['leafCrown'+name[-1],*pose] in rows,item
        if name=='tree2':assert ['dogwoodSprays',*pose] in rows,item
    return rows


class SchoolAsset(Asset):
    """Static world-space surfaces and instanced Y-up vegetation share one origin."""
    def __init__(self,model):
        self.doc={key:[] for key in ('nodes','meshes','materials','images','textures','bufferViews','accessors')}
        self.doc.update(asset={'version':'2.0','generator':'Aoniwa High / outdoor'},
                        scene=0,scenes=[dict(nodes=[],extras={'source':'Aoniwa High',
                            'wing':[56,0,-84],'apertures':77,'gardenReplacements':len(model.sites)})],
                        samplers=[dict(magFilter=9729,minFilter=9987,wrapS=10497,wrapT=10497)])
        self.blob=bytearray()
        self.textures={}
        self.triangles=0
        for batch in model.batches:self.built(batch)
        self.scans()
        self.lawn=cuticle(self,'CampusLawn')
        self.bud=self.material('CampusBud',rough=.719)
        self.petals=self.material('CampusPetals',rough=.737)

    def bitmap(self,label,mime,source):
        if label not in self.textures:
            img=self.add('images',dict(name=label,mimeType=mime,bufferView=self.view(source)))
            self.textures[label]=dict(index=self.add('textures',dict(source=img,sampler=0)))
        return self.textures[label]

    def built(self,b):
        mat=deepcopy(b.material)
        for usage,(key,mime,source) in b.maps.items():
            ref=self.bitmap(key,mime,source)
            if usage=='normal': mat['normalTexture']=dict(**ref,scale=b.normal_scale)
            else:mat['pbrMetallicRoughness'][usage+'Texture']=ref
        v=np.asarray(b.v,dtype='f')
        f=np.asarray(b.f)
        assert (abs(np.linalg.norm(v[:,3:6],axis=1)-1)<.0001).all()
        p=v[f,:3].reshape(-1,3,3).astype('d')
        area=np.linalg.norm(np.cross(p[:,1]-p[:,0],p[:,2]-p[:,0]),axis=1)
        assert area.min()>1e-12,(b.name,p[area.argmin()])
        attrs=dict(POSITION=self.attr(v[:,:3],bounds=True), NORMAL=self.attr(v[:,3:6]),
                   COLOR_0=self.attr(np.round(255*np.clip(v[:,8:12],0,1)),5121))
        if b.maps:attrs['TEXCOORD_0']=self.attr(v[:,6:8])
        prim=dict(attributes=attrs,indices=self.attr(f,5123 if len(v)<65535 else 5125),
                  material=self.add('materials',mat))
        mesh=self.add('meshes',dict(name=b.name,primitives=[prim]))
        self.doc['scenes'][0]['nodes'].append(self.add('nodes',dict(name=b.name,mesh=mesh)))
        self.triangles+=len(f)//3

    def scans(self):
        # Six already licensed and edge-bled R44f images. Read only the two
        # named materials and their encoded ranges, never the street geometry.
        with open(DATA/'commute.glb','rb') as f:
            magic,version,_,n,_=struct.unpack('<5I',f.read(20))
            assert magic==0x46546c67 and version==2
            gltf=json.loads(f.read(n))
            def layer(entry):
                img=gltf['images'][gltf['textures'][entry['index']]['source']]
                view=gltf['bufferViews'][img['bufferView']]
                f.seek(28+n+view.get('byteOffset',0))
                return self.bitmap(img['name'],img['mimeType'],f.read(view['byteLength']))
            for old,new in (('volunteer-zelkova','CampusBark'),('volunteer-crown-018','CampusLeaf')):
                mat=next(q for q in gltf['materials'] if q['name']==old)
                mat['name']=new
                mat['normalTexture'].update(layer(mat['normalTexture']))
                surface=mat['pbrMetallicRoughness']
                for key in ('baseColorTexture','metallicRoughnessTexture'):surface[key]=layer(surface[key])
                idx=self.add('materials',mat)
                if new=='CampusBark':self.bark=idx
                else:
                    assert mat['alphaMode']=='MASK' and mat['alphaCutoff']==.32
                    self.leaf=idx
