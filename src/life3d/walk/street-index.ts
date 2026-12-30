import {
 DataTexture,DoubleSide,GLSL3,LinearFilter,LinearMipmapLinearFilter,Mesh,MeshStandardMaterial,OrthographicCamera,
 PlaneGeometry,RGBAIntegerFormat,Scene,ShaderMaterial,UnsignedIntType,Vector4,WebGLRenderTarget,
 type Group,type Texture,type WebGLRenderer,
} from 'three';

const columns=4096,headerSize=32,reserved=256;
type ImageSlot=[file:string,material:string];

function fail():never{throw Error('街道光追索引与场景不匹配');}

// QTZ2 keeps the image directory outside the gzip stream. Bound inflation
// to the exact number of texture rows declared in the original QTR2 table.
export async function unpackStreetRays(source:ArrayBuffer,signal?:AbortSignal){
 if(source.byteLength<52)fail();
 const header=new DataView(source);
 const words=header.getUint32(4,true),tail=header.getUint32(28,true);
 if(header.getUint32(0,true)!==0x325a5451||words<=reserved||words>columns*16384||
    tail<2||tail>65536||tail>=source.byteLength-50)fail();
 const end=source.byteLength-tail,body=columns*16*Math.ceil(words/columns);
 if(header.getUint32(end-4,true)!==body)fail();
 signal?.throwIfAborted();
 const output=new Uint8Array(headerSize+body+tail);
 output.set(new Uint8Array(source,0,headerSize));
 output[2]=82;
 const packed=new Blob([new Uint8Array(source,headerSize,end-headerSize)]);
 const reader=packed.stream().pipeThrough(new DecompressionStream('gzip'),signal?{signal}:{}).getReader();
 let offset=headerSize;
 try{
  while(true){
   const {done,value}=await reader.read();
   if(done)break;
   if(value.byteLength>headerSize+body-offset)fail();
   output.set(value,offset);offset+=value.byteLength;
  }
 }finally{await reader.cancel().catch(()=>{});}
 if(offset!==headerSize+body)fail();
 output.set(new Uint8Array(source,end),offset);
 return output.buffer;
}

// QTR2 separates the local triangle trees from the placement tree. Validate
// the complete set of escape links before the GPU follows any of them.
export function readStreetRays(buffer:ArrayBuffer){
 if(buffer.byteLength<headerSize)fail();
 const header=new DataView(buffer);
 const value=(i:number)=>header.getUint32(i*4,true);
 const size=value(1),top=value(2),distinct=value(3),placed=value(4),instances=value(5),groups=value(6),tail=value(7);
 const rows=Math.ceil(size/columns),padded=rows*columns;
 if(value(0)!==0x32525451||size<=top||top<=reserved||size>columns*16384||
    !instances||!groups||groups>instances||!distinct||placed<distinct||tail>65536||
    buffer.byteLength!==headerSize+padded*16+tail)fail();
 const slots:ImageSlot[]=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(new Uint8Array(buffer,headerSize+padded*16)));
 if(!Array.isArray(slots)||slots.length>=reserved||slots.some(p=>!Array.isArray(p)||p.length!==2||
   p.some(v=>typeof v!=='string'||v.length>120)))fail();
 const words=new Uint32Array(buffer,headerSize,padded*4);
 const floats=new Float32Array(buffer,headerSize,padded*4);
 const roots=new Map<number,number>();
 let copies=0,faces=0,total=0;
 function check(at:number,limit:number,level:number,outer:boolean,first=0,root=0):number{
  const end=words[4*at+3]!,tag=words[4*at+7]!;
  if(level>64||!(end>=at+5&&end<=limit))fail();
  for(let k=at*4;k<at*4+3;k++)if(!Number.isFinite(floats[k])||!Number.isFinite(floats[k+4])||floats[k]!>floats[k+4]!)fail();
  if(!tag){
   const right=check(at+2,end,level+1,outer,first,root);
   if(check(right,end,level+1,outer,first,root)!==end)fail();
  }else if(outer){
   if(tag<=reserved||tag>=top||end!==at+5)fail();
   for(let i=4*(at+2);i<4*end;i++)if(!Number.isFinite(floats[i]))fail();
   roots.set(tag,(roots.get(tag)??0)+1);
   copies++;
  }else{
   if(tag>6||end!==at+2+3*tag)fail();
   faces+=tag;
   for(let row=4*(at+2);row<end*4;row+=4){
    const address=words[row+3]!;
    if(address<first||address>=root||(words[address*4+3]!&255)>slots.length||
       !Number.isFinite(floats[row])||!Number.isFinite(floats[row+1])||!Number.isFinite(floats[row+2]))fail();
   }
  }
  return end;
 }
 if(check(top,size,0,true)!==size||roots.size!==groups||copies!==instances)fail();
 let begin=reserved;
 for(const root of [...roots.keys()].sort((a,b)=>a-b)){
  if(begin>=root)fail();
  const previous=faces;
  begin=check(root,top,0,false,begin,root);
  total+=(faces-previous)*roots.get(root)!;
 }
 if(begin!==top||faces!==distinct||total!==placed)fail();
 const tree=new DataTexture(words,columns,rows,RGBAIntegerFormat,UnsignedIntType);
 tree.internalFormat='RGBA32UI';
 tree.needsUpdate=true;
 return {tree,slots,words,top,size,placed};
}

