// Load the inline resource reader only in the offline art inspection bundle.
// Large GLBs must not make a second, base64-encoded trip as one CDP message;
// the Chromium inspector will close the tab on messages larger than 100 MiB.
import {open,readFile,mkdir} from 'node:fs/promises';
import {chartLayers} from '../../src/player/atlas-files.ts';
import {detailFiles,courtBase,commuteRays,schoolRays} from '../../src/life3d/walk/commute-layout.ts';
import {dirname,join} from 'node:path';

const header=`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src blob:; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>少女计划 · 青庭町散步</title>
<style>body{margin:0;background:#ebe9dd;overflow:hidden}</style></head><body>`;
export async function writeTownPage(file,models,code,{canvas=false,cast=false,geometryOnly=false}={}){
 await mkdir(dirname(file),{recursive:true});
 const handle=await open(file,'w');
 try{
  await handle.writeFile(header);
  if(canvas)await handle.writeFile('<canvas style="width:100vw;height:100vh;display:block"></canvas>');
  const bundle='<script>'+code.replace(/<\/script/gi,'<\\/script')+'</script>';
  if(!canvas)await handle.writeFile(bundle);
  const files=['town.glb','plan.json'];
  if(!geometryOnly)files.push('motions.json','places.json','mio.glb',courtBase,commuteRays,schoolRays,...detailFiles.map(item=>item.file),...(canvas?['training.glb','mio-home.glb']:chartLayers));
  if(cast)for(const name of ['rina','chinatsu','new_friend'])files.push('characters/'+name+'/rigged.glb');
  for(const name of files){
   const source=name==='town.glb'||name==='plan.json'?models:'assets/life3d';
   const b=await readFile(join(source,name));
   if(name.endsWith('.glb')&&(b.toString('ascii',0,4)!=='glTF'||b.readUInt32LE(8)!==b.byteLength))throw Error(name);
   await handle.writeFile('<script type="application/octet-stream" id="life3d:'+name+'">'+b.toString('base64')+'</script>\n');
  }
  if(canvas)await handle.writeFile(bundle);
  await handle.writeFile('</body></html>');
 }finally{await handle.close()}
}
