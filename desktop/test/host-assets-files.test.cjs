'use strict';
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs/promises");
const {join,resolve}=require("node:path");
const {createHash}=require("node:crypto");
const {HOME,gameDocument,resourceName,validateManifest,createAssetHandler}=require("../host-assets.cjs");
const {safeDestination,suggestedName,createFileHost,validateText}=require("../host-files.cjs");
const {readBoundedFile}=require("../host-read.cjs");

const scratch=async()=> (await import("../storage.mjs")).temporary("host-files-");
const manifest=(name,bytes)=>({version:1,files:{[name]:{
  size:Buffer.byteLength(bytes),kind:name.endsWith(".glb")?"models":"config",
  sha256:createHash("sha256").update(bytes).digest("hex")
}}});

function requests(root) {
  const serve=createAssetHandler(root,root);
  return (path,{method="GET",range}={})=>serve(new Request(new URL(path,HOME),{
    method,headers:range?{Range:"bytes="+range}:{}
  }));
}

test("only the shipped document, meter and canonical asset paths can be resolved",()=>{
  for(const query of ["","?meter","?meter=1","#archive"])assert.ok(gameDocument(HOME+query));
  for(const url of [HOME+"?meter=2","https://provider.example/index.html","shoujo://game/game.js"])
    assert.equal(gameDocument(url),false);
  assert.equal(resourceName("shoujo://game/content/cg/%E6%A0%A1%E5%9B%AD%20A.png"),"content/cg/校园 A.png");
  for(const file of ["../game.js","shared%2fthumb.png","NUL.png","%ZZ","dir/../entry.json"]){
    assert.equal(resourceName("shoujo://game/"+file),null);
  }
  for(const name of ["content/script.js","diary-mio.png","manifest.json","main.cjs"])
    assert.throws(()=>validateManifest(manifest(name,"text")));
});

test("shell opens without a manifest, but neighboring files remain off limits",async()=>{
  await using dir=await scratch();
  const get=requests(dir.path);
  for(const [file,mime] of [["index.html","text/html"],["JasonHandwriting1.woff2","font/woff2"],
    ["diary-mio.png","image/png"],["town-worker.js","text/javascript"]]){
    await fs.writeFile(join(dir.path,file),"local:"+file);
    const r=await get(file);
    assert.equal(r.status,200);
    assert.equal(await r.text(),"local:"+file);
    assert.equal(r.headers.get("Content-Type").split(";")[0],mime);
    assert.equal(r.headers.get("X-Content-Type-Options"),"nosniff");
    const csp=r.headers.get("Content-Security-Policy");
    for(const directive of ["script-src 'self'","font-src 'self'","worker-src shoujo://game/town-worker.js","frame-src 'none'"])
      assert.ok(csp.split("; ").includes(directive));
  }
  for(const file of ["other.woff2","other.png","main.cjs","mio.glb"]){
    await fs.writeFile(join(dir.path,file),"non-inventory");
    assert.equal((await get(file)).status,404);
  }
  assert.equal((await get(HOME,{method:"POST"})).status,405);
});

test("concurrent reads can recover after a missing or damaged manifest; changes invalidate prior verification",async()=>{
  await using dir=await scratch();
  const get=requests(dir.path),name="current.json",body='{"now":1}';
  const file=join(dir.path,name);
  await fs.writeFile(file,body);
  for(const [inventory,status] of [[null,404],[{},404],[manifest(name,body),200]]){
    if(inventory)await fs.writeFile(join(dir.path,"manifest.json"),JSON.stringify(inventory));
    const responses=await Promise.all([get(name),get(name)]);
    for(const response of responses){
      assert.equal(response.status,status);
      assert.equal(await response.text(),status===200?body:"");
    }
  }
  for(const content of ['{"now":2}',"{}"]){
    await fs.writeFile(file,content);await fs.utimes(file,123456,123456);
    assert.equal((await get(name)).status,422);
  }
});

test("cancel, resume across a stream block, and read complete model bytes without changing content",async()=>{
  await using dir=await scratch();
  const get=requests(dir.path),block=1<<20,name="town.glb",bytes=Buffer.alloc(8*block+27,127);
  bytes.write("sample",block-2);bytes.write("end",bytes.length-3);
  await fs.writeFile(join(dir.path,name),bytes);
  await fs.writeFile(join(dir.path,"manifest.json"),JSON.stringify(manifest(name,bytes)));
  const reader=(await get(name)).body.getReader();
  assert.equal((await reader.read()).done,false);
  await reader.cancel();
  const head=await get(name,{method:"HEAD"});
  assert.equal(+head.headers.get("Content-Length"),bytes.length);assert.equal(head.body,null);
  for(const [range,text,start] of [["1048574-1048579","sample",block-2],["-3","end",bytes.length-3],[bytes.length-3+"-","end",bytes.length-3]]){
    const r=await get(name,{range});
    assert.equal(r.status,206);
    assert.equal(r.headers.get("Content-Range"),"bytes "+start+"-"+(start+text.length-1)+"/"+bytes.length);
    assert.equal(await r.text(),text);
  }
  for(const range of ["-0","4-3","1-9,14-20",bytes.length+"-"]){
    const r=await get(name,{range});assert.equal(r.status,416);
    assert.equal(r.headers.get("Content-Range"),"bytes */"+bytes.length);
  }
  const full=await get(name);assert.equal(full.status,200);
  assert.deepEqual(Buffer.from(await full.arrayBuffer()),bytes);
});

