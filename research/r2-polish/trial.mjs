import assert from "node:assert/strict";
import {createServer} from "node:http";
import {mkdir,readFile} from "node:fs/promises";
import {resolve,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {load,allowed} from "./pin.mjs";
import {branch} from "./delivery.mjs";
import {enhance,makeEditor} from "./module.mjs";
import {canonicalReview} from "./review.mjs";
import {scenes} from "./fixtures.mjs";

const [archive,mode,dir,portArg="42765"]=process.argv.slice(2);
assert.ok(archive&&["demo","live"].includes(mode)&&dir);
const rt=await load(archive),{b,context}=rt;
const root=resolve(fileURLToPath(new URL("./local/",import.meta.url))),out=resolve(dir),port=Number(portArg);
assert.ok(out.startsWith(root+sep)&&Number.isInteger(port)&&port>=1024&&port<=65535);
await mkdir(root,{recursive:true});await mkdir(out);
const log=b.service.logAt(out),call=mode==="live"?rt.client(log):async (id,stage,req)=>({
  ms:0,raw:stage==="understand"?'{"scope":"personal","items":[]}':stage==="editor"?"嗯，你说。":
    req.text?.format?.type==="json_object"?'{"text":"嗯，不劝你。你想说什么就说吧，我听着。"}':"嗯，不劝你。你想说什么就说吧，我听着。"});
const edit=makeEditor(call,allowed),appMode=new Map(),seed=scenes[0];
function current(key){
  if(!appMode.has(key)){
    const f=b.reference.make({...seed,id:"polish-trial-"+key.toLowerCase()});
    // Start before the bootstrap fixture hears any line.
    const g=branch(rt,{...f,settled:f.before},{mock:mode==="demo"});
    appMode.set(key,{g,shown:[],busy:false});
  }
  return appMode.get(key);
}
let seq=0;
async function speak(lane,text,env,modeKey){
  assert.ok(!lane.busy&&typeof text==="string"&&text.trim()&&[...text].length<=500);
  lane.busy=true;
  try{
    const id="free-"+(++seq), start=performance.now();
    const step=await lane.g.begin(text,call);
    const initial={id,text,env,modeKey,actorMs:null,actualDelivery:{status:"understanding_failure",text:null}};
    if(!step.fixture){const row={...initial,error:step.error,totalMs:Math.round(performance.now()-start)};
      lane.shown.push(row);await log("freeplay",row);return row;}
    const req=context.bodyFor(b,step.fixture,env,allowed);
    const response=await call(id,"actor",req.body);
    let candidate=null,error=response.error??null;
    if(!error)try{candidate=context.decode(b,env,req.p,response.raw);}
    catch(e){error={code:"actor_format",message:e.message};}
    const turn={id,p:step.fixture.p,access:step.fixture.access,prior:req.prior,candidate,error};
    const result=await enhance(turn,{mode:modeKey,edit,review:t=>canonicalReview(rt,call,t)});
    const actualDelivery=lane.g.settle(step.id,result.selected);
    const row={...initial,...result,turn,actualDelivery,actorMs:response.ms,totalMs:Math.round(performance.now()-start)};
    lane.shown.push(row);await log("freeplay",row);return row;
  }finally{lane.busy=false;}
}
const html=await readFile(new URL("./trial.html",import.meta.url),"utf8"),addr="127.0.0.1:"+port;
createServer(async(req,res)=>{
  const send=(code,data)=>res.writeHead(code,{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}).end(JSON.stringify(data));
  try{
    if(req.headers.host!==addr||req.method==="POST"&&req.headers.origin&&req.headers.origin!=="http://"+addr)
      return send(403,{error:"仅本机隔离试玩"});
    if(req.method==="GET"&&req.url==="/")return res.writeHead(200,{"content-type":"text/html; charset=utf-8","cache-control":"no-store"}).end(html);
    if(req.method==="GET"&&req.url==="/mode")return send(200,{mode});
    if(req.method!=="POST"||!["/turn","/tomorrow"].includes(req.url))return send(404,{error:"没有这个入口"});
    let size=0;const parts=[];
    for await(const p of req){size+=p.length;assert.ok(size<=8192,"来话过长");parts.push(p);}
    const {env,quality,text}=JSON.parse(Buffer.concat(parts).toString("utf8"));
    assert.ok(["P","G"].includes(env)&&["none","combo"].includes(quality));
    const lane=current(env+"-"+quality);
    if(req.url==="/tomorrow"){
      assert.ok(!lane.busy,"请等这一轮说完");
      lane.g.advance(1440);return send(200,{time:lane.g.engine.nowMs});
    }
    const row=await speak(lane,text,env,quality);
    return send(200,{text:row.actualDelivery.text,delivery:row.actualDelivery.status,route:row.detected?.route,
      reason:row.reason??row.error,raw:row.raw?.text??null,polished:row.polished,findings:row.detected?.findings??[]});
  }catch(e){return send(400,{error:e.message});}
}).listen(port,"127.0.0.1",()=>console.log("R2-Polish "+mode+" http://"+addr));
