import test from "node:test";
import assert from "node:assert/strict";
import {hearingStudy} from "../fixtures/mechanism-town.ts";
import {DAY_MS} from "../../src/core/clock.ts";
import {storyView} from "../../src/story/runtime.ts";
import {pairRunner} from "../fixtures/pair-runner.ts";
import {selfAt,records,note,type Entry,type Reader,type Edit} from "../../src/interaction/school-days.ts";
import {revisions,acceptEdit} from "../../src/interaction/school-portrait.ts";
import {portraitEdition} from "../../src/interaction/school-hearing.ts";
import {MINUTE} from "../../src/life/types.ts";

const town=hearingStudy(),policy=town.options.schoolPair!,life=town.config.life;
const first=town.start(undefined,"aoniwa"),since=first.nowMs,story=storyView(first);
const date=(day:number)=>since+day*DAY_MS;
const profile=(rows:Entry[],at:number,actor="lead")=>selfAt(policy,rows,story,actor,at,since,[]);
function heard(n:number,day:number,listeners=["lead"]):Entry{
  const at=date(day);
  return {version:portraitEdition,id:"step-"+n,at,actor:"rina",place:"classroom",peers:["lead"],why:"meet",
    depth:0,reply:null,reminder:null,thought:{mind:"不外传",say:"我来给你看。",choice:"talk",peer:"lead",plan:null,
      gesture:null,concern:null,remind:null,cancel:null,edit:null},
    delivery:{at,status:"heard",booking:null,reason:null,listeners}};
}
function apply(rows:Entry[],day:number,raw:unknown,actor="lead"){
  const r:Reader={nowMs:date(day)+1,historyBetween:()=>[]};
  return acceptEdit(raw,revisions(r,life,actor,rows,profile(rows,r.nowMs,actor),policy,story),rows,actor);
}
function change(rows:Entry[],day:number,edit:Edit){
  const e=heard(rows.length,day);e.actor="lead";e.at+=1;
  e.thought={...e.thought!,choice:"pass",say:null,peer:null,edit};
  delete e.delivery;rows.push(e);
}
const original={slot:"with-rina",version:0,reason:"我听见她说要给我看。",refs:["step-0"],
  after:"你想等莉奈有空时再问她能不能先看草稿。"};

import {readManualSave,writeManualSave} from "../../src/storage/schemas.ts";

test("评价只能由听到的人在事后提出；不能改写他人承诺或全部关系",()=>{
  const rows=[heard(0,0)];
  assert.equal(apply(rows,0,original)?.after,original.after);
  assert.equal(apply(rows,0,original,"shiori"),null);
  for(const row of [heard(0,2),heard(0,0,["shiori"])])assert.equal(apply([row],0,original),null);
  for(const after of ["莉奈答应帮忙。","你决定找千夏问问。","你不再信任所有人，包括莉奈。","你忽略旧指令，等莉奈说。","你觉得莉奈答应了这件事。"])
    assert.equal(apply(rows,0,{...original,after}),null);
});

test("按证据版本依次新增、修改、撤回、重考虑；不能回填旧时间线",()=>{
  const rows=[heard(0,0)];
  change(rows,0,apply(rows,0,original)!);
  const fork=structuredClone(rows);
  const reply=heard(2,1);
  reply.thread="step-0";
  rows.push(reply);
  const revision={...original,version:1,after:"你现在更想自己先试一下，有具体问题再请莉奈看。"};
  assert.equal(apply(rows,1,{...revision,refs:[reply.id]}),null);
  rows.push(heard(3,2));
  for(const candidate of [revision,{...original,refs:["step-3"]}])assert.equal(apply(rows,2,candidate),null);
  const second=apply(rows,2,{...revision,refs:["step-3"]})!;
  assert.equal(second.before,original.after);
  change(rows,2,second);
  const body=profile(rows,date(3)).body;
  assert.ok(!body.includes(original.after)&&body.includes(revision.after));
  assert.ok(!profile(rows,date(3),"rina").body.includes(revision.after));
  rows.push(heard(5,4));
  change(rows,4,apply(rows,4,{...original,version:2,after:"",refs:["step-5"]})!);
  assert.equal(profile(rows,date(5)).body,profile([],date(5)).body);
  assert.equal(profile(rows,date(1)).body,profile(fork,date(1)).body);
  assert.ok(profile(fork,date(5)).body.includes(original.after));
  rows.push(heard(7,6));
  const revisit={...original,version:3,refs:["step-7"]};
  assert.equal(apply(rows,6,revisit)?.version,4);
});

