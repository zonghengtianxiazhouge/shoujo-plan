"""Encode linear vertex colour as standard RGBA16 UNORM instead of float RGB.
The alpha channel is opaque and gives each vertex four-byte alignment. Preserve
all geometry, indices and custom surface attributes byte for byte.
"""
import struct
def compactPalette(path):
 data=path.read_bytes()
 magic,version,length,jsonSize,tag=struct.unpack_from('<4sIII4s',data)
 assert (magic,version,length,tag)==(b'glTF',2,len(data),b'JSON')
 doc=json.loads(data[20:20+jsonSize])
 binary=memoryview(data)[28+jsonSize:]
 assert len(doc['buffers'])==1 and not doc.get('images')
 colors={}
 for m in doc['meshes']:
  for primitive in m['primitives']:
   attrib=doc['accessors'][primitive['attributes']['COLOR_0']]
   assert attrib['type']=='VEC3' and attrib['componentType']==5126
   assert not attrib.get('byteOffset') and 'sparse' not in attrib
   colors[attrib['bufferView']]=attrib
 result=bytearray()
 for i,v in enumerate(doc['bufferViews']):
  result.extend(bytes(-len(result)%4))
  off=v.get('byteOffset',0)
  chunk=binary[off:off+v['byteLength']]
  v['byteOffset']=len(result)
  if i in colors:
   a=colors[i]
   assert not v.get('byteStride') and len(chunk)==a['count']*12
   rgb=np.frombuffer(chunk,dtype='<f4').reshape(-1,3)
   assert np.min(rgb)>=0 and np.max(rgb)<=1
   rgba=np.full((a['count'],4),65535,dtype='<u2')
   rgba[:,:3]=np.rint(65535*rgb)
   chunk=rgba.tobytes()
   a.update(type='VEC4',componentType=5123,normalized=True)
   v['byteLength']=len(chunk)
  result.extend(chunk)
 doc['buffers'][0]['byteLength']=len(result)
 result.extend(bytes(-len(result)%4))
 header=json.dumps(doc,ensure_ascii=False,separators=(',',':')).encode('utf8')
 header+=b' '*(-len(header)%4)
 with path.open('wb') as file:
  file.write(struct.pack('<4sIII4s',magic,version,28+len(header)+len(result),len(header),tag))
  file.write(header)
  file.write(struct.pack('<I4s',len(result),b'BIN\0'))
  file.write(result)
 print('GLB',len(data),'->',path.stat().st_size)
compactPalette(out/'town.glb')