for(const [lengths,size,error] of [[[1,3,1,2],7,null],[[2,0],7,/不完整/],[[3,4],8,/已改变/]]){
  test("bounded native read: "+lengths.join("+")+" bytes; final size "+size,async t=>{
    const bytes=Buffer.from("fixture"),chunks=[...lengths];
    let calls=0,released=0;
    t.mock.method(fs,"open",async()=>({
      stat:async()=>({isFile:()=>true,size:calls++?size:bytes.length}),
      async read(buffer,start,remaining,offset){
        assert.equal(offset,start);assert.equal(remaining,bytes.length-start);
        const n=chunks.shift();
        bytes.copy(buffer,start,offset,offset+n);
        return {bytesRead:n};
      },
      async close(){released++;}
    }));
    const request=readBoundedFile("fixture",bytes.length);
    if(error)await assert.rejects(request,error);else assert.deepEqual(await request,bytes);
    assert.equal(released,1);assert.deepEqual(chunks,[]);
  });
}

test("JSON suggestions and local destinations share Windows device restrictions",()=>{
  for(const name of ["con .json","NUL.txt.json","PRN.JSON","aux.json","LPT1.json","com².json","bad:name.json"]){
    assert.equal(suggestedName(name),"少女计划-手动导出.json");
    assert.equal(safeDestination(resolve(name)),false);
  }
  for(const root of ["//","\\\\","\\/","/\\"])assert.equal(safeDestination(root+"server/share/save.json"),false);
  for(const name of ["朝仓 澪.JSON","某日的笔记.json","小镇.json"]){
    assert.equal(suggestedName(name),name);
    assert.ok(safeDestination(resolve(name)));
  }
  for(const candidate of ["not-json","null","[]","true"])assert.throws(()=>validateText(candidate));
});

test("a close abandons only the picker; its stale answer cannot write or release a new picker",async()=>{
  await using dir=await scratch();
  const pending=Promise.withResolvers(),filePath=join(dir.path,"cancelled.json");
  const host=createFileHost({showSaveDialog:()=>pending.promise},()=>({isDestroyed:()=>false}));
  const write=host.exportJson({name:"title.json",text:"{}"});
  assert.equal(host.pendingExport(),write);
  await assert.rejects(host.importJson(),/当前文件选择/);
  host.cancelSelection();assert.equal(await write,false);
  await assert.rejects(host.importJson(),/当前文件选择/);
  pending.resolve({filePath,canceled:false});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(host.pendingExport(),undefined);
  assert.deepEqual(await fs.readdir(dir.path),[]);
});

test("picker is the sole authority for manual export and import; refusal preserves the existing file",async()=>{
  await using dir=await scratch();
  const original=join(dir.path,"picked.json"),prior='{"prior":true}',data={name:"",text:'{"day":4}'};
  await fs.writeFile(original,prior);
  let canceled=true,selection=original,opens=0;
  const host=createFileHost({
    async showOpenDialog(){return {canceled,filePaths:[selection]};},
    async showSaveDialog(_,options){
      opens++;
      assert.equal(options.defaultPath,"少女计划-手动导出.json");
      assert.ok(options.properties.includes("showOverwriteConfirmation"));
      return {canceled,filePath:selection};
    }
  },()=>({isDestroyed:()=>false}));
  await assert.rejects(host.exportJson({...data,path:original}));
  assert.equal(opens,0);
  assert.equal(await host.exportJson(data),false);assert.equal(await host.importJson(),null);
  canceled=false;selection=join(dir.path,"wrong.txt");
  await assert.rejects(host.exportJson(data));await assert.rejects(host.importJson());
  assert.equal(await fs.readFile(original,"utf8"),prior);
  selection=original;
  assert.ok(await host.exportJson(data));assert.equal(await host.importJson(),data.text);
  assert.deepEqual(await fs.readdir(dir.path),["picked.json"]);
  for(const malformed of ["not-json",Buffer.from([123,34,255,34,58,49,125])]){
    await fs.writeFile(original,malformed);await assert.rejects(host.importJson());
  }
});
