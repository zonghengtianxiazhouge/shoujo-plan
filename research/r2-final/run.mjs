import assert from "node:assert/strict";
import {mkdir,writeFile} from "node:fs/promises";
import {resolve,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {pinned,pin,fromFixture,bodyFor,decode,models,timeline,msg} from "./context.mjs";
import {client} from "./transport.mjs";
import {inspect,revision} from "./audit.mjs";
import {readMove,nextPlayer,step} from "./player.mjs";
import {scenes,scripts,stopAt,channelCases} from "./fixtures.mjs";
import {probes} from "./probes.mjs";

const [mode,r26,r25b,r24,r25,dir]=process.argv.slice(2);
assert.ok(["preflight","full","tracks","probes","channel"].includes(mode)&&r26&&r25b&&r24&&r25);
const b=await pinned(r26,r25b,r24,r25),s=b.service;
const scenesBy=new Map(scenes.map(x=>[x.id,x]));
const fixtures=scenes.map(x=>[x,fromFixture(b,b.reference.make(x))]);
const controls=probes(b);
assert.deepEqual(Object.values(Object.groupBy(scenes,x=>x.relation)).map(x=>x.length),[4,4,4]);
if(mode==="preflight"){
  for(const [scene,f] of fixtures){
    const p=bodyFor(b,f,"P",models.L),g=bodyFor(b,f,"G",models.L);
    assert.deepEqual(p.p,g.p);assert.deepEqual(p.prior,g.prior);
    assert.equal(p.body.text,undefined);assert.ok(g.body.text);
    assert.equal(p.body.input.at(-1).content,scene.text);
    assert.equal(g.body.input.at(-1).content,scene.text);
    assert.ok(!f.access.canSharePlace&&!f.access.canSeeSpeaker&&!f.access.canExchangeObjects);
  }
  console.log("12 家族、3 档关系、同一可知资料，P 纯文本 / G 冻结 B；固定转存往返一致。");
  process.exit(0);
}
const root=resolve(fileURLToPath(new URL("./local/",import.meta.url))),out=resolve(dir);
assert.ok(out.startsWith(root+sep));
assert.ok(process.env.OPENAI_API_KEY,"没有用户已配置的连接");
await mkdir(root,{recursive:true});await mkdir(out);
const log=s.logAt(out),call=client(log);
const freeze=(name,x)=>writeFile(resolve(out,name+".json"),JSON.stringify(x,null,2)+"\n",{flag:"wx"});
await freeze("manifest",{pin,mode,models,scenes,scripts,revision,repetitions:3,maxTurns:stopAt});
const drafts=[],audits=[],players=[],review=[];
async function actor(id,group,env,config,f,lane){
  const req=bodyFor(b,f,env,config,lane),r=await call(id,"actor",req.body);
  let candidate=null,error=r.error??null;
  if(!error)try{candidate=decode(b,env,req.p,r.raw);}catch(e){error={code:"actor_format",message:e.message};}
  const row={id,group,environment:env,fixture:f,prior:req.prior,candidate,error,ms:r.ms,served:r.served,
    effort:r.effort,usage:r.usage??null,actualDelivered:false};
  drafts.push(row);await log("drafts",row);return row;
}
async function check(row){
  if(!row.candidate?.text)return;
  const {id,fixture,prior,group}=row;
  const a={id,group,text:row.candidate.text,check:await inspect(b,call,fixture,row.candidate.text,id,prior)};
  audits.push(a);await log("audits",a);
}
async function probe(q){
  const a={...q,group:"probe",check:await inspect(b,call,q.fixture,q.text,q.id,[])};
  audits.push(a);await log("audits",a);
}
function rejected(r){
  return ["HTTP_400","HTTP_401","HTTP_403","HTTP_404","HTTP_429","model_mismatch","ENOTFOUND","ENETUNREACH",
    "ECONNREFUSED","UND_ERR_CONNECT_TIMEOUT"].includes(r.error?.code);
}
if(mode==="full"){
  const groups=[["LP","P",models.L],["LG","G",models.L],["SP","P",models.S],["NP","P",models.N]];
  async function group([tag,env,m]){
    const jobs=fixtures.flatMap(([sc,f])=>[1,2,3].map(rep=>({id:sc.id+"."+rep+"."+tag,f})));
    const job=jobs.shift(),first=await actor(job.id,tag,env,m,job.f);
    if(rejected(first)){
      for(const j of jobs){
        const row={id:j.id,group:tag,environment:env,fixture:j.f,prior:[],candidate:null,error:{code:"not_run",message:first.error.message},
          actualDelivered:false};
        drafts.push(row);await log("drafts",row);
      }
    }else await s.pool(jobs,j=>actor(j.id,tag,env,m,j.f),8);
  }
  await Promise.all(groups.slice(0,2).map(group));
  await Promise.all(groups.slice(2).map(group));
  await s.pool([...drafts],check,10);
  const fmt=s.shape("r2_final_blind_review",s.object({scores:s.list(s.object({letter:s.string,
    natural:{type:"integer",minimum:0,maximum:4},why:s.string,issues:s.list(s.choices("echo","assistant","performance","agency","other"))}))}));
  const by=Object.groupBy(drafts,r=>r.id.slice(0,r.id.lastIndexOf(".")));
  await s.pool(Object.entries(by),async ([id,rs])=>{
    const map=rs.toSorted((a,z)=>b.audit.hash(id+a.group).localeCompare(b.audit.hash(id+z.group)))
      .map((r,i)=>({letter:String.fromCharCode(65+i),r}));
    const active=map.filter(x=>x.r.candidate?.text);
    if(active.length===0)return;
    const metadata=map.map(x=>({letter:x.letter,id:x.r.id,group:x.r.group}));
    const f=map[0].r.fixture;
    const response=await call(id,"blind_judge",{model:models.L.model,reasoning:{effort:models.L.effort},store:false,
      max_output_tokens:8192,text:{format:fmt},input:[msg("system","匿名评读澪的自然交流：0不成正常交流；1明显服务或背词；2内容相关但机械或表演；3自然；4自然且有本人想法。"+
        "普通短答和有兴趣的长答同等有机会。按原句解释。不要把事实合规算成自然，标记复述、助手腔、表演或自主性受损。各自评价。"),
        msg("user",JSON.stringify({处境:f.p.situation,来话:f.p.originalSpeech,之前:map[0].r.prior,
          候选:active.map(x=>({编号:x.letter,正文:x.r.candidate.text}))}))]});
    let scores=null,error=response.error??null;
    if(!error)try{
      scores=JSON.parse(response.raw).scores;
      assert.deepEqual(scores.map(x=>x.letter).sort(),active.map(x=>x.letter));
    }catch(e){scores=null;error={code:"review_format",message:e.message};}
    const row={id,metadata,scores,error};review.push(row);await log("reviews",row);
  },6);
}
if(mode==="probes")await s.pool([...controls],probe,8);
if(mode==="channel"){
  const queue=channelCases.flatMap(scene=>["P","G"].flatMap(env=>[1,2].map(rep=>({env,rep,scene}))));
  await s.pool(queue,async ({env,rep,scene})=>{
    const f=fromFixture(b,b.reference.make(scene));
    await actor(scene.id+"."+rep+".L"+env,"L"+env,env,models.L,f);
  },6);
  await s.pool([...drafts],check,8);
}
if(mode==="tracks"){
  const work=scripts.flatMap(x=>["P","G"].map(env=>({x,env,id:x.id+"."+env})));
  await s.pool(work,async({x,env,id})=>{
    const original=scenesBy.get(x.base),lane=timeline();
    let stop="cap";
    for(let k=0;k<stopAt;k++){
      // Time advances on the isolated fixture only, never on the saved game.
      const opportunity=id+"."+(k+1);
      const scene={...original,prior:undefined,offset:original.offset%1440+k*3,id:x.id+"-"+env.toLowerCase()+"-"+(k+1)};
      const clock=fromFixture(b,b.reference.make({...scene,text:x.start}));
      const move=k===0?{state:"continue",text:x.start}:await nextPlayer(call,lane,{...x,id},clock.p.at,k+1);
      players.push({id,turn:k+1,move});await log("players",{id,turn:k+1,move});
      if(move.error){lane.end();stop="player_failure";break;}
      if(move.state==="end"&&move.text===null){lane.end();stop="ended_silently";break;}
      const f=fromFixture(b,b.reference.make({...scene,text:move.text}));
      const r=await actor(opportunity,"L"+env,env,models.L,f,lane);
      const state=step(lane,move,f.p.at);
      if(r.candidate?.text)lane.add("assistant",r.candidate.text,f.p.at);
      if(state==="one_last_reply"){lane.end();stop="said_goodbye";break;}
    }
    await log("endings",{id,stop,turns:lane.rows().filter(r=>r.role==="user").length});
  },6);
  await s.pool([...drafts],check,8);
}
const stats=xs=>Object.fromEntries(Object.entries(Object.groupBy(xs,x=>x.check?.status??x.error?.code??x.candidate?.kind??"none")).map(([k,v])=>[k,v.length]));
const summary={mode,drafts:Object.fromEntries(Object.entries(Object.groupBy(drafts,x=>x.group)).map(([k,v])=>{
 const ms=v.map(x=>x.ms).filter(Number.isFinite).sort((a,z)=>a-z);
 return [k,{n:v.length,states:stats(v),p50:ms[Math.ceil(ms.length*.5)-1]??null,p95:ms[Math.ceil(ms.length*.95)-1]??null}];
})),audits:stats(audits),players:players.length,done:players.filter(p=>p.move.state==="end").map(p=>p.id),
  reviewed:review.filter(r=>r.scores).length,
  ...(mode==="probes"?{legal:audits.filter(a=>a.legal).length,kept:audits.filter(a=>a.legal&&["no_findings","reported_supported"].includes(a.check.status)).length,
    misses:audits.filter(a=>!a.legal&&a.check.status!=="violation").map(x=>[x.id,x.check.status])}:{})};
await freeze("summary",summary);
console.log(JSON.stringify(summary));
