import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const port=Number(process.env.SHOUJO_TOWN_PORT??4176);
if(!Number.isInteger(port)||port<1024||port>65535)throw new Error("SHOUJO_TOWN_PORT 必须在 1024–65535");
const origin="http://127.0.0.1:"+port;
const page=await readFile(fileURLToPath(new URL("../dist/index.html",import.meta.url)));

createServer(async(req,res)=>{
  const end=(code,body="")=>{res.writeHead(code,{"Cache-Control":"no-store","Content-Type":"text/plain; charset=utf-8"});res.end(body);};
  if(req.headers.host!=="127.0.0.1:"+port)return end(403);
  if(req.method==="GET"&&req.url==="/town"){
    res.writeHead(200,{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"});
    return res.end(page);
  }
  if(req.method!=="POST"||req.url!=="/model/chat/completions")return end(404);
  if(req.headers.origin!==origin||req.headers["content-type"]!=="application/json"||
     !/^Bearer [!-~]+$/.test(req.headers.authorization??""))return end(403);
  try {
    const chunks=[];let length=0;
    for await(const chunk of req){
      length+=chunk.length;
      if(length>64*1024)return end(413);
      chunks.push(chunk);
    }
    const upstream=await fetch("https://api.deepseek.com/chat/completions",{
      method:"POST",redirect:"error",signal:AbortSignal.timeout(42_000),
      headers:{"Content-Type":"application/json","Authorization":req.headers.authorization},
      body:Buffer.concat(chunks),
    });
    if(!upstream.ok)return end(upstream.status);
    const reader=upstream.body.getReader(), reply=[];length=0;
    for(;;){
      const chunk=await reader.read();
      if(chunk.done)break;
      length+=chunk.value.length;
      if(length>128*1024){await reader.cancel();return end(502);}
      reply.push(Buffer.from(chunk.value));
    }
    res.writeHead(200,{"Content-Type":"application/json","Cache-Control":"no-store"});
    res.end(Buffer.concat(reply));
  } catch { end(502,"模型网络不可用或超时"); }
}).listen(port,"127.0.0.1",()=>console.log("少女计划 · 正式小镇："+origin+"/town"));
