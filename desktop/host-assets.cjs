'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {Readable} = require('node:stream');

const HOME = 'shoujo://game/index.html';
const SHELL = new Map([['index.html','text/html; charset=utf-8'],['game.js','text/javascript; charset=utf-8'],['town-worker.js','text/javascript; charset=utf-8'],
  ['game.css','text/css; charset=utf-8'],['JasonHandwriting1.woff2','font/woff2'],['diary-mio.png','image/png']]);
const TYPES = new Map(Object.entries({
  '.json':'application/json', '.glb':'model/gltf-binary', '.gltf':'model/gltf+json',
  '.bin':'application/octet-stream','.moc3':'application/octet-stream','.ktx2':'image/ktx2',
  '.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.avif':'image/avif',
  '.ogg':'audio/ogg','.wav':'audio/wav','.mp3':'audio/mpeg','.m4a':'audio/mp4','.mp4':'video/mp4','.webm':'video/webm'
}));
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "+
  "connect-src 'self' blob:; media-src 'self' blob:; font-src 'self'; object-src 'none'; frame-src 'none'; "+
  "worker-src shoujo://game/town-worker.js; frame-ancestors 'none'; form-action 'none'; base-uri 'none'";
const MAX_ASSET = 512*1024*1024;
function safeParts(s) {
  return typeof s === 'string' && s.length <= 400 && s.split('/').every(p=>
    /^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u.test(p) && !/[. ]$/.test(p) && !/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(p));
}
function gameDocument(value) {
  // The only optional flag is the shipped read-only frame meter.
  return typeof value==='string' && [HOME, HOME+'?meter', HOME+'?meter=1'].includes(value.split('#')[0]);
}
function resourceName(raw) {
  if (gameDocument(raw)) return 'index.html';
  if (typeof raw !== 'string' || !raw.startsWith('shoujo://game/')) return null;
  const encoded = raw.slice('shoujo://game/'.length);
  if (/%(?:2f|5c)/i.test(encoded)) return null;
  try { const name=decodeURIComponent(encoded); return safeParts(name) ? name : null; }
  catch { return null; }
}
function validateManifest(value) {
  if (value?.version !== 1 || !value.files || typeof value.files !== 'object' || Array.isArray(value.files)) throw Error();
  const entries=Object.entries(value.files), files = new Map();
  if (entries.length > 10000) throw Error();
  for (const [name,f] of entries) {
    if (!safeParts(name) || SHELL.has(name) || name === 'manifest.json' || !TYPES.has(path.extname(name).toLowerCase()) ||
      typeof f?.kind !== 'string' || !Number.isSafeInteger(f.size) || f.size < 1 || f.size > MAX_ASSET ||
      !/^[a-f0-9]{64}$/.test(f.sha256)) throw Error('资源清单无效');
    files.set(name,{size:f.size,sha256:f.sha256,...(f.fromPlayer===true?{fromPlayer:true}:{})});
  }
  return files;
}
const reply = status => new Response(null,{status,headers:{'Cache-Control':'no-store'}});
const common = (mime,size) => ({'Content-Type':mime,'Content-Length':String(size),
  'Content-Security-Policy':CSP,'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
  'Cross-Origin-Resource-Policy':'same-origin','Cache-Control':'no-store'});

async function manifestOf(root) {
  const file = await fs.open(path.join(root,'manifest.json'),'r');
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > 2*1024*1024) throw Error();
    return validateManifest(JSON.parse(await file.readFile('utf8')));
  } finally { await file.close(); }
}
function span(value,size) {
  if (value === null) return [0,size-1];
  const m = /^bytes=(\d*)-(\d*)$/.exec(value);
  if (!m || !(m[1] || m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0,size-Number(m[2]));
  const end = !m[1] || !m[2] ? size-1 : Math.min(size-1,Number(m[2]));
  return [start,end].every(Number.isSafeInteger) && start>=0 && end>=start && start<size ? [start,end]:null;
}

function createAssetHandler(rendererRoot,assetRoot,developmentAssets) {
  let manifest;
  const verified = new Map();
  return async request => {
    const name=resourceName(request.url);
    if (request.method !== 'GET' && request.method !== 'HEAD') return reply(405);
    if (!name) return reply(404);
    try {
      if (SHELL.has(name)) {
        // Literal shell allowlist. Only dev builds read the two unchanged
        // media files from source. A release always uses its own app.asar.
        const direct=developmentAssets&&(name==='JasonHandwriting1.woff2'||name==='diary-mio.png');
        const bytes=await fs.readFile(path.join(direct?path.resolve(developmentAssets,'../src/player'):rendererRoot,name));
        return new Response(request.method==='HEAD'?null:bytes,{headers:common(SHELL.get(name),bytes.length)});
      }
      // Missing/unusable assets never prevent the text shell from opening.
      manifest ??= manifestOf(assetRoot).catch(error=>{manifest=undefined;throw error;});
      const entry=(await manifest).get(name);
      if (!entry) return reply(404);
      // Only a non-packaged host supplies this root. The renderer cannot
      // choose it, and the manifest, containment and digest checks still apply.
      const direct=developmentAssets && name!=='life3d/places.json';
      if (direct && !name.startsWith('life3d/') && !name.startsWith('content/')) return reply(404);
      const shared=direct&&entry.fromPlayer;
      if(shared&&!/^life3d\/[a-z][a-z-]*\.(glb|bin)$/.test(name))return reply(404);
      const base=shared?path.resolve(developmentAssets,'../desktop/release/win-unpacked/resources/game-assets')
        :direct?developmentAssets:assetRoot;
      const root=await fs.realpath(base);
      if(shared&&path.relative(base,root))return reply(404);
      const actual=await fs.realpath(path.join(root,direct?name.replace(/^content\//,'game-content/'):name));
      const relative=path.relative(root,actual);
      if (path.isAbsolute(relative) || relative === '..' || relative.startsWith('..'+path.sep)) return reply(404);
      let file=await fs.open(actual,'r');
      try {
        const st=await file.stat();
        if (!st.isFile() || st.size!==entry.size) return reply(422);
        const tag=[st.dev,st.ino,st.size,st.mtimeMs,st.ctimeMs].join(':');
        // Large GLBs cross the filesystem and the renderer stream once each.
        // Read in larger units, but keep the Web stream queue in chunks, not
        // a full file's worth of eagerly buffered data.
        const highWaterMark=st.size>=8*1024*1024 ? 1024*1024 : 64*1024;
        if (verified.get(name)!==tag) {
          const hash=createHash('sha256');
          for await (const chunk of file.createReadStream({autoClose:false,start:0,end:st.size-1,highWaterMark})) hash.update(chunk);
          if (hash.digest('hex') !== entry.sha256) return reply(422);
          verified.set(name,tag);
        }
        const range=request.headers.get('range'), bounds=span(range,st.size);
        if (!bounds) return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+st.size}});
        const [start,end]=bounds;
        const headers=common(TYPES.get(path.extname(name).toLowerCase()),end-start+1);
        headers['Accept-Ranges']='bytes';
        if (range) headers['Content-Range']='bytes '+start+'-'+end+'/'+st.size;
        const body=request.method==='HEAD' ? null : Readable.toWeb(
          file.createReadStream({start,end,autoClose:true,highWaterMark}),
          {strategy:{highWaterMark:2}}
        );
        if (body) file=null; // ownership passed to stream; cancel/error closes the descriptor.
        return new Response(body,{status:range?206:200,headers});
      } finally { if (file) await file.close(); }
    } catch { return reply(404); }
  };
}
module.exports = {HOME,gameDocument,resourceName,validateManifest,createAssetHandler,CSP};
