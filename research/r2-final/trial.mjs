import assert from "node:assert/strict";
import {createServer} from "node:http";
import {mkdir,readFile} from "node:fs/promises";
import {resolve,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {pinned,models,timeline,fromFixture,bodyFor,decode} from "./context.mjs";
import {client} from "./transport.mjs";
import {inspect} from "./audit.mjs";
import {scenes} from "./fixtures.mjs";

const [r26,r25b,r24,r25,mode,outArg,portArg="42760"]=process.argv.slice(2);
assert.ok(["demo","live"].includes(mode)&&outArg);
const b=await pinned(r26,r25b,r24,r25),s=b.service;
const root=resolve(fileURLToPath(new URL("./local/",import.meta.url))),out=resolve(outArg),port=Number(portArg);
assert.ok(out.startsWith(root+sep)&&Number.isInteger(port)&&port>=1024&&port<=65535);
await mkdir(root,{recursive:true});await mkdir(out);
const log=s.logAt(out),call=mode==="live"?client(log):async(id,stage,body)=>({ms:0,raw:stage==="audit"?'{"checks":[]}':
  body.text?'{"text":"嗯，我在听。"}':"嗯，我在听。"});
const games=new Map(),html=await readFile(new URL("./trial.html",import.meta.url),"utf8"),addr="127.0.0.1:"+port;
const origin=env=>games.get(env)??{lane:timeline(),offset:71,busy:false};
const scene=scenes[0];
let n=0;
async function speak(env,session,text){
  assert.ok(!session.busy&&typeof text==="string"&&text.trim()&&[...text].length<=500);
  session.busy=true;
  try{
    const id="free-"+env.toLowerCase()+"-"+(++n), f=fromFixture(b,b.reference.make({...scene,id,offset:session.offset,text}));
    const r=bodyFor(b,f,env,models.L,session.lane), row=await call(id,"actor",r.body);
    session.lane.add("user",text,r.p.at);
    let c=null,error=row.error?.message??null;
    if(!error)try{c=decode(b,env,r.p,row.raw);}catch(e){error=e.message;}
    if(c?.text)session.lane.add("assistant",c.text,r.p.at);
    session.offset+=3;
    const check=c?.text?await inspect(b,call,f,c.text,id,r.prior):null;
    await log("freeplay",{id,env,p:r.p,text,actor:c?.text??null,check,error,actualDelivered:false});
    return {candidate:c,check:check?.status??null,rows:session.lane.rows(),error};
  }finally{session.busy=false;}
}
createServer(async(q,res)=>{
  const send=(status,data)=>res.writeHead(status,{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}).end(JSON.stringify(data));
  try{
    if(q.headers.host!==addr||q.method==="POST"&&q.headers.origin&&q.headers.origin!=="http://"+addr)
      return send(403,{error:"仅接受本机试玩"});
    if(q.method==="GET"&&q.url==="/")return res.writeHead(200,{"content-type":"text/html; charset=utf-8","cache-control":"no-store"}).end(html);
    if(q.method==="GET"&&q.url==="/mode")return send(200,{mode});
    if(q.method!=="POST"||!["/turn","/tomorrow"].includes(q.url))return send(404,{error:"没有这个入口"});
    const parts=[];let size=0;
    for await(const x of q){size+=x.length;assert.ok(size<=4096,"来话太长");parts.push(x);}
    const {env,text}=JSON.parse(Buffer.concat(parts).toString("utf8"));
    assert.ok(["P","G"].includes(env));
    const session=origin(env); games.set(env,session);
    assert.ok(!session.busy,"上一轮还没完成");
    if(q.url==="/tomorrow"){session.offset+=1440;return send(200,{rows:session.lane.rows()});}
    return send(200,await speak(env,session,text));
  }catch(e){return send(400,{error:e.message});}
}).listen(port,"127.0.0.1",()=>console.log("R2-Final "+mode+" http://"+addr));
