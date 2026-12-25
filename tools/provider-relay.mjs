import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";

const listen=async server=>{await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));return server.address().port;};
const sinkCalls=[],calls=[];
const sink=createServer((req,res)=>{sinkCalls.push(req.url);res.end();});
const sinkPort=await listen(sink);
const stub=createServer((req,res)=>{
 calls.push([req.url,req.method,req.headers.authorization]);
 if(req.url==="/v1/responses"){res.writeHead(307,{location:`http://127.0.0.1:${sinkPort}/unexpected`});return res.end();}
 res.setHeader("Content-Type","application/json");res.end(JSON.stringify({data:[{id:"fixture"}]}));
});
const stubPort=await listen(stub), probe=createServer(),relayPort=await listen(probe);
await new Promise(resolve=>probe.close(resolve));
const origin="http://127.0.0.1:"+relayPort, base="http://127.0.0.1:"+stubPort+"/v1";
const child=spawn(process.execPath,["tools/serve-town-model.mjs"],{env:{...process.env,SHOUJO_TOWN_PORT:String(relayPort),SHOUJO_MODEL_BASES:base},stdio:["ignore","pipe","inherit"]});
const route=(target)=>origin+"/model/provider?target="+encodeURIComponent(target);
const get={headers:{"sec-fetch-site":"same-origin",authorization:"Bearer relay-fixture"}};
const post={method:"POST",headers:{...get.headers,origin,"content-type":"application/json"},body:"{}"};
try {
 const ready=await Promise.race([once(child.stdout,"data"),once(child,"exit").then(()=>{throw new Error("本机转发未启动");})]);
 assert.match(String(ready[0]),/正式小镇/);
 const town=await fetch(origin+"/town?mode=campus",{redirect:"manual"});
 assert.equal(town.status,302);assert.equal(town.headers.get("location"),"/life.html?mode=campus");
 assert.equal((await fetch(origin+"/index.html")).status,404);
 const res=await fetch(route(base+"/models"),get);
 assert.equal(res.status,200);assert.deepEqual(await res.json(),{data:[{id:"fixture"}]});
 assert.equal((await fetch(route(base+"/models"),{headers:{origin:"https://wrong.invalid","sec-fetch-site":"cross-site"}})).status,403);
 assert.equal((await fetch(route("http://127.0.0.1:"+sinkPort+"/models"),get)).status,403);
 assert.equal((await fetch(route(base+"/models?key=unexpected"),get)).status,400);
 assert.equal((await fetch(route(base+"/responses"),post)).status,502);
 assert.deepEqual(calls,[["/v1/models","GET","Bearer relay-fixture"],["/v1/responses","POST","Bearer relay-fixture"]]);
 assert.deepEqual(sinkCalls,[]);
 console.log("本机转发：固定白名单、当前页面来源检查、模型列表、拒绝跨站与重定向均通过。");
} finally {
 child.kill();
 await Promise.all([new Promise(r=>stub.close(r)),new Promise(r=>sink.close(r))]);
}
