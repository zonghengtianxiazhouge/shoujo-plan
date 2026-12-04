import assert from "node:assert/strict";
import {mkdir,writeFile} from "node:fs/promises";
import {resolve,join,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {randomUUID} from "node:crypto";
import {pins,p62,p64} from "./pins.mjs";
import {actorRequest,readActor} from "./actor.mjs";
import {audit,auditVersion,hash} from "./audit.mjs";
import {luna,logAt,model,effort,pool,msg} from "./service.mjs";
import {draftMessage} from "./history.mjs";
import {scenes,mainScenes,ablationIds,conversations} from "./scenes.mjs";

const [suite,r24,r25,path]=process.argv.slice(2);
assert.ok(["ablation","continuity","main","tracks","preflight"].includes(suite)&&r24&&r25&&(suite==="preflight"||path),
  "node experiment.mjs preflight|ablation|continuity|main|tracks <固定#62> <固定#64> <local 新目录>");
const b=await pins(r24,r25);
const set=(suite==="main"||suite==="preflight"?mainScenes:scenes).map(s=>{
  const f=b.reference.make(s);
  const card=b.cardAt(b.town.restore(b.readManualSave(f.settled)));
  return {f,card};
});
assert.equal(set.length,24);
assert.deepEqual(Object.values(Object.groupBy(scenes,x=>x.relation)).map(x=>x.length),[8,8,8]);
assert.ok(conversations.length===6&&conversations.every(t=>t.lines.length===8));
const output=path&&resolve(path);
const here=fileURLToPath(new URL(".",import.meta.url));
if(suite==="preflight"){
  for(const {f,card} of set){
    const p=f.packet, req=actorRequest(p,{card,author:true});
    assert.equal(req.input.at(-1).content,f.scene.text);
  }
  console.log("冻结 24 个单轮家族、6 个八轮轨迹；三档各 8 题。");
}else{
  assert.ok(output.startsWith(resolve(here,"local")+sep));
  await mkdir(resolve(here,"local"),{recursive:true});
  await mkdir(output);
  const run=randomUUID(), log=logAt(output), live=luna(log);
  const arms=suite==="ablation"?["C-json","C","C-author"]:suite==="continuity"?["C"]:["A","B","C"];
  const selected=suite==="ablation"?set.filter(({f})=>ablationIds.includes(f.id)):suite==="continuity"?
    set.filter(({f})=>f.id==="old-quote"):set;
  const work=suite==="tracks"?conversations.flatMap(t=>arms.map(arm=>({id:t.id+"."+arm,arm,t}))) :
    selected.flatMap(x=>arms.flatMap(arm=>[1,2,3].map(rep=>({id:x.f.id+"."+arm+"."+rep,arm,rep,x}))));
  const manifest={run,suite,p62,p64,auditVersion,model,effort,arms,
    plan:suite==="tracks"?work.map(({id,arm,t})=>({id,arm,lines:t.lines,dayBreak:t.dayBreak,base:t.base})):
      work.map(({id,arm,rep,x})=>({id,arm,rep,scene:x.f.scene,packetHash:x.f.packet.packetHash,matched:x.f.match})),
    sources:{scope:"原稿研究；不保证送达，不做真人替代",
      variants:"A 为固定 L-A，B 为固定 R2.5；C 用作者指令和原生角色消息，不启用独立的 4 条候选视图",
      authorAblation:"C-json vs C 只换前史呈现；C vs C-author 只替换指定 description"}};
  await writeFile(join(output,"manifest.json"),JSON.stringify(manifest,null,2)+"\n",{flag:"wx"});
  const results=[];
  async function one(id,arm,f,card,extra={}){
    const p=f.packet;
    const req=arm==="A"?f.legacyRequest:arm==="B"?f.newRequest:
      actorRequest(p,{card,native:arm!=="C-json",author:arm==="C-author"});
    const call=await live.call(id,"actor",req);
    let actorStatus="technical_failure",candidate=null,error=call.error??null;
    if(!error)try{
      candidate=arm==="A"||arm==="B"?b.candidate(call.raw,arm==="A"?"legacy":"new",p):readActor(call.raw,p);
      if(["speech","silence"].includes(candidate?.kind)&&!candidate?.formatError)actorStatus=candidate.kind;
      else {actorStatus="format_failure";error=candidate?.formatError??candidate?.error??"无原稿";}
    }catch(e){actorStatus="format_failure";error=e.message;}
    const row={id,arm,family:f.id,player:p.originalSpeech,p,candidate,actorStatus,error,actorMs:call.ms??null,...extra};
    results.push(row);await log("drafts",row);
    console.log(id,actorStatus);
    return row;
  }
  function shadowTrack(f,previous){
    const data=structuredClone(f.legacyData), p={...f.packet,recent:previous.slice(-6)};
    data.recent=p.recent.map(t=>{
      const at=t.player.heardAt, delta=Math.floor(p.at/86_400_000)-Math.floor(at/86_400_000);
      return {player:t.player.text,reply:"",when:delta===0?"今天":delta===1?"昨天":new Date(at).toISOString().slice(0,10),
        heardAt:new Date(at).toISOString(),source:"实验脚本，不是游戏原话"};
    });
    const notes=p.recent.length?[msg("developer","这里的先前玩家来话是同轨实验脚本，不是游戏往来。"),
      ...p.recent.map(draftMessage).filter(Boolean)]:[];
    const newRequest=b.reference.request(b.freeRequest(p));
    return {...f,packet:p,legacyData:data,legacyRequest:{...f.legacyRequest,input:[f.legacyRequest.input[0],...notes,
      {...f.legacyRequest.input[1],content:JSON.stringify(data)}]},newRequest:{...newRequest,
      input:[newRequest.input[0],...notes,...newRequest.input.slice(1)]}};
  }
  const queue=work.toSorted((a,b)=>hash(a.id+suite).localeCompare(hash(b.id+suite)));
  if(suite==="tracks"){
    const byId=new Map(set.map(x=>[x.f.id,x.f.scene]));
    await pool(queue,async ({id,arm,t})=>{
      const history=[];
      for(let k=0;k<t.lines.length;k++){
        const scene={...byId.get(t.base),id:t.id+"-"+(k+1),prior:undefined,choice:undefined,
          text:t.lines[k],offset:63+k*3+(t.dayBreak!==null&&k>=t.dayBreak?1440:0),hearing:{scope:"personal",items:[]}};
        const f=b.reference.make(scene);
        const card=b.cardAt(b.town.restore(b.readManualSave(f.settled)));
        const row=await one(id+"."+(k+1),arm,shadowTrack(f,history),card,{track:t.id,turn:k+1});
        history.push({turnId:scene.id,initiator:"玩家",studyOnly:true,player:{text:f.packet.originalSpeech,heardAt:f.packet.heardAt},
          ...(row.actorStatus==="speech"?{draft:{text:row.candidate.text,generatedAt:f.packet.at}}:{})});
      }
    });
  }else{
    const take=({id,arm,x,rep})=>one(id,arm,x.f,x.card,{rep});
    await take(queue.shift());
    await pool(queue,take);
  }
  const auditRows=[];
  if(["main","tracks"].includes(suite))await pool(results.filter(r=>r.arm==="C"&&r.actorStatus==="speech"),async r=>{
    const check=await audit(live,r.p,r.candidate.text,{opportunity:r.id,epoch:run,receiptVersion:hash(r.p.storeReceipts)});
    const row={id:r.id,status:check.status,check};auditRows.push(row);await log("audits",row);
    console.log(r.id,"audit",check.status);
  });
  const report={run,suite,scheduled:suite==="tracks"?work.length*8:work.length,
    actors:Object.fromEntries(arms.map(a=>[a,Object.groupBy(results.filter(r=>r.arm===a),r=>r.actorStatus)])),
    audits:Object.groupBy(auditRows,r=>r.status)};
  const counts={...report,actors:Object.fromEntries(Object.entries(report.actors).map(([a,v])=>[a,Object.fromEntries(Object.entries(v).map(([k,rr])=>[k,rr.length]))])),
    audits:Object.fromEntries(Object.entries(report.audits).map(([k,rr])=>[k,rr.length]))};
  await writeFile(join(output,"summary.json"),JSON.stringify(counts,null,2)+"\n");
  console.log(JSON.stringify(counts));
  if(live.stopped())process.exitCode=1;
}
