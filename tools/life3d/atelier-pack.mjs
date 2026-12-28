// Standalone WebGL review. Split into local script chunks so file:// can load
// one set on demand, without enabling file fetches or running an HTTP server.
import {mkdir,copyFile,readFile,writeFile} from 'node:fs/promises';
import {buildInspection} from '../inspection-build.mjs';
import {artFiles} from '../../src/life3d/atelier-list.ts';
const dir=process.argv[2]||'dist/汐风日记';
await mkdir(dir+'/画面',{recursive:true});
await copyFile('tools/life3d/atelier-preview.html',dir+'/看场景.html');
await copyFile('node_modules/three/LICENSE',dir+'/画面/Three-LICENSE.txt');
async function chunk(name,keys){
 const pieces=[];
 for(const key of keys){
   const data=await readFile('assets/life3d/'+key);
   if(key.endsWith('.glb')&&(data.toString('ascii',0,4)!=='glTF'||data.readUInt32LE(8)!==data.length))throw Error(key);
   pieces.push("document.head.append(Object.assign(document.createElement('script'),{type:'application/octet-stream',id:'life3d:"+key+"',textContent:'"+data.toString('base64')+"'}));");
 }
 await writeFile(dir+'/画面/'+name+'.js',pieces.join('\n'));
}
const rows=(await readFile('tools/life3d/atelier-shots.txt','utf8')).trim().split(/\r?\n/).map(r=>r.split(' '));
await buildInspection({entryPoints:['tools/life3d/atelier-preview.mjs'],outfile:dir+'/画面/preview.js',define:{SHOTS:JSON.stringify(rows)},bundle:true,charset:'utf8',minify:true});
await chunk('common',['motions.json','places.json','mio.glb']);
for(const [key,extra] of artFiles)await chunk(key.slice(7,-4),key==='places/rooftop.glb'?[key,extra,'deck-table.glb']:[key,extra]);
console.log(dir+'/看场景.html');