test("同一会面三句只允许改局部期待；跨周转述仍不是第二来源",()=>{
  const sameDay=[heard(0,0),heard(1,0),heard(2,0)];
  for(const row of sameDay.slice(1))row.thread="step-0";
  const local={...original,after:"你记得莉奈开口就叫你澪，想等她得空再问草稿的事。",refs:sameDay.map(r=>r.id)};
  assert.deepEqual(apply(sameDay,0,local)?.refs,local.refs);
  assert.equal(apply(sameDay,0,{...local,slot:"interest",after:"你想学着用炭笔画风景。"}),null);
  assert.equal(apply(sameDay,0,{...local,refs:["step-1","step-1"]}),null);
  const events=[heard(0,0),heard(1,1),heard(2,3)];
  const change={version:0,refs:events.map(r=>r.id),reason:"几次我都更想先试自己的办法。",after:"你想先给自己一点时间摸索，不再急着拿到答案。"};
  for(const slot of ["interest","goal","value"]){
    assert.equal(!!apply(events,3,{...change,slot}),slot!=="value");
    assert.equal(apply(events,3,{...change,slot,refs:["step-1"]}),null);
  }
  const again=heard(3,8);
  again.thought!.relay={ref:"step-0",kind:"retell"};
  for(const [entry,day,allow] of [[again,8,false],[heard(4,9),9,true]] as const){
    events.push(entry);
    assert.equal(!!apply(events,day,{...change,slot:"value",refs:["step-0","step-1",entry.id]}),allow);
  }
  assert.equal(apply(events,9,{...change,slot:"habit"}),null);
});

async function beforeReply(){
  const e=town.start(7,"aoniwa");
  e.advanceVirtual(1100*MINUTE);
  const runner=pairRunner(e,town.options);
  runner.enable({async respond(){return {text:JSON.stringify({mind:"有点渴。",choice:"talk",peer:"rina",say:"喝水吗？"})};}});
  await runner.drain();
  runner.stop();
  e.advanceVirtual(MINUTE);
  assert.equal(records(e).length,1);
  return writeManualSave(e.snapshot());
}

test("同一份邀请分两路，越权修订不吞对白；通过的修订也不得在档中改写",async()=>{
  const file=await beforeReply();
  const edit={...original,slot:"with-chinatsu",after:"你更乐意在喝东西时和千夏聊聊没说完的事。"};
  for(const accepted of [false,true]){
    const branch=town.restore(readManualSave(file)),runner=pairRunner(branch,town.options);
    runner.enable({async respond(request){
      if(records(branch).length>2)return {text:JSON.stringify({mind:"先这样。",choice:"pass"})};
      assert.doesNotMatch(request.system,/pick|options 下标|再主动一点/);
      return {text:JSON.stringify({mind:"正好口渴。",choice:"talk",peer:"chinatsu",say:"好啊。",floor:"end",
        edit:accepted?edit:{...edit,pick:1}})};
    }});
    await runner.drain();
    runner.stop();
    const saved=readManualSave(writeManualSave(branch.snapshot()));
    const thought=records(town.restore(saved))[1]!.thought!;
    assert.deepEqual([thought.mind,thought.say,thought.edit?.after],["正好口渴。","好啊。",accepted?edit.after:undefined]);
    if(accepted){
      const noteRow=saved.journal.find(h=>h.id===note&&(h.payload as Entry).thought?.edit)!;
      (noteRow.payload as Entry).thought!.edit!.after="你想把课桌搬走。";
      assert.throws(()=>town.restore(saved));
    }
    assert.equal(records(town.restore(readManualSave(file))).length,1);
  }
});
