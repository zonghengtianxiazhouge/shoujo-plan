import assert from "node:assert/strict";
import {createServer} from "node:http";
import {mkdir,readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {resolve,sep} from "node:path";
import {frozen} from "./pinned.mjs";
import {examples,arms} from "./language.mjs";

const [r25b,r24,r25,mode,dir,portArg]=process.argv.slice(2);
assert.ok(["demo","live"].includes(mode)&&dir);
assert.ok(mode==="demo"||process.env.OPENAI_API_KEY,"真实交流需要已配置的 OpenAI 连接");
const b=await frozen(r25b,r24,r25),s=b.service,rawDir=resolve(dir),root=resolve(fileURLToPath(new URL("./local/",import.meta.url)));
assert.ok(rawDir.startsWith(root+sep));
const port=Number(portArg??42756);
assert.ok(Number.isInteger(port)&&port>=1024&&port<=65535);
await mkdir(root,{recursive:true});await mkdir(rawDir);
const log=s.logAt(rawDir);
const service=mode==="live"?s.luna(log):{async call(id,stage,body,binding,arm){
  const v=stage==="understand"?{scope:"personal",items:[]}:
    ["audit","recheck"].includes(stage)?{checks:[]}:
      arm!=="A"?{text:"嗯，我在听。"}:{say:"嗯，我在听。",refs:[]};
  return {id,stage,binding,raw:JSON.stringify(v),ms:0};
}};
const sessions=new Map();
function newGame(arm){
  let packet,selectedTopic;
  const g=b.game.game({...b,buildKnowledge(args){packet=b.buildKnowledge(args);return packet;}},{
    call(id,stage,body,binding){
      if(arm==="A"||stage!=="actor")return service.call(id,stage,body,binding,arm);
      const seat=g.state();
      const prior=new Map(seat.previews.filter(v=>v.shadowUsable&&v.candidate&&v.at!==null).map(v=>[v.id,v]));
      const recent=packet.recent.map(r=>prior.has(r.turnId)?{...r,draft:{text:prior.get(r.turnId).candidate,
        generatedAt:prior.get(r.turnId).at}}:r);
      const p={...packet,recent:[],persona:arm==="T1"?b.actor.viewPersona(packet.persona,b.cardAt(g.engine()),{author:true}):packet.persona};
      const base=b.reference.request(b.freeRequest(p));
      // Never insert a hypothetical sample as a player or assistant message.
      const sample=examples(arm,selectedTopic);
      const details=seat.life.length?[s.msg("developer","本人此刻可知的生活记录："+seat.life.join("；"))]:[];
      return service.call(id,stage,{...base,input:[base.input[0],...details,...b.actor.pairedHistory({...p,recent}),
        ...(sample?[s.msg("developer",sample)]:[]),base.input.at(-1)]},binding);
    }
  },{mock:mode==="demo",log:(file,row)=>log(file,{...row,trialArm:arm})});
  return {g,speak(text,topic,choice){
    assert.ok(!g.state().busy,"上一轮仍在处理");
    selectedTopic=topic;
    return g.play(text,{arm:arm==="A"?"A":"C",choice});
  }};
}
const html=await readFile(new URL("./trial.html",import.meta.url),"utf8");
const addr="127.0.0.1:"+port;
async function body(q){
  const chunks=[];let n=0;
  for await(const buf of q){n+=buf.length;assert.ok(n<=8*1024*1024,"请求太长");chunks.push(buf);}
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
createServer(async(q,res)=>{
  const send=(code,value)=>res.writeHead(code,{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}).end(JSON.stringify(value));
  try{
    if(q.headers.host!==addr||q.method==="POST"&&q.headers.origin&&q.headers.origin!=="http://"+addr)
      return send(403,{error:"仅本机实验"});
    if(q.method==="GET"&&q.url==="/")return res.writeHead(200,{"content-type":"text/html; charset=utf-8","cache-control":"no-store"}).end(html);
    if(q.method==="GET"&&q.url==="/state")return send(200,{mode});
    if(q.method!=="POST"||!["/turn","/advance","/new"].includes(q.url))return send(404,{error:"没有这个入口"});
    const {arm,text,topic,minutes,choice}=await body(q);
    assert.ok(["A",...arms].includes(arm),"请选择有效组别。");
    const trial=sessions.get(arm)??newGame(arm);
    sessions.set(arm,trial);
    if(q.url==="/new"){sessions.delete(arm);return send(200,newGame(arm).g.state());}
    if(q.url==="/advance")return send(200,trial.g.advance(minutes));
    const r=await trial.speak(text,topic,choice==="read"?{type:"offer",key:"read"}:undefined);
    return send(200,{status:r.status,text:r.actualText,preview:r.candidate,check:r.shadow?.status,error:r.error,state:trial.g.state()});
  }catch(e){return send(400,{error:e.message});}
}).listen(port,"127.0.0.1",()=>console.log("R2.6 "+mode+" http://"+addr));
