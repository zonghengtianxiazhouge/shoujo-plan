import {execFileSync} from 'node:child_process';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {temporary} from '../storage.mjs';
import {atmosphere,skyGrain} from '../../src/life3d/walk/street-sky.ts';

// The shader is shipped precompiled. Only its authoring step needs DXC.
// Use the same cloud volumes and incident sunlight as the WebGL sky.
// Keep the common code in the arithmetic subset of GLSL and HLSL.
const {values}=parseArgs({options:{
 dxc:{type:'string',default:'dxc.exe'},check:{type:'boolean',default:false},
}});
const dir=fileURLToPath(new URL('.',import.meta.url));
const types={vec2:'float2',vec3:'float3',vec4:'float4',fract:'frac',mix:'lerp',inversesqrt:'rsqrt'};
const shared=(skyGrain+atmosphere)
 .replace('const int bankCount=','static const int bankCount=')
 .replace(/const vec4 banks\[bankCount\]=vec4\[bankCount\]\(([\s\S]*?)\);/,'static const vec4 banks[bankCount]={$1};')
 .replace(/\b(vec[234]|fract|mix|inversesqrt)\b/g,key=>types[key]);
await using temp=await temporary('ray-sky-');
await writeFile(join(temp.path,'RayAtmosphere.hlsli'),shared);
for(const shader of ['RayView','RayFilter']){
 const result=join(temp.path,shader+'.dxil'),output=join(dir,shader+'.dxil');
 execFileSync(values.dxc,['-T','cs_6_5','-E','main','-O3','-Qstrip_debug','-Qstrip_reflect',
  '-I',temp.path,'-Fo',result,join(dir,shader+'.hlsl')],{windowsHide:true,stdio:'inherit'});
 const bytes=await readFile(result);
 if(values.check){
  if(!bytes.equals(await readFile(output)))throw Error(shader+'.dxil is out of date');
 }else await writeFile(output,bytes);
}
