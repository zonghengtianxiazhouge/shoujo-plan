import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { build } from "esbuild";
import { chromium } from "playwright-core";

const {outputFiles:[script]}=await build({stdin:{resolveDir:process.cwd(),contents:
  'import {openTownCache} from "./src/adapters/town-cache.ts";globalThis.openTownCache=openTownCache;'},
  write:false,bundle:true,format:"iife"});
const server=createServer((_,response)=>{
  response.writeHead(200,{"Content-Type":"text/html; charset=utf-8"});
  response.end("<!doctype html><script>"+script.text.replace(/<\/script/gi,"<\\/script")+"</script>");
}).listen(0,"127.0.0.1");
await once(server,"listening");
const address=server.address();
const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE});
try {
  const context=await browser.newContext();
  const [a,b]=await Promise.all([context.newPage(),context.newPage()]);
  const url="http://127.0.0.1:"+address.port+"/";
  await Promise.all([a.goto(url),b.goto(url)]);
  await a.evaluate(async()=>{window.seed=await openTownCache("checkpoint");await seed.write('{"history":[]}');});
  const opened=await Promise.all([a,b].map(p=>p.evaluate(async()=>{
    window.store=await openTownCache("checkpoint");return store.read();
  })));
  assert.deepEqual(opened,['{"history":[]}','{"history":[]}']);
  await a.evaluate(async()=>{await store.write('{"history":["澪的新消息"]}');});
  const error=await b.evaluate(async()=>{
    try {await store.write('{"history":[],"advanced":true}');return "";}
    catch(e){return e.constructor.name;}
  });
  assert.equal(error,"TownCacheConflict");
  assert.equal(await a.evaluate(async()=>(await openTownCache("checkpoint")).read()),'{"history":["澪的新消息"]}');
  await a.evaluate(async()=>{await Promise.all([store.write("first"),store.write("next")]);});
  assert.equal(await b.evaluate(async()=>(await openTownCache("checkpoint")).read()),"next");
  console.log("Two same-origin Chromium tabs: stale write aborted, newer checkpoint retained, own queued writes in order.");
} finally {await browser.close();await new Promise(resolve=>server.close(resolve));}
