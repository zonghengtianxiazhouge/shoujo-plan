import sceneCatalog from "../src/presentation/samples/after-school.catalog.json" with {type:"json"};
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { illustratedLayers } from "../src/player/atlas-files.ts";
import { providerPresets } from "../src/adapters/provider-api.ts";

const port=Number(process.env.SHOUJO_TOWN_PORT??4176);
if(!Number.isInteger(port)||port<1024||port>65535)throw new Error("SHOUJO_TOWN_PORT 必须在 1024–65535");
const origin="http://127.0.0.1:"+port;
const page=await readFile(fileURLToPath(new URL("../dist/index.html",import.meta.url)));
const allowed=new Set();
const sceneMedia=new Set(sceneCatalog.assets.filter(a=>a.key.startsWith("content/")).map(a=>a.key));
for(const name of illustratedLayers)sceneMedia.add("life3d/"+name);
const supportedPaths=["models","messages","responses","chat/completions"];
function addBase(value){
  const base=new URL(value);
  if(base.username||base.password||base.search||base.hash||!(base.protocol==="https:"||base.protocol==="http:"&&
    ["localhost","127.0.0.1","[::1]"].includes(base.hostname)))throw new Error("本机转发基础地址不合法");
  base.pathname=base.pathname.replace(/\/+$/,"").replace(/\/(?:chat\/completions|responses|messages|models)$/,"");
  for(const suffix of supportedPaths){
    const destination=new URL(base);
    destination.pathname=base.pathname.replace(/\/+$/,"")+"/"+suffix;
    allowed.add(destination.href);
  }
}
for(const base of ["https://api.deepseek.com/v1",...Object.values(providerPresets).map(p=>p.baseURL),
  ...(process.env.SHOUJO_MODEL_BASES??"").split(",").map(x=>x.trim()).filter(Boolean)])addBase(base);

createServer(async(req,res)=>{
  const end=(code,body="",hint={})=>{res.writeHead(code,{"Cache-Control":"no-store","Content-Type":"text/plain; charset=utf-8",...hint});res.end(body);};
  if(req.headers.host!=="127.0.0.1:"+port)return end(403);
  let request;try{request=new URL(req.url,origin);}catch{return end(400);}
  if(req.method==="GET"&&request.pathname==="/town"){
    res.writeHead(200,{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"});
    return res.end(page);
  }
  // Chromium also requests the origin icon when opening a JSON asset directly.
  if(req.method==="GET"&&request.pathname==="/favicon.ico")return end(204);
  const file=request.pathname.slice(1);
  if(req.method==="GET" && (sceneMedia.has(file) || ["life.html","studio.html","cast.html","inspector.js","stage.css"].includes(file) || /^life3d\/(?:[\w-]+\.json|(?:places\/)?[\w.-]+\.glb|characters\/(?:chinatsu|new_friend|rina)\/rigged\.glb)$/.test(file))){
    try {
      const bytes=await readFile(new URL("../dist/"+file,import.meta.url));
      const mime=file.endsWith(".webp")?"image/webp":file.endsWith(".ogg")?"audio/ogg":file.endsWith(".glb")?"model/gltf-binary":file.endsWith(".json")?"application/json":file.endsWith(".js")?"text/javascript; charset=utf-8":file.endsWith(".css")?"text/css; charset=utf-8":"text/html; charset=utf-8";
      return end(200,bytes,{"Content-Type":mime,"Content-Length":bytes.length,"X-Content-Type-Options":"nosniff"});
    }catch(error){return end(error.code==="ENOENT"?404:500,"3D 资源未就绪，请使用完整试玩包或运行 npm run build:3d。");}
  }
  let target;
  if(req.method==="POST"&&request.pathname==="/model/chat/completions"&&!request.search)
    target=new URL("https://api.deepseek.com/chat/completions");
  else if(request.pathname==="/model/provider"&&request.searchParams.size===1&&request.searchParams.has("target")){
    try{target=new URL(request.searchParams.get("target"));}catch{return end(400);}
  }else return end(404);
  if(req.headers["sec-fetch-site"]!=="same-origin"||
    (req.method==="POST"&&req.headers.origin!==origin)||
    (req.headers.origin!==undefined&&req.headers.origin!==origin))return end(403);
  const reads=target.pathname.endsWith("/models");
  if(req.method!==(reads?"GET":"POST")||target.username||target.password||target.hash)return end(403);
  if(target.search && (!reads || target.searchParams.size>2 ||
    [...target.searchParams].some(([k,v])=>k==="limit"?v!=="100":k!=="after_id"||!v||v.length>192)))return end(400);
  const plain=new URL(target);plain.search="";
  if(!allowed.has(plain.href))return end(403,"",{"X-Shoujo-Relay":"not-configured"});
  const h={};
  for(const name of ["authorization","x-api-key","anthropic-version"]){
    const value=req.headers[name];
    if(value!==undefined){
      if(typeof value!=="string"||value.length>4096||!(name==="authorization"?/^Bearer [!-~]+$/:/^[!-~]+$/).test(value))return end(403);
      h[name]=value;
    }
  }
  if(h.authorization&&h["x-api-key"])return end(403);
  if(!reads&&req.headers["content-type"]!=="application/json")return end(403);
  if(!reads)h["Content-Type"]="application/json";
  try{
    const chunks=[];let length=0;
    if(!reads)for await(const chunk of req){
      length+=chunk.length;if(length>64*1024)return end(413);chunks.push(chunk);
    }
    const upstream=await fetch(target,{method:req.method,redirect:"error",signal:AbortSignal.timeout(42_000),
      headers:h,...(reads?{}:{body:Buffer.concat(chunks)})});
    if(!upstream.ok){void upstream.body?.cancel().catch(()=>{});return end(upstream.status);}
    const reader=upstream.body.getReader(), reply=[], limit=reads?1024*1024:256*1024;length=0;
    for(;;){
      const chunk=await reader.read();if(chunk.done)break;
      length+=chunk.value.length;
      if(length>limit){await reader.cancel();return end(502);}
      reply.push(Buffer.from(chunk.value));
    }
    res.writeHead(200,{"Content-Type":"application/json","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"});
    res.end(Buffer.concat(reply));
  }catch{end(502,"模型网络不可用或超时");}
}).listen(port,"127.0.0.1",()=>{
  console.log("少女计划 · 正式小镇："+origin+"/town");
  if(process.argv.includes("--3d")){
    console.log("生活观察："+origin+"/life.html");
    console.log("动作检片室："+origin+"/studio.html");
    if(process.platform==="win32")spawn("explorer.exe",[origin+"/life.html"]);
  }
});
