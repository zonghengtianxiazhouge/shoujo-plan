import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {resolve} from "node:path";
import {voice} from "./pin.mjs";

const specs=[
 ["r25b-main","r25b/research/r25b/local/main-01",216],
 ["r25b-tracks","r25b/research/r25b/local/tracks-01",144],
 ["r25b-ablation","r25b/research/r25b/local/ablation-01",54],
 ["r25b-date-probe","r25b/research/r25b/local/history-fix-02",3],
 ["r26-single","r26/research/r26/local/validation-01",144],
 ["r26-tracks","r26/research/r26/local/tracks-01",120],
 ["r26-screen","r26/research/r26/local/screen-01",68],
 ["final-single","r2-final/research/r2-final/local/full-01",144],
 ["final-tracks","r2-final/research/r2-final/local/tracks-02",43],
 ["final-channel","r2-final/research/r2-final/local/channel-01",16]
];
const early="r25-reconstruction/research/r25-first-batch/local/R25-复核包/organizer";
const split=s=>s.trim().split(/\r?\n/u).filter(Boolean).map(JSON.parse);
export async function corpus(root){
  const read=async x=>readFile(resolve(root,x),"utf8"), out=[],sources=[];
  const archivedHistory=p=>(p.recent??[]).flatMap(t=>[
    ...(t.player?[{id:t.turnId+"-player",role:"user",text:t.player.text,at:t.player.heardAt,studyOnly:Boolean(t.studyOnly)}]:[]),
    ...(!t.studyOnly&&t.mio&&!t.mio.studyOnly?[{id:t.turnId+"-mio",role:"assistant",text:t.mio.text,at:t.mio.deliveredAt}]:[]),
    ...(t.draft||t.mio?.studyOnly?[{id:t.turnId+"-draft",role:"assistant",text:(t.draft??t.mio).text,at:(t.draft??t.mio).generatedAt??t.mio?.deliveredAt,studyOnly:true}]:[]),
  ]);
  function add(source,r,p,check){
    assert.ok(p?.persona&&typeof p.originalSpeech==="string","历史知情包不完整："+source+"."+r.id);
    const fixture=r.fixture??{p,access:voice}, candidate=r.candidate??null;
    out.push({id:source+"/"+r.id,source,originId:r.id,group:r.arm??r.group??r.variant??"未标",
      family:r.family??r.id,fixture,p,access:{...voice,...(fixture.access??{})},
      prior:r.prior??archivedHistory(p),candidate,error:r.error??null,oldCheck:check?.check??check??null,
      timing:r.actorMs??r.ms??null,actualDelivered:r.actualDelivered??false});
  }
  const [first,earlyCases]=await Promise.all([read(early+"/same-draft-gates.jsonl"),read(early+"/frozen.json")]);
  const seed=new Map(JSON.parse(earlyCases).map(x=>[x.id,x.packet]));
  const frames=split(first);assert.equal(frames.length,72);
  for(const x of frames)add("r25", {...x,id:x.opportunityId},seed.get(x.family),x.terminal);
  sources.push({source:"r25",count:frames.length,dir:early});
  for(const [source,dir,count] of specs){
    const raw=split(await read(dir+"/drafts.jsonl"));assert.equal(raw.length,count,source);
    const a=await read(dir+"/audits.jsonl").then(split).catch(e=>{if(e.code==="ENOENT")return [];throw e;});
    const check=new Map(a.map(x=>[x.id,x]));
    for(const x of raw)add(source,x,x.fixture?.p??x.packet??x.p,check.get(x.id));
    sources.push({source,count,dir});
  }
  const live=[
    ["r25b-live","r25b/research/r25b/local/game-live-01/turns.jsonl"],
    ["r26-live","r26/research/r26/local/trial-live-01/turns.jsonl"],
    ["final-live","r2-final/research/r2-final/local/trial-final/freeplay.jsonl"]
  ];
  for(const [source,path] of live){
    const rr=split(await read(path));
    for(const [i,x] of rr.entries()){
      const body=typeof x.actor==="string"?x.actor:x.candidate;
      add(source,{id:(x.trialArm??x.arm??x.env??"live")+"."+(x.id??String(i+1)),arm:x.trialArm??x.arm??x.env,error:x.error,
        candidate:body?{kind:"speech",text:body}:x.silence?{kind:"silence"}:null,
        actualDelivered:Boolean(x.actualText)},x.p,x.shadow??x.check);
    }
    sources.push({source,count:rr.length,path});
  }
  assert.equal(new Set(out.map(r=>r.id)).size,out.length);
  return {out,sources};
}
