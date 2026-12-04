import assert from "node:assert/strict";
import {createServer} from "node:http";
import {mkdir,readFile} from "node:fs/promises";
import {resolve,join,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {pins} from "./pins.mjs";
import {game} from "./game.mjs";
import {luna,logAt} from "./service.mjs";
const [r24,r25,mode,outArg,portArg]=process.argv.slice(2);
assert.ok(r24&&r25&&["demo","live"].includes(mode)&&outArg,
  "node server.mjs <固定#62> <固定#64> demo|live <local 新目录> [端口 42752]");
const here=fileURLToPath(new URL(".",import.meta.url)), out=resolve(outArg);
const port=Number(portArg??42752);
assert.ok(out.startsWith(resolve(here,"local")+sep)&&Number.isSafeInteger(port)&&port>=1024&&port<=65535);
assert.ok(mode!=="live"||process.env.OPENAI_API_KEY,"真实试玩需要本机已配置 OPENAI_API_KEY");
const b=await pins(r24,r25);
await mkdir(resolve(here,"local"),{recursive:true});await mkdir(out);
const log=logAt(out);
const demo={
  async call(id,stage,body,binding){
    const value=stage==="understand"?{scope:"personal",items:[]}:
      stage==="audit"||stage==="recheck"?{checks:[]}:
      body.input[0].content.startsWith("你是朝仓澪。\n")?{text:"嗯，我在听。"}:{say:"嗯，我在听。",refs:[]};
    return {id,stage,binding,raw:JSON.stringify(value),ms:0};
  }
};
const g=game(b,mode==="live"?luna(log):demo,{mock:mode==="demo",log});
const html=await readFile(join(here,"trial.html"),"utf8");
const addr="127.0.0.1:"+port;
async function body(req){
  const chunks=[];let size=0;
  for await(const buf of req){size+=buf.length;assert.ok(size<=8*1024*1024,"请求太大");chunks.push(buf);}
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
const server=createServer(async (q,res)=>{
  const send=(code,data)=>res.writeHead(code,{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}).end(JSON.stringify(data));
  try{
    if(q.headers.host!==addr || q.method==="POST"&&q.headers.origin&&q.headers.origin!=="http://"+addr)
      return send(403,{error:"只接受本机试玩页"});
    if(q.method==="GET"&&q.url==="/")return res.writeHead(200,{"content-type":"text/html; charset=utf-8","cache-control":"no-store"}).end(html);
    if(q.method==="GET"&&q.url==="/state")return send(200,{mode,...g.state()});
    if(q.method==="GET"&&q.url==="/save")return send(200,g.exportSave());
    if(q.method==="POST"&&q.url==="/speak"){
      const i=await body(q);
      const choice=i.choice==="read"?{type:"offer",key:"read"}:undefined;
      return send(200,await g.play(i.text,{arm:i.arm,choice}));
    }
    if(q.method==="POST"&&q.url==="/advance")return send(200,g.advance((await body(q)).minutes));
    if(q.method==="POST"&&q.url==="/restore")return send(200,g.restore(await body(q)));
    return send(404,{error:"没有这个入口"});
  }catch(e){if(!res.headersSent)send(400,{error:e.message});}
});
server.listen(port,"127.0.0.1",()=>console.log("R2.5-B "+mode+"  http://"+addr));
