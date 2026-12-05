'use strict';
// Reuse the exact checked, range-aware byte reader, behind a narrower G1 route.
const {createAssetHandler,resourceName}=require('./host-assets.cjs');
const path=require('node:path');
const {readFile}=require('node:fs/promises');
const {shaderName}=require('./author-shaders.cjs');
const ORIGIN='g1-preview://author';
const HOME=ORIGIN+'/index.html';
const PLAYER=new Set(['play.html','play-alternate.html']);
const CORE="g1-cubism-local/live2dcubismcore.min.js";
const SHELL=new Set([...PLAYER,'index.html','game.js','game.css','content/story/author-pack.json']);
const GLB=new Set(['life3d/mio.glb','life3d/characters/rina/rigged.glb']);
const MEDIA=/^content\/(?:portraits|backgrounds|cg)\/.+\.(?:png|jpe?g|webp|avif)$|^content\/(?:bgm|sound|voice)\/.+\.(?:wav|ogg|mp3|m4a)$/i;
const CSP="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob:; media-src 'self'; "+
  "connect-src 'self' blob:; frame-src 'none'; worker-src 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'";
function localResource(url) {
  if(typeof url!=='string'||!url.startsWith(ORIGIN+'/')||/[?#]/.test(url))return null;
  const name=resourceName('shoujo://game'+url.slice(ORIGIN.length));
  return name&&(SHELL.has(name)||name===CORE||GLB.has(name)||MEDIA.test(name)||/^content\/live2d\/.+\.(?:moc3|json|png|webp)$/i.test(name)||shaderName(name))?name:null;
}
const allLocal=url=>!!localResource(url)||(typeof url==='string'&&url.startsWith('blob:'+ORIGIN+'/'));
function authorHandler(root,assetRoot=path.join(root,'assets')){
  const serve=createAssetHandler(path.join(root,'renderer'),assetRoot);
  return async r=>{
    if(r.method!=='GET'&&r.method!=='HEAD')return new Response(null,{status:405});
    const key=localResource(r.url);if(!key)return new Response(null,{status:404});
    if(PLAYER.has(key)){
      try{const bytes=await readFile(path.join(root,'renderer','play.html'));return new Response(r.method==='HEAD'?null:bytes,{headers:{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':CSP,'X-Content-Type-Options':'nosniff','Cache-Control':'no-store'}});}
      catch{return new Response(null,{status:404});}
    }
    if(key===CORE){
      try{const bytes=await readFile(path.join(root,'renderer','locked-runtime','live2dcubismcore.min.js'));return new Response(r.method==='HEAD'?null:bytes,{headers:{'Content-Type':'text/javascript; charset=utf-8','Content-Security-Policy':CSP,'X-Content-Type-Options':'nosniff','Cache-Control':'no-store'}});}
      catch{return new Response(null,{status:404});}
    }
    const shader=shaderName(key);
    if(shader){
      try{const bytes=await readFile(path.join(root,'renderer','locked-shaders',shader));return new Response(r.method==='HEAD'?null:bytes,{headers:{'Content-Type':'text/plain','Content-Security-Policy':CSP,'X-Content-Type-Options':'nosniff','Cache-Control':'no-store'}});}
      catch{return new Response(null,{status:404});}
    }
    const reply=await serve(new Request('shoujo://game'+r.url.slice(ORIGIN.length),{method:r.method,headers:r.headers}));
    const headers=new Headers(reply.headers);
    headers.set('Content-Security-Policy',CSP);
    headers.set('X-Content-Type-Options','nosniff');
    headers.set('Cache-Control','no-store');
    return new Response(reply.body,{status:reply.status,headers});
  };
}
module.exports={ORIGIN,HOME,allLocal,authorHandler};
