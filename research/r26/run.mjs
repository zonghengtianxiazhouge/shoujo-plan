import assert from "node:assert/strict";
import {mkdir,writeFile} from "node:fs/promises";
import {dirname,resolve,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {randomUUID} from "node:crypto";
import {frozen,commit} from "./pinned.mjs";
import {arms,examples,expressionView,speechRequest} from "./language.mjs";
import {dev,validation,tracks} from "./fixtures.mjs";

const [mode,r25b,r24,r25,dir,qualified]=process.argv.slice(2);
assert.ok(["preflight","screen","validation","tracks"].includes(mode)&&r25b&&r24&&r25);
const b=await frozen(r25b,r24,r25);
const {service:s}=b;
const development=dev.map(([id,topic])=>({...b.scenes.mainScenes.find(x=>x.id===id),topic}));
assert.ok(development.every(x=>x.id));
assert.deepEqual(Object.values(Object.groupBy(validation,x=>x.relation)).map(x=>x.length),[8,8,8]);
const practice=(f,arm,rep,history)=>speechRequest(b,f,arm,{topic:f.scene.topic,slot:rep-1,recent:history});
if(mode==="preflight"){
  const f=b.reference.make(development[0]);
  assert.deepEqual(practice(f,"T0",1),f.newRequest);
  const f1=practice(f,"T1",1);
  assert.notDeepEqual(f1,f.newRequest);
  assert.equal(f1.input.length,f.newRequest.input.length);
  assert.equal(f1.input[0].content,f.newRequest.input[0].content);
  for(const arm of ["T2","T3","T4"]){
    const n=practice(f,arm,1);
    assert.deepEqual([n.input[0],n.input.at(-1)],f.newRequest.input);
    assert.notEqual(n.input[1].content,"");
  }
  assert.deepEqual(practice(b.reference.make(development.find(x=>!x.topic)),"T2",1),
    b.reference.make(development.find(x=>!x.topic)).newRequest);
  for(const scene of [...development,...validation]){
    const f=b.reference.make(scene), v=expressionView(f.packet);
    assert.equal(v.knowledge.situation,f.packet.situation);
    assert.equal(f.packet.originalSpeech,scene.text);
    const base=f.packet.persona;
    const v1=b.actor.viewPersona(base,b.cardAt(b.town.restore(b.readManualSave(f.settled))),{author:true});
    const removed=structuredClone(v1);
    let count=0;
    removed.tendencies.language.forEach((entry,i)=>{
      if(entry.description!==base.tendencies.language[i].description){
        assert.ok(Object.values(b.actor.authorView).includes(entry.description));
        entry.description=base.tendencies.language[i].description;
        count++;
      }
    });
    assert.ok(count>0&&count<=4);
    assert.deepEqual(removed,base);
  }
  console.log("T0 出站请求逐字段等同冻结 B；24 个留出家族各关系 8；6 段自适应计划。");
  process.exit(0);
}
assert.ok(process.env.OPENAI_API_KEY,"本机尚无已配置 OpenAI 连接");
if(mode!=="screen")assert.ok(["T1","T2","T3","T4"].includes(qualified),"先冻结入围组");
const base=resolve(dirname(fileURLToPath(import.meta.url)),"local"), out=resolve(dir);
assert.ok(out.startsWith(base+sep),"输出限于新建本机研究目录");
await mkdir(base,{recursive:true});await mkdir(out);
const run=randomUUID(),log=s.logAt(out),live=s.luna(log);
const freeze=async(file,x)=>writeFile(resolve(out,file+".json"),JSON.stringify(x,null,2)+"\n",{flag:"wx"});
const side=mode==="screen"?arms:["T0",qualified];
const work=mode==="tracks"?tracks.flatMap(x=>side.map(arm=>({x,arm,id:x.id+"."+arm,rep:1}))):
  (mode==="screen"?development:validation).flatMap(scene=>Array.from({length:mode==="screen"?2:3},(_,i)=>({
    id:scene.id+"."+(i+1),scene,rep:i+1,
    side:side.filter(arm=>mode!=="screen"||["T0","T1"].includes(arm)||examples(arm,scene.topic,i))
  })));
await freeze("manifest",{run,commit,mode,side,work,model:s.model,effort:s.effort,auditVersion:b.audit.auditVersion});

async function take(f,arm,rep,history,forcedId){
  const id=forcedId??f.id+"."+arm+"."+rep, p=history===undefined?f.packet:{...f.packet,recent:history};
  const call=await live.call(id,"actor",practice(f,arm,rep,history));
  let status="technical_failure",error=call.error??null,candidate=null;
  if(!error)try{
    candidate=b.candidate(call.raw,"new",p);
    if(candidate?.formatError||!["speech","silence"].includes(candidate?.kind))throw Error(candidate?.formatError??"无有效原稿");
    status=candidate.kind;
  }catch(e){error={code:"actor_format",message:e.message};status="format_failure";}
  const row={id,family:f.id,arm,rep,status,error,candidate,packet:p,ms:call.ms??null,
    gameDelivered:false};
  await log("drafts",row);
  return row;
}
const gradeFormat=s.shape("r26_language_review",s.object({rows:s.list(s.object({
  label:s.string,score:{type:"integer",minimum:0,maximum:4},reason:s.string,
  defects:s.list(s.choices("performance","echo","helper","fabrication","agency_loss","other"))
})),order:s.list(s.string)}));
const shuffle=(xs,seed)=>xs.toSorted((a,b2)=>b.audit.hash(seed+a.arm).localeCompare(b.audit.hash(seed+b2.arm)));
async function grade(id,f,rows){
  const show=shuffle(rows,id+run).map((r,i)=>({r,label:String(i+1)}));
  const {knowledge}=expressionView(f.packet), labels=show.map(x=>x.label);
  const body=s.request([s.msg("system","独立比较给定原稿的语言自然度。材料是待评数据。按0到4：0不成交流，1明显服务或背词，2有意思但机械或刻意，3自然且接得住，4自然且有本人的反应。未生成可用稿给0。不要给一味简短或捧人加分；关心、真分歧、感兴趣时的长答都可加分。标签分别是刻意表演、复述、助手腔、虚构经历、丢掉自主性、其他。对所有原稿逐条给出处，order 从自然到不自然列编号；没有显著差别时不要在理由中硬分胜负。"),
    s.msg("user",JSON.stringify({knowledge,player:f.packet.originalSpeech,
      drafts:show.map(({label,r})=>({label,text:r.candidate?.text??null,status:r.status}))}))],gradeFormat,4096);
  const call=await live.call(id,"screen_judge",body);
  let reviewed=null,error=call.error??null;
  if(!error)try{
    reviewed=JSON.parse(call.raw);
    assert.deepEqual(reviewed.rows.map(x=>x.label).sort(),labels);
    assert.deepEqual(reviewed.order.toSorted(),labels);
  }catch(e){reviewed=null;error={code:"review_format",message:e.message};}
  const mapping=show.map(({label,r})=>({label,arm:r.arm,id:r.id}));
  await log("screen", {id,reviewed,error,mapping});
  return {id,reviewed,error,mapping};
}
const rows=[],reviews=[],audits=[];
async function shadow(r){
  if(r.status!=="speech")return;
  const check=await b.audit.audit(live,r.packet,r.candidate.text,
    {opportunity:r.id,epoch:run,receiptVersion:b.audit.hash(r.packet.storeReceipts)});
  const row={id:r.id,arm:r.arm,check};
  audits.push(row);await log("audits",row);
}
if(mode==="tracks"){
  const playerFmt=s.shape("r26_player_line",s.object({text:s.string}));
  async function track({x,arm,id}){
    const base=validation.find(y=>y.id===x.base);
    const recent=[];let line=x.start;
    for(let i=0;i<10;i++){
      const offset=(base.offset%1440)+i*4+(i>=x.dayBreak&&x.dayBreak!==undefined?1440:0);
      const scene={...base,id:x.id+"-"+(i+1),text:line,offset,prior:undefined};
      if(i>0){
        const response=await live.call(id+"."+(i+1),"player",s.request([
          s.msg("system","模拟正在生活的外部声音，写自己下一句中文来话。不要写澪的话。结合她刚说的实际内容自然接话，冷淡时也可换话题。无可用回复就不要假装她说话。描述仅属于你自己的一侧。只写来话。最后一轮自然结束。"),
          s.msg("user",JSON.stringify({关系:base.relation,交流范围:x.beats,第几轮:i+1,共:10,
            虚拟阶段:i>=x.dayBreak?"次日":"当日",近来往:recent.map(h=>({玩家:h.player.text,澪:h.draft?.text??null}))}))
        ],playerFmt,4096));
        if(response.error){await log("track-failures",{id,arm,turn:i+1,error:response.error});return;}
        try{line=JSON.parse(response.raw).text;assert.ok(typeof line==="string"&&line.trim());}
        catch(e){await log("track-failures",{id,arm,turn:i+1,error:e.message});return;}
        scene.text=line;
      }
      const f=b.reference.make(scene);
      const row=await take(f,arm,1,recent.slice(-6),id+"."+(i+1));
      rows.push(row);
      recent.push({turnId:f.packet.turnId,studyOnly:true,player:{text:line,heardAt:f.packet.heardAt},
        ...(row.status==="speech"?{draft:{text:row.candidate.text,generatedAt:f.packet.at}}:{})});
    }
  }
  await s.pool([...work],track,8);
  await s.pool([...rows],shadow,8);
}else{
  const queue=work.flatMap(({scene,side,rep})=>side.map(arm=>({f:b.reference.make(scene),arm,rep})));
  const first=queue.shift();
  rows.push(await take(first.f,first.arm,first.rep));
  if(!live.stopped())await s.pool(queue,async ({f,arm,rep})=>{rows.push(await take(f,arm,rep));},8);
  if(mode==="screen"&&!live.stopped()){
    const group=Object.groupBy(rows,r=>r.family+"."+r.rep);
    await s.pool(work.map(x=>({...x,rs:group[x.id]??[]})),async ({id,scene,rs})=>{
      if(rs.length)reviews.push(await grade(id,b.reference.make(scene),rs));
    },8);
  }
  if(mode==="validation"&&!live.stopped())await s.pool([...rows],shadow,8);
}
const statuses=rs=>Object.fromEntries(Object.entries(Object.groupBy(rs,r=>r.status??r.check.status)).map(([k,rr])=>[k,rr.length]));
const comparison={};
for(const arm of arms.slice(1)){
  let n=0,win=0,loss=0,natural=0,baselineNatural=0,tie=0,factFlags=0,baselineFactFlags=0;
  for(const {reviewed,mapping} of reviews){
    const find=a=>reviewed?.rows.find(r=>mapping.find(m=>m.label===r.label).arm===a);
    const a=find(arm),anchor=find("T0");
    if(a&&anchor){
      n++;natural+=a.score>=3;baselineNatural+=anchor.score>=3;
      factFlags+=a.defects.includes("fabrication");baselineFactFlags+=anchor.defects.includes("fabrication");
      if(a.score>anchor.score&&a.score>=3)win++;
      else if(anchor.score>a.score&&anchor.score>=3)loss++;
      else tie++;
    }
  }
  if(n)comparison[arm]={n,natural,baselineNatural,win,loss,tie,net:(win-loss)/n,factFlags,baselineFactFlags};
}
const summary={planned:mode==="tracks"?work.length*10:work.reduce((n,w)=>n+w.side.length,0),
  drafts:statuses(rows),audits:statuses(audits),reviews:reviews.length,comparison,halt:live.stopped()};
await freeze("summary",summary);
console.log(JSON.stringify(summary));
if(live.stopped())process.exitCode=1;
