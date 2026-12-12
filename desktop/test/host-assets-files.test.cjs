'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {createHash}=require('node:crypto');
const {HOME,createAssetHandler,validateManifest,gameDocument,resourceName}=require('../host-assets.cjs');
const {createFileHost,suggestedName,validateText}=require('../host-files.cjs');
const temp=async t=>{const dir=await fs.mkdtemp(path.join(os.tmpdir(),'shoujo-host-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));return dir;};
const digest=b=>createHash('sha256').update(b).digest('hex');
test('stable game document and manifest only, with no executable content or ambiguous names',()=>{
  assert.ok(gameDocument(HOME));assert.ok(gameDocument(HOME+'?meter'));assert.ok(!gameDocument('https://provider.example/index.html'));
  assert.equal(resourceName('shoujo://game/content/cg/%E6%A0%A1%E5%9B%AD%20A.png'),'content/cg/校园 A.png');
  assert.equal(resourceName('shoujo://game/../game.js'),null);
  assert.throws(()=>validateManifest({version:1,files:{'content/script.js':{size:1,kind:'config',sha256:digest('1')}}}));
});
test('shell independent of resource availability; missing and non-inventory files are not served',async t=>{
  const root=await temp(t);await fs.writeFile(path.join(root,'index.html'),'<title>Fixture</title>');
  const h=createAssetHandler(root,path.join(root,'absent'));
  const res=await h(new Request(HOME));assert.equal(res.status,200);assert.match(await res.text(),/Fixture/);
  assert.doesNotMatch(res.headers.get('Content-Security-Policy'),/script-src[^;]*unsafe-inline/);
  assert.match(res.headers.get('Content-Security-Policy'),/font-src 'self';/);
  await fs.writeFile(path.join(root,'JasonHandwriting1.woff2'),'wOF2');
  const ink=await h(new Request('shoujo://game/JasonHandwriting1.woff2'));
  assert.equal(ink.headers.get('Content-Type'),'font/woff2');assert.equal(await ink.text(),'wOF2');
  assert.equal((await h(new Request('shoujo://game/other.woff2'))).status,404);
  assert.equal((await h(new Request('shoujo://game/life3d/mio.glb'))).status,404);
  assert.equal((await h(new Request('shoujo://game/main.cjs'))).status,404);
  assert.equal((await h(new Request(HOME,{method:'POST'}))).status,405);
});
test('verified assets stream full or ranged bytes; corruption is not served',async t=>{
  const root=await temp(t),asset='life3d/model.glb',assetPath=path.join(root,asset);
  await fs.mkdir(path.dirname(assetPath));await fs.writeFile(assetPath,'fixture-model');
  const entry={kind:'models',size:13,sha256:digest('fixture-model')};
  await fs.writeFile(path.join(root,'manifest.json'),JSON.stringify({version:1,files:{[asset]:entry}}));
  const h=createAssetHandler(root,root),url='shoujo://game/'+asset;
  const order=await h(new Request(url));assert.equal(order.status,200);assert.equal(await order.text(),'fixture-model');
  const partial=await h(new Request(url,{headers:{Range:'bytes=8-12'}}));assert.equal(partial.status,206);
  assert.equal(partial.headers.get('Content-Range'),'bytes 8-12/13');assert.equal(await partial.text(),'model');
  const head=await h(new Request(url,{method:'HEAD'}));assert.equal(head.headers.get('Content-Length'),'13');assert.equal(await head.text(),'');
  assert.equal((await h(new Request(url,{headers:{Range:'bytes=100-200'}}))).status,416);
  await fs.writeFile(assetPath,'fixture-other');await fs.utimes(assetPath,123456,123456);
  assert.equal((await h(new Request(url))).status,422);
});
test('manual file operations use native-picked JSON only, handle cancel, preserve old file on refusal',async t=>{
  const root=await temp(t),selected=path.join(root,'picked.json');
  await fs.writeFile(selected,'{"old":true}');
  let cancel=false,choice=selected;
  const host=createFileHost({showSaveDialog:async(_,o)=>{assert.equal(o.defaultPath,'少女计划-手动导出.json');return {canceled:cancel,filePath:choice};},
    showOpenDialog:async()=>({canceled:cancel,filePaths:[choice]})},()=>({isDestroyed:()=>false}));
  assert.equal(suggestedName('小镇.json'),'小镇.json');assert.throws(()=>validateText('not-json'));
  cancel=true;assert.equal(await host.exportJson({name:'',text:'{"new":true}'}),false);
  assert.equal(await host.importJson(),null);
  cancel=false;choice=path.join(root,'notes.txt');
  await assert.rejects(host.exportJson({name:'',text:'{"new":true}'}));assert.equal(await fs.readFile(selected,'utf8'),'{"old":true}');
  choice=selected;assert.equal(await host.exportJson({name:'',text:'{"new":true}'}),true);
  assert.equal(await host.importJson(),'{"new":true}');
  assert.deepEqual(await fs.readdir(root),['picked.json']);
  await fs.writeFile(selected,'not json');await assert.rejects(host.importJson());
});
