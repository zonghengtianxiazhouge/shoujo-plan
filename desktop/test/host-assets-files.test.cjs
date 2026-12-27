'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {createHash}=require('node:crypto');
const {HOME,createAssetHandler,validateManifest,gameDocument,resourceName}=require('../host-assets.cjs');
const {createFileHost,safeDestination,suggestedName,validateText}=require('../host-files.cjs');
const {readBoundedFile}=require('../host-read.cjs');
const temp=async t=>{const dir=await fs.mkdtemp(path.join(os.tmpdir(),'shoujo-host-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));return dir;};
const digest=b=>createHash('sha256').update(b).digest('hex');
test('large model stream preserves data, cross-block ranges and cancellation',async t=>{
  const root=await temp(t),file='large.glb',data=Buffer.alloc(8*1024*1024+27,127);
  data.write('sample',1024*1024-2);
  await fs.writeFile(path.join(root,file),data);
  const entry={kind:'models',size:data.length,sha256:digest(data)};
  await fs.writeFile(path.join(root,'manifest.json'),JSON.stringify({version:1,files:{[file]:entry}}));
  const read=createAssetHandler(root,root),url='shoujo://game/'+file;
  const first=await read(new Request(url));
  assert.equal(first.status,200);await first.body.cancel();
  const part=await read(new Request(url,{headers:{Range:'bytes=1048574-1048579'}}));
  assert.equal(part.status,206);assert.equal(await part.text(),'sample');
  assert.deepEqual(Buffer.from(await (await read(new Request(url))).arrayBuffer()),data);
});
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
  await fs.writeFile(path.join(root,'diary-mio.png'),'fixture-sketch');
  const sketch=await h(new Request('shoujo://game/diary-mio.png'));
  assert.equal(sketch.headers.get('Content-Type'),'image/png');assert.equal(await sketch.text(),'fixture-sketch');
  assert.equal((await h(new Request('shoujo://game/other.png'))).status,404);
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
test('missing or invalid inventory is retried; one repaired manifest serves concurrent reads',async t=>{
  const root=await temp(t),file=path.join(root,'manifest.json'),asset='scene.json';
  const h=createAssetHandler(root,root),read=()=>h(new Request('shoujo://game/'+asset));
  await fs.writeFile(path.join(root,asset),'{}');
  assert.deepEqual((await Promise.all([read(),read()])).map(r=>r.status),[404,404]);
  await fs.writeFile(file,'{}');
  assert.equal((await read()).status,404);
  await fs.writeFile(file,JSON.stringify({version:1,files:{[asset]:{size:2,kind:'config',sha256:digest('{}')}}}));
  assert.deepEqual(await Promise.all([read(),read()].map(async r=>(await r).text())),['{}','{}']);
});
test('bounded reads drain short chunks and reject early EOF or growth',async t=>{
  const data=Buffer.from('fixture'), released=[];
  let mode='short';
  t.mock.method(fs,'open',async()=>({
    stat:async()=>({isFile:()=>true,size:data.length+(mode==='grown'?1:0)}),
    read:async(buf,offset,length,pos)=>{
      assert.equal(pos,offset);
      const n=mode==='eof'?0:Math.min(2,length);
      data.copy(buf,offset,pos,pos+n);
      if(mode==='grow')mode='grown';
      return {bytesRead:n};
    },
    close:async()=>released.push(mode),
  }));
  assert.deepEqual(await readBoundedFile('fixture',data.length),data);
  mode='eof';await assert.rejects(readBoundedFile('fixture',data.length),/不完整/);
  mode='grow';await assert.rejects(readBoundedFile('fixture',data.length),/已改变/);
  assert.deepEqual(released,['short','eof','grown']);
});
test('manual file suggestions and destinations use the same local filename rules',()=>{
  const root=path.resolve(os.tmpdir()),fallback='少女计划-手动导出.json';
  for(const name of ['con .json','NUL.txt.json','PRN.JSON','aux.json','LPT1.json','bad:name.json']){
    assert.equal(suggestedName(name),fallback);
    assert.equal(safeDestination(path.join(root,name)),false);
  }
  for(const prefix of ['//','\\\\','\\/','/\\'])assert.equal(safeDestination(prefix+'server/share/save.json'),false);
  assert.ok(safeDestination(path.join(root,'朝仓 澪.JSON')));
  assert.equal(suggestedName('某日的笔记.json'),'某日的笔记.json');
});
test('a cancelled picker cannot export after the game resumes',async t=>{
  const root=await temp(t),filePath=path.join(root,'chosen.json');
  const native=Promise.withResolvers();
  const host=createFileHost({showSaveDialog:()=>native.promise},()=>({isDestroyed:()=>false}));
  const pending=host.exportJson({name:'day.json',text:'{}'});
  host.cancelSelection();
  assert.equal(await pending,false);
  native.resolve({canceled:false,filePath});
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(await fs.readdir(root),[]);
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