type Field=ReturnType<typeof readStreetRays>;

// Assign the original full-sized albedo maps to a single sampler. Pack in
// rows of descending height and reuse textures already shared by a GLB.
export function imageLayout(tiles:readonly {width:number;height:number}[],max:number){
 let choice:{width:number;height:number;rects:Vector4[]}|undefined;
 // ImageBitmap dimensions are getters on its prototype, not own fields.
 const order=tiles.map(({width,height},i)=>({width,height,i})).sort((a,b)=>b.height-a.height||b.width-a.width);
 for(let width=4096;width<=max;width+=1024){
  let x=0,y=0,line=0;
  const rects:Vector4[]=[];
  for(const img of order){
   const w=img.width+16,h=img.height+16;
   if(!Number.isInteger(w)||!Number.isInteger(h)||w<=16||h<=16)fail();
   if(w>width)break;
   if(x+w>width){x=0;y+=line;line=0;}
   rects[img.i]=new Vector4(x+8,y+8,w-16,h-16);
   line=Math.max(line,h);x+=w;
  }
  const height=Math.max(1,y+line);
  if(rects.filter(Boolean).length===tiles.length&&height<=max&&
    (!choice||choice.width*choice.height>width*height))choice={width,height,rects};
 }
 if(!choice)throw Error('光追材质超出设备的单张贴图尺寸 '+max);
 return choice;
}

export function streetPigments(r:WebGLRenderer,data:Field,sources:ReadonlyMap<string,Group>){
 const textures:Texture[]=[],slots=data.slots.map(([name,label])=>{
  const source=sources.get(name);
  if(!source)fail();
  let id=-1;
  source.traverse(o=>{
   if(!(o instanceof Mesh)||id>=0)return;
   const list=Array.isArray(o.material)?o.material:[o.material];
   for(const m of list){
    if(m instanceof MeshStandardMaterial&&m.name===label&&m.map){
     id=textures.indexOf(m.map);
     if(id<0){id=textures.length;textures.push(m.map);}
     break;
    }
   }
  });
  if(id<0)throw Error('光追材质未找到 '+name+' / '+label);
  return id;
 });
 const {width,height,rects}=imageLayout(textures.map(t=>t.image as {width:number;height:number}),r.capabilities.maxTextureSize);
 for(let i=0;i<slots.length;i++)data.words.set(rects[slots[i]!]!.toArray(),(i+1)*4);
 data.tree.needsUpdate=true;
 // One offscreen pass. The gutter repeats its own tile to keep neighbours
 // out of the bilinear and mip filters. Store the square root for dark woods.
 const target=new WebGLRenderTarget(width,height,{depthBuffer:false,minFilter:LinearMipmapLinearFilter,magFilter:LinearFilter,generateMipmaps:true});
 const scene=new Scene(),camera=new OrthographicCamera(),quad=new PlaneGeometry(2,2);
 for(let i=0;i<textures.length;i++){
  const tile=rects[i]!;
  const material=new ShaderMaterial({
   uniforms:{pigment:{value:textures[i]},place:{value:tile},edge:{value:[width,height]}},
   glslVersion:GLSL3,depthTest:false,depthWrite:false,side:DoubleSide,
   vertexShader:`
    uniform vec4 place;
    uniform vec2 edge;
    out vec2 st;
    void main(){
     vec2 hit=uv*(place.zw+16.)-8.;
     st=hit/place.zw;
     gl_Position=vec4(2.*(place.xy+hit)/edge-1.,0.,1.);
    }
   `,
   fragmentShader:`
    uniform sampler2D pigment;
    in vec2 st;
    out vec4 result;
    void main(){
     vec4 c=textureLod(pigment,fract(st),0.);
     result=vec4(sqrt(max(c.rgb,vec3(0.))),c.a);
    }
   `,
  });
  const mesh=new Mesh(quad,material);
  mesh.frustumCulled=false;
  scene.add(mesh);
 }
 const prior=r.getRenderTarget();
 try{
  r.setRenderTarget(target);r.render(scene,camera);
  return target;
 }catch(error){
  target.dispose();throw error;
 }finally{
  r.setRenderTarget(prior);
  for(const m of scene.children)if(m instanceof Mesh)m.material.dispose();
  quad.dispose();
 }
}
